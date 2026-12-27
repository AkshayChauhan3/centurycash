/** Staff logins, their accounts, and who may see which balance. */

import { Hono } from 'hono'
import { z } from 'zod'
import { byName } from './accounts.ts'
import { ADMIN_ID, adminOnly, type Env, loggedIn, loginEmail } from './auth.ts'
import { ApiError, invalid, notFound } from './errors.ts'
import { body, language, name, pin, present, recordId, username } from './fields.ts'
import { db, inTransaction, logins, record } from './firebase.ts'

const Access = z.strictObject({ can_see_balance: z.boolean().default(false) })
const AccessList = z.record(recordId, Access)

const NewUser = z.strictObject({
  name,
  username,
  pin,
  accounts: AccessList.default({}),
  language: language.default('en'),
})
const UserChanges = z.strictObject({
  name: name.nullish(),
  active: z.boolean().nullish(),
  accounts: AccessList.nullish(),
})
const NewPin = z.strictObject({ pin })

function staff(id: string) {
  // The admin login comes from its own command and cannot be changed here.
  if (id === ADMIN_ID) throw notFound()
  return record('users', id)
}

async function refuseUnknownAccounts(accounts: object | null | undefined) {
  const wanted = Object.keys(accounts ?? {})
  if (!wanted.length) return
  const { docs } = await db().collection('accounts').get()
  const known = new Set(docs.map((doc) => doc.id))
  if (!wanted.every((id) => known.has(id))) throw invalid('accounts')
}

async function createLogin(username: string, password: string): Promise<string> {
  try {
    return (await logins().createUser({ email: loginEmail(username), password })).uid
  } catch (error) {
    if ((error as { code?: string }).code !== 'auth/email-already-exists') throw error
    throw new ApiError(409, 'USERNAME_TAKEN')
  }
}

export const users = new Hono<Env>()
  .use(loggedIn, adminOnly)
  .get('/', async (c) => {
    const { docs } = await db().collection('users').get()
    const rows = docs.map((doc) => {
      const { name, username, role, active, accounts } = doc.data()
      return { id: doc.id, name, username, role, active, accounts }
    })
    return c.json(rows.sort(byName))
  })
  .post('/', async (c) => {
    const { pin, language, ...user } = await body(c, NewUser)
    await refuseUnknownAccounts(user.accounts)
    const id = await createLogin(user.username, pin)
    try {
      await staff(id).create({
        ...user,
        role: 'user',
        active: true,
        screen_lang: language,
        voice_lang: language,
        sessions_valid_from: 0,
      })
    } catch (error) {
      // Without its record the login is useless and would block the username.
      await logins().deleteUser(id)
      throw error
    }
    return c.json({ id }, 201)
  })
  .patch('/:id', async (c) => {
    const changes = present(await body(c, UserChanges))
    await refuseUnknownAccounts(changes.accounts)
    const doc = staff(c.req.param('id'))
    await inTransaction(async (transaction) => {
      if (!(await transaction.get(doc)).exists) throw notFound()
      if (Object.keys(changes).length) transaction.update(doc, changes)
    })
    return c.json({ id: doc.id })
  })
  .post('/:id/pin', async (c) => {
    const { pin } = await body(c, NewPin)
    const doc = staff(c.req.param('id'))
    if (!(await doc.get()).exists) throw notFound()
    await logins().updateUser(doc.id, { password: pin })
    await doc.update({ sessions_valid_from: Math.floor(Date.now() / 1000) })
    return c.json({ id: doc.id })
  })
  .delete('/:id', async (c) => {
    const doc = staff(c.req.param('id'))
    if (!(await doc.get()).exists) throw notFound()
    await doc.delete()
    await logins().deleteUser(doc.id).catch(() => {})
    return c.json({ id: doc.id, deleted: true })
  })
