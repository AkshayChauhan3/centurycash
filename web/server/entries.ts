/** Credit, Debit, General Expense, and Receivable Amount entries. */

import { type Context, Hono } from 'hono'
import type { Timestamp, Transaction } from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  GENERAL_EXPENSE_ACCOUNT_ID,
  isSystemAccount,
  LEGACY_STANDALONE_ACCOUNT_ID,
  readAccount,
  RECEIVABLE_ACCOUNT_ID,
  resolveCategory,
} from './accounts.ts'
import { canUse, type Env, isAdmin, loadUser, loggedIn, type User } from './auth.ts'
import { recalculateFinalizedFrom } from './daily-balance.ts'
import { ApiError, notFound } from './errors.ts'
import { amount, body, day, entryId, entryType, name, note, recordId, today } from './fields.ts'
import { inTransaction, record } from './firebase.ts'
import { entryQuery, type Filters, totals } from './totals.ts'

const content = {
  account_id: recordId,
  expense_name: name.optional(),
  type: entryType,
  amount_paise: amount,
  date: day,
  note: note.default(''),
}
const NewEntry = z.strictObject({ id: entryId, ...content })
const EntryChanges = z.strictObject({ version: z.int(), ...content })

type Content = z.infer<z.ZodObject<typeof content>>
type EntryData = Omit<Content, 'expense_name'> & {
  expense_name?: string
  user_id: string
  version: number
  deleted: boolean
  created_at: Date | Timestamp
  updated_at: Date | Timestamp
}

function normalizeContent(entry: Content): Omit<Content, 'expense_name'> & { expense_name?: string } {
  // Keep legacy standalone entries readable and cleanly migrate them to General Expense on edit.
  if (entry.account_id === LEGACY_STANDALONE_ACCOUNT_ID) {
    const fallbackNote = entry.note || entry.expense_name || ''
    return {
      account_id: GENERAL_EXPENSE_ACCOUNT_ID,
      type: 'out',
      amount_paise: entry.amount_paise,
      date: entry.date,
      note: fallbackNote,
    }
  }
  const { expense_name: _, ...linked } = entry
  return linked
}

function view(id: string, data: EntryData) {
  const { deleted: _, created_at: __, updated_at: ___, ...shown } = data
  return { id, ...shown }
}

/** Stop unless this user may write in this account on this day and category matches. */
async function refuseClosed(
  user: User,
  accountId: string,
  date: string,
  type: 'in' | 'out',
  transaction: Transaction,
  checkCategory = true,
) {
  if (accountId === GENERAL_EXPENSE_ACCOUNT_ID || accountId === RECEIVABLE_ACCOUNT_ID) {
    if (checkCategory && type !== 'out') {
      throw new ApiError(409, 'ACCOUNT_TYPE_MISMATCH', { category: 'out' })
    }
    const account = await readAccount(accountId, transaction)
    const locked = account?.locked_through
    if (locked && date <= locked) throw new ApiError(409, 'ENTRY_LOCKED', { locked_through: locked })
    return
  }

  const account = await readAccount(accountId, transaction)
  if (!account || (!isSystemAccount(accountId) && !canUse(user, accountId))) {
    throw new ApiError(403, 'ACCOUNT_NOT_ASSIGNED')
  }
  if (!account.active) throw new ApiError(409, 'ACCOUNT_INACTIVE')
  if (checkCategory) {
    const category = await resolveCategory(accountId, account, transaction)
    if (category !== type) throw new ApiError(409, 'ACCOUNT_TYPE_MISMATCH', { category })
  }
  const locked = account.locked_through
  if (locked && date <= locked) throw new ApiError(409, 'ENTRY_LOCKED', { locked_through: locked })
}

function refuseFuture(date: string) {
  if (date > today()) throw new ApiError(422, 'FUTURE_DATE')
}

/** The entry, or "not found" for a stranger so that nothing is revealed. */
async function ownEntry(user: User, id: string, transaction?: Transaction): Promise<EntryData> {
  const doc = record('entries', id)
  const data = (await (transaction ? transaction.get(doc) : doc.get())).data() as
    | EntryData
    | undefined
  if (!data || data.deleted || !(isAdmin(user) || data.user_id === user.id)) throw notFound()
  return data
}

