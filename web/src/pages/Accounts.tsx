import {
  ArrowDownLeft,
  ArrowUpRight,
  FileSpreadsheet,
  Lock,
  NotebookText,
  Pencil,
  Plus,
  Scale,
  Trash2,
} from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { Link } from 'react-router'
import { splitAccountsByCategory } from '../accounts'
import {
  type Account,
  api,
  ApiError,
  type EntryType,
  GENERAL_EXPENSE_ACCOUNT_ID,
  type LockSummary,
  RECEIVABLE_ACCOUNT_ID,
} from '../api'
import { EntrySheet } from '../components/EntrySheet'
import {
  Balance,
  Check,
  Empty,
  Field,
  focusFirstMistake,
  Money,
  Problem,
  Sheet,
  useToast,
  Waiting,
} from '../components/ui'
import {
  addDays,
  amountInput,
  FIRST_DAY,
  formatDay,
  MAX_PAISE,
  parseAmount,
  periodRange,
  today,
} from '../format'
import { type Key, useI18n } from '../i18n'
import { useMe } from '../session'
import { useData } from '../useData'

type Open =
  | { kind: 'edit'; account: Account | null; defaultCategory?: EntryType }
  | { kind: 'lock'; account: Account }
  | { kind: 'delete'; account: Account }
  | { kind: 'entry'; type: EntryType; accountId: string; lockedAccount?: boolean }

type CategoryTab = 'all' | 'in' | 'out'

