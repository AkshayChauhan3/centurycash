/** Puts a backup file into an empty database. */

import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { writeAll } from './copy.ts'
import { chooseTarget, run } from './target.ts'

await run(async () => {
  const [file] = await chooseTarget('Restore a backup')
  if (!file) throw new Error('Name the backup file.')
  // npm runs commands in "web", but a path is meant from where you are.
  const path = resolve(process.env.INIT_CWD ?? '.', file)
  const count = await writeAll(JSON.parse(await readFile(path, 'utf8')))
  console.log(`${count} records restored.`)
  console.log('Now run set-admin for this project, then set a new PIN for users who cannot log in.')
})
