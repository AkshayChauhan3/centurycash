import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { ApiError } from '../api'
import { formatDay } from '../format'
import { en, type Key, type Texts } from './en'
import { gu } from './gu'
import { hi } from './hi'

export type { Key }
export type Language = 'en' | 'hi' | 'gu'
export type Translate = (key: Key, values?: Record<string, string | number>) => string

export const languages: Record<Language, string> = { en: 'English', hi: 'हिन्दी', gu: 'ગુજરાતી' }
export const texts: Record<Language, Texts> = { en, hi, gu }

const STORED = 'hisab.language'

function firstLanguage(): Language {
  try {
    const stored = localStorage.getItem(STORED)
    if (stored && stored in languages) return stored as Language
  } catch {
    // Storage can be blocked. The default still works.
  }
  const browser = navigator.language.slice(0, 2)
  return browser in languages ? (browser as Language) : 'en'
}

type Value = {
  language: Language
  setLanguage: (language: Language) => void
  t: Translate
  /** The message for anything that went wrong. */
  explain: (error: unknown) => string
}

const Context = createContext<Value | null>(null)

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setState] = useState(firstLanguage)

  useEffect(() => {
    document.documentElement.lang = language
  }, [language])

  const setLanguage = useCallback((next: Language) => {
    setState(next)
    try {
      localStorage.setItem(STORED, next)
    } catch {
      // The choice is still saved on the server after login.
    }
  }, [])

  const value = useMemo<Value>(() => {
    const t: Translate = (key, values = {}) =>
      texts[language][key].replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''))
    const explain = (error: unknown) => {
      const code = error instanceof ApiError ? error.code : 'UNKNOWN'
      const key = `error.${code}` as Key
      const day = error instanceof ApiError ? error.details.locked_through : null
      const date = typeof day === 'string' ? formatDay(day, language) : ''
      return t(key in texts.en ? key : 'error.UNKNOWN', { date })
    }
    return { language, setLanguage, t, explain }
  }, [language, setLanguage])

  return <Context value={value}>{children}</Context>
}

export function useI18n(): Value {
  const value = useContext(Context)
  if (!value) throw new Error('useI18n needs I18nProvider')
  return value
}
