import { beforeEach, expect, test, vi } from 'vitest'

beforeEach(() => {
  vi.resetModules()
  vi.unstubAllEnvs()
  vi.stubEnv('FIRESTORE_EMULATOR_HOST', undefined)
  vi.stubEnv('FIREBASE_AUTH_EMULATOR_HOST', undefined)
  vi.stubEnv('GOOGLE_CLOUD_PROJECT', 'demo-hisab-key')
})

test.each([
  ['missing', undefined, /GOOGLE_KEY is not set/],
  ['cut off', '{"private_key": "SECRET-PART', /GOOGLE_KEY is not valid JSON/],
  [
    'damaged',
    '{"project_id":"p","client_email":"a@b.c","private_key":"SECRET-PART"}',
    /private key/i,
  ],
])('a key that is %s gives a clear log line without the key', async (_, key, reason) => {
  vi.stubEnv('GOOGLE_KEY', key)
  const log = vi.spyOn(console, 'error').mockReturnValue()
  const { app } = await import('./app.ts')
  const answer = await app.request('/api/me', { headers: { Authorization: 'Bearer x' } })
  expect(answer.status).toBe(500)
  expect(await answer.json()).toEqual({ code: 'UNKNOWN' })
  const logged = log.mock.calls.flat().map((part) => (part as Error).stack).join('\n')
  expect(logged).toMatch(reason)
  expect(logged).not.toContain('SECRET-PART')
})
