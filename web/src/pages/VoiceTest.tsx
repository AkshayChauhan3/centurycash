import { useState } from 'react'
import { SpeakButton } from '../components/SpeakButton'
import { VoiceNote } from '../components/VoiceNote'
import { type Language, languages, useI18n } from '../i18n'

const SAMPLE = { type: 'in', amount_paise: 50050, note: '' } as const

/** Open without login, to check speech on a real phone. It sends nothing to our server. */
export function VoiceTestPage() {
  const { t, language } = useI18n()
  const [note, setNote] = useState('')
  return (
    <main className="mx-auto flex max-w-sm flex-col gap-4 px-4 py-8">
      <h1 className="text-2xl font-semibold">{t('voice.test')}</h1>
      <p>{t('voice.test_hint')}</p>
      <VoiceNote value={note} onChange={setNote} startLanguage={language} />
      <p>{t('speak.test_hint')}</p>
      <ul className="panel divide-y divide-line">
        {(Object.keys(languages) as Language[]).map((each) => (
          <li key={each} className="grid grid-cols-[minmax(0,1fr)_auto] items-center py-1 ps-4 pe-1">
            <span lang={each}>{languages[each]}</span>
            <SpeakButton entry={SAMPLE} language={each} />
          </li>
        ))}
      </ul>
    </main>
  )
}
