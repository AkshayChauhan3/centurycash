import { ExternalLink, Plus } from 'lucide-react'
import { type FormEvent, useId, useState } from 'react'
import { Link } from 'react-router'
import {
  type Account,
  api,
  type Entry,
  type EntryChange,
  type EntryContent,
  type EntryType,
  STANDALONE_ACCOUNT_ID,
} from '../api'
import {
  addDays,
  amountInput,
  FIRST_DAY,
  formatDay,
  formatMoment,
  formatMoney,
  MAX_PAISE,
  parseAmount,
  today,
} from '../format'
import { type Key, useI18n } from '../i18n'
import { useMe } from '../session'
import { useData } from '../useData'
import { Field, focusFirstMistake, Money, Problem, Sheet, useToast } from './ui'

export type SheetTarget = { type: EntryType; accountId?: string } | { entry: Entry }

type Props = {
  target: SheetTarget
  accounts: Account[]
  accountName: (id: string) => string
  onClose: () => void
  /** Called with the entry after a save, or null after a delete. */
  onChanged: (entry: Entry | null) => void
  /** Called when an admin creates a new account right inside this sheet. */
  onAccountCreated?: () => void
}

export function EntrySheet({
  target,
  accounts,
  accountName,
  onClose,
  onChanged,
  onAccountCreated,
}: Props) {
  const { t } = useI18n()
  const entry = 'entry' in target ? target.entry : null
  const type = 'entry' in target ? target.entry.type : target.type
  const startAccountId = 'entry' in target ? target.entry.account_id : target.accountId
  const isStandalone = entry?.account_id === STANDALONE_ACCOUNT_ID
  const title = entry ? t('entry.edit') : t(type === 'in' ? 'entry.add_in' : 'entry.add_out')
  const account = entry && !isStandalone ? accounts.find((row) => row.id === entry.account_id) : undefined
  const locked = !!entry && !isStandalone && !!account?.locked_through && entry.date <= account.locked_through
  const closed = !!entry && !isStandalone && (locked || !account?.active)

  const activeAccounts = accounts.filter((row) => row.active)
  const [date, setDate] = useState(entry?.date ?? today())
  const [dateMistake, setDateMistake] = useState<Key>()
  const [lockedThrough, setLockedThrough] = useState<string | null>(
    () => activeAccounts.find((row) => row.id === startAccountId)?.locked_through ?? null,
  )
  const dateId = useId()

  // Single mandatory Date control rendered right beside the title ("Add credit" / "Add debit" / "Edit entry").
  const dateControl = !closed ? (
    <input
      id={dateId}
      name="date"
      type="date"
      required
      aria-label={t('entry.date')}
      aria-invalid={dateMistake ? true : undefined}
      className="min-h-9 rounded-lg border border-control bg-surface px-2.5 py-1 text-sm font-medium text-ink aria-invalid:border-out"
      min={lockedThrough ? addDays(lockedThrough, 1) : FIRST_DAY}
      max={today()}
      value={date}
      onChange={(event) => {
        setDate(event.target.value)
        if (dateMistake) setDateMistake(undefined)
      }}
    />
  ) : undefined

  return (
    <Sheet title={title} headerExtra={dateControl} onClose={onClose}>
      {(close) => (
        <div className="flex flex-col gap-6">
          {entry && closed ? (
            <ClosedEntry entry={entry} accountName={accountName} locked={locked} />
          ) : (
            <EntryForm
              entry={entry}
              startType={type}
              startAccountId={startAccountId}
              accounts={activeAccounts}
              date={date}
              dateId={dateId}
              dateMistake={dateMistake}
              onDateMistake={setDateMistake}
              onLockedChange={setLockedThrough}
              onAccountCreated={onAccountCreated}
              onDone={(saved) => {
                onChanged(saved)
                close()
              }}
            />
          )}
          {entry && (
            <div className="flex flex-wrap gap-3 border-t border-line pt-3 text-sm">
              <Link
                to={`/entries?account_id=${encodeURIComponent(entry.account_id)}`}
                onClick={close}
                className="inline-flex items-center gap-1 font-medium text-accent-text hover:underline"
              >
                {t('entry.view_account')}
                <ExternalLink size={14} aria-hidden />
              </Link>
              <Link
                to={`/reports?account_id=${encodeURIComponent(entry.account_id)}`}
                onClick={close}
                className="inline-flex items-center gap-1 font-medium text-accent-text hover:underline"
              >
                {t('entry.view_report')}
                <ExternalLink size={14} aria-hidden />
              </Link>
            </div>
          )}
          {entry && entry.version > 1 && <History entry={entry} accountName={accountName} />}
        </div>
      )}
    </Sheet>
  )
}