export function AccountsPage() {
  const { t, language } = useI18n()
  const isAdmin = useMe().role === 'admin'
  const { data, error, reload } = useData<Account[]>('/accounts')
  const [open, setOpen] = useState<Open | null>(null)
  const [tab, setTab] = useState<CategoryTab>('all')

  const groups = splitAccountsByCategory(data ?? [])
  const specialAccounts = groups.specialDebit
  const generalExp = specialAccounts.find((a) => a.id === GENERAL_EXPENSE_ACCOUNT_ID)
  const receivable = specialAccounts.find((a) => a.id === RECEIVABLE_ACCOUNT_ID)
  const showSpecial = tab === 'all' || tab === 'out'
  const visible =
    tab === 'in'
      ? groups.credit
      : tab === 'out'
        ? groups.regularDebit
        : [...groups.credit, ...groups.regularDebit]
  const totalCount = groups.credit.length + groups.regularDebit.length + 2
  const debitCount = groups.regularDebit.length + 2

  const addButtons = (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        className="btn btn-out"
        onClick={() => setOpen({ kind: 'edit', account: null, defaultCategory: 'out' })}
      >
        <Plus size={20} aria-hidden />
        {t('account.add_expense_account')}
      </button>
      <button
        type="button"
        className="btn btn-main"
        onClick={() => setOpen({ kind: 'edit', account: null })}
      >
        <Plus size={20} aria-hidden />
        {t('account.add')}
      </button>
    </div>
  )

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t('nav.accounts')}</h1>
        {addButtons}
      </div>

      {data && (
        <div role="tablist" aria-label={t('account.category')} className="flex flex-wrap gap-2">
          {(
            [
              ['all', `${t('all')} (${totalCount})`],
              ['in', `${t('account.category_credit')} (${groups.credit.length})`],
              ['out', `${t('account.category_debit')} (${debitCount})`],
            ] as [CategoryTab, string][]
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              className={`btn ${
                tab === value
                  ? value === 'in'
                    ? 'btn-in border border-current'
                    : value === 'out'
                      ? 'btn-out border border-current'
                      : 'btn-main border border-current'
                  : 'btn-quiet'
              }`}
              onClick={() => setTab(value)}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {!data ? (
        <Waiting error={error} retry={reload} />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {showSpecial && (
            <>
              <li className="panel flex min-w-0 flex-col gap-4 border-out/30 bg-out-soft/20 p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold">
                        <Link
                          to={`/entries?account_id=${GENERAL_EXPENSE_ACCOUNT_ID}`}
                          className="underline decoration-line underline-offset-4 hover:decoration-out"
                        >
                          {t('account.category_general_expense')}
                        </Link>
                      </h2>
                      <span className="rounded-full bg-out-soft px-2 py-0.5 text-xs font-semibold text-out">
                        {t('account.special_debit')}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-muted">{t('account.general_expense_hint')}</p>
                  </div>
                  <Money
                    paise={Math.abs(generalExp?.balance_paise ?? 0)}
                    className="shrink-0 text-xl font-semibold text-out"
                  />
                </div>
                <div className="mt-auto flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn btn-out grow"
                    onClick={() =>
                      setOpen({
                        kind: 'entry',
                        type: 'out',
                        accountId: GENERAL_EXPENSE_ACCOUNT_ID,
                        lockedAccount: true,
                      })
                    }
                  >
                    <ArrowUpRight size={18} aria-hidden />
                    {t('account.add_general_expense')}
                  </button>
                  <Link
                    to={`/entries?account_id=${GENERAL_EXPENSE_ACCOUNT_ID}`}
                    className="btn btn-quiet grow"
                  >
                    <NotebookText size={18} aria-hidden />
                    {t('account.view_ledger')}
                  </Link>
                  <Link to={`/reports?account_id=${GENERAL_EXPENSE_ACCOUNT_ID}`} className="btn btn-quiet grow">
                    <FileSpreadsheet size={18} aria-hidden />
                    {t('account.view_report')}
                  </Link>
                </div>
              </li>

              <li className="panel flex min-w-0 flex-col gap-4 border-accent/30 bg-accent-soft/20 p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold">
                        <Link
                          to={`/entries?account_id=${RECEIVABLE_ACCOUNT_ID}`}
                          className="underline decoration-line underline-offset-4 hover:decoration-accent"
                        >
                          {t('account.category_receivable')}
                        </Link>
                      </h2>
                      <span className="rounded-full bg-out-soft px-2 py-0.5 text-xs font-semibold text-out">
                        {t('account.special_debit')}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-muted">{t('account.receivable_hint')}</p>
                  </div>
                  <Money
                    paise={Math.abs(receivable?.balance_paise ?? 0)}
                    className="shrink-0 text-xl font-semibold text-accent-text"
                  />
                </div>
                <div className="mt-auto flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn btn-main grow"
                    onClick={() =>
                      setOpen({
                        kind: 'entry',
                        type: 'out',
                        accountId: RECEIVABLE_ACCOUNT_ID,
                        lockedAccount: true,
                      })
                    }
                  >
                    <Scale size={18} aria-hidden />
                    {t('account.add_receivable')}
                  </button>
                  <Link
                    to={`/entries?account_id=${RECEIVABLE_ACCOUNT_ID}`}
                    className="btn btn-quiet grow"
                  >
                    <NotebookText size={18} aria-hidden />
                    {t('account.view_ledger')}
                  </Link>
                  <Link to={`/reports?account_id=${RECEIVABLE_ACCOUNT_ID}`} className="btn btn-quiet grow">
                    <FileSpreadsheet size={18} aria-hidden />
                    {t('account.view_report')}
                  </Link>
                </div>
              </li>
            </>
          )}

          {visible.map((row) => {
            const isCredit = row.category === 'in'
            const EntryIcon = isCredit ? ArrowDownLeft : ArrowUpRight
            return (
              <li key={row.id} className="panel flex min-w-0 flex-col gap-4 p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold wrap-anywhere">
                        <Link
                          to={`/entries?account_id=${encodeURIComponent(row.id)}`}
                          className="underline decoration-line underline-offset-4 hover:decoration-accent"
                        >
                          {row.name}
                        </Link>
                      </h2>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                          isCredit ? 'bg-in-soft text-in' : 'bg-out-soft text-out'
                        }`}
                      >
                        {t(isCredit ? 'cash_in' : 'cash_out')}
                      </span>
                    </div>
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
                <div className="mt-auto flex flex-wrap gap-2">
                  {row.active && (
                    <button
                      type="button"
                      className={`btn grow ${isCredit ? 'btn-in' : 'btn-out'}`}
                      onClick={() =>
                        setOpen({
                          kind: 'entry',
                          type: row.category === 'in' ? 'in' : 'out',
                          accountId: row.id,
                        })
                      }
                    >
                      <EntryIcon size={18} aria-hidden />
                      {t(isCredit ? 'account.add_credit' : 'account.add_expense')}
                    </button>
                  )}
                  <Link
                    to={`/reports?account_id=${encodeURIComponent(row.id)}`}
                    className="btn btn-quiet grow"
                  >
                    <FileSpreadsheet size={18} aria-hidden />
                    {t('account.view_report')}
                  </Link>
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
                  {isAdmin && !row.system && !row.locked_through && (
                    <button
                      type="button"
                      className="btn btn-quiet grow text-out"
                      onClick={() => setOpen({ kind: 'delete', account: row })}
                    >
                      <Trash2 size={18} aria-hidden />
                      {t('account.delete')}
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {data && !visible.length && tab === 'in' && (
        <Empty
          title={t('account.no_credit_accounts')}
          hint={t('account.category_hint')}
        >
          <button
            type="button"
            className="btn btn-in"
            onClick={() => setOpen({ kind: 'edit', account: null, defaultCategory: 'in' })}
          >
            <Plus size={18} aria-hidden />
            {t('account.new_credit')}
          </button>
        </Empty>
      )}
      {open?.kind === 'edit' && (
        <AccountSheet
          account={open.account}
          defaultCategory={open.defaultCategory}
          onClose={() => setOpen(null)}
          onSaved={reload}
        />
      )}
      {open?.kind === 'lock' && (
        <LockSheet account={open.account} onClose={() => setOpen(null)} onLocked={reload} />
      )}
      {open?.kind === 'delete' && (
        <DeleteAccountSheet
          account={open.account}
          onClose={() => setOpen(null)}
          onDeleted={reload}
        />
      )}
      {open?.kind === 'entry' && data && (
        <EntrySheet
          target={{
            type: open.type,
            accountId: open.accountId,
            lockedAccount: open.lockedAccount,
          }}
          accounts={data}
          accountName={(id) =>
            id === GENERAL_EXPENSE_ACCOUNT_ID
              ? t('account.category_general_expense')
              : id === RECEIVABLE_ACCOUNT_ID
                ? t('account.category_receivable')
                : data.find((item) => item.id === id)?.name ?? '—'
          }
          onClose={() => setOpen(null)}
          onAccountCreated={reload}
          onChanged={reload}
        />
      )}
    </>
  )
}

function AccountSheet({
  account,
  defaultCategory,
  onClose,
  onSaved,
}: {
  account: Account | null
  defaultCategory?: EntryType
  onClose: () => void
  onSaved: () => void
}) {
  const { t, explain } = useI18n()
  const toast = useToast()
  const [name, setName] = useState(account?.name ?? '')
  const [category, setCategory] = useState<EntryType | ''>(
    account && (account.category === 'in' || account.category === 'out')
      ? account.category
      : defaultCategory ?? '',
  )
  const [opening, setOpening] = useState(
    account ? amountInput(account.opening_balance_paise ?? 0) : '0',
  )
  const [active, setActive] = useState(account?.active ?? true)
  const [mistakes, setMistakes] = useState<{ name?: Key; category?: Key; opening?: Key }>({})
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const [askingDelete, setAskingDelete] = useState(false)
  const isLocked = !!account?.locked_through

  async function remove(close: () => void) {
    if (!account) return
    setBusy(true)
    setError(null)
    try {
      await api.delete(`/accounts/${account.id}`)
      toast('account.deleted')
      onSaved()
      close()
    } catch (problem) {
      setError(problem)
      setAskingDelete(false)
    } finally {
      setBusy(false)
    }
  }

  async function save(event: FormEvent<HTMLFormElement>, close: () => void) {
    event.preventDefault()
    const paise = parseAmount(opening)
    const found: typeof mistakes = {}
    if (!name.trim()) found.name = 'error.name'
    if (category !== 'in' && category !== 'out') found.category = 'error.category'
    if (paise === null) found.opening = 'error.opening'
    else if (paise > MAX_PAISE) found.opening = 'error.amount_max'
    setMistakes(found)
    if (Object.keys(found).length) return focusFirstMistake(event.currentTarget)

    setBusy(true)
    setError(null)
    try {
      const body = { name, category, opening_balance_paise: paise }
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
    <Sheet
      title={t(
        account
          ? 'account.edit'
          : defaultCategory === 'out'
            ? 'account.add_expense_account'
            : 'account.add',
      )}
      onClose={onClose}
    >
      {(close) => (
        <form onSubmit={(event) => save(event, close)} noValidate className="flex flex-col gap-4">
          <fieldset>
            <legend className="mb-1.5 font-medium">{t('account.category')}</legend>
            <div className="grid grid-cols-2 gap-2">
              {(['in', 'out'] as const).map((kind) => {
                const selected = category === kind
                return (
                  <label
                    key={kind}
                    className={`btn border has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent-text ${
                      selected
                        ? kind === 'in'
                          ? 'btn-in border-in'
                          : 'btn-out border-out'
                        : 'border-control bg-surface text-ink'
                    }`}
                  >
                    <input
                      type="radio"
                      name="category"
                      className="sr-only"
                      checked={selected}
                      aria-invalid={mistakes.category ? true : undefined}
                      onChange={() => {
                        setCategory(kind)
                        if (mistakes.category) {
                          setMistakes((prev) => ({ ...prev, category: undefined }))
                        }
                      }}
                    />
                    {kind === 'in' ? (
                      <ArrowDownLeft size={18} aria-hidden />
                    ) : (
                      <ArrowUpRight size={18} aria-hidden />
                    )}
                    {t(kind === 'in' ? 'cash_in' : 'cash_out')}
                  </label>
                )
              })}
            </div>
            <p className="mt-1.5 text-sm text-muted">
              {t(account && category !== account.category ? 'account.category_change_warn' : 'account.category_hint')}
            </p>
            {mistakes.category && (
              <p role="alert" className="mt-1 text-sm font-medium text-out">
                {t(mistakes.category)}
              </p>
            )}
          </fieldset>

          <Field label={t('account.name')} error={mistakes.name && t(mistakes.name)}>
            {(input) => (
              <input
                {...input}
                name="account-name"
                className="input uppercase"
                maxLength={60}
                autoComplete="off"
                value={name}
                onChange={(event) => setName(event.target.value.toUpperCase())}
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
          {askingDelete ? (
            <div className="flex flex-col gap-3 rounded-lg bg-sunken p-3">
              <p className="font-medium">{t('account.delete_ask')}</p>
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
              {account && !account.system && !isLocked && (
                <button
                  type="button"
                  className="btn btn-quiet grow text-out"
                  disabled={busy}
                  onClick={() => setAskingDelete(true)}
                >
                  {t('account.delete')}
                </button>
              )}
            </div>
          )}
        </form>
      )}
    </Sheet>
  )
}

function DeleteAccountSheet({
  account,
  onClose,
  onDeleted,
}: {
  account: Account
  onClose: () => void
  onDeleted: () => void
}) {
  const { t, explain } = useI18n()
  const toast = useToast()
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

  async function remove(close: () => void) {
    setBusy(true)
    setError(null)
    try {
      await api.delete(`/accounts/${account.id}`)
      toast('account.deleted')
      onDeleted()
      close()
    } catch (problem) {
      setError(problem)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet title={t('account.delete')} onClose={onClose}>
      {(close) => (
        <div className="flex flex-col gap-4">
          <div className="rounded-lg bg-sunken p-3">
            <p className="font-semibold wrap-anywhere">{account.name}</p>
            <p className="mt-1 text-sm text-muted">{t('account.delete_ask')}</p>
          </div>
          {error !== null && <Problem>{explain(error)}</Problem>}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className="btn btn-out grow"
              disabled={busy}
              onClick={() => void remove(close)}
            >
              <Trash2 size={18} aria-hidden />
              {t('entry.delete_yes')}
            </button>
            <button
              type="button"
              className="btn btn-quiet grow"
              disabled={busy}
              onClick={close}
            >
              {t('cancel')}
            </button>
          </div>
        </div>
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
