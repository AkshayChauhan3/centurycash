import { ExternalLink, Plus } from 'lucide-react'
import {
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
  type RefObject,
  useId,
  useRef,
  useState,
} from 'react'
import { Link } from 'react-router'
import { filterAccountsByType } from '../accounts'
import {
  type Account,
  api,
  type Entry,
  type EntryChange,
  type EntryContent,
  type EntryType,
  GENERAL_EXPENSE_ACCOUNT_ID,
  LEGACY_STANDALONE_ACCOUNT_ID,
  RECEIVABLE_ACCOUNT_ID,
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
  sanitizeAmountInput,
  today,
} from '../format'
import { type Key, useI18n } from '../i18n'
import { useMe } from '../session'
import { useData } from '../useData'
import { Field, focusFirstMistake, Money, Problem, Sheet, useToast } from './ui'

export type SheetTarget =
  | { type: EntryType; accountId?: string; lockedAccount?: boolean; defaultDate?: string }
  | { entry: Entry; lockedAccount?: boolean }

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

const AMOUNT_ALLOWED_KEYS = new Set([
  'Backspace',
  'Delete',
  'Tab',
  'Enter',
  'Escape',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
])

const isSpecialAccount = (id: string) =>
  id === GENERAL_EXPENSE_ACCOUNT_ID || id === RECEIVABLE_ACCOUNT_ID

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
  const rawStartAccount = 'entry' in target ? target.entry.account_id : target.accountId
  const startAccountId =
    rawStartAccount === LEGACY_STANDALONE_ACCOUNT_ID ? GENERAL_EXPENSE_ACCOUNT_ID : rawStartAccount
  const lockedAccount = Boolean(
    target.lockedAccount || (entry && isSpecialAccount(entry.account_id)),
  )
  const defaultDate = 'entry' in target ? target.entry.date : target.defaultDate ?? today()

  const title = entry
    ? t('entry.edit')
    : startAccountId === GENERAL_EXPENSE_ACCOUNT_ID
      ? t('account.add_general_expense')
      : startAccountId === RECEIVABLE_ACCOUNT_ID
        ? t('account.add_receivable')
        : t(type === 'in' ? 'entry.add_in' : 'entry.add_out')

  const account = entry ? accounts.find((row) => row.id === entry.account_id) : undefined
  const locked = !!entry && !!account?.locked_through && entry.date <= account.locked_through
  const closed =
    !!entry &&
    entry.account_id !== LEGACY_STANDALONE_ACCOUNT_ID &&
    !isSpecialAccount(entry.account_id) &&
    (locked || !account?.active)

  const activeAccounts = accounts.filter((row) => row.active)
  const [date, setDate] = useState(defaultDate)
  const [dateMistake, setDateMistake] = useState<Key>()
  const [lockedThrough, setLockedThrough] = useState<string | null>(
    () => activeAccounts.find((row) => row.id === startAccountId)?.locked_through ?? null,
  )
  const dateId = useId()
  const dateRef = useRef<HTMLInputElement>(null)
  const accountRef = useRef<HTMLSelectElement>(null)

  // Field 1: Date — pressing TAB jumps straight to Field 2 (Account) instead of stepping Day → Month → Year.
  const dateControl = !closed ? (
    <input
      ref={dateRef}
      id={dateId}
      name="date"
      type="date"
      required
      autoFocus={!entry}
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
      onKeyDown={(event) => {
        if (event.key === 'Tab' && !event.shiftKey) {
          event.preventDefault()
          accountRef.current?.focus()
        }
      }}
    />
  ) : undefined

  const viewPath =
    entry?.account_id === GENERAL_EXPENSE_ACCOUNT_ID ||
    entry?.account_id === LEGACY_STANDALONE_ACCOUNT_ID
      ? `/entries?account_id=${GENERAL_EXPENSE_ACCOUNT_ID}`
      : entry?.account_id === RECEIVABLE_ACCOUNT_ID
        ? `/entries?account_id=${RECEIVABLE_ACCOUNT_ID}`
        : entry
          ? `/entries?account_id=${encodeURIComponent(entry.account_id)}`
          : '/entries'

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
              lockedAccount={lockedAccount}
              accounts={activeAccounts}
              accountName={accountName}
              date={date}
              dateId={dateId}
              dateRef={dateRef}
              accountRef={accountRef}
              dateMistake={dateMistake}
              onDateMistake={setDateMistake}
              onLockedChange={setLockedThrough}
              onAccountCreated={onAccountCreated}
              onDone={(saved) => {
                onChanged(saved)
                // Keep the popup open after creating a new entry so consecutive entries can be added.
                // Close on delete or after editing an existing entry.
                if (entry || !saved) close()
              }}
            />
          )}
          {entry && (
            <div className="flex flex-wrap gap-3 border-t border-line pt-3 text-sm">
              <Link
                to={viewPath}
                onClick={close}
                className="inline-flex items-center gap-1 font-medium text-accent-text hover:underline"
              >
                {t('entry.view_account')}
                <ExternalLink size={14} aria-hidden />
              </Link>
              <Link
                to={`/reports?account_id=${encodeURIComponent(
                  entry.account_id === LEGACY_STANDALONE_ACCOUNT_ID
                    ? GENERAL_EXPENSE_ACCOUNT_ID
                    : entry.account_id,
                )}`}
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
    ...(entry.note ? ([['entry.description', entry.note]] as [Key, string][]) : []),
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

type Mistakes = Partial<Record<'amount' | 'account', Key>>

function EntryForm({
  entry,
  startType,
  startAccountId,
  lockedAccount,
  accounts,
  accountName,
  date,
  dateId,
  dateRef,
  accountRef,
  dateMistake,
  onDateMistake,
  onLockedChange,
  onAccountCreated,
  onDone,
}: {
  entry: Entry | null
  startType: EntryType
  startAccountId?: string
  lockedAccount: boolean
  accounts: Account[]
  accountName: (id: string) => string
  date: string
  dateId: string
  dateRef: RefObject<HTMLInputElement | null>
  accountRef: RefObject<HTMLSelectElement | null>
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
  const descriptionRef = useRef<HTMLInputElement>(null)

  const [id, setId] = useState(() => entry?.id ?? crypto.randomUUID())
  const [type, setType] = useState(startType)
  const [amount, setAmount] = useState(entry ? amountInput(entry.amount_paise) : '')
  const [description, setDescription] = useState(
    entry?.note || entry?.expense_name || '',
  )
  const [extraAccounts, setExtraAccounts] = useState<Account[]>([])
  const allAccounts = [
    ...accounts,
    ...extraAccounts.filter((item) => !accounts.some((a) => a.id === item.id)),
  ]

  // Ordinary accounts match their category; Debit dropdown also includes Special Debit Accounts (General Expense & Receivable Amount).
  const matchingAccounts = lockedAccount
    ? allAccounts.filter((row) => row.id === startAccountId)
    : filterAccountsByType(allAccounts, type)

  const legacyOriginal =
    !lockedAccount &&
    entry &&
    entry.type === type &&
    !matchingAccounts.some((row) => row.id === entry.account_id) &&
    !isSpecialAccount(entry.account_id)
      ? allAccounts.find((row) => row.id === entry.account_id)
      : undefined
  const dropdownAccounts = legacyOriginal ? [legacyOriginal, ...matchingAccounts] : matchingAccounts

  const initialAccount = (() => {
    if (lockedAccount && startAccountId) return startAccountId
    if (entry) {
      return entry.account_id === LEGACY_STANDALONE_ACCOUNT_ID
        ? GENERAL_EXPENSE_ACCOUNT_ID
        : entry.account_id
    }
    if (startAccountId && matchingAccounts.some((row) => row.id === startAccountId)) {
      return startAccountId
    }
    return matchingAccounts.length === 1 ? matchingAccounts[0].id : ''
  })()

  const [accountId, setAccountId] = useState(initialAccount)
  const [mistakes, setMistakes] = useState<Mistakes>({})
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)

  // Inline new account creator strictly assigned to the active entry category (admins only).
  const [addingAccount, setAddingAccount] = useState(false)
  const [newAccountName, setNewAccountName] = useState('')
  const [accountCreateError, setAccountCreateError] = useState<unknown>(null)
  const [creatingAccount, setCreatingAccount] = useState(false)

  function changeType(nextType: EntryType) {
    setType(nextType)
    setAddingAccount(false)
    setAccountCreateError(null)
    const nextMatching = filterAccountsByType(allAccounts, nextType)
    if (!nextMatching.some((row) => row.id === accountId)) {
      setAccountId(nextMatching.length === 1 ? nextMatching[0].id : '')
      onLockedChange(
        nextMatching.length === 1 ? nextMatching[0].locked_through ?? null : null,
      )
    }
    setMistakes((prev) => ({ ...prev, account: undefined }))
  }

  function selectAccount(nextId: string) {
    setAccountId(nextId)
    setMistakes((prev) => ({ ...prev, account: undefined }))
    if (!nextId) onLockedChange(null)
    else onLockedChange(allAccounts.find((row) => row.id === nextId)?.locked_through ?? null)
  }

  function handleAmountKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (AMOUNT_ALLOWED_KEYS.has(event.key) || event.key.length > 1) return
    const input = event.currentTarget
    const start = input.selectionStart ?? input.value.length
    const end = input.selectionEnd ?? input.value.length
    const next = input.value.slice(0, start) + event.key + input.value.slice(end)
    if (!/^\d*(\.\d{0,2})?$/.test(next)) event.preventDefault()
  }

  function handleAmountPaste(event: ClipboardEvent<HTMLInputElement>) {
    event.preventDefault()
    const input = event.currentTarget
    const start = input.selectionStart ?? input.value.length
    const end = input.selectionEnd ?? input.value.length
    const pasted = event.clipboardData.getData('text')
    const merged = sanitizeAmountInput(input.value.slice(0, start) + pasted + input.value.slice(end))
    setAmount(merged)
    if (mistakes.amount) setMistakes((prev) => ({ ...prev, amount: undefined }))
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
        category: type,
        opening_balance_paise: 0,
      })
      const newRow: Account = {
        id: created.id,
        name: trimmed,
        category: type,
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
    if (!accountId) found.account = 'error.account'
    if (!paise) found.amount = 'error.amount'
    else if (paise > MAX_PAISE) found.amount = 'error.amount_max'
    const badDate = !date || date > today() || date < FIRST_DAY ? 'error.date' : undefined
    setMistakes(found)
    onDateMistake(badDate)
    if (badDate) return document.getElementById(dateId)?.focus()
    if (!paise || Object.keys(found).length) return focusFirstMistake(event.currentTarget)

    const content: EntryContent = {
      account_id: accountId,
      type,
      amount_paise: paise,
      date,
      note: description.trim(),
    }
    void run(async () => {
      const saved = entry
        ? await api.patch<Entry>(`/entries/${id}`, { ...content, version: entry.version })
        : await api.post<Entry>('/entries', { ...content, id })
      if (entry) {
        toast('entry.saved')
        onDone(saved)
        return
      }
      // Creating a new entry: notify, keep popup open, reset fields & generate a fresh UUID for the next entry.
      toast('entry.created')
      setId(crypto.randomUUID())
      setDescription('')
      setAmount('')
      setAccountId(initialAccount)
      onLockedChange(
        initialAccount
          ? allAccounts.find((row) => row.id === initialAccount)?.locked_through ?? null
          : null,
      )
      setMistakes({})
      setError(null)
      onDateMistake(undefined)
      setAddingAccount(false)
      setNewAccountName('')
      setAccountCreateError(null)
      onDone(saved)
      requestAnimationFrame(() => {
        if (!lockedAccount && !initialAccount) accountRef.current?.focus()
        else descriptionRef.current?.focus()
      })
    })
  }

  const remove = () =>
    run(async () => {
      await api.delete(`/entries/${id}?version=${entry!.version}`)
      toast('entry.deleted')
      onDone(null)
    })

  const badgeText = isSpecialAccount(accountId)
    ? t('account.special_debit')
    : t(type === 'in' ? 'cash_in' : 'cash_out')

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-4">
      {dateMistake && (
        <p role="alert" className="text-sm font-medium text-out">
          {t(dateMistake)}
        </p>
      )}
      {entry && !lockedAccount && (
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
                onChange={() => changeType(kind)}
              />
              {t(kind === 'in' ? 'cash_in' : 'cash_out')}
            </label>
          ))}
        </fieldset>
      )}

      {/* Field 2: Account */}
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor={accountSelectId} className="font-medium">
            {t('entry.account')}{' '}
            <span className={`text-xs font-semibold ${type === 'in' ? 'text-in' : 'text-out'}`}>
              ({badgeText})
            </span>
          </label>
          {isAdmin && !lockedAccount && !addingAccount && (
            <button
              type="button"
              tabIndex={-1}
              className="inline-flex items-center gap-1 text-sm font-semibold text-accent-text hover:underline"
              onClick={() => {
                setAddingAccount(true)
                setAccountCreateError(null)
              }}
            >
              <Plus size={15} aria-hidden />
              {t(type === 'in' ? 'account.new_credit' : 'account.new_debit')}
            </button>
          )}
        </div>
        <select
          ref={accountRef}
          id={accountSelectId}
          name="account"
          className="input disabled:bg-sunken"
          disabled={lockedAccount}
          aria-invalid={mistakes.account ? true : undefined}
          value={accountId}
          onChange={(event) => selectAccount(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Tab' && event.shiftKey) {
              event.preventDefault()
              dateRef.current?.focus()
            } else if (event.key === 'Tab' && !event.shiftKey && !addingAccount) {
              event.preventDefault()
              descriptionRef.current?.focus()
            }
          }}
        >
          {lockedAccount ? (
            <option value={accountId}>{accountName(accountId)}</option>
          ) : (
            <>
              <option value="">
                {t(type === 'in' ? 'account.choose_credit' : 'account.choose_debit')}
              </option>
              {dropdownAccounts.map((row) => (
                <option key={row.id} value={row.id}>
                  {isSpecialAccount(row.id)
                    ? `${row.name} (${t('account.special_debit')})`
                    : row.name}
                </option>
              ))}
            </>
          )}
        </select>
        {!lockedAccount && !matchingAccounts.length && (
          <p className="text-sm text-muted">
            {t(type === 'in' ? 'account.no_credit_accounts' : 'account.no_debit_accounts')}
          </p>
        )}
        {mistakes.account && <p className="text-sm font-medium text-out">{t(mistakes.account)}</p>}
        {isAdmin && !lockedAccount && addingAccount && (
          <div className="mt-1 flex flex-col gap-2 rounded-lg border border-line bg-sunken p-3">
            <div className="flex gap-2">
              <input
                type="text"
                className="input uppercase"
                maxLength={60}
                autoComplete="off"
                placeholder={type === 'in' ? 'e.g. CASH SALES' : 'e.g. FUEL EXPENSES'}
                aria-label={t(type === 'in' ? 'account.new_credit' : 'account.new_debit')}
                value={newAccountName}
                onChange={(event) => {
                  setNewAccountName(event.target.value.toUpperCase())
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

      {/* Field 3: Description */}
      <Field label={t('entry.description')}>
        {(input) => (
          <input
            {...input}
            ref={descriptionRef}
            name="description"
            type="text"
            className="input"
            maxLength={500}
            autoComplete="off"
            placeholder={t('entry.description_placeholder')}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Tab' && event.shiftKey) {
                event.preventDefault()
                if (lockedAccount) dateRef.current?.focus()
                else accountRef.current?.focus()
              }
            }}
          />
        )}
      </Field>

      {/* Field 4: Amount (strict numeric & decimal input only) */}
      <Field label={t('entry.amount')} error={mistakes.amount && t(mistakes.amount)}>
        {(input) => (
          <input
            {...input}
            name="amount"
            type="text"
            className="input py-3 text-3xl font-semibold"
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            onKeyDown={handleAmountKeyDown}
            onPaste={handleAmountPaste}
            onChange={(event) => {
              setAmount(sanitizeAmountInput(event.target.value))
              if (mistakes.amount) setMistakes((prev) => ({ ...prev, amount: undefined }))
            }}
          />
        )}
      </Field>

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
                account: accountName(change.before.account_id),
              })}
              {change.before.note && ` · ${change.before.note}`}
            </p>
          </li>
        ))}
      </ol>
    </section>
  )
}
