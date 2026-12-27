/** The one place that connects to Firebase. */

import { setTimeout as sleep } from 'node:timers/promises'
import { type App, applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app'
import { type Auth, getAuth } from 'firebase-admin/auth'
import {
  type DocumentReference,
  type Firestore,
  getFirestore,
  type Transaction,
} from 'firebase-admin/firestore'
import { ABORTED, notFound } from './errors.ts'
import { ID } from './fields.ts'

export const isLocal = () => 'FIRESTORE_EMULATOR_HOST' in process.env

export function projectId(): string {
  // No default project: a missing setting must fail, not reach the wrong data.
  const id = process.env.GOOGLE_CLOUD_PROJECT
  if (!id) throw new Error('GOOGLE_CLOUD_PROJECT is not set')
  return id
}

let ownLogin = false

/** For commands on your own computer: use your Google login instead of a key. */
export function allowOwnGoogleLogin() {
  ownLogin = true
}

function credential() {
  if (ownLogin) return applicationDefault()
  const key = process.env.GOOGLE_KEY
  if (!key) throw new Error('GOOGLE_KEY is not set')
  let parsed: object
  try {
    parsed = JSON.parse(key)
  } catch {
    // The original message would put a part of the key in the log.
    throw new Error('GOOGLE_KEY is not valid JSON')
  }
  return cert(parsed)
}

function getApp(): App {
  const [app] = getApps()
  if (app) return app
  // The local Firebase needs no login.
  return initializeApp({ projectId: projectId(), ...(!isLocal() && { credential: credential() }) })
}

export const logins = (): Auth => getAuth(getApp())
export const db = (): Firestore => getFirestore(getApp())

/** A record by its id. An id that cannot exist is "not found", never another path. */
export function record(
  collection: 'accounts' | 'entries' | 'hisab_sheets' | 'users',
  id: string,
): DocumentReference {
  if (!ID.test(id)) throw notFound()
  return db().collection(collection).doc(id)
}

const ATTEMPTS = 10

/** Run work as all-or-nothing. It may run again if someone else saved first.
 *
 * The library's own retries also repeat on the daily limit, for minutes. So we retry
 * here, and only when another save was in the way. */
export async function inTransaction<T>(work: (transaction: Transaction) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await db().runTransaction(work, { maxAttempts: 1 })
    } catch (error) {
      if ((error as { code?: unknown }).code !== ABORTED || attempt === ATTEMPTS) throw error
      await sleep(Math.random() * Math.min(50 * 2 ** attempt, 1000))
    }
  }
}
