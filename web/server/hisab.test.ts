import { beforeEach, expect, test } from 'vitest'
import { ADMIN, entry, freshFirebase, type Person, person } from './testing.ts'

let admin: Person
let user: Person
let shop: string

beforeEach(async () => {
  await freshFirebase()
  admin = await person(...ADMIN)
  const body = { name: 'Shop Cash', opening_balance_paise: 100000 }
  shop = (await admin('POST', '/accounts', body)).data.id
  const ramesh = { name: 'Ramesh', username: 'ramesh', pin: '123456', accounts: { [shop]: {} } }
  await admin('POST', '/users', ramesh)
  user = await person('ramesh', '123456')
})

const sheet = {
  branch: 'RAOPURA',
  receipts: [{ label: 'Opening Balance', amount_paise: 50000 }],
  payables: [],
  staff_absent: [{ name: 'Mehul', remark: 'Leave' }],
  online_in: [],
  expenses: [{ label: 'Petrol', amount_paise: 20000 }],
  settlement: [{ label: 'Balance Forward', amount_paise: 30000 }],
}

test('a Daily Hisab sheet starts from the template and keeps what was saved, day by day', async () => {
  const fresh = (await admin('GET', '/hisab/2026-01-10')).data
  expect(fresh).toMatchObject({ date: '2026-01-10', saved: false, branch: 'RAOPURA' })
  expect((await admin('PUT', '/hisab/2026-01-10', sheet)).status).toBe(200)
  const saved = (await admin('GET', '/hisab/2026-01-10')).data
  expect(saved).toMatchObject({ date: '2026-01-10', saved: true, ...sheet })
  expect((await admin('GET', '/hisab/2026-01-11')).data.saved).toBe(false)
})

test('only the admin can use Daily Hisab, and wrong sheets are refused', async () => {
  expect((await user('GET', '/hisab/2026-01-10')).data.code).toBe('ADMIN_ONLY')
  expect((await user('PUT', '/hisab/2026-01-10', sheet)).data.code).toBe('ADMIN_ONLY')
  const wrong = { ...sheet, expenses: [{ label: 'Petrol', amount_paise: -1 }] }
  expect((await admin('PUT', '/hisab/2026-01-10', wrong)).data.code).toBe('INVALID_INPUT')
  expect((await admin('GET', '/hisab/not-a-day')).data.code).toBe('INVALID_INPUT')
  expect((await admin('GET', '/hisab/2026-01-10')).data.saved).toBe(false)
})

test('a standalone expense needs a name and leaves account balances alone', async () => {
  const nameless = await user('POST', '/entries', entry('standalone'))
  expect(nameless.data).toEqual({ code: 'INVALID_INPUT', field: 'expense_name' })
  const tea = entry('standalone', { expense_name: 'Tea' })
  expect((await user('POST', '/entries', tea)).data).toMatchObject({ expense_name: 'Tea' })
  const { data } = await admin('GET', '/dashboard?start=2026-01-01&end=2026-01-31')
  expect(data.standalone).toEqual({ in_paise: 0, out_paise: 50000, count: 1 })
  expect(data.balance_paise).toBe(100000)
})

test('a user sees and changes only their own standalone expenses', async () => {
  const rent = entry('standalone', { expense_name: 'Rent' })
  await admin('POST', '/entries', rent)
  expect((await user('GET', '/entries')).data.entries).toEqual([])
  const { id, ...content } = rent
  const change = await user('PATCH', `/entries/${id}`, { ...content, version: 1, amount_paise: 1 })
  expect(change.status).toBe(404)
  expect((await admin('GET', '/entries')).data.entries[0].amount_paise).toBe(50000)
})
