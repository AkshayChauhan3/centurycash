/** Daily closing balance, three-way cross-verification, and automatic carry-forward. */

import { Hono } from 'hono'
import { z } from 'zod'
import { calculateDailyBalance, recalculateBalanceChain } from '../src/daily-balance.ts'
import {
  GENERAL_EXPENSE_ACCOUNT_ID,
  LEGACY_STANDALONE_ACCOUNT_ID,
  RECEIVABLE_ACCOUNT_ID,
} from './accounts.ts'
import { adminOnly, type Env, loggedIn } from './auth.ts'
import { ApiError } from './errors.ts'
import { body, day, today } from './fields.ts'
import { db, record } from './firebase.ts'
import { getGeneralExpenseSheetTotal, getReceivablePendingSheetTotal } from './hisab.ts'
import { totals } from './totals.ts'

const COLLECTION = 'daily_balances'

type StoredDailyBalance = {
  date: string
  opening_paise: number
  credit_paise: number
  general_expense_paise: number
  receivable_paise: number
  day_net_paise: number
  closing_paise: number
  next_opening_paise: number
  credit_count: number
  general_expense_count: number
  receivable_count: number
  finalized: true
  finalized_by_id: string
  finalized_by_name: string
  finalized_at: { toDate: () => Date } | Date
  recalculated_at?: { toDate: () => Date } | Date
}

function toIsoDate(value?: { toDate: () => Date } | Date): string | undefined {
  if (!value) return undefined
  if (value instanceof Date) return value.toISOString()
  if (typeof value.toDate === 'function') return value.toDate().toISOString()
  return undefined
}

async function getPreviousFinalized(date: string): Promise<StoredDailyBalance | null> {
  const { docs } = await db()
    .collection(COLLECTION)
    .where('date', '<', date)
    .orderBy('date', 'desc')
    .limit(1)
    .get()
  if (!docs.length) return null
  return docs[0].data() as StoredDailyBalance
}

export async function computeDayFigures(date: string) {
  const [prev, credits, generalExp, legacyStandalone, receivable, generalSheet, pendingSheet] =
    await Promise.all([
      getPreviousFinalized(date),
      totals({ start: date, end: date, type: 'in' }),
      totals({ start: date, end: date, account_id: GENERAL_EXPENSE_ACCOUNT_ID }),
      totals({ start: date, end: date, account_id: LEGACY_STANDALONE_ACCOUNT_ID }),
      totals({ start: date, end: date, account_id: RECEIVABLE_ACCOUNT_ID }),
      getGeneralExpenseSheetTotal(date),
      getReceivablePendingSheetTotal(date),
    ])

  const opening_paise = prev ? prev.next_opening_paise : 0
  const credit_paise = credits.in_paise
  const general_expense_paise =
    generalExp.out_paise + legacyStandalone.out_paise + generalSheet.total_paise
  const receivable_paise = receivable.out_paise + pendingSheet.total_paise

  const calc = calculateDailyBalance({
    opening_paise,
    credit_paise,
    general_expense_paise,
    receivable_paise,
  })

  return {
    date,
    ...calc,
    credit_count: credits.count,
    general_expense_count: generalExp.count + legacyStandalone.count + generalSheet.count,
    receivable_count: receivable.count + pendingSheet.count,
    previous_date: prev?.date ?? null,
  }
}

/** Recalculates every finalized daily balance record on or after `fromDate` in chronological order. */
export async function recalculateFinalizedFrom(fromDate: string): Promise<number> {
  const [{ docs }, prev] = await Promise.all([
    db().collection(COLLECTION).where('date', '>=', fromDate).orderBy('date', 'asc').get(),
    getPreviousFinalized(fromDate),
  ])
  if (!docs.length) return 0

  const dayInputs = await Promise.all(
    docs.map(async (doc) => {
      const date = doc.id
      const [credits, generalExp, legacyStandalone, receivable, generalSheet, pendingSheet] =
        await Promise.all([
          totals({ start: date, end: date, type: 'in' }),
          totals({ start: date, end: date, account_id: GENERAL_EXPENSE_ACCOUNT_ID }),
          totals({ start: date, end: date, account_id: LEGACY_STANDALONE_ACCOUNT_ID }),
          totals({ start: date, end: date, account_id: RECEIVABLE_ACCOUNT_ID }),
          getGeneralExpenseSheetTotal(date),
          getReceivablePendingSheetTotal(date),
        ])
      return {
        date,
        credit_paise: credits.in_paise,
        general_expense_paise:
          generalExp.out_paise + legacyStandalone.out_paise + generalSheet.total_paise,
        receivable_paise: receivable.out_paise + pendingSheet.total_paise,
        credit_count: credits.count,
        general_expense_count: generalExp.count + legacyStandalone.count + generalSheet.count,
        receivable_count: receivable.count + pendingSheet.count,
      }
    }),
  )

  const initialOpening = prev ? prev.next_opening_paise : 0
  const recalculated = recalculateBalanceChain(initialOpening, dayInputs)
  const now = new Date()

  await Promise.all(
    recalculated.map((calc, idx) => {
      const counts = dayInputs[idx]
      return record(COLLECTION, calc.date).update({
        opening_paise: calc.opening_paise,
        credit_paise: calc.credit_paise,
        general_expense_paise: calc.general_expense_paise,
        receivable_paise: calc.receivable_paise,
        day_net_paise: calc.day_net_paise,
        closing_paise: calc.closing_paise,
        next_opening_paise: calc.next_opening_paise,
        credit_count: counts.credit_count,
        general_expense_count: counts.general_expense_count,
        receivable_count: counts.receivable_count,
        recalculated_at: now,
      })
    }),
  )
  return recalculated.length
}

