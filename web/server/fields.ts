/** Input types shared by the API: money in paise, India dates, names and PINs. */

import type { Context } from 'hono'
import { z } from 'zod'
import { invalid } from './errors.ts'

export const MAX_PAISE = 999_999_999_00
export const ID = /^[A-Za-z0-9-]{1,128}$/

// Counts letters as people do: an emoji is one, not two.
const text = (min: number, max: number) =>
  z
    .string()
    .trim()
    .refine((value) => {
      const length = [...value].length
      return length >= min && length <= max
    })

export const amount = z.int().min(1).max(MAX_PAISE)
export const openingBalance = z.int().min(0).max(MAX_PAISE)
export const name = text(1, 60)
export const note = text(0, 500)
export const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{3,30}$/)
export const pin = z.string().regex(/^[0-9]{6}$/)
export const day = z.iso.date().refine((value) => value >= '2000-01-01')
export const language = z.enum(['en', 'hi', 'gu'])
export const entryType = z.enum(['in', 'out'])
export const recordId = z.string().regex(ID)
export const entryId = z.guid().toLowerCase()

const indiaDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** Today in India as YYYY-MM-DD. */
export function today(): string {
  const parts = Object.fromEntries(
    indiaDay.formatToParts(new Date()).map(({ type, value }) => [type, value]),
  )
  return `${parts.year}-${parts.month}-${parts.day}`
}

export function daysBefore(date: string, days: number): string {
  const moved = new Date(`${date}T00:00:00Z`)
  moved.setUTCDate(moved.getUTCDate() - days)
  return moved.toISOString().slice(0, 10)
}

export async function body<T>(c: Context, schema: z.ZodType<T>): Promise<T> {
  const sent = await c.req.json().catch(() => {
    throw invalid('body')
  })
  return schema.parse(sent)
}

/** Only the values that were sent. Null means "leave it as it is". */
export function present<T extends object>(values: T): { [K in keyof T]?: NonNullable<T[K]> } {
  return Object.fromEntries(
    Object.entries(values).filter(([, value]) => value !== null && value !== undefined),
  ) as { [K in keyof T]?: NonNullable<T[K]> }
}
