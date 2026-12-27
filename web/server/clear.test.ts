import { WriteBatch } from 'firebase-admin/firestore'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ADMIN, entry, freshFirebase, type Person, person, signIn } from './testing.ts'

const { db, logins } = await import('./firebase.ts')

let admin: Person
let shop: string
const ramesh = { name: 'Ramesh', username: 'ramesh', pin: '123456' }
const DELETE = { confirm: 'DELETE' }

beforeEach(async () => {
  await freshFirebase()
  admin = await person(...ADMIN)
  shop = (await admin('POST', '/accounts', { name: 'Shop Cash', category: 'out' })).data.id
  await admin('POST', '/users', { ...ramesh, accounts: { [shop]: {} } })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

/** Every record that exists, wherever it sits. */
async function everything() {
  const groups = ['users', 'accounts', 'entries', 'history', 'locks', 'hisab_sheets', 'settings']
  const found = await Promise.all(groups.map((id) => db().collectionGroup(id).get()))
  return found.flatMap(({ docs }) => docs.map((doc) => doc.ref.path)).sort()
}
const ONLY_ADMIN = ['settings/admin_login', 'users/admin']

async function clearAll() {
  for (let round = 1; ; round++) {
    const { status, data } = await admin('POST', '/data/clear', DELETE)
    expect(status, JSON.stringify(data)).toBe(200)
    if (data.done) return round
  }
}

test('everything goes, locked hisab and history too, and only the admin stays', async () => {
  const user = await person('ramesh', '123456')
  const { id, ...content } = entry(shop)
  await user('POST', '/entries', { id, ...content })
  await user('PATCH', `/entries/${id}`, { ...content, version: 1, amount_paise: 700 })
  const seen = { count: 1, in_paise: 0, out_paise: 700, closing_paise: -700 }
  const lock = { ...seen, through: '2026-01-31' }
  expect((await admin('POST', `/accounts/${shop}/lock`, lock)).status).toBe(200)
  expect((await admin('GET', '/data')).data).toEqual({ entries: 1, accounts: 1, users: 1 })
  const { date: _, saved: __, ...page } = (await admin('GET', '/hisab/2026-01-10')).data
  expect((await admin('PUT', '/hisab/2026-01-10', page)).status).toBe(200)
  expect((await everything()).length).toBe(8)

  await clearAll()
  expect(await everything()).toEqual(ONLY_ADMIN)
  expect((await logins().listUsers()).users.map(({ uid }) => uid)).toEqual(['admin'])
  expect((await user('GET', '/me')).data.code).toBe('LOGIN_REQUIRED')
  expect(await signIn('ramesh', '123456')).toBeUndefined()

  // The admin is still logged in and can start again with the same names.
  expect((await admin('POST', '/accounts', { name: 'Shop Cash', category: 'out' })).status).toBe(201)
  expect((await admin('POST', '/users', ramesh)).status).toBe(201)
})

test('nobody but the admin can clear or count', async () => {
  const before = await everything()
  const user = await person('ramesh', '123456')
  const stranger = await person('nobody', 'nothing')
  expect((await user('POST', '/data/clear', DELETE)).data.code).toBe('ADMIN_ONLY')
  expect((await user('GET', '/data')).data.code).toBe('ADMIN_ONLY')
  expect((await stranger('POST', '/data/clear', DELETE)).data.code).toBe('LOGIN_REQUIRED')
  expect(await everything()).toEqual(before)
})

test('a missing word or an old login deletes nothing', async () => {
  const before = await everything()
  for (const wrong of [undefined, {}, { confirm: 'delete' }, { confirm: true }]) {
    expect((await admin('POST', '/data/clear', wrong)).data.code).toBe('INVALID_INPUT')
  }
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 6 * 60_000 })
  expect(await admin('POST', '/data/clear', DELETE)).toEqual({
    status: 403,
    data: { code: 'PASSWORD_AGAIN' },
  })
  vi.useRealTimers()
  expect(await everything()).toEqual(before)
})

test('clearing twice, also at the same moment, and clearing an empty app', async () => {
  await Promise.all([clearAll(), clearAll()])
  expect(await clearAll()).toBe(1)
  expect(await everything()).toEqual(ONLY_ADMIN)
})

test('entries saved during a clear never stay behind', async () => {
  const user = await person('ramesh', '123456')
  let saved = 0
  const work = async () => {
    for (;;) {
      const { status } = await user('POST', '/entries', entry(shop))
      if (status === 401 || status === 403) return
      if (status === 201) saved++
    }
  }
  const workers = [work(), work(), work(), work()]
  await vi.waitUntil(() => saved > 10, { timeout: 20_000 })
  await clearAll()
  await Promise.all(workers)
  expect(await everything()).toEqual(ONLY_ADMIN)
})

test('a clear that stops halfway is explained and can be finished', async () => {
  await admin('POST', '/entries', entry(shop))
  const commit = WriteBatch.prototype.commit
  let calls = 0
  vi.spyOn(WriteBatch.prototype, 'commit').mockImplementation(function (this: WriteBatch) {
    if (++calls < 3) return commit.call(this)
    return Promise.reject(Object.assign(new Error('Quota exceeded.'), { code: 8 }))
  })
  const stopped = await admin('POST', '/data/clear', DELETE)
  expect(stopped).toEqual({ status: 503, data: { code: 'DAILY_LIMIT' } })
  vi.restoreAllMocks()
  expect((await everything()).some((path) => path.startsWith('entries/'))).toBe(true)
  await clearAll()
  expect(await everything()).toEqual(ONLY_ADMIN)
})

test('5,000 entries are cleared in rounds', async () => {
  const writer = db().bulkWriter()
  for (let number = 0; number < 5000; number++) {
    void writer.create(db().doc(`entries/many-${number}`), { deleted: false })
  }
  await writer.close()
  expect(await clearAll()).toBeGreaterThan(4)
  expect(await everything()).toEqual(ONLY_ADMIN)
})
