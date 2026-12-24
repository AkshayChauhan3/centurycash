/** Cash accounts and the permanent hisab lock. */

import { Hono } from 'hono'
import type { Transaction } from 'firebase-admin/firestore'
import { z } from 'zod'
import { adminOnly, canSeeBalance, canUse, type Env, isAdmin, loggedIn, type User } from './auth.ts'
import { ApiError, notFound } from './errors.ts'
import { body, day, name, openingBalance, present, today } from './fields.ts'
import { db, inTransaction, record } from './firebase.ts'
import { balance, totals } from './totals.ts'

export type AccountData = {
  name: string
  active: boolean
  opening_balance_paise: number
  locked_through: string | null
}

export async function readAccount(id: string, transaction?: Transaction) {
  const doc = record('accounts', id)
  const found = await (transaction ? transaction.get(doc) : doc.get())
  return found.data() as AccountData | undefined
}

/** Those in use first, then by name. */
export function byName(a: { active: boolean; name: string }, b: { active: boolean; name: string }) {
  if (a.active !== b.active) return a.active ? -1 : 1
  const [first, second] = [a.name.toLowerCase(), b.name.toLowerCase()]
  return first < second ? -1 : first > second ? 1 : 0
}

export async function listAccounts(user: User) {
  const { docs } = await db().collection('accounts').get()
  const rows = docs
    .filter((doc) => canUse(user, doc.id))
    .map(async (doc) => {
      const { name, active, locked_through, opening_balance_paise } = doc.data() as AccountData
      return {
        id: doc.id,
        name,
        active,
        locked_through,
        ...(isAdmin(user) && { opening_balance_paise }),
        ...(canSeeBalance(user, doc.id) && {
          balance_paise: await balance(doc.id, opening_balance_paise),
        }),
      }
    })
  return (await Promise.all(rows)).sort(byName)
}

async function refuseTakenName(wanted: string, ownId?: string) {
  const { docs } = await db().collection('accounts').get()
  const taken = docs.some(
    (doc) => doc.id !== ownId && doc.get('name').toLowerCase() === wanted.toLowerCase(),
  )
  if (taken) throw new ApiError(409, 'ACCOUNT_NAME_TAKEN')
}

/** The numbers the admin settles. Refuses a date that cannot be locked. */
async function lockSummary(accountId: string, through: string, transaction?: Transaction) {
  const account = await readAccount(accountId, transaction)
  if (!account) throw notFound()
  const locked = account.locked_through
  if (through > today()) throw new ApiError(422, 'FUTURE_DATE')
  if (locked && through <= locked) {
    throw new ApiError(409, 'LOCK_MUST_MOVE_FORWARD', { locked_through: locked })
  }

  // Everything up to the date; what was settled earlier is taken off.
  const [everything, before] = await Promise.all([
    totals({ account_id: accountId, end: through }, transaction),
    locked
      ? totals({ account_id: accountId, end: locked }, transaction)
      : { in_paise: 0, out_paise: 0, count: 0 },
  ])
  const opening = account.opening_balance_paise
  return {
    through,
    opening_paise: opening + before.in_paise - before.out_paise,
    in_paise: everything.in_paise - before.in_paise,
    out_paise: everything.out_paise - before.out_paise,
    count: everything.count - before.count,
    closing_paise: opening + everything.in_paise - everything.out_paise,
  }
}

const NewAccount = z.strictObject({
  name,
  opening_balance_paise: openingBalance.default(0),
})
const AccountChanges = z.strictObject({
  name: name.nullish(),
  opening_balance_paise: openingBalance.nullish(),
  active: z.boolean().nullish(),
})
/** The date, and the numbers the admin saw when confirming. */
const Lock = z.strictObject({
  through: day,
  count: z.int(),
  closing_paise: z.int(),
  in_paise: z.int(),
  out_paise: z.int(),
})

export const accounts = new Hono<Env>()
  .use(loggedIn)
  .get('/', async (c) => c.json(await listAccounts(c.get('user'))))
  .use(adminOnly)
  .post('/', async (c) => {
    const account = await body(c, NewAccount)
    await refuseTakenName(account.name)
    const doc = await db()
      .collection('accounts')
      .add({ ...account, active: true, locked_through: null })
    return c.json({ id: doc.id }, 201)
  })
  .patch('/:id', async (c) => {
    const id = c.req.param('id')
    const changes = present(await body(c, AccountChanges))
    if (changes.name) await refuseTakenName(changes.name, id)

    await inTransaction(async (transaction) => {
      const account = await readAccount(id, transaction)
      if (!account) throw notFound()
      const opening = changes.opening_balance_paise
      if (
        account.locked_through &&
        opening !== undefined &&
        opening !== account.opening_balance_paise
      ) {
        throw new ApiError(409, 'OPENING_BALANCE_LOCKED')
      }
      if (Object.keys(changes).length) transaction.update(record('accounts', id), changes)
    })
    return c.json({ id })
  })
  .get('/:id/lock-preview', async (c) => {
    const { through } = z.object({ through: day }).parse(c.req.query())
    return c.json(await lockSummary(c.req.param('id'), through))
  })
  .post('/:id/lock', async (c) => {
    const { through, ...seen } = await body(c, Lock)
    const admin = c.get('user')
    const doc = record('accounts', c.req.param('id'))

    const settled = await inTransaction(async (transaction) => {
      const summary = await lockSummary(doc.id, through, transaction)
      const numbers = Object.keys(seen) as (keyof typeof seen)[]
      if (numbers.some((key) => summary[key] !== seen[key])) {
        throw new ApiError(409, 'LOCK_TOTALS_CHANGED', { summary })
      }
      transaction.update(doc, { locked_through: through })
      transaction.create(doc.collection('locks').doc(through), {
        ...summary,
        by_id: admin.id,
        by_name: admin.name,
        at: new Date(),
      })
      return summary
    })
    return c.json(settled)
  })
