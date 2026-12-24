/** Reads an entry aloud with the voices of this phone or computer. */

import { ApiError, type EntryContent } from './api'
import type { Language } from './i18n'

export type Spoken = Pick<EntryContent, 'type' | 'amount_paise' | 'note'>

const KINDS = {
  en: { in: 'Cash in', out: 'Cash out' },
  hi: { in: 'नकद जमा', out: 'नकद खर्च' },
  gu: { in: 'રોકડ આવક', out: 'રોકડ જાવક' },
}
const RUPEES = { en: 'rupees', hi: 'रुपये', gu: 'રૂપિયા' }
const PAISE = { en: 'paise', hi: 'पैसे', gu: 'પૈસા' }
const SCRIPTS: [Language, RegExp][] = [
  ['gu', /[\u0A80-\u0AFF]/g],
  ['hi', /[\u0900-\u097F]/g],
  ['en', /[A-Za-z]/g],
]

/** The language whose letters appear most. A Hindi voice cannot read Gujarati. */
export function noteLanguage(note: string, chosen: Language): Language {
  let best = { language: chosen, count: 0 }
  for (const [language, letters] of SCRIPTS) {
    const count = note.match(letters)?.length ?? 0
    if (count > best.count) best = { language, count }
  }
  return best.language
}

export function sentences(entry: Spoken, chosen: Language): [Language, string][] {
  const rupees = Math.floor(entry.amount_paise / 100)
  const paise = entry.amount_paise % 100
  const amount = `${KINDS[chosen][entry.type]}, ${rupees} ${RUPEES[chosen]}`
  const parts: [Language, string][] = [
    [chosen, `${amount}${paise ? ` ${paise} ${PAISE[chosen]}` : ''}.`],
  ]
  if (entry.note) parts.push([noteLanguage(entry.note, chosen), entry.note])
  return parts
}

const VOICES_MS = 1000
const START_MS = 5000

const unavailable = () => new ApiError('SPEECH_UNAVAILABLE')

// Browsers load their voices after the first question, so ask before anyone taps.
globalThis.speechSynthesis?.getVoices()

async function loadVoices(speech: SpeechSynthesis): Promise<SpeechSynthesisVoice[]> {
  if (!speech.getVoices().length) {
    await new Promise<void>((done) => {
      speech.addEventListener('voiceschanged', () => done(), { once: true })
      setTimeout(done, VOICES_MS)
    })
  }
  return speech.getVoices()
}

/** Prefers an Indian voice. Android writes "gu_IN" where others write "gu-IN". */
function findVoice(voices: SpeechSynthesisVoice[], language: Language) {
  const tag = (voice: SpeechSynthesisVoice) => voice.lang.replace('_', '-').toLowerCase()
  return (
    voices.find((voice) => tag(voice) === `${language}-in`) ??
    voices.find((voice) => tag(voice).split('-')[0] === language)
  )
}

function say(speech: SpeechSynthesis, line: SpeechSynthesisUtterance): Promise<void> {
  return new Promise((done, fail) => {
    // Some phones accept the text and then stay silent without any error.
    const silent = setTimeout(() => {
      fail(unavailable())
      speech.cancel()
    }, START_MS)
    line.onstart = () => clearTimeout(silent)
    line.onend = () => {
      clearTimeout(silent)
      done()
    }
    line.onerror = ({ error }) => {
      clearTimeout(silent)
      if (error === 'canceled' || error === 'interrupted') done()
      else fail(unavailable())
    }
    speech.speak(line)
  })
}

/** Ends when everything is read, or when the signal stops it. */
export async function readAloud(entry: Spoken, chosen: Language, signal: AbortSignal) {
  const speech = globalThis.speechSynthesis
  if (!speech) throw unavailable()
  const voices = await loadVoices(speech)
  if (signal.aborted) return

  const lines = sentences(entry, chosen).map(([language, text]) => {
    const line = new SpeechSynthesisUtterance(text)
    const voice = findVoice(voices, language)
    // With no list at all we cannot know, so the phone gets the chance to try.
    if (!voice && voices.length) throw new ApiError('VOICE_MISSING')
    if (voice) line.voice = voice
    line.lang = voice?.lang ?? `${language}-IN`
    return line
  })

  const stop = () => speech.cancel()
  signal.addEventListener('abort', stop, { once: true })
  try {
    speech.cancel() // Clears anything left over from before.
    for (const line of lines) {
      if (signal.aborted) return
      await say(speech, line)
    }
  } finally {
    signal.removeEventListener('abort', stop)
  }
}
