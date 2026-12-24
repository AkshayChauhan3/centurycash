/** Who is calling. */

import { Hono, type MiddlewareHandler } from 'hono'
import type { Transaction } from 'firebase-admin/firestore'
import { z } from 'zod'
import { ApiError } from './errors.ts'
import { body, language, present } from './fields.ts'
import { isLocal, logins, projectId, record } from './firebase.ts'

export const ADMIN_ID = 'admin'

// Firebase wants an email. ".invalid" can never be a real address, so
// nobody can receive a password reset for it.
export const loginEmail = (username: string) => `${username}@hisab.invalid`

export type User = {
  id: string
  name: string
  username: string
  role: 'admin' | 'user'
  active: boolean
  screen_lang: string
  voice_lang: string
  sessions_valid_from: number
  accounts: Record<string, { can_see_balance: boolean }>
}

/** With the person comes the moment they last entered their password, in seconds. */
export type Env = { Variables: { user: User; loggedInAt: number } }

export const isAdmin = (user: User) => user.role === 'admin'
export const canUse = (user: User, accountId: string) =>
  isAdmin(user) || Object.hasOwn(user.accounts, accountId)
export const canSeeBalance = (user: User, accountId: string) =>
  isAdmin(user) || (canUse(user, accountId) && user.accounts[accountId].can_see_balance)

const loginRequired = () => new ApiError(401, 'LOGIN_REQUIRED')

export async function loadUser(id: string, transaction?: Transaction): Promise<User> {
  const doc = record('users', id)
  const data = (await (transaction ? transaction.get(doc) : doc.get())).data()
  if (!data?.active) throw loginRequired()
  return { ...data, id } as User
}

async function readToken(token: string) {
  const auth = logins()
  try {
    return await auth.verifyIdToken(token)
  } catch (error) {
    const { code, message } = error as { code?: string; message: string }
    // Google's public keys could not be fetched: not the caller's fault.
    if (code === 'auth/internal-error' || /fetching public keys/i.test(message)) {
      throw new ApiError(503, 'BUSY')
    }
    throw loginRequired()
  }
}

export const loggedIn: MiddlewareHandler<Env> = async (c, next) => {
  const token = (c.req.header('Authorization') ?? '').replace(/^Bearer /, '')
  if (!token) throw loginRequired()
  const claims = await readToken(token)
  const user = await loadUser(claims.uid)
  // A new PIN ends every older login at once.
  if (claims.auth_time < user.sessions_valid_from) throw loginRequired()
  c.set('user', user)
  c.set('loggedInAt', claims.auth_time)
  await next()
}

export const adminOnly: MiddlewareHandler<Env> = async (c, next) => {
  if (!isAdmin(c.get('user'))) throw new ApiError(403, 'ADMIN_ONLY')
  await next()
}

const meView = ({ id, name, role, screen_lang, voice_lang }: User) => ({
  id,
  name,
  role,
  screen_lang,
  voice_lang,
})

const Settings = z.strictObject({
  screen_lang: language.nullish(),
  voice_lang: language.nullish(),
})

export const auth = new Hono<Env>()
  // What the browser needs to log in. The web API key is public by design.
  .get('/config', (c) =>
    c.json({
      projectId: projectId(),
      apiKey: process.env.FIREBASE_WEB_API_KEY ?? 'local',
      local: isLocal(),
    }),
  )
  .get('/me', loggedIn, (c) => c.json(meView(c.get('user'))))
  .patch('/me', loggedIn, async (c) => {
    const changes = present(await body(c, Settings))
    const { id } = c.get('user')
    if (Object.keys(changes).length) await record('users', id).update(changes)
    return c.json(meView(await loadUser(id)))
  })
