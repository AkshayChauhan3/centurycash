/** Money in paise and days in India time. */

export const MAX_PAISE = 999_999_999_00
export const FIRST_DAY = '2000-01-01'

const ZERO_DIGITS = [0x966, 0xae6] // Devanagari and Gujarati

function toLatinDigits(text: string): string {
  return text.replace(/[०-९૦-૯]/g, (digit) => {
    const code = digit.charCodeAt(0)
    const zero = ZERO_DIGITS.findLast((start) => code >= start)!
    return String(code - zero)
  })
}

/** Strips non-numeric characters, keeps at most one dot and two decimal digits. */
export function sanitizeAmountInput(text: string): string {
  const digitsAndDots = toLatinDigits(text).replace(/[^0-9.]/g, '')
  const dot = digitsAndDots.indexOf('.')
  if (dot === -1) return digitsAndDots
  const whole = digitsAndDots.slice(0, dot)
  const fraction = digitsAndDots.slice(dot + 1).replaceAll('.', '').slice(0, 2)
  return `${whole}.${fraction}`
}

/** "1,500.50" to 150050. Null when it is not a clear amount. */
export function parseAmount(text: string): number | null {
  const clean = toLatinDigits(text).replace(/[,\s₹]/g, '')
  if (!/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(clean)) return null
  const [rupees, paise = ''] = clean.split('.')
  return Number(rupees) * 100 + Number(paise.padEnd(2, '0'))
}

export function amountInput(paise: number): string {
  const rest = paise % 100
  return `${Math.floor(paise / 100)}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`
}

export function formatMoney(paise: number): string {
  const digits = paise % 100 ? 2 : 0
  const amount = (Math.abs(paise) / 100).toLocaleString('en-IN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
  return `${paise < 0 ? '−' : ''}₹${amount}`
}

export function today(now = new Date()): string {
  return now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
}

export function addDays(day: string, count: number): string {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + count)
  return date.toISOString().slice(0, 10)
}

export function formatDay(day: string, language: string, short = false): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString(`${language}-IN-u-nu-latn`, {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    ...(!short && { year: 'numeric' }),
  })
}

export function formatMoment(moment: string, language: string): string {
  return new Date(moment).toLocaleString(`${language}-IN-u-nu-latn`, {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

export type Period = 'today' | 'month' | 'last_month' | 'all' | 'custom'
export type Range = { start: string; end: string }

export function periodRange(period: Period, now = today()): Range {
  const monthStart = `${now.slice(0, 8)}01`
  switch (period) {
    case 'today':
      return { start: now, end: now }
    case 'month':
      return { start: monthStart, end: now }
    case 'last_month': {
      const end = addDays(monthStart, -1)
      return { start: `${end.slice(0, 8)}01`, end }
    }
    default:
      return { start: '', end: '' }
  }
}

/** Works out the chosen dates. Custom dates are kept as typed. */
export function chosenRange(period: Period, custom: Range): Range {
  return period === 'custom' ? custom : periodRange(period)
}
