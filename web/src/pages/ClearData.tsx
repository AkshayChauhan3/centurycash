import { Trash2 } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { api } from '../api'
import { Field, focusFirstMistake, Problem, Sheet, useToast, Waiting } from '../components/ui'
import { useI18n } from '../i18n'
import { useSession } from '../session'
import { useData } from '../useData'

const WORD = 'DELETE'

type Counts = { entries: number; accounts: number; users: number }

/** For the admin: deletes everything except the admin login. */
export function ClearData() {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  return (
    <section className="panel flex max-w-xl flex-col items-start gap-3 p-4">
      <h2 className="font-semibold">{t('clear.title')}</h2>
      <p className="text-muted">{t('clear.hint')}</p>
      <button type="button" className="btn btn-out" onClick={() => setOpen(true)}>
        <Trash2 size={18} aria-hidden />
        {t('clear.button')}
      </button>
      {open && <ClearSheet onClose={() => setOpen(false)} />}
    </section>
  )
}

function ClearSheet({ onClose }: { onClose: () => void }) {
  const { t, explain } = useI18n()
  const { confirmPassword } = useSession()
  const toast = useToast()
  const { data, error: loadError, reload } = useData<Counts>('/data')
  const [word, setWord] = useState('')
  const [password, setPassword] = useState('')
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const wrongWord = word.trim().toUpperCase() !== WORD

  async function clear(event: FormEvent<HTMLFormElement>, close: () => void) {
    event.preventDefault()
    if (busy) return
    setTried(true)
    setProblem(null)
    if (wrongWord || !password) return focusFirstMistake(event.currentTarget)
    setBusy(true)
    try {
      const result = await confirmPassword(password)
      if (result !== 'ok') {
        setProblem(t(result === 'too_many' ? 'login.too_many' : 'clear.wrong_password'))
        return
      }
      // The server deletes a part each time and says when nothing is left.
      while (!(await api.post<{ done: boolean }>('/data/clear', { confirm: WORD })).done);
      toast('clear.done')
      close()
    } catch (error) {
      setProblem(`${explain(error)} ${t('clear.again')}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet title={t('clear.title')} onClose={onClose}>
      {(close) =>
        !data ? (
          <Waiting error={loadError} retry={reload} />
        ) : (
          <form noValidate className="flex flex-col gap-4" onSubmit={(event) => clear(event, close)}>
            <div className="flex flex-col gap-2 rounded-lg bg-out-soft p-3">
              <p className="font-semibold">{t('lock.permanent')}</p>
              <p>{t('clear.counts', data)}</p>
              <p>{t('clear.locked_too')}</p>
              <p>{t('clear.backup')}</p>
            </div>
            <Field
              label={t('clear.word', { word: WORD })}
              error={tried && wrongWord ? t('clear.word', { word: WORD }) : undefined}
            >
              {(input) => (
                <input
                  {...input}
                  className="input"
                  value={word}
                  onChange={(event) => setWord(event.target.value)}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                />
              )}
            </Field>
            <Field
              label={t('clear.password')}
              error={tried && !password ? t('error.required') : undefined}
            >
              {(input) => (
                <input
                  {...input}
                  type="password"
                  className="input"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="current-password"
                />
              )}
            </Field>
            {problem && <Problem>{problem}</Problem>}
            <button type="submit" className="btn btn-out" aria-disabled={busy}>
              <Trash2 size={18} aria-hidden />
              {t(busy ? 'clear.busy' : 'clear.do')}
            </button>
          </form>
        )
      }
    </Sheet>
  )
}
