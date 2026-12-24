import { type FormEvent, useState } from 'react'
import { Field, focusFirstMistake, Problem } from '../components/ui'
import { type Key, useI18n } from '../i18n'
import { useSession } from '../session'
import { LanguageChoice } from './Settings'

export function LoginPage() {
  const { t, explain, language, setLanguage } = useI18n()
  const { login } = useSession()
  const [username, setUsername] = useState('')
  const [secret, setSecret] = useState('')
  const [tried, setTried] = useState(false)
  const [refused, setRefused] = useState<Key | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setTried(true)
    setRefused(null)
    setError(null)
    if (!username.trim() || !secret) return focusFirstMistake(event.currentTarget)
    setBusy(true)
    try {
      const result = await login(username, secret)
      if (result !== 'ok') {
        setRefused(`login.${result}` as Key)
        setBusy(false)
      }
    } catch (problem) {
      setError(problem)
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-8 px-4 py-8">
      <h1 className="flex items-center gap-3 text-4xl font-semibold">
        <img src="/favicon.svg" alt="" className="size-12 rounded-xl" />
        {t('app')}
      </h1>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Field
          label={t('login.username')}
          error={tried && !username.trim() ? t('error.required') : undefined}
        >
          {(input) => (
            <input
              {...input}
              name="username"
              className="input"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
            />
          )}
        </Field>
        <Field
          label={t('login.pin')}
          hint={t('login.help')}
          error={tried && !secret ? t('error.required') : undefined}
        >
          {(input) => (
            <input
              {...input}
              name="password"
              type="password"
              className="input"
              autoComplete="current-password"
              value={secret}
              onChange={(event) => setSecret(event.target.value)}
            />
          )}
        </Field>
        {refused && <Problem>{t(refused)}</Problem>}
        {error !== null && <Problem>{explain(error)}</Problem>}
        <button className="btn btn-main" disabled={busy}>
          {t(busy ? 'login.busy' : 'login.submit')}
        </button>
      </form>
      <LanguageChoice
        legend={t('user.language')}
        name="language"
        value={language}
        onChange={setLanguage}
      />
    </main>
  )
}
