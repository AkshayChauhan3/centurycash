import { Lock, Pencil, Plus } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { type Account, api, ApiError, type LockSummary } from '../api'
import { Balance, Check, Empty, Field, focusFirstMistake, Money, Problem, Sheet, useToast, Waiting } from '../components/ui'
import { addDays, amountInput, FIRST_DAY, formatDay, MAX_PAISE, parseAmount, periodRange, today } from '../format'
import { type Key, useI18n } from '../i18n'
import { useData } from '../useData'

type Open = { kind: 'edit'; account: Account | null } | { kind: 'lock'; account: Account }

export function AccountsPage() {
  const { t, language } = useI18n()
  const { data, error, reload } = useData<Account[]>('/accounts')
  const [open, setOpen] = useState<Open | null>(null)
  const add = (
    <button
      type="button"
      className="btn btn-main"
      onClick={() => setOpen({ kind: 'edit', account: null })}
    >
      <Plus size={20} aria-hidden />
      {t('account.add')}
    </button>
  )

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t('nav.accounts')}</h1>
        {!!data?.length && add}
      </div>
      {!data ? (
        <Waiting error={error} retry={reload} />
      ) : !data.length ? (
        <Empty title={t('account.none')} hint={t('account.none_hint')}>
          {add}
        </Empty>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {data.map((row) => (
            <li key={row.id} className="panel flex min-w-0 flex-col gap-4 p-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold wrap-anywhere">{row.name}</h2>
                  <p className="flex items-center gap-1 text-sm text-muted">
                    {row.locked_through && <Lock size={14} className="shrink-0" aria-hidden />}
                    {row.locked_through
                      ? t('account.locked_to', { date: formatDay(row.locked_through, language) })
                      : t('account.not_locked')}
                  </p>
                  {!row.active && <p className="text-sm font-medium">{t('account.inactive')}</p>}
                </div>
                <span className="shrink-0 text-end">
                  <Balance paise={row.balance_paise!} className="text-xl font-semibold" />
                </span>
              </div>
              <div className="mt-auto flex flex-wrap gap-3">
                <button
                  type="button"
                  className="btn btn-quiet grow"
                  onClick={() => setOpen({ kind: 'lock', account: row })}
                >
                  <Lock size={18} aria-hidden />
                  {t('lock.button')}
                </button>
                <button
                  type="button"
                  className="btn btn-quiet grow"
                  onClick={() => setOpen({ kind: 'edit', account: row })}
                >
                  <Pencil size={18} aria-hidden />
                  {t('edit')}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {open?.kind === 'edit' && (
        <AccountSheet account={open.account} onClose={() => setOpen(null)} onSaved={reload} />
      )}
      {open?.kind === 'lock' && (
        <LockSheet account={open.account} onClose={() => setOpen(null)} onLocked={reload} />
      )}
    </>
  )
}

function AccountSheet({
  account,
  onClose,
  onSaved,
}: {
  account: Account | null
  onClose: () => void
  onSaved: () => void
}) {
  const { t, explain } = useI18n()
  const toast = useToast()
  const [name, setName] = useState(account?.name ?? '')
  const [opening, setOpening] = useState(
    account ? amountInput(account.opening_balance_paise ?? 0) : '0',
  )
  const [active, setActive] = useState(account?.active ?? true)
  const [mistakes, setMistakes] = useState<{ name?: Key; opening?: Key }>({})
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const isLocked = !!account?.locked_through

  async function save(event: FormEvent<HTMLFormElement>, close: () => void) {
    event.preventDefault()
    const paise = parseAmount(opening)
    const found: typeof mistakes = {}
    if (!name.trim()) found.name = 'error.name'
    if (paise === null) found.opening = 'error.opening'
    else if (paise > MAX_PAISE) found.opening = 'error.amount_max'
    setMistakes(found)
    if (Object.keys(found).length) return focusFirstMistake(event.currentTarget)

    setBusy(true)
    setError(null)
    try {
      const body = { name, opening_balance_paise: paise }
      if (account) await api.patch(`/accounts/${account.id}`, { ...body, active })
      else await api.post('/accounts', body)
      toast('account.saved')
      onSaved()
      close()
    } catch (problem) {
      setError(problem)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet title={t(account ? 'account.edit' : 'account.add')} onClose={onClose}>
      {(close) => (
        <form onSubmit={(event) => save(event, close)} noValidate className="flex flex-col gap-4">
          <Field label={t('account.name')} error={mistakes.name && t(mistakes.name)}>
            {(input) => (
              <input
                {...input}
                name="account-name"
                className="input"
                maxLength={60}
                autoComplete="off"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </Field>
          <Field
            label={t('account.opening')}
            error={mistakes.opening && t(mistakes.opening)}
            hint={isLocked ? t('account.opening_locked') : undefined}
          >
            {(input) => (
              <input
                {...input}
                name="opening"
                className="input read-only:bg-sunken"
                inputMode="decimal"
                autoComplete="off"
                readOnly={isLocked}
                value={opening}
                onChange={(event) => setOpening(event.target.value)}
              />
            )}
          </Field>
          {account && (
            <Check
              label={t('account.active')}
              hint={t('account.active_hint')}
              checked={active}
              onChange={(event) => setActive(event.target.checked)}
            />
          )}
          {error !== null && <Problem>{explain(error)}</Problem>}
          <button className="btn btn-main" disabled={busy}>
            {t(busy ? 'saving' : 'save')}
          </button>
        </form>
      )}
    </Sheet>
  )
}

function LockSheet({
  account,
  onClose,
  onLocked,
}: {
  account: Account
  onClose: () => void
  onLocked: () => void
}) {
  const { t, explain, language } = useI18n()
  const toast = useToast()
  const lastMonth = periodRange('last_month').end
  const first = account.locked_through ? addDays(account.locked_through, 1) : FIRST_DAY
  const [through, setThrough] = useState(lastMonth >= first ? lastMonth : today())
  const [summary, setSummary] = useState<LockSummary | null>(null)
  const [agreed, setAgreed] = useState(false)
  const [mustAgree, setMustAgree] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

  async function run(work: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await work()
    } catch (problem) {
      setError(problem)
      if (problem instanceof ApiError && problem.code === 'LOCK_TOTALS_CHANGED') {
        // Show the new numbers and ask again.
        setSummary(problem.details.summary as LockSummary)
        setAgreed(false)
      }
    } finally {
      setBusy(false)
    }
  }

  const show = () =>
    run(async () =>
      setSummary(await api.get(`/accounts/${account.id}/lock-preview?through=${through}`)),
    )

  const lock = (close: () => void) => {
    setMustAgree(!agreed)
    if (!agreed || !summary) return
    const { opening_paise: _, ...seen } = summary
    void run(async () => {
      await api.post(`/accounts/${account.id}/lock`, seen)
      toast('lock.done')
      onLocked()
      close()
    })
  }

  const day = summary && formatDay(summary.through, language)
  const rows: [Key, number, string][] = summary
    ? [
        ['lock.opening', summary.opening_paise, ''],
        ['cash_in', summary.in_paise, 'text-in'],
        ['cash_out', summary.out_paise, 'text-out'],
        ['lock.closing', summary.closing_paise, 'text-xl'],
      ]
    : []

  return (
    <Sheet title={t('lock.title', { account: account.name })} onClose={onClose}>
      {(close) => (
        <div className="flex flex-col gap-4">
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault()
              void show()
            }}
          >
            <Field label={t('lock.date')}>
              {(input) => (
                <input
                  {...input}
                  type="date"
                  className="input"
                  required
                  min={first}
                  max={today()}
                  value={through}
                  onChange={(event) => {
                    setThrough(event.target.value)
                    setSummary(null)
                    setAgreed(false)
                  }}
                />
              )}
            </Field>
            {!summary && (
              <button className="btn btn-main" disabled={busy}>
                {t(busy ? 'loading' : 'lock.show')}
              </button>
            )}
          </form>

          {error !== null && <Problem>{explain(error)}</Problem>}
          {summary && day && (
            <>
              <dl className="divide-y divide-line">
                {rows.map(([label, paise, style]) => (
                  <div key={label} className="flex items-baseline justify-between gap-4 py-2">
                    <dt>{t(label)}</dt>
                    <dd>
                      <Money paise={paise} className={`font-semibold ${style}`} />
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="text-muted">{t('entries_count', { count: summary.count })}</p>
              <div className="rounded-lg bg-out-soft p-3">
                <p className="font-semibold">{t('lock.permanent')}</p>
                <p>{t('lock.permanent_hint', { date: day })}</p>
              </div>
              <Check
                label={t('lock.agree')}
                checked={agreed}
                aria-invalid={mustAgree && !agreed ? true : undefined}
                onChange={(event) => setAgreed(event.target.checked)}
              />
              {mustAgree && !agreed && (
                <p role="alert" className="text-sm font-medium text-out">
                  {t('lock.agree_first')}
                </p>
              )}
              <button
                type="button"
                className="btn btn-main"
                disabled={busy}
                onClick={() => lock(close)}
              >
                <Lock size={18} aria-hidden />
                {t(busy ? 'saving' : 'lock.do', { date: day })}
              </button>
            </>
          )}
        </div>
      )}
    </Sheet>
  )
}
