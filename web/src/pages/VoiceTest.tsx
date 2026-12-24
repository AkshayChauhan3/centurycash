import { useState } from 'react'
import { VoiceNote } from '../components/VoiceNote'
import { useI18n } from '../i18n'

/** Open without login, to check speech on a real phone. It sends nothing to our server. */
export function VoiceTestPage() {
  const { t, language } = useI18n()
  const [note, setNote] = useState('')
  return (
    <main className="mx-auto flex max-w-sm flex-col gap-4 px-4 py-8">
      <h1 className="text-2xl font-semibold">{t('voice.test')}</h1>
      <p>{t('voice.test_hint')}</p>
      <VoiceNote value={note} onChange={setNote} startLanguage={language} />
    </main>
  )
}
