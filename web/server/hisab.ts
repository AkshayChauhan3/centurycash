/**
 * Daily branch Hisab sheet + idempotent migrations for:
 *  1) Delivery & Daily Expenses (16 fixed-format rows) -> General Expense (`general_expense_sheets/{date}`)
 *  2) Pending to Receive + Settlement & Balance Forward -> Receivable Amount (`receivable_pending_sheets/{date}`)
 */

import { Hono } from 'hono'
import { z } from 'zod'
import { adminOnly, type Env, loggedIn } from './auth.ts'
import { body, day, MAX_PAISE } from './fields.ts'
import { db, record } from './firebase.ts'

export const GENERAL_EXPENSE_SHEETS = 'general_expense_sheets'
export const RECEIVABLE_PENDING_SHEETS = 'receivable_pending_sheets'
export const HISAB_SHEETS = 'hisab_sheets'

const RowItem = z.strictObject({
  label: z.string().trim().max(80),
  amount_paise: z.int().min(0).max(MAX_PAISE),
})

const StaffRow = z.strictObject({
  name: z.string().trim().max(60),
  remark: z.string().trim().max(80).default(''),
})

const SheetRowsBody = z.strictObject({
  rows: z.array(RowItem).max(100),
})

const HisabBody = z.strictObject({
  branch: z.string().trim().min(1).max(60),
  receipts: z.array(RowItem).max(100),
  payables: z.array(RowItem).max(100),
  staff_absent: z.array(StaffRow).max(50),
  online_in: z.array(RowItem).max(50),
})

export type SheetRow = z.infer<typeof RowItem>
export type HisabSheetData = z.infer<typeof HisabBody>

const defaultRows = (labels: string[]): SheetRow[] =>
  labels.map((label) => ({ label, amount_paise: 0 }))

/** Exact 16 fixed-format Delivery & Daily Expenses rows (owned by General Expense). */
export function defaultDeliveryExpenseRows(): SheetRow[] {
  return defaultRows([
    'Mail - Raopura Delivery',
    'Mail - Dandia Bazar Delivery',
    'GVT Delivery',
    'Mail - Nagarwada Delivery',
    'Mail - Rajmahel Road',
    'Mehul Raopura Delivery',
    'Parcel - Raopura',
    'Parcel - Siyapura',
    'Parcel - Rajmahel Road',
    'Parcel - Dandia Bazar',
    'Dhanvantari Pickup',
    'Raopura Pickup',
    'Karelibaug Pickup',
    'RO Load',
    'Mehul Petrol',
    'Aayush Bank',
  ])
}

/** Pending to Receive + Settlement & Balance Forward rows (owned by Receivable Amount). */
export function defaultPendingToReceiveRows(): SheetRow[] {
  return defaultRows([
    'Pending to Receive',
    'Given to Harsukhbhai',
    'Online',
    'Staff Advance',
    'Tirupati Crossing',
    'Balance Forward',
    'Online Payment',
  ])
}

export function defaultHisabSheet(): HisabSheetData {
  return {
    branch: 'RAOPURA',
    receipts: defaultRows([
      'Opening Balance',
      'Cash Booking',
      "Yesterday's Credit",
      'Krupal Booking',
    ]),
    payables: defaultRows(['']),
    staff_absent: [],
    online_in: defaultRows(['']),
  }
}

export function sumSheetRows(rows: SheetRow[]): number {
  return rows.reduce((sum, row) => sum + (row.amount_paise || 0), 0)
}

type LegacyHisabDoc = Partial<HisabSheetData> & {
  expenses?: SheetRow[]
  settlement?: SheetRow[]
  updated_at?: { toDate: () => Date }
}

function mergeRowsWithoutDuplicates(existing: SheetRow[], incoming: SheetRow[]): SheetRow[] {
  const result = [...existing]
  const indexByLabel = new Map<string, number>()
  result.forEach((row, i) => {
    const key = row.label.trim().toLowerCase()
    if (key) indexByLabel.set(key, i)
  })
  for (const row of incoming) {
    const key = row.label.trim().toLowerCase()
    if (!key) continue
    const idx = indexByLabel.get(key)
    if (idx === undefined) {
      indexByLabel.set(key, result.length)
      result.push(row)
    } else if (result[idx].amount_paise === 0 && row.amount_paise > 0) {
      result[idx] = { ...result[idx], amount_paise: row.amount_paise }
    }
  }
  return result
}

/**
 * Idempotently migrates legacy Hisab data:
 * - Moves `expenses` -> `general_expense_sheets/{date}`
 * - Moves ALL `settlement` rows (Pending to Receive, Given to Harsukhbhai, Online, Staff Advance,
 *   Tirupati Crossing, Balance Forward, Online Payment) -> `receivable_pending_sheets/{date}`
 * - Clears moved arrays from `hisab_sheets/{date}` ONLY after writes succeed.
 */
