/** Copies every record out of Firestore, and back into an empty one. */

import { Timestamp } from 'firebase-admin/firestore'
import { ADMIN_ID, loginEmail } from '../server/auth.ts'
import { db, logins, projectId } from '../server/firebase.ts'

export type Copy = {
  app: 'centurycash'
  project: string
  at: string
  records: Record<string, unknown>
}

// "settings" holds only the admin password check, which has no place in a file.
const LEFT_OUT = 'settings'
const COLLECTIONS = [
  'users',
  'accounts',
  'entries',
  'hisab_sheets',
  'daily_balances',
  'general_expense_sheets',
  'receivable_pending_sheets',
]
/** These sit under accounts and entries. */
const INNER = ['locks', 'history']

const TIME = '$time'

function encode(value: unknown): unknown {
  if (value instanceof Timestamp) return { [TIME]: [value.seconds, value.nanoseconds] }
  if (Array.isArray(value)) return value.map(encode)
  if (value === null || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, encode(inner)]))
}

function decode(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(decode)
  if (value === null || typeof value !== 'object') return value
  if (TIME in value) return new Timestamp(...(value[TIME] as [number, number]))
  return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, decode(inner)]))
}

export async function readAll(): Promise<Copy> {
  // A new collection must be added here before a backup can be trusted.
  const found = (await db().listCollections()).map((collection) => collection.id)
  const unknown = found.filter((id) => id !== LEFT_OUT && !COLLECTIONS.includes(id))
  if (unknown.length) throw new Error(`This command does not know: ${unknown.join(', ')}`)

  // One read-only transaction sees everything as of the same moment.
  const records = await db().runTransaction(
    async (transaction) => {
      const parts = await Promise.all([
        ...COLLECTIONS.map((id) => transaction.get(db().collection(id))),
        ...INNER.map((id) => transaction.get(db().collectionGroup(id))),
      ])
      return parts.flatMap(({ docs }) => docs).map((doc) => [doc.ref.path, encode(doc.data())])
    },
    { readOnly: true },
  )
  return {
    app: 'centurycash',
    project: projectId(),
    at: new Date().toISOString(),
    records: Object.fromEntries(records),
  }
}

export async function writeAll(copy: Copy): Promise<number> {
  if (copy?.app !== 'centurycash' || !copy.records) throw new Error('This is not a backup file.')
  const existing = await db().listCollections()
  if (existing.length) {
    throw new Error('This database is not empty. Restore works only into an empty one.')
  }

  const records = Object.entries(copy.records)
  const writer = db().bulkWriter()
  const failures: Error[] = []
  for (const [path, data] of records) {
    writer.create(db().doc(path), decode(data) as object).catch((error) => failures.push(error))
  }
  await writer.close()
  if (failures.length) {
    throw new Error(
      `${failures.length} of ${records.length} records failed, so this copy is incomplete. ` +
        `First reason: ${failures[0].message}`,
    )
  }

  // PINs are not in a backup. A login without one works only after the admin sets a new PIN.
  for (const [path, data] of records) {
    const [collection, uid] = path.split('/')
    if (collection !== 'users' || uid === ADMIN_ID) continue
    const known = await logins().getUsers([{ uid }])
    if (known.users.length) continue
    await logins().createUser({ uid, email: loginEmail((data as { username: string }).username) })
  }
  return records.length
}
