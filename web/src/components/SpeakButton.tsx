import { Square, Volume2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { type Language, useI18n } from '../i18n'
import { readAloud, type Spoken } from '../speech'

/** Only one entry is read at a time, on the whole page. */
let current: AbortController | null = null

export function SpeakButton({ entry, language }: { entry: Spoken; language: Language }) {
  const { t, explain } = useI18n()
  const [reading, setReading] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const mine = useRef<AbortController | null>(null)

  useEffect(() => () => mine.current?.abort(), [])

  async function speak() {
    current?.abort() // Also tells another button that its turn is over.
    setError(null)
    if (reading) return

    const turn = new AbortController()
    current = mine.current = turn
    turn.signal.addEventListener('abort', () => setReading(false))
    setReading(true)
    try {
      await readAloud(entry, language, turn.signal)
    } catch (problem) {
      if (!turn.signal.aborted) setError(problem)
    }
    if (!turn.signal.aborted) setReading(false)
  }

  return (
    <>
      <button type="button" className="btn btn-icon shrink-0 text-accent-text" onClick={speak}>
        {reading ? <Square size={18} aria-hidden /> : <Volume2 size={20} aria-hidden />}
        <span className="sr-only">{t(reading ? 'speak.stop' : 'speak.play')}</span>
      </button>
      {error !== null && (
        <p role="alert" className="col-span-full px-4 pb-3 text-sm font-medium text-out">
          {explain(error)}
        </p>
      )}
    </>
  )
}
