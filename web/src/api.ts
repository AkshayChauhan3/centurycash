/** Talks to FastAPI. Every failure becomes an ApiError with a code we can translate. */

export type EntryType = 'in' | 'out'

export type Me = {
  id: string
  name: string
  role: 'admin' | 'user'
  screen_lang: 'en' | 'hi' | 'gu'
  voice_lang: 'en' | 'hi' | 'gu'
}

export type Account = {
  id: string
  name: string
  active: boolean
  locked_through: string | null
  opening_balance_paise?: number
  /** Missing when this person may not see it. */
  balance_paise?: number
}

export type Access = Record<string, { can_see_balance: boolean }>

export type User = {
  id: string
  name: string
  username: string
  role: 'admin' | 'user'
  active: boolean
  accounts: Access
}

export type EntryContent = {
  account_id: string
  type: EntryType
  amount_paise: number
  date: string
  note: string
}

export type Entry = EntryContent & { id: string; user_id: string; version: number }
export type EntryPage = { entries: Entry[]; next: string | null }

export type EntryChange = {
  version: number
  by_name: string
  at: string
  before: EntryContent
}

export type Totals = { in_paise: number; out_paise: number; count: number }

export type LockSummary = Totals & {
  through: string
  opening_paise: number
  closing_paise: number
}

export type DashboardData = {
  balance_paise: number
  totals: Totals
  accounts: Account[]
  users: (Totals & { id: string; name: string })[]
  days: (Totals & { date: string })[]
}

export class ApiError extends Error {
  code: string
  details: Record<string, unknown>

  constructor(code: string, details: Record<string, unknown> = {}) {
    super(code)
    this.code = code
    this.details = details
  }
}

const TIMEOUT_MS = 20_000

let getToken: () => Promise<string | null> = async () => null
let onLoggedOut = () => {}

export function connectSession(session: {
  getToken: () => Promise<string | null>
  onLoggedOut: () => void
}) {
  getToken = session.getToken
  onLoggedOut = session.onLoggedOut
}

async function request(method: string, path: string, body?: unknown): Promise<Response> {
  let response: Response
  try {
    const token = await getToken()
    response = await fetch(`/api${path}`, {
      method,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError('NETWORK')
  }
  if (response.ok) return response

  const details = await response.json().catch(() => ({}))
  if (response.status === 401) onLoggedOut()
  throw new ApiError(details.code ?? 'UNKNOWN', details)
}

async function json<T>(method: string, path: string, body?: unknown): Promise<T> {
  return (await request(method, path, body)).json()
}

export const api = {
  get: <T>(path: string) => json<T>('GET', path),
  post: <T>(path: string, body: unknown) => json<T>('POST', path, body),
  patch: <T>(path: string, body: unknown) => json<T>('PATCH', path, body),
  delete: <T>(path: string) => json<T>('DELETE', path),
  audio: async (path: string) => (await request('GET', path)).blob(),
}

/** "?a=1&b=2" without the empty values. */
export function query(values: Record<string, string | null | undefined>): string {
  const filled = Object.entries(values).filter((pair): pair is [string, string] => !!pair[1])
  return filled.length ? `?${new URLSearchParams(filled)}` : ''
}
