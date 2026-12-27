/** Deletes everything except the admin. There is no way back but a backup. */

import { Hono } from 'hono'
import type { Query } from 'firebase-admin/firestore'
import { z } from 'zod'
import { ADMIN_ID, adminOnly, type Env, loggedIn } from './auth.ts'
import { ApiError } from './errors.ts'
import { body } from './fields.ts'
import { db, logins } from './firebase.ts'

/** The password must have been entered this recently. */
const FRESH_SECONDS = 5 * 60
/** Records of one kind in one request, so that no request runs too long. */
const ROUND = 1000
const BATCH = 250

const Confirmed = z.strictObject({ confirm: z.literal('DELETE') })

/** Deletes up to one round. Returns true when nothing of this kind can be left. */
async function remove(query: Query, keep?: string): Promise<boolean> {
  const { docs } = await query.limit(ROUND).select().get()
  const gone = docs.filter((doc) => doc.id !== keep)
  const commits = []
  for (let start = 0; start < gone.length; start += BATCH) {
    const batch = db().batch()
    for (const doc of gone.slice(start, start + BATCH)) batch.delete(doc.ref)
    commits.push(batch.commit())
  }
  await Promise.all(commits)
  return docs.length < ROUND
}

async function removeLogins(): Promise<boolean> {
  const { users } = await logins().listUsers(ROUND)
  const uids = users.map((user) => user.uid).filter((uid) => uid !== ADMIN_ID)
  if (uids.length) {
    const { errors } = await logins().deleteUsers(uids)
    if (errors.length) throw errors[0].error
  }
  return users.length < ROUND
}

async function count(query: Query): Promise<number> {
  return (await query.count().get()).data().count
}

export const clear = new Hono<Env>()
  .use(loggedIn, adminOnly)
  .get('/', async (c) => {
    const [entries, accounts, users] = await Promise.all([
      count(db().collection('entries').where('deleted', '==', false)),
      count(db().collection('accounts')),
      count(db().collection('users').where('role', '==', 'user')),
    ])
    return c.json({ entries, accounts, users })
  })
  /** One round. The caller repeats it until the answer is done. */
  .post('/clear', async (c) => {
    await body(c, Confirmed)
    if (Date.now() / 1000 - c.get('loggedInAt') > FRESH_SECONDS) {
      throw new ApiError(403, 'PASSWORD_AGAIN')
    }
    // Every save checks its user and its account. With both gone first, nobody can
    // add an entry behind our back while the rest is deleted.
    const first = [
      await remove(db().collection('users'), ADMIN_ID),
      await remove(db().collection('accounts')),
    ]
    const rest = await Promise.all([
      removeLogins(),
      remove(db().collection('entries')),
      remove(db().collection('daily_balances')),
      remove(db().collection('general_expense_sheets')),
      remove(db().collection('receivable_pending_sheets')),
      remove(db().collection('hisab_sheets')),
      remove(db().collectionGroup('history')),
      remove(db().collectionGroup('locks')),
    ])
    return c.json({ done: [...first, ...rest].every(Boolean) })
  })