export async function migrateHisabDate(date: string): Promise<{
  expensesMigrated: boolean
  settlementMigrated: boolean
}> {
  const hisabRef = record(HISAB_SHEETS, date)
  const hisabSnap = await hisabRef.get()
  if (!hisabSnap.exists) {
    return { expensesMigrated: false, settlementMigrated: false }
  }

  const data = hisabSnap.data() as LegacyHisabDoc
  let expensesMigrated = false
  let settlementMigrated = false
  const updates: Record<string, unknown> = {}

  if (Array.isArray(data.expenses) && data.expenses.length > 0) {
    const targetRef = record(GENERAL_EXPENSE_SHEETS, date)
    const targetSnap = await targetRef.get()
    if (!targetSnap.exists) {
      await targetRef.set({
        date,
        rows: data.expenses,
        migrated_from_hisab: true,
        updated_at: new Date(),
      })
      expensesMigrated = true
    }
    updates.expenses = []
  }

  if (Array.isArray(data.settlement) && data.settlement.length > 0) {
    const targetRef = record(RECEIVABLE_PENDING_SHEETS, date)
    const targetSnap = await targetRef.get()
    if (!targetSnap.exists) {
      await targetRef.set({
        date,
        rows: mergeRowsWithoutDuplicates(defaultPendingToReceiveRows(), data.settlement),
        migrated_from_hisab: true,
        updated_at: new Date(),
      })
      settlementMigrated = true
    } else {
      const existingRows = (targetSnap.data()?.rows as SheetRow[] | undefined) ?? []
      const merged = mergeRowsWithoutDuplicates(existingRows, data.settlement)
      if (merged.length !== existingRows.length || merged.some((r, i) => r.amount_paise !== existingRows[i]?.amount_paise)) {
        await targetRef.set({
          date,
          rows: merged,
          migrated_from_hisab: true,
          updated_at: new Date(),
        })
        settlementMigrated = true
      }
    }
    updates.settlement = []
  }

  if (Object.keys(updates).length > 0) {
    await hisabRef.update(updates)
  }

  return { expensesMigrated, settlementMigrated }
}

/** Migrates all existing `hisab_sheets` documents idempotently. */
export async function migrateAllHisabSheets() {
  const { docs } = await db().collection(HISAB_SHEETS).select().get()
  let expensesCount = 0
  let settlementCount = 0
  for (const doc of docs) {
    const result = await migrateHisabDate(doc.id)
    if (result.expensesMigrated) expensesCount++
    if (result.settlementMigrated) settlementCount++
  }
  return { scanned: docs.length, expensesMigrated: expensesCount, settlementMigrated: settlementCount }
}

export async function getGeneralExpenseSheetTotal(date: string): Promise<{
  total_paise: number
  count: number
}> {
  await migrateHisabDate(date)
  const snap = await record(GENERAL_EXPENSE_SHEETS, date).get()
  if (!snap.exists) return { total_paise: 0, count: 0 }
  const rows = (snap.data()?.rows as SheetRow[] | undefined) ?? []
  const nonZero = rows.filter((row) => row.amount_paise > 0)
  return { total_paise: sumSheetRows(rows), count: nonZero.length }
}

export async function getReceivablePendingSheetTotal(date: string): Promise<{
  total_paise: number
  count: number
}> {
  await migrateHisabDate(date)
  const snap = await record(RECEIVABLE_PENDING_SHEETS, date).get()
  if (!snap.exists) return { total_paise: 0, count: 0 }
  const rows = (snap.data()?.rows as SheetRow[] | undefined) ?? []
  const nonZero = rows.filter((row) => row.amount_paise > 0)
  return { total_paise: sumSheetRows(rows), count: nonZero.length }
}

