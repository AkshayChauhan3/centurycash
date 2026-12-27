import { spawn } from 'node:child_process'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, expect, test } from 'vitest'
import { ADMIN, emptyFirebase, entry, freshFirebase, person, signIn } from '../server/testing.ts'
import { type Copy, readAll, writeAll } from './copy.ts'

const { db } = await import('../server/firebase.ts')
const { setAdmin } = await import('../server/admin.ts')

let admin: Awaited<ReturnType<typeof person>>
let shop: string

beforeEach(async () => {
  await freshFirebase()
  admin = await person(...ADMIN)
  const body = { name: 'Shop Cash', opening_balance_paise: 100000 }
  shop = (await admin('POST', '/accounts', body)).data.id
})

async function lock(through: string) {
  const preview = await admin('GET', `/accounts/${shop}/lock-preview?through=${through}`)
  const { opening_paise: _, ...seen } = preview.data
  expect((await admin('POST', `/accounts/${shop}/lock`, seen)).status).toBe(200)
}

test('a restored copy has the same records, totals, lock and history', async () => {
  const ramesh = { name: 'Ramesh', username: 'ramesh', pin: '123456', accounts: { [shop]: {} } }
  const { id } = (await admin('POST', '/users', ramesh)).data
  const first = entry(shop, { note: 'ચા 🙂' })
  await admin('POST', '/entries', first)
  await admin('PATCH', `/entries/${first.id}`, { ...first, id: undefined, version: 1, amount_paise: 700 })
  await admin('POST', '/entries', entry('standalone', { expense_name: 'Tea' }))
  const { date: _, saved: __, ...page } = (await admin('GET', '/hisab/2026-01-10')).data
  expect((await admin('PUT', '/hisab/2026-01-10', { ...page, branch: 'SIYAPURA' })).status).toBe(200)
  await lock('2026-01-31')
  const look = async () => [
    (await admin('GET', '/entries')).data,
    (await admin('GET', '/accounts')).data,
    (await admin('GET', '/users')).data,
    (await admin('GET', '/dashboard')).data,
    (await admin('GET', '/hisab/2026-01-10')).data,
    (await admin('GET', `/entries/${first.id}/history`)).data,
  ]
  const before = await look()
  expect(before[4]).toMatchObject({ saved: true, branch: 'SIYAPURA' })
  const saved: Copy = JSON.parse(JSON.stringify(await readAll()))

  const text = JSON.stringify(saved)
  expect(text).not.toContain('settings')
  expect(text).not.toContain('salt')
  expect(Object.keys(saved.records).some((path) => path.includes('/locks/'))).toBe(true)
  await expect(writeAll(saved)).rejects.toThrow('not empty')

  await emptyFirebase()
  expect(await writeAll(saved)).toBe(Object.keys(saved.records).length)
  await setAdmin(...ADMIN)
  admin = await person(...ADMIN)
  expect(await look()).toEqual(before)
  expect((await readAll()).records).toMatchObject(
    Object.fromEntries(Object.entries(saved.records).filter(([path]) => path !== 'users/admin')),
  )
  const late = entry(shop, { date: '2026-01-31' })
  expect((await admin('POST', '/entries', late)).data.code).toBe('ENTRY_LOCKED')

  // The PIN is not in the copy. A new one brings the same person back.
  expect(await signIn('ramesh', '123456')).toBeUndefined()
  await admin('POST', `/users/${id}/pin`, { pin: '654321' })
  await new Promise((done) => setTimeout(done, 1100)) // Logins count whole seconds.
  const user = await person('ramesh', '654321')
  expect((await user('GET', '/me')).data.name).toBe('Ramesh')
})

test('a copy made during saves never holds half a save', async () => {
  let saving = true
  const work = async () => {
    while (saving) {
      const row = entry(shop)
      await admin('POST', '/entries', row)
      await admin('PATCH', `/entries/${row.id}`, { ...row, id: undefined, version: 1, amount_paise: 1 })
    }
  }
  const workers = [work(), work(), work()]
  let changed = 0
  for (let round = 0; round < 15; round++) {
    const { records } = await readAll()
    for (const [path, data] of Object.entries(records)) {
      if (!/^entries\/[^/]+$/.test(path)) continue
      const { version } = data as { version: number }
      expect(`${path}/history/2` in records, path).toBe(version === 2)
      changed += Number(version === 2)
    }
  }
  saving = false
  await Promise.all(workers)
  expect(changed).toBeGreaterThan(0)
})

test('5,000 entries are copied and come back', async () => {
  const writer = db().bulkWriter()
  for (let number = 0; number < 5000; number++) {
    const { id, ...data } = entry(shop, { type: 'in', amount_paise: 101 })
    const more = { user_id: 'admin', version: 1, deleted: false }
    void writer.create(db().doc(`entries/${id}`), { ...data, ...more, created_at: new Date() })
  }
  await writer.close()
  const copy = await readAll()
  expect(Object.keys(copy.records)).toHaveLength(5002) // With the admin and the account.
  await emptyFirebase()
  expect(await writeAll(copy)).toBe(5002)
  await setAdmin(...ADMIN)
  admin = await person(...ADMIN)
  const totals = (await admin('GET', '/entries/totals')).data
  expect(totals).toEqual({ in_paise: 505000, out_paise: 0, count: 5000 })
})

function command(name: string, args: string[], typed = '', env: NodeJS.ProcessEnv = {}) {
  return new Promise<{ code: number | null; text: string }>((done) => {
    const child = spawn('node', [join(import.meta.dirname, `${name}.ts`), ...args], {
      env: { ...process.env, ...env },
    })
    let text = ''
    child.stdout.on('data', (part) => (text += part))
    child.stderr.on('data', (part) => (text += part))
    child.on('close', (code) => done({ code, text }))
    child.stdin.end(typed)
  })
}

test('a live command stops when the project name is not confirmed', async () => {
  const live = ['--live', 'demo-not-real']
  const answers = await Promise.all([
    command('set-admin', live, 'centurycash\n'),
    command('backup', live, '\n'),
    command('restore', ['x.json', ...live]),
    command('check-indexes', live, 'yes\n'),
  ])
  for (const { code, text } of answers) {
    expect(code).toBe(1)
    expect(text).toContain('LIVE project "demo-not-real"')
    expect(text).toContain('The name does not match. Nothing was changed.')
  }
  const plain = await command('set-admin', [], '', { FIRESTORE_EMULATOR_HOST: undefined })
  expect(plain).toMatchObject({ code: 1, text: expect.stringContaining('Add: --live PROJECT') })
})

test('restore refuses other files and a database with data', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'hisab-'))
  const [other, copy] = [join(folder, 'other.json'), join(folder, 'copy.json')]
  await writeFile(other, '{"hello": 1}')
  await writeFile(copy, JSON.stringify(await readAll()))
  const answers = await Promise.all([command('restore', [other]), command('restore', [copy])])
  expect(answers.map(({ code }) => code)).toEqual([1, 1])
  expect(answers[0].text).toContain('not a backup file')
  expect(answers[1].text).toContain('not empty')
})
