/** Accounts across Credit and Debit categories (including Special Debit Accounts), plus hisab locks. */

import { Hono } from 'hono'
import type { Transaction } from 'firebase-admin/firestore'
import { z } from 'zod'
import { isNameTakenInCategory } from '../src/accounts.ts'
import { adminOnly, canSeeBalance, canUse, type Env, isAdmin, loggedIn, type User } from './auth.ts'
import { ApiError, notFound } from './errors.ts'
import { body, day, entryType, name, openingBalance, present, today } from './fields.ts'
import { db, inTransaction, record } from './firebase.ts'
import { balance, totals } from './totals.ts'

export const GENERAL_EXPENSE_ACCOUNT_ID = 'general-expense'
export const RECEIVABLE_ACCOUNT_ID = 'receivable-amount'
export const LEGACY_STANDALONE_ACCOUNT_ID = 'standalone'

export type AccountCategory = 'in' | 'out'
type StoredAccountCategory = AccountCategory | 'general_expense' | 'receivable'

export type AccountData = {
  name: string
  category?: StoredAccountCategory
  active: boolean
  opening_balance_paise: number
  locked_through: string | null
  system?: boolean
}

const SYSTEM_ACCOUNTS: { id: string; data: AccountData }[] = [
  {
    id: GENERAL_EXPENSE_ACCOUNT_ID,
    data: {
      name: 'General Expense',
      category: 'out',
      active: true,
      opening_balance_paise: 0,
      locked_through: null,
      system: true,
    },
  },
  {
    id: RECEIVABLE_ACCOUNT_ID,
    data: {
      name: 'Receivable Amount',
      category: 'out',
      active: true,
      opening_balance_paise: 0,
      locked_through: null,
      system: true,
    },
  },
]

export function isSystemAccount(id: string): boolean {
  return id === GENERAL_EXPENSE_ACCOUNT_ID || id === RECEIVABLE_ACCOUNT_ID
}

/** Ensures the two Special Debit Accounts always exist as Debit accounts in Firestore. */
export async function ensureSystemAccounts(): Promise<void> {
  await Promise.all(
    SYSTEM_ACCOUNTS.map(async ({ id, data }) => {
      const ref = record('accounts', id)
      const snap = await ref.get()
      if (!snap.exists) {
        await ref.set(data)
      } else {
        const current = snap.data() as AccountData
        if (current.category !== 'out' || !current.system) {
          await ref.update({ category: 'out', system: true })
        }
      }
    }),
  )
}

export async function readAccount(id: string, transaction?: Transaction) {
  const doc = record('accounts', id)
  const found = await (transaction ? transaction.get(doc) : doc.get())
  if (found.exists) {
    const data = found.data() as AccountData
    if (isSystemAccount(id)) {
      return { ...data, category: 'out' as const, system: true }
    }
    return data
  }
  const sys = SYSTEM_ACCOUNTS.find((item) => item.id === id)
  if (sys) return sys.data
  return undefined
}

/** Resolves an account's category, mapping Special Debit Accounts and legacy values to 'out'. */
export async function resolveCategory(
  id: string,
  account: AccountData,
  transaction?: Transaction,
): Promise<AccountCategory> {
  if (isSystemAccount(id)) return 'out'
  if (account.category === 'general_expense' || account.category === 'receivable') {
    return 'out'
  }
  if (account.category === 'in' || account.category === 'out') {
    return account.category
  }
  const sums = await totals({ account_id: id }, transaction)
  if (sums.in_paise > 0 && sums.out_paise === 0) return 'in'
  if (sums.out_paise > 0 && sums.in_paise === 0) return 'out'
  if (sums.out_paise > sums.in_paise) return 'out'
  if (sums.in_paise > sums.out_paise) return 'in'
  return account.opening_balance_paise > 0 ? 'in' : 'out'
}

/** Those in use first, then by name. */
export function byName(a: { active: boolean; name: string }, b: { active: boolean; name: string }) {
  if (a.active !== b.active) return a.active ? -1 : 1
  const [first, second] = [a.name.toLowerCase(), b.name.toLowerCase()]
  return first < second ? -1 : first > second ? 1 : 0
}

export async function listAccounts(user: User) {
  await ensureSystemAccounts()
  const { docs } = await db().collection('accounts').get()
  const rows = docs
    .filter((doc) => isSystemAccount(doc.id) || canUse(user, doc.id))
    .map(async (doc) => {
      const data = doc.data() as AccountData
      const { name, active, locked_through, opening_balance_paise, system } = data
      const category = await resolveCategory(doc.id, data)
      const isSys = Boolean(system || isSystemAccount(doc.id))
      const includeBalance = isAdmin(user) || (!isSys && canSeeBalance(user, doc.id))
      return {
        id: doc.id,
        name,
        category,
        active,
        locked_through,
        ...(isSys && { system: true }),
        ...(isAdmin(user) && { opening_balance_paise }),
        ...(includeBalance && {
          balance_paise:
            doc.id === GENERAL_EXPENSE_ACCOUNT_ID
              ? await (async () => {
                  const [base, legacy] = await Promise.all([
                    balance(doc.id, opening_balance_paise),
                    totals({ account_id: LEGACY_STANDALONE_ACCOUNT_ID }),
                  ])
                  return base + legacy.in_paise - legacy.out_paise
                })()
              : await balance(doc.id, opening_balance_paise),
        }),
      }
    })
  return (await Promise.all(rows)).sort(byName)
}

async function refuseTakenName(
  wanted: string,
  category: AccountCategory,
  ownId?: string,
) {
  const { docs } = await db().collection('accounts').get()
  const existing = await Promise.all(
    docs.map(async (doc) => {
      const data = doc.data() as AccountData
      return {
        id: doc.id,
        name: data.name,
        category: await resolveCategory(doc.id, data),
      }
    }),
  )
  if (isNameTakenInCategory(existing, wanted, category, ownId)) {
    throw new ApiError(409, 'ACCOUNT_NAME_TAKEN')
  }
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
  category: entryType,
  opening_balance_paise: openingBalance.default(0),
})
const AccountChanges = z.strictObject({
  name: name.nullish(),
  category: entryType.nullish(),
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
    await ensureSystemAccounts()
    const account = await body(c, NewAccount)
    await refuseTakenName(account.name, account.category)
    const doc = await db()
      .collection('accounts')
      .add({ ...account, active: true, locked_through: null })
    return c.json({ id: doc.id }, 201)
  })
  .patch('/:id', async (c) => {
    const id = c.req.param('id')
    const changes = present(await body(c, AccountChanges))
    if (isSystemAccount(id)) {
      delete changes.category
      delete changes.active
      delete changes.name
    }
    if (changes.name || changes.category) {
      const current = await readAccount(id)
      if (!current) throw notFound()
      const nextName = changes.name ?? current.name
      const nextCategory = changes.category ?? (await resolveCategory(id, current))
      await refuseTakenName(nextName, nextCategory, id)
    }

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
  .delete('/:id', async (c) => {
    const id = c.req.param('id')
    if (isSystemAccount(id)) throw new ApiError(409, 'ACCOUNT_SYSTEM')
    const account = await readAccount(id)
    if (!account) throw notFound()
    if (account.locked_through) throw new ApiError(409, 'ENTRY_LOCKED', { locked_through: account.locked_through })
    const existing = await totals({ account_id: id })
    if (existing.count > 0) throw new ApiError(409, 'ACCOUNT_HAS_ENTRIES')
    await record('accounts', id).delete()
    return c.json({ id, deleted: true })
  })
