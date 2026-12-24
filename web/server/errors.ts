/** Every refusal carries a code. The web app shows it in the chosen language. */

import type { Context } from 'hono'
import { ZodError } from 'zod'

export class ApiError extends Error {
  status: 401 | 403 | 404 | 409 | 422 | 503
  code: string
  details: object

  constructor(status: ApiError['status'], code: string, details: object = {}) {
    super(code)
    this.status = status
    this.code = code
    this.details = details
  }
}

export const notFound = () => new ApiError(404, 'NOT_FOUND')
export const invalid = (field: string) => new ApiError(422, 'INVALID_INPUT', { field })

/** The numbers Firestore gives to its errors. */
export const ABORTED = 10
const DAILY_LIMIT = 8
const UNAVAILABLE = 14

function translate(error: Error): ApiError | null {
  if (error instanceof ApiError) return error
  if (error instanceof ZodError) {
    const issue = error.issues[0]
    const unknown = issue.code === 'unrecognized_keys' ? issue.keys[0] : undefined
    return invalid(String(unknown ?? issue.path.at(-1) ?? 'body'))
  }
  const { code } = error as { code?: unknown }
  if (code === DAILY_LIMIT) return new ApiError(503, 'DAILY_LIMIT')
  if (code === ABORTED || code === UNAVAILABLE) return new ApiError(503, 'BUSY')
  return null
}

export function answerError(error: Error, c: Context): Response {
  const known = translate(error)
  if (known) return c.json({ code: known.code, ...known.details }, known.status)
  console.error(error)
  return c.json({ code: 'UNKNOWN' }, 500)
}
