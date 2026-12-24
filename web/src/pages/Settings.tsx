import { LogOut } from 'lucide-react'
import { useState } from 'react'
import { Problem, useToast } from '../components/ui'
import { type Language, languages, useI18n } from '../i18n'
import { useMe, useSession } from '../session'
import { ClearData } from './ClearData'

export function LanguageChoice({
  legend,
  name,
  value,
  onChange,
}: {
  legend: string
  name: string
  value: Language
  onChange: (language: Language) => void
}) {
  return (
    <fieldset>
      <legend className="mb-2 font-semibold">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {Object.entries(languages).map(([code, text]) => (
          <label
            key={code}
            lang={code}
            className={`btn grow border has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent-text ${
              value === code
                ? 'border-accent bg-accent-soft text-accent-text underline underline-offset-4'
                : 'border-control'
            }`}
          >
            <input
              type="radio"
              className="sr-only"
              name={name}
              checked={value === code}
              onChange={() => onChange(code as Language)}
            />
            {text}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function SettingsPage() {
  const { t, setLanguage, explain } = useI18n()
  const me = useMe()
  const { change, logout } = useSession()
  const toast = useToast()
  const [error, setError] = useState<unknown>(null)

  async function save(settings: Parameters<typeof change>[0]) {
    setError(null)
    if (settings.screen_lang) setLanguage(settings.screen_lang) // At once, before the server.
    try {
      await change(settings)
      toast('settings.saved')
    } catch (problem) {
      setError(problem)
      setLanguage(me.screen_lang)
    }
  }

  return (
    <>
      <h1 className="text-2xl font-semibold">{t('nav.settings')}</h1>
      <div className="panel flex max-w-xl flex-col gap-8 p-4">
        <LanguageChoice
          legend={t('settings.screen')}
          name="screen"
          value={me.screen_lang}
          onChange={(screen_lang) => save({ screen_lang })}
        />
        <div>
          <LanguageChoice
            legend={t('settings.voice')}
            name="voice"
            value={me.voice_lang}
            onChange={(voice_lang) => save({ voice_lang })}
          />
          <p className="mt-2 text-sm text-muted">{t('settings.voice_hint')}</p>
        </div>
        {error !== null && <Problem>{explain(error)}</Problem>}
      </div>
      {me.role === 'admin' && <ClearData />}
      <button type="button" className="btn btn-quiet self-start" onClick={logout}>
        <LogOut size={18} aria-hidden />
        {t('logout')}
      </button>
    </>
  )
}
