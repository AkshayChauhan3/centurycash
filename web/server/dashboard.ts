/** The admin's overview. */

import { Hono } from 'hono'
import { z } from 'zod'
import {
  GENERAL_EXPENSE_ACCOUNT_ID,
  LEGACY_STANDALONE_ACCOUNT_ID,
  listAccounts,
  RECEIVABLE_ACCOUNT_ID,
} from './accounts.ts'
import { adminOnly, type Env, loggedIn } from './auth.ts'
import { computeDayFigures } from './daily-balance.ts'
import { day, daysBefore, today } from './fields.ts'
import { db } from './firebase.ts'
import { totals } from './totals.ts'

const CHART_DAYS = 14
const Period = z.object({ start: day.optional(), end: day.optional() })

export const dashboard = new Hono<Env>().use(loggedIn, adminOnly).get('/', async (c) => {
  const period = Period.parse(c.req.query())
  const last = today()
  const days = Array.from({ length: CHART_DAYS }, (_, i) => daysBefore(last, CHART_DAYS - 1 - i))
  const perUser = async () => {
    const { docs } = await db().collection('users').get()
    return Promise.all(
      docs.map(async (doc) => ({
        id: doc.id,
        name: doc.get('name') as string,
        ...(await totals({ ...period, user_id: doc.id })),
      })),
    )
  }

  const [whole, generalExp, legacyStandalone, receivable, todayBalance, accounts, people, perDay] =
    await Promise.all([
      totals(period),
      totals({ ...period, account_id: GENERAL_EXPENSE_ACCOUNT_ID }),
      totals({ ...period, account_id: LEGACY_STANDALONE_ACCOUNT_ID }),
      totals({ ...period, account_id: RECEIVABLE_ACCOUNT_ID }),
      computeDayFigures(last),
      listAccounts(c.get('user')),
      perUser(),
      Promise.all(
        days.map(async (date) => ({ date, ...(await totals({ start: date, end: date })) })),
      ),
    ])
  const regularAccounts = accounts.filter((a) => !a.system)
  return c.json({
    balance_paise: regularAccounts.reduce((sum, row) => sum + (row.balance_paise ?? 0), 0),
    totals: whole,
    general_expense: {
      in_paise: generalExp.in_paise + legacyStandalone.in_paise,
      out_paise: generalExp.out_paise + legacyStandalone.out_paise,
      count: generalExp.count + legacyStandalone.count,
    },
    receivable,
    today_balance: todayBalance,
    accounts,
    users: people.filter((row) => row.count),
    days: perDay,
  })
})