export const hisab = new Hono<Env>()
  .use(loggedIn)
  .get('/general-expense-sheet/:date', async (c) => {
    const date = day.parse(c.req.param('date'))
    await migrateHisabDate(date)
    const doc = await record(GENERAL_EXPENSE_SHEETS, date).get()
    if (!doc.exists) {
      return c.json({
        date,
        saved: false,
        rows: defaultDeliveryExpenseRows(),
        total_paise: 0,
      })
    }
    const rows = (doc.data()?.rows as SheetRow[] | undefined) ?? defaultDeliveryExpenseRows()
    return c.json({
      date,
      saved: true,
      rows,
      total_paise: sumSheetRows(rows),
    })
  })
  .put('/general-expense-sheet/:date', async (c) => {
    const date = day.parse(c.req.param('date'))
    const { rows } = await body(c, SheetRowsBody)
    const now = new Date()
    await record(GENERAL_EXPENSE_SHEETS, date).set({
      date,
      rows,
      updated_by: c.get('user').id,
      updated_at: now,
    })
    const { recalculateFinalizedFrom } = await import('./daily-balance.ts')
    await recalculateFinalizedFrom(date)
    return c.json({ date, saved: true, rows, total_paise: sumSheetRows(rows) })
  })
  .delete('/general-expense-sheet/:date', async (c) => {
    const date = day.parse(c.req.param('date'))
    await record(GENERAL_EXPENSE_SHEETS, date).delete()
    const { recalculateFinalizedFrom } = await import('./daily-balance.ts')
    await recalculateFinalizedFrom(date)
    return c.json({ date, deleted: true })
  })
  .get('/receivable-pending-sheet/:date', async (c) => {
    const date = day.parse(c.req.param('date'))
    await migrateHisabDate(date)
    const doc = await record(RECEIVABLE_PENDING_SHEETS, date).get()
    if (!doc.exists) {
      return c.json({
        date,
        saved: false,
        rows: defaultPendingToReceiveRows(),
        total_paise: 0,
      })
    }
    const storedRows = (doc.data()?.rows as SheetRow[] | undefined) ?? []
    const rows = mergeRowsWithoutDuplicates(defaultPendingToReceiveRows(), storedRows)
    return c.json({
      date,
      saved: true,
      rows,
      total_paise: sumSheetRows(rows),
    })
  })
  .put('/receivable-pending-sheet/:date', async (c) => {
    const date = day.parse(c.req.param('date'))
    const { rows } = await body(c, SheetRowsBody)
    const now = new Date()
    await record(RECEIVABLE_PENDING_SHEETS, date).set({
      date,
      rows,
      updated_by: c.get('user').id,
      updated_at: now,
    })
    const { recalculateFinalizedFrom } = await import('./daily-balance.ts')
    await recalculateFinalizedFrom(date)
    return c.json({ date, saved: true, rows, total_paise: sumSheetRows(rows) })
  })
  .delete('/receivable-pending-sheet/:date', async (c) => {
    const date = day.parse(c.req.param('date'))
    await record(RECEIVABLE_PENDING_SHEETS, date).delete()
    const { recalculateFinalizedFrom } = await import('./daily-balance.ts')
    await recalculateFinalizedFrom(date)
    return c.json({ date, deleted: true })
  })
  .use(adminOnly)
  .post('/migrate', async (c) => c.json(await migrateAllHisabSheets()))
  .get('/:date', async (c) => {
    const date = day.parse(c.req.param('date'))
    await migrateHisabDate(date)
    const [doc, generalSheet, pendingSheet] = await Promise.all([
      record(HISAB_SHEETS, date).get(),
      getGeneralExpenseSheetTotal(date),
      getReceivablePendingSheetTotal(date),
    ])
    if (!doc.exists) {
      return c.json({
        date,
        saved: false,
        ...defaultHisabSheet(),
        general_expense_sheet_paise: generalSheet.total_paise,
        pending_to_receive_paise: pendingSheet.total_paise,
      })
    }
    const data = doc.data() as LegacyHisabDoc
    return c.json({
      date,
      saved: true,
      branch: data.branch ?? 'RAOPURA',
      receipts: data.receipts ?? [],
      payables: data.payables ?? [],
      staff_absent: data.staff_absent ?? [],
      online_in: data.online_in ?? [],
      general_expense_sheet_paise: generalSheet.total_paise,
      pending_to_receive_paise: pendingSheet.total_paise,
      ...(data.updated_at && { updated_at: data.updated_at.toDate() }),
    })
  })
  .put('/:date', async (c) => {
    const date = day.parse(c.req.param('date'))
    const payload = await body(c, HisabBody)
    const now = new Date()
    await record(HISAB_SHEETS, date).set({
      branch: payload.branch,
      receipts: payload.receipts,
      payables: payload.payables,
      staff_absent: payload.staff_absent,
      online_in: payload.online_in,
      date,
      updated_by: c.get('user').id,
      updated_at: now,
    })
    const [generalSheet, pendingSheet] = await Promise.all([
      getGeneralExpenseSheetTotal(date),
      getReceivablePendingSheetTotal(date),
    ])
    return c.json({
      date,
      saved: true,
      ...payload,
      general_expense_sheet_paise: generalSheet.total_paise,
      pending_to_receive_paise: pendingSheet.total_paise,
      updated_at: now,
    })
  })
  .delete('/:date', async (c) => {
    const date = day.parse(c.req.param('date'))
    await record(HISAB_SHEETS, date).delete()
    return c.json({ date, deleted: true })
  })
