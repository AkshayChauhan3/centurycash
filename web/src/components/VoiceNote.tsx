import { Mic, Square } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { type Key, type Language, languages, useI18n } from '../i18n'
import { Field } from './ui'

/** The part of the browser's speech recognition that we use. */
type Recognition = {
  lang: string
  interimResults: boolean
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void
  onerror: (event: { error: string }) => void
  onend: () => void
  start: () => void
  abort: () => void
  stop: () => void
}

function findRecognition(): (new () => Recognition) | undefined {
  const w = window as unknown as Record<string, new () => Recognition>
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

const problems: Record<string, Key> = {
  'not-allowed': 'voice.blocked',
  'service-not-allowed': 'voice.blocked',
  'audio-capture': 'voice.blocked',
  'no-speech': 'voice.nothing',
  'language-not-supported': 'voice.unsupported',
}

const MAX_NOTE = 500

/** A note that can be typed or spoken. Speech only fills the box; nothing saves by itself. */
export function VoiceNote({
  value,
  onChange,
  startLanguage,
}: {
  value: string
  onChange: (note: string) => void
  startLanguage: Language
}) {
  const { t } = useI18n()
  const [language, setLanguage] = useState(startLanguage)
  const [listening, setListening] = useState(false)
  const [problem, setProblem] = useState<Key | null>(null)
  const recognition = useRef<Recognition | null>(null)

  useEffect(() => () => recognition.current?.abort(), [])

  function start() {
    const Recognition = findRecognition()
    if (!Recognition) return setProblem('voice.unsupported')

    const before = value.trim()
    const session = new Recognition()
    session.lang = `${language}-IN`
    session.interimResults = true
    session.onresult = ({ results }) => {
      const spoken = Array.from(results, (result) => result[0].transcript.trim()).join(' ')
      onChange([before, spoken].filter(Boolean).join(' ').slice(0, MAX_NOTE))
    }
    session.onerror = ({ error }) => {
      if (error !== 'aborted') setProblem(problems[error] ?? 'voice.failed')
    }
    session.onend = () => setListening(false)
    recognition.current = session
    setProblem(null)
    try {
      session.start()
      setListening(true)
    } catch {
      setProblem('voice.failed')
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Field label={t('entry.note')} error={problem ? t(problem) : undefined}>
        {(input) => (
          <textarea
            {...input}
            aria-invalid={undefined}
            className="input"
            rows={2}
            maxLength={MAX_NOTE}
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
        )}
      </Field>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className={`btn grow ${listening ? 'btn-main' : 'btn-quiet'}`}
          onClick={listening ? () => recognition.current?.stop() : start}
        >
          {listening ? <Square size={18} aria-hidden /> : <Mic size={18} aria-hidden />}
          {t(listening ? 'voice.stop' : 'voice.start')}
        </button>
        <select
          className="input w-auto grow"
          aria-label={t('voice.language')}
          value={language}
          disabled={listening}
          onChange={(event) => setLanguage(event.target.value as Language)}
        >
          {Object.entries(languages).map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <p role="status" className="text-sm text-muted empty:hidden">
        {listening ? t('voice.listening') : ''}
      </p>
    </div>
  )
}
