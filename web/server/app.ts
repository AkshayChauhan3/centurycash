/** The whole API. It runs as one Netlify function, and in Node on your computer. */

import { Hono } from 'hono'
import { accounts } from './accounts.ts'
import { auth } from './auth.ts'
import { clear } from './clear.ts'
import { dailyBalance } from './daily-balance.ts'
import { dashboard } from './dashboard.ts'
import { entries } from './entries.ts'
import { answerError, notFound } from './errors.ts'
import { hisab } from './hisab.ts'
import { users } from './users.ts'

export const app = new Hono()
  .basePath('/api')
  .get('/health', (c) => c.json({ status: 'ok' }))
  .route('/accounts', accounts)
  .route('/users', users)
  .route('/entries', entries)
  .route('/dashboard', dashboard)
  .route('/daily-balance', dailyBalance)
  .route('/hisab', hisab)
  .route('/data', clear)
  .route('/', auth)

app.onError(answerError)
app.notFound((c) => answerError(notFound(), c))