function ClosedEntry({
  entry,
  accountName,
  locked,
}: {
  entry: Entry
  accountName: (id: string) => string
  locked: boolean
}) {
  const { t, language } = useI18n()
  const rows: [Key, string][] = [
    ['entry.account', accountName(entry.account_id)],
    ['entry.date', formatDay(entry.date, language)],
  ]
  return (
    <>
      <p className="rounded-lg bg-sunken p-3">
        {t(locked ? 'entry.locked_why' : 'entry.cannot_change')}
      </p>
      <div>
        <p className="font-medium">{t(entry.type === 'in' ? 'cash_in' : 'cash_out')}</p>
        <Money
          paise={entry.amount_paise}
          className={`text-3xl font-semibold ${entry.type === 'in' ? 'text-in' : 'text-out'}`}
        />
      </div>
      <dl className="flex flex-col gap-3">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm text-muted">{t(label)}</dt>
            <dd className="wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}

type Mistakes = Partial<Record<'amount' | 'account' | 'expenseName', Key>>

function EntryForm({
  entry,
  startType,
  startAccountId,
  accounts,
  date,
  dateId,
  dateMistake,
  onDateMistake,
  onLockedChange,
  onAccountCreated,
  onDone,
}: {
  entry: Entry | null
  startType: EntryType
  startAccountId?: string
  accounts: Account[]
  date: string
  dateId: string
  dateMistake?: Key
  onDateMistake: (mistake?: Key) => void
  onLockedChange: (lockedThrough: string | null) => void
  onAccountCreated?: () => void
  onDone: (entry: Entry | null) => void
}) {
  const { t, explain } = useI18n()
  const isAdmin = useMe().role === 'admin'
  const toast = useToast()
  const accountSelectId = useId()
  const [id] = useState(() => entry?.id ?? crypto.randomUUID())
  const [type, setType] = useState(startType)
  const [amount, setAmount] = useState(entry ? amountInput(entry.amount_paise) : '')
  const [extraAccounts, setExtraAccounts] = useState<Account[]>([])
  const allAccounts = [
    ...accounts,
    ...extraAccounts.filter((item) => !accounts.some((a) => a.id === item.id)),
  ]
  const [accountId, setAccountId] = useState(
    entry?.account_id ??
      startAccountId ??
      (allAccounts.length === 0 ? STANDALONE_ACCOUNT_ID : allAccounts.length === 1 ? allAccounts[0].id : STANDALONE_ACCOUNT_ID),
  )
  const [expenseName, setExpenseName] = useState(entry?.expense_name ?? '')
  const [mistakes, setMistakes] = useState<Mistakes>({})
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)

  // Inline "New account" creator inside the Account section (admins only).
  const [addingAccount, setAddingAccount] = useState(false)
  const [newAccountName, setNewAccountName] = useState('')
  const [accountCreateError, setAccountCreateError] = useState<unknown>(null)
  const [creatingAccount, setCreatingAccount] = useState(false)

  const isStandalone = accountId === STANDALONE_ACCOUNT_ID

  function selectAccount(nextId: string) {
    setAccountId(nextId)
    setMistakes((prev) => ({ ...prev, account: undefined, expenseName: undefined }))
    if (nextId === STANDALONE_ACCOUNT_ID) onLockedChange(null)
    else onLockedChange(allAccounts.find((row) => row.id === nextId)?.locked_through ?? null)
  }

  async function createAccount() {
    const trimmed = newAccountName.trim()
    if (!trimmed) {
      setAccountCreateError(new Error('name'))
      return
    }
    setCreatingAccount(true)
    setAccountCreateError(null)
    try {
      const created = await api.post<{ id: string }>('/accounts', {
        name: trimmed,
        opening_balance_paise: 0,
      })
      const newRow: Account = {
        id: created.id,
        name: trimmed,
        active: true,
        locked_through: null,
        opening_balance_paise: 0,
      }
      setExtraAccounts((prev) => [...prev, newRow])
      setAccountId(created.id)
      onLockedChange(null)
      setNewAccountName('')
      setAddingAccount(false)
      toast('account.saved')
      onAccountCreated?.()
    } catch (problem) {
      setAccountCreateError(problem)
    } finally {
      setCreatingAccount(false)
    }
  }

  async function run(work: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await work()
    } catch (problem) {
      setError(problem)
    } finally {
      setBusy(false)
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const paise = parseAmount(amount)
    const found: Mistakes = {}
    if (!paise) found.amount = 'error.amount'
    else if (paise > MAX_PAISE) found.amount = 'error.amount_max'
    if (!accountId) found.account = 'error.account'
    if (isStandalone && !expenseName.trim()) found.expenseName = 'error.expense_name'
    const badDate = !date || date > today() || date < FIRST_DAY ? 'error.date' : undefined
    setMistakes(found)
    onDateMistake(badDate)
    if (!paise || Object.keys(found).length) return focusFirstMistake(event.currentTarget)
    if (badDate) return document.getElementById(dateId)?.focus()

    // Preserve any historical note on existing entries when editing; new entries leave it empty.
    const content: EntryContent = {
      account_id: accountId,
      ...(isStandalone && { expense_name: expenseName.trim() }),
      type,
      amount_paise: paise,
      date,
      note: entry?.note ?? '',
    }
    void run(async () => {
      const saved = entry
        ? await api.patch<Entry>(`/entries/${id}`, { ...content, version: entry.version })
        : await api.post<Entry>('/entries', { ...content, id })
      toast('entry.saved')
      onDone(saved)
    })
  }

  const remove = () =>
    run(async () => {
      await api.delete(`/entries/${id}?version=${entry!.version}`)
      toast('entry.deleted')
      onDone(null)
    })

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-4">
      {dateMistake && (
        <p role="alert" className="text-sm font-medium text-out">
          {t(dateMistake)}
        </p>
      )}
      {entry && (
        <fieldset className="grid grid-cols-2 gap-1 rounded-lg bg-sunken p-1">
          <legend className="sr-only">{t('entry.type')}</legend>
          {(['in', 'out'] as const).map((kind) => (
            <label
              key={kind}
              className={`btn px-2 has-focus-visible:outline-2 has-focus-visible:outline-accent-text ${
                type === kind ? `border border-current ${kind === 'in' ? 'btn-in' : 'btn-out'}` : ''
              }`}
            >
              <input
                type="radio"
                name="type"
                className="sr-only"
                checked={type === kind}
                onChange={() => setType(kind)}
              />
              {t(kind === 'in' ? 'cash_in' : 'cash_out')}
            </label>
          ))}
        </fieldset>
      )}
      <Field label={t('entry.amount')} error={mistakes.amount && t(mistakes.amount)}>
        {(input) => (
          <input
            {...input}
            name="amount"
            className="input py-3 text-3xl font-semibold"
            inputMode="decimal"
            autoComplete="off"
            autoFocus={!entry}
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        )}
      </Field>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor={accountSelectId} className="font-medium">
            {t('entry.account')}
          </label>
          {isAdmin && !addingAccount && (
            <button
              type="button"
              className="inline-flex items-center gap-1 text-sm font-semibold text-accent-text hover:underline"
              onClick={() => {
                setAddingAccount(true)
                setAccountCreateError(null)
              }}
            >
              <Plus size={15} aria-hidden />
              {t('entry.new_expense')}
            </button>
          )}
        </div>
        <select
          id={accountSelectId}
          name="account"
          className="input"
          aria-invalid={mistakes.account ? true : undefined}
          value={accountId}
          onChange={(event) => selectAccount(event.target.value)}
        >
          <option value={STANDALONE_ACCOUNT_ID}>{t('account.standalone_option')}</option>
          {allAccounts.map((row) => (
            <option key={row.id} value={row.id}>
              {row.name}
            </option>
          ))}
        </select>
        {mistakes.account && <p className="text-sm font-medium text-out">{t(mistakes.account)}</p>}
        {isAdmin && addingAccount && (
          <div className="mt-1 flex flex-col gap-2 rounded-lg border border-line bg-sunken p-3">
            <div className="flex gap-2">
              <input
                type="text"
                className="input"
                maxLength={60}
                autoComplete="off"
                placeholder={t('entry.new_expense_placeholder')}
                aria-label={t('entry.new_expense')}
                value={newAccountName}
                onChange={(event) => {
                  setNewAccountName(event.target.value)
                  if (accountCreateError) setAccountCreateError(null)
                }}
              />
              <button
                type="button"
                className="btn btn-main shrink-0"
                disabled={creatingAccount}
                onClick={() => void createAccount()}
              >
                {t('entry.create_expense')}
              </button>
              <button
                type="button"
                className="btn btn-quiet shrink-0"
                disabled={creatingAccount}
                onClick={() => {
                  setAddingAccount(false)
                  setNewAccountName('')
                  setAccountCreateError(null)
                }}
              >
                {t('cancel')}
              </button>
            </div>
            {accountCreateError !== null && (
              <p role="alert" className="text-sm font-medium text-out">
                {accountCreateError instanceof Error && accountCreateError.message === 'name'
                  ? t('error.name')
                  : explain(accountCreateError)}
              </p>
            )}
          </div>
        )}
      </div>

      {isStandalone && (
        <Field
          label={t('account.expense_name')}
          hint={t('account.standalone_hint')}
          error={mistakes.expenseName && t(mistakes.expenseName)}
        >
          {(input) => (
            <input
              {...input}
              name="expense-name"
              type="text"
              className="input"
              maxLength={60}
              autoComplete="off"
              placeholder={t('account.expense_name_placeholder')}
              value={expenseName}
              onChange={(event) => {
                setExpenseName(event.target.value)
                if (mistakes.expenseName) setMistakes((prev) => ({ ...prev, expenseName: undefined }))
              }}
            />
          )}
        </Field>
      )}

      {error !== null && <Problem>{explain(error)}</Problem>}
      {asking ? (
        <div className="flex flex-col gap-3 rounded-lg bg-sunken p-3">
          <p className="font-medium">{t('entry.delete_ask')}</p>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn btn-out grow" disabled={busy} onClick={remove}>
              {t('entry.delete_yes')}
            </button>
            <button type="button" className="btn btn-quiet grow" onClick={() => setAsking(false)}>
              {t('cancel')}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-3">
          <button
            className={`btn grow-3 ${type === 'in' ? 'btn-in' : 'btn-out'}`}
            disabled={busy}
          >
            {t(busy ? 'saving' : 'save')}
          </button>
          {entry && (
            <button
              type="button"
              className="btn btn-quiet grow"
              disabled={busy}
              onClick={() => setAsking(true)}
            >
              {t('entry.delete')}
            </button>
          )}
        </div>
      )}
    </form>
  )
}

function History({ entry, accountName }: { entry: Entry; accountName: (id: string) => string }) {
  const { t, language } = useI18n()
  const { data } = useData<EntryChange[]>(`/entries/${entry.id}/history`)
  if (!data) return null
  return (
    <section className="border-t border-line pt-4">
      <h3 className="font-semibold">{t('entry.history')}</h3>
      <ol className="mt-2 flex flex-col gap-3">
        {data.toReversed().map((change) => (
          <li key={change.version} className="text-sm">
            <p>
              {t('entry.changed_by', {
                name: change.by_name,
                when: formatMoment(change.at, language),
              })}
            </p>
            <p className="wrap-anywhere text-muted">
              {t('entry.was', {
                amount: `${t(change.before.type === 'in' ? 'cash_in' : 'cash_out')} ${formatMoney(change.before.amount_paise)}`,
                date: formatDay(change.before.date, language),
                account:
                  change.before.account_id === STANDALONE_ACCOUNT_ID
                    ? change.before.expense_name || t('account.standalone_short')
                    : accountName(change.before.account_id),
              })}
            </p>
          </li>
        ))}
      </ol>
    </section>
  )
}
