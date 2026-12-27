import { KeyRound, NotebookText, Pencil, Plus } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { Link } from 'react-router'
import { splitAccountsByCategory } from '../accounts'
import { type Access, type Account, api, type User } from '../api'
import { Check, Empty, Field, focusFirstMistake, Problem, Sheet, useToast, Waiting } from '../components/ui'
import { type Key, useI18n } from '../i18n'
import { useData } from '../useData'

type Open = { kind: 'edit'; user: User | null } | { kind: 'pin'; user: User }

const PIN = /^\d{6}$/
const USERNAME = /^[a-z0-9._-]{3,30}$/i

export function UsersPage() {
  const { t } = useI18n()
  const { data, error, reload } = useData<User[]>('/users')
  const accounts = useData<Account[]>('/accounts')
  const [open, setOpen] = useState<Open | null>(null)
  const staff = data?.filter((row) => row.role === 'user')
  const add = (
    <button type="button" className="btn btn-main" onClick={() => setOpen({ kind: 'edit', user: null })}>
      <Plus size={20} aria-hidden />
      {t('user.add')}
    </button>
  )

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t('nav.users')}</h1>
        {!!staff?.length && add}
      </div>
      {!staff || !accounts.data ? (
        <Waiting
          error={error ?? accounts.error}
          retry={() => {
            void reload()
            void accounts.reload()
          }}
        />
      ) : !staff.length ? (
        <Empty title={t('user.none')} hint={t('user.none_hint')}>
          {add}
        </Empty>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {staff.map((user) => {
            const assigned = accounts.data!.filter((row) => !row.system && row.id in user.accounts)
            return (
              <li key={user.id} className="panel flex min-w-0 flex-col gap-4 p-4">
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold wrap-anywhere">{user.name}</h2>
                  <p className="text-sm wrap-anywhere text-muted">{user.username}</p>
                  {!user.active && <p className="text-sm font-medium">{t('user.inactive')}</p>}
                </div>
                {assigned.length ? (
                  <ul className="flex flex-col gap-1">
                    {assigned.map((row) => (
                      <li key={row.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <Link
                          to={`/entries?account_id=${encodeURIComponent(row.id)}`}
                          className="wrap-anywhere underline decoration-line underline-offset-4 hover:decoration-accent"
                        >
                          {row.name}
                        </Link>
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                            row.category === 'in' ? 'bg-in-soft text-in' : 'bg-out-soft text-out'
                          }`}
                        >
                          {t(row.category === 'in' ? 'cash_in' : 'cash_out')}
                        </span>
                        {user.accounts[row.id].can_see_balance && (
                          <span className="text-muted">({t('user.sees_balance')})</span>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-muted">{t('user.no_accounts')}</p>
                )}
                <div className="mt-auto flex flex-wrap gap-2">
                  <Link
                    to={`/entries?user_id=${encodeURIComponent(user.id)}`}
                    className="btn btn-quiet grow"
                  >
                    <NotebookText size={18} aria-hidden />
                    {t('user.view_entries')}
                  </Link>
                  <button
                    type="button"
                    className="btn btn-quiet grow"
                    onClick={() => setOpen({ kind: 'edit', user })}
                  >
                    <Pencil size={18} aria-hidden />
                    {t('edit')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-quiet grow"
                    onClick={() => setOpen({ kind: 'pin', user })}
                  >
                    <KeyRound size={18} aria-hidden />
                    {t('user.reset_pin')}
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {open?.kind === 'edit' && accounts.data && (
        <UserSheet
          user={open.user}
          accounts={accounts.data}
          onClose={() => setOpen(null)}
          onSaved={reload}
        />
      )}
      {open?.kind === 'pin' && <PinSheet user={open.user} onClose={() => setOpen(null)} />}
    </>
  )
}

function PinField({
  label,
  value,
  mistake,
  onChange,
}: {
  label: string
  value: string
  mistake?: Key
  onChange: (pin: string) => void
}) {
  const { t } = useI18n()
  return (
    <Field label={label} hint={t('user.pin_hint')} error={mistake && t(mistake)}>
      {(input) => (
        <input
          {...input}
          name="new-pin"
          className="input text-xl tracking-widest"
          inputMode="numeric"
          autoComplete="off"
          maxLength={6}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </Field>
  )
}

function UserSheet({
  user,
  accounts,
  onClose,
  onSaved,
}: {
  user: User | null
  accounts: Account[]
  onClose: () => void
  onSaved: () => void
}) {
  const { t, explain } = useI18n()
  const toast = useToast()
  const [name, setName] = useState(user?.name ?? '')
  const [username, setUsername] = useState('')
  const [pin, setPin] = useState('')
  const [access, setAccess] = useState<Access>(user?.accounts ?? {})
  const [active, setActive] = useState(user?.active ?? true)
  const [mistakes, setMistakes] = useState<{ name?: Key; username?: Key; pin?: Key }>({})
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const [askingDelete, setAskingDelete] = useState(false)

  async function remove(close: () => void) {
    if (!user) return
    setBusy(true)
    setError(null)
    try {
      await api.delete(`/users/${user.id}`)
      toast('user.deleted')
      onSaved()
      close()
    } catch (problem) {
      setError(problem)
      setAskingDelete(false)
    } finally {
      setBusy(false)
    }
  }

  function assign(id: string, on: boolean) {
    setAccess(({ [id]: _, ...rest }) => (on ? { ...rest, [id]: { can_see_balance: false } } : rest))
  }

  async function save(event: FormEvent<HTMLFormElement>, close: () => void) {
    event.preventDefault()
    const found: typeof mistakes = {}
    if (!name.trim()) found.name = 'error.name'
    if (!user && !USERNAME.test(username.trim())) found.username = 'error.username'
    if (!user && !PIN.test(pin)) found.pin = 'error.pin'
    setMistakes(found)
    if (Object.keys(found).length) return focusFirstMistake(event.currentTarget)

    setBusy(true)
    setError(null)
    try {
      if (user) await api.patch(`/users/${user.id}`, { name, active, accounts: access })
      else {
        await api.post('/users', { name, username, pin, accounts: access, language: 'en' })
      }
      toast('user.saved')
      onSaved()
      close()
    } catch (problem) {
      setError(problem)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet title={t(user ? 'user.edit' : 'user.add')} onClose={onClose}>
      {(close) => (
        <form onSubmit={(event) => save(event, close)} noValidate className="flex flex-col gap-4">
          <Field label={t('user.name')} error={mistakes.name && t(mistakes.name)}>
            {(input) => (
              <input
                {...input}
                name="person"
                className="input"
                maxLength={60}
                autoComplete="off"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </Field>
          {!user && (
            <>
              <Field
                label={t('user.username')}
                hint={t('user.username_hint')}
                error={mistakes.username && t(mistakes.username)}
              >
                {(input) => (
                  <input
                    {...input}
                    name="new-username"
                    className="input"
                    autoCapitalize="none"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={30}
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                  />
                )}
              </Field>
              <PinField label={t('user.pin')} value={pin} mistake={mistakes.pin} onChange={setPin} />
            </>
          )}
          <fieldset>
            <legend className="font-medium">{t('user.accounts')}</legend>
            {!accounts.length && <p className="text-muted">{t('account.none')}</p>}
            {(() => {
              const groups = splitAccountsByCategory(accounts)
              const renderGroup = (label: string, tone: string, rows: Account[]) =>
                rows.length > 0 && (
                  <div className="mt-2">
                    <p className={`text-xs font-semibold tracking-wide uppercase ${tone}`}>{label}</p>
                    <ul className="divide-y divide-line">
                      {rows.map((row) => (
                        <li key={row.id} className="py-1">
                          <Check
                            label={row.name}
                            checked={row.id in access}
                            onChange={(event) => assign(row.id, event.target.checked)}
                          />
                          {row.id in access && (
                            <div className="ps-8">
                              <Check
                                label={
                                  <>
                                    {t('user.see_balance')}
                                    <span className="sr-only">: {row.name}</span>
                                  </>
                                }
                                checked={access[row.id].can_see_balance}
                                onChange={(event) =>
                                  setAccess({
                                    ...access,
                                    [row.id]: { can_see_balance: event.target.checked },
                                  })
                                }
                              />
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              return (
                <>
                  {renderGroup(t('account.category_debit'), 'text-out', groups.debit)}
                  {renderGroup(t('account.category_credit'), 'text-in', groups.credit)}
                </>
              )
            })()}
          </fieldset>
          {user && (
            <Check
              label={t('user.active')}
              hint={t('user.active_hint')}
              checked={active}
              onChange={(event) => setActive(event.target.checked)}
            />
          )}
          {error !== null && <Problem>{explain(error)}</Problem>}
          {askingDelete ? (
            <div className="flex flex-col gap-3 rounded-lg bg-sunken p-3">
              <p className="font-medium">{t('user.delete_ask')}</p>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  className="btn btn-out grow"
                  disabled={busy}
                  onClick={() => void remove(close)}
                >
                  {t('entry.delete_yes')}
                </button>
                <button
                  type="button"
                  className="btn btn-quiet grow"
                  onClick={() => setAskingDelete(false)}
                >
                  {t('cancel')}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-3">
              <button className="btn btn-main grow-3" disabled={busy}>
                {t(busy ? 'saving' : 'save')}
              </button>
              {user && (
                <button
                  type="button"
                  className="btn btn-quiet grow text-out"
                  disabled={busy}
                  onClick={() => setAskingDelete(true)}
                >
                  {t('user.delete')}
                </button>
              )}
            </div>
          )}
        </form>
      )}
    </Sheet>
  )
}

function PinSheet({ user, onClose }: { user: User; onClose: () => void }) {
  const { t, explain } = useI18n()
  const toast = useToast()
  const [pin, setPin] = useState('')
  const [mistake, setMistake] = useState<Key>()
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

  async function save(event: FormEvent<HTMLFormElement>, close: () => void) {
    event.preventDefault()
    setMistake(PIN.test(pin) ? undefined : 'error.pin')
    if (!PIN.test(pin)) return focusFirstMistake(event.currentTarget)
    setBusy(true)
    setError(null)
    try {
      await api.post(`/users/${user.id}/pin`, { pin })
      toast('user.pin_saved')
      close()
    } catch (problem) {
      setError(problem)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet title={`${t('user.reset_pin')}: ${user.name}`} onClose={onClose}>
      {(close) => (
        <form onSubmit={(event) => save(event, close)} noValidate className="flex flex-col gap-4">
          <PinField label={t('user.new_pin')} value={pin} mistake={mistake} onChange={setPin} />
          {error !== null && <Problem>{explain(error)}</Problem>}
          <button className="btn btn-main" disabled={busy}>
            {t(busy ? 'saving' : 'save')}
          </button>
        </form>
      )}
    </Sheet>
  )
}
