/** Runs every kind of entry query once, to prove that the live indexes are ready.
 *
 * The local Firebase never reports a missing index. It only reads. */

import { entryQuery, totals } from '../server/totals.ts'
import { chooseTarget, run } from './target.ts'

const FAILED_PRECONDITION = 9

await run(async () => {
  await chooseTarget('Check the indexes')
  let missing = 0
  for (const account_id of [undefined, 'x']) {
    for (const user_id of [undefined, 'x']) {
      for (const type of [undefined, 'in'] as const) {
        const filters = { account_id, user_id, type }
        const list = entryQuery(filters).orderBy('date', 'desc').orderBy('created_at', 'desc')
        const checks = { list: () => list.limit(1).get(), totals: () => totals(filters) }
        for (const [name, check] of Object.entries(checks)) {
          try {
            await check()
          } catch (error) {
            const { code, message } = error as { code?: number; message: string }
            if (code !== FAILED_PRECONDITION) throw error
            missing++
            console.log(`NOT READY ${name} ${JSON.stringify(filters)}: ${message}`)
          }
        }
      }
    }
  }
  if (missing) throw new Error(`${missing} queries need an index.`)
  console.log('All indexes are ready.')
})
