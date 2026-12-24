import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'

/** Loads a path (or nothing for null). Old data stays on screen while a newer load runs. */
export function useData<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<unknown>(null)
  const latest = useRef(0)

  const reload = useCallback(async () => {
    const mine = ++latest.current
    if (path === null) return
    try {
      const next = await api.get<T>(path)
      if (mine !== latest.current) return
      setData(next)
      setError(null)
    } catch (problem) {
      if (mine === latest.current) setError(problem)
    }
  }, [path])

  useEffect(() => {
    void reload()
    return () => {
      latest.current++ // Ignore an answer that arrives after leaving.
    }
  }, [reload])

  return { data, error, reload }
}