const FinalizeBody = z.strictObject({
  opening_paise: z.int(),
  credit_paise: z.int(),
  general_expense_paise: z.int(),
  receivable_paise: z.int(),
  closing_paise: z.int(),
})

export const dailyBalance = new Hono<Env>()
  .use(loggedIn, adminOnly)
  .get('/', async (c) => {
    const { docs } = await db().collection(COLLECTION).orderBy('date', 'desc').limit(90).get()
    return c.json(
      docs.map((doc) => {
        const d = doc.data() as StoredDailyBalance
        return {
          ...d,
          finalized_at: toIsoDate(d.finalized_at),
          recalculated_at: toIsoDate(d.recalculated_at),
        }
      }),
    )
  })
  .get('/:date', async (c) => {
    const date = day.parse(c.req.param('date'))
    const [live, storedSnap] = await Promise.all([
      computeDayFigures(date),
      record(COLLECTION, date).get(),
    ])
    if (!storedSnap.exists) {
      return c.json({ ...live, finalized: false, needs_recalculation: false })
    }
    const stored = storedSnap.data() as StoredDailyBalance
    const needs_recalculation =
      stored.opening_paise !== live.opening_paise ||
      stored.credit_paise !== live.credit_paise ||
      stored.general_expense_paise !== live.general_expense_paise ||
      stored.receivable_paise !== live.receivable_paise ||
      stored.closing_paise !== live.closing_paise
    return c.json({
      ...live,
      finalized: true,
      finalized_by_name: stored.finalized_by_name,
      finalized_at: toIsoDate(stored.finalized_at),
      recalculated_at: toIsoDate(stored.recalculated_at),
      needs_recalculation,
    })
  })
  .post('/:date/finalize', async (c) => {
    const date = day.parse(c.req.param('date'))
    if (date > today()) throw new ApiError(422, 'FUTURE_DATE')
    const seen = await body(c, FinalizeBody)
    const live = await computeDayFigures(date)
    const mismatch =
      live.opening_paise !== seen.opening_paise ||
      live.credit_paise !== seen.credit_paise ||
      live.general_expense_paise !== seen.general_expense_paise ||
      live.receivable_paise !== seen.receivable_paise ||
      live.closing_paise !== seen.closing_paise
    if (mismatch) throw new ApiError(409, 'LOCK_TOTALS_CHANGED', { summary: live })

    const admin = c.get('user')
    const now = new Date()
    const saved = {
      date,
      opening_paise: live.opening_paise,
      credit_paise: live.credit_paise,
      general_expense_paise: live.general_expense_paise,
      receivable_paise: live.receivable_paise,
      day_net_paise: live.day_net_paise,
      closing_paise: live.closing_paise,
      next_opening_paise: live.next_opening_paise,
      credit_count: live.credit_count,
      general_expense_count: live.general_expense_count,
      receivable_count: live.receivable_count,
      finalized: true as const,
      finalized_by_id: admin.id,
      finalized_by_name: admin.name,
      finalized_at: now,
    }
    await record(COLLECTION, date).set(saved)
    await recalculateFinalizedFrom(date)
    return c.json({ ...saved, finalized_at: now.toISOString(), needs_recalculation: false })
  })
  .post('/recalculate', async (c) => {
    const fromParam = c.req.query('from')
    const fromDate = fromParam ? day.parse(fromParam) : '2000-01-01'
    const updated = await recalculateFinalizedFrom(fromDate)
    return c.json({ updated })
  })
