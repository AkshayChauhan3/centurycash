/** Helpers for tests inside the API. Each test file gets its own local project. */

import { randomUUID } from 'node:crypto'

const project = `demo-hisab-unit-${randomUUID().slice(0, 8)}`
Object.assign(process.env, {
  GOOGLE_CLOUD_PROJECT: project,
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
})

const { app } = await import('./app.ts')
const { setAdmin } = await import('./admin.ts')

export const ADMIN = ['owner', 'owner-password'] as const

export async function emptyFirebase(id = project) {
  const answers = await Promise.all([
    fetch(`http://127.0.0.1:8080/emulator/v1/projects/${id}/databases/(default)/documents`, {
      method: 'DELETE',
    }),
    fetch(`http://127.0.0.1:9099/emulator/v1/projects/${id}/accounts`, { method: 'DELETE' }),
  ])
  if (!answers.every((answer) => answer.ok)) throw new Error('Start the local Firebase first')
}

export async function freshFirebase() {
  await emptyFirebase()
  await setAdmin(...ADMIN)
}

export async function signIn(username: string, password: string): Promise<string | undefined> {
  const url = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword'
  const answer = await fetch(`${url}?key=local`, {
    method: 'POST',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: `${username}@hisab.invalid`,
      password,
      returnSecureToken: true,
      targetProjectId: project,
    }),
  })
  return (await answer.json()).idToken
}

export type Person = Awaited<ReturnType<typeof person>>

export async function person(username: string, password: string) {
  const token = await signIn(username, password)
  return async (method: string, path: string, body?: unknown) => {
    const answer = await app.request(`/api${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    return { status: answer.status, data: await answer.json() }
  }
}

export const entry = (account_id: string, more: object = {}) => ({
  id: randomUUID(),
  account_id,
  type: 'out',
  amount_paise: 50000,
  date: '2026-01-10',
  note: '',
  ...more,
})
