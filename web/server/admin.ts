/** The admin login, which comes from ADMIN_USERNAME and ADMIN_PASSWORD on your computer. */

import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { ADMIN_ID, loginEmail } from './auth.ts'
import { username as Username } from './fields.ts'
import { db, logins, record } from './firebase.ts'

const MIN_PASSWORD = 8

const hash = (username: string, password: string, salt: string) =>
  scryptSync(`${username}\n${password}`, salt, 64, { N: 2 ** 14, r: 8, p: 1 })

/** Make the admin login match. Returns false when it already did. */
export async function setAdmin(name = '', password = ''): Promise<boolean> {
  const checked = Username.safeParse(name)
  if (!checked.success) throw new Error('ADMIN_USERNAME needs 3 to 30 letters or numbers')
  if (password.length < MIN_PASSWORD) {
    throw new Error(`ADMIN_PASSWORD needs at least ${MIN_PASSWORD} characters`)
  }
  const username = checked.data

  const setting = db().doc('settings/admin_login')
  const saved = (await setting.get()).data()
  if (
    saved &&
    timingSafeEqual(Buffer.from(saved.hash, 'hex'), hash(username, password, saved.salt))
  ) {
    return false // Unchanged. Setting it again would log the admin out.
  }

  const login = { email: loginEmail(username), password }
  try {
    await logins().updateUser(ADMIN_ID, login)
  } catch (error) {
    if ((error as { code?: string }).code !== 'auth/user-not-found') throw error
    await logins().createUser({ uid: ADMIN_ID, ...login })
  }

  await record('users', ADMIN_ID).set(
    {
      name: 'Admin',
      username,
      role: 'admin',
      active: true,
      accounts: {},
      sessions_valid_from: Math.floor(Date.now() / 1000),
      ...(!saved && { screen_lang: 'en', voice_lang: 'en' }),
    },
    { merge: true },
  )
  const salt = randomBytes(16).toString('hex')
  await setting.set({ salt, hash: hash(username, password, salt).toString('hex') })
  return true
}