async function add(caller: User, id: string, raw: Content) {
  const entry = normalizeContent(raw)
  const doc = record('entries', id)
  const saved = await inTransaction(async (transaction) => {
    const [user, found] = await Promise.all([
      loadUser(caller.id, transaction),
      transaction.get(doc),
    ])
    const existing = found.data() as EntryData | undefined
    if (existing) {
      if (existing.user_id !== user.id) throw new ApiError(409, 'ENTRY_ID_USED')
      return existing
    }
    await refuseClosed(user, entry.account_id, entry.date, entry.type, transaction, true)
    const now = new Date()
    const data: EntryData = {
      ...entry,
      user_id: user.id,
      version: 1,
      deleted: false,
      created_at: now,
      updated_at: now,
    }
    transaction.create(doc, data)
    return data
  })
  await recalculateFinalizedFrom(saved.date)
  return saved
}

/** Edit an entry, or delete it when there is no new content. Keeps the old values. */
async function change(caller: User, id: string, version: number, rawAfter: Content | null) {
  const after = rawAfter ? normalizeContent(rawAfter) : null
  const doc = record('entries', id)
  let earliestDate = ''
  const result = await inTransaction(async (transaction) => {
    const user = await loadUser(caller.id, transaction)
    const old = await ownEntry(user, id, transaction)
    if (old.version !== version) throw new ApiError(409, 'ENTRY_CHANGED')
    earliestDate = after && after.date < old.date ? after.date : old.date

    if (old.account_id !== LEGACY_STANDALONE_ACCOUNT_ID) {
      await refuseClosed(user, old.account_id, old.date, old.type, transaction, false)
    }
    if (
      after &&
      (after.account_id !== old.account_id || after.date !== old.date || after.type !== old.type)
    ) {
      const changedCategory = after.account_id !== old.account_id || after.type !== old.type
      await refuseClosed(user, after.account_id, after.date, after.type, transaction, changedCategory)
    }

    const at = new Date()
    const changes = { ...(after ?? { deleted: true }), version: version + 1, updated_at: at }
    const { account_id, type, amount_paise, date, note, expense_name } = old
    transaction.update(doc, changes)
    transaction.create(doc.collection('history').doc(String(version + 1)), {
      version: version + 1,
      action: after ? 'edited' : 'deleted',
      by_id: user.id,
      by_name: user.name,
      at,
      before: {
        account_id,
        type,
        amount_paise,
        date,
        note,
        ...(expense_name ? { expense_name } : {}),
      },
      after,
    })
    return { ...old, ...changes }
  })
  if (earliestDate) await recalculateFinalizedFrom(earliestDate)
  return result
}

const EntryFilters = z.object({
  account_id: z.string().optional(),
  user_id: z.string().optional(),
  type: entryType.optional(),
  start: day.optional(),
  end: day.optional(),
})
const Page = z.object({
  after: entryId.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
})

function filters(c: Context<Env>): Filters {
  const user = c.get('user')
  const asked = EntryFilters.parse(c.req.query())
  return isAdmin(user) ? asked : { ...asked, user_id: user.id }
}

const pathId = (c: Context<Env>) =>
  z.object({ entry_id: entryId }).parse({ entry_id: c.req.param('id') }).entry_id

export const entries = new Hono<Env>()
  .use(loggedIn)
  .get('/', async (c) => {
    const user = c.get('user')
    const { after, limit } = Page.parse(c.req.query())
    let query = entryQuery(filters(c)).orderBy('date', 'desc').orderBy('created_at', 'desc')
    if (after) {
      const last = await record('entries', after).get()
      if (!last.exists || !(isAdmin(user) || last.get('user_id') === user.id)) throw notFound()
      query = query.startAfter(last)
    }
    const { docs } = await query.limit(limit + 1).get()
    const rows = docs.slice(0, limit).map((doc) => view(doc.id, doc.data() as EntryData))
    return c.json({ entries: rows, next: docs.length > limit ? rows[limit - 1].id : null })
  })
  .get('/totals', async (c) => c.json(await totals(filters(c))))
  .post('/', async (c) => {
    const { id, ...entry } = await body(c, NewEntry)
    refuseFuture(entry.date)
    return c.json(view(id, await add(c.get('user'), id, entry)), 201)
  })
  .patch('/:id', async (c) => {
    const id = pathId(c)
    const { version, ...entry } = await body(c, EntryChanges)
    refuseFuture(entry.date)
    return c.json(view(id, await change(c.get('user'), id, version, entry)))
  })
  .delete('/:id', async (c) => {
    const id = pathId(c)
    const { version } = z.object({ version: z.coerce.number().int() }).parse(c.req.query())
    return c.json(view(id, await change(c.get('user'), id, version, null)))
  })
  .get('/:id/history', async (c) => {
    const id = pathId(c)
    await ownEntry(c.get('user'), id)
    const { docs } = await record('entries', id).collection('history').orderBy('version').get()
    return c.json(docs.map((doc) => ({ ...doc.data(), at: doc.get('at').toDate() })))
  })
