/** Saves every record in one dated file in "backups". It holds all cash records: keep it private. */

import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { readAll } from './copy.ts'
import { chooseTarget, run } from './target.ts'

await run(async () => {
  await chooseTarget('Back up all records')
  const copy = await readAll()
  const folder = resolve(import.meta.dirname, '../../backups')
  const file = resolve(folder, `${copy.project}-${copy.at.replace(/[:.]/g, '-')}.json`)
  await mkdir(folder, { recursive: true, mode: 0o700 })
  await writeFile(file, JSON.stringify(copy), { flag: 'wx', mode: 0o600 })
  console.log(`${Object.keys(copy.records).length} records saved in ${file}`)
})
