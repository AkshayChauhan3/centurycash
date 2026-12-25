import { createContext, type ReactNode, useContext, useEffect, useMemo } from 'react'
import { ApiError } from '../api'
import { formatDay } from '../format'
import { en, type Key } from './en'

export type { Key }
export type Language = 'en'
export type Translate = (key: Key, values?: Record<string, string | number>) => string

export const texts = { en }

type Value = {
  language: Language
  t: Translate
  /** The message for anything that went wrong. */
  explain: (error: unknown) => string
}

const Context = createContext<Value | null>(null)

export function I18nProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    document.documentElement.lang = 'en'
  }, [])

  const value = useMemo<Value>(() => {
    const t: Translate = (key, values = {}) =>
      (en[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''))
    const explain = (error: unknown) => {
      const code = error instanceof ApiError ? error.code : 'UNKNOWN'
      const key = `error.${code}` as Key
      const day = error instanceof ApiError ? error.details.locked_through : null
      const date = typeof day === 'string' ? formatDay(day, 'en') : ''
      return t(key in en ? key : 'error.UNKNOWN', { date })
    }
    return { language: 'en', t, explain }
  }, [])

  return <Context value={value}>{children}</Context>
}

export function useI18n(): Value {
  const value = useContext(Context)
  if (!value) throw new Error('useI18n needs I18nProvider')
  return value
}
