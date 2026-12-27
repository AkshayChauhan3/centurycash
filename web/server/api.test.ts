import { DocumentReference, Transaction } from 'firebase-admin/firestore'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ADMIN, entry, freshFirebase, person, signIn } from './testing.ts'

let admin: Awaited<ReturnType<typeof person>>
let shop: string

beforeEach(async () => {
  await freshFirebase()
  admin = await person(...ADMIN)
  shop = (await admin('POST', '/accounts', { name: 'Shop Cash', category: 'out' })).data.id
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const ramesh = { name: 'Ramesh', username: 'ramesh', pin: '123456' }

test('dates follow India time', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime('2026-01-31T23:59:00+05:30')
  expect((await admin('POST', '/entries', entry(shop, { date: '2026-01-31' }))).status).toBe(201)
  const tomorrow = entry(shop, { date: '2026-02-01' })
  expect((await admin('POST', '/entries', tomorrow)).data.code).toBe('FUTURE_DATE')
  vi.setSystemTime('2026-02-01T00:01:00+05:30')
  expect((await admin('POST', '/entries', tomorrow)).status).toBe(201)
  const wrong = await admin('POST', '/entries', entry(shop, { date: '2026-02-30' }))
  expect(wrong.data).toEqual({ code: 'INVALID_INPUT', field: 'date' })
})

test('a failed creation leaves no half-made user', async () => {
  vi.spyOn(console, 'error').mockReturnValue()
  vi.spyOn(DocumentReference.prototype, 'create').mockRejectedValueOnce(new Error('broken'))
  expect((await admin('POST', '/users', ramesh)).data).toEqual({ code: 'UNKNOWN' })
  expect((await admin('POST', '/users', ramesh)).status).toBe(201)
})

test('a new PIN ends old logins', async () => {
  const { id } = (await admin('POST', '/users', ramesh)).data
  const user = await person('ramesh', '123456')
  expect((await user('GET', '/me')).status).toBe(200)
  // Logins count whole seconds, so pretend the reset came a moment later.
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 5000 })
  await admin('POST', `/users/${id}/pin`, { pin: '999999' })
  vi.useRealTimers()
  expect((await user('GET', '/me')).data.code).toBe('LOGIN_REQUIRED')
  expect(await signIn('ramesh', '123456')).toBeUndefined()
  expect(await signIn('ramesh', '999999')).toBeTruthy()
})

test('the daily limit is explained at once, for reading and for saving', async () => {
  const full = Object.assign(new Error('Quota exceeded.'), { code: 8 })
  const answer = { status: 503, data: { code: 'DAILY_LIMIT' } }
  const get = vi.spyOn(Transaction.prototype, 'get').mockRejectedValue(full)
  expect(await admin('POST', '/entries', entry(shop))).toEqual(answer)
  expect(get.mock.calls.length).toBeLessThanOrEqual(2) // One try, no long repeating.
  vi.spyOn(DocumentReference.prototype, 'get').mockRejectedValue(full)
  expect(await admin('GET', '/me')).toEqual(answer)
})

test('changes are listed with a time that a browser can read', async () => {
  const { id, account_id, type, amount_paise, date } = entry(shop)
  const content = { account_id, type, amount_paise, date, note: 'tea' }
  await admin('POST', '/entries', { id, ...content })
  await admin('PATCH', `/entries/${id}`, { ...content, version: 1, amount_paise: 100 })
  const [change] = (await admin('GET', `/entries/${id}/history`)).data
  expect(change).toMatchObject({ version: 2, action: 'edited', before: content })
  expect(Math.abs(Date.now() - new Date(change.at).getTime())).toBeLessThan(60_000)
})

test('odd ids and bodies are refused, never a crash or another record', async () => {
  for (const id of ['constructor', '__proto__', 'a%2Flocks%2Fb', '..%2Fusers']) {
    expect((await admin('PATCH', `/accounts/${id}`, { active: true })).status, id).toBe(404)
  }
  await admin('POST', '/users', ramesh)
  const user = await person('ramesh', '123456')
  const sneaky = await user('POST', '/entries', entry('constructor'))
  expect(sneaky.data.code).toBe('ACCOUNT_NOT_ASSIGNED')
  expect((await admin('POST', '/accounts')).data).toEqual({ code: 'INVALID_INPUT', field: 'body' })
  const extra = await admin('POST', '/accounts', { name: 'A', role: 'admin' })
  expect(extra.data).toEqual({ code: 'INVALID_INPUT', field: 'role' })
  expect((await admin('GET', '/nothing')).data).toEqual({ code: 'NOT_FOUND' })
})

test('length counts letters, so 500 emoji fit in a note', async () => {
  const note = '🙂'.repeat(500)
  expect((await admin('POST', '/entries', entry(shop, { note }))).data.note).toBe(note)
  const long = await admin('POST', '/entries', entry(shop, { note: `${note}x` }))
  expect(long.data.field).toBe('note')
})

test('debit and credit accounts reject opposite entry types', async () => {
  const sales = (await admin('POST', '/accounts', { name: 'Cash Sales', category: 'in' })).data.id
  expect((await admin('POST', '/entries', entry(shop, { type: 'in' }))).data.code).toBe(
    'ACCOUNT_TYPE_MISMATCH',
  )
  expect((await admin('POST', '/entries', entry(sales, { type: 'out' }))).data.code).toBe(
    'ACCOUNT_TYPE_MISMATCH',
  )
  expect((await admin('POST', '/entries', entry(shop, { type: 'out' }))).status).toBe(201)
  expect((await admin('POST', '/entries', entry(sales, { type: 'in' }))).status).toBe(201)
})
