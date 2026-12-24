/** The API on your own computer. */

import { serve } from '@hono/node-server'
import { app } from './app.ts'

const port = Number(process.env.PORT ?? 8000)
serve({ fetch: app.fetch, port, hostname: '127.0.0.1' }, () => {
  console.log(`API ready on http://127.0.0.1:${port}`)
})
