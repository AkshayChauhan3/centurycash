/** Sets the admin login from ADMIN_USERNAME and ADMIN_PASSWORD. Run it again to change them. */

import { setAdmin } from '../server/admin.ts'
import { chooseTarget, run } from './target.ts'

await run(async () => {
  await chooseTarget('Set the admin login')
  const changed = await setAdmin(process.env.ADMIN_USERNAME, process.env.ADMIN_PASSWORD)
  console.log(changed ? 'The admin login is set.' : 'The admin login is already right.')
})
