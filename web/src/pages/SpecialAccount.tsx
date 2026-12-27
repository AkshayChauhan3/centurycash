import { ArrowUpRight, FileSpreadsheet, Plus, Save, Trash2 } from 'lucide-react'
import { type ClipboardEvent, type KeyboardEvent, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import {
  type Account,
  api,
  type DailyFixedSheet,
  type Entry,
  type EntryPage,
  GENERAL_EXPENSE_ACCOUNT_ID,
  type HisabRow,
  query,
  RECEIVABLE_ACCOUNT_ID,
  type Totals,
  type User,
} from '../api'
import { EntryList } from '../components/EntryList'
import { EntrySheet } from '../components/EntrySheet'
import { Empty, Field, Money, Problem, useToast, Waiting } from '../components/ui'
import { amountInput, FIRST_DAY, formatDay, parseAmount, sanitizeAmountInput, today } from '../format'
import { useI18n } from '../i18n'
import { useMe } from '../session'
import { useData } from '../useData'

type EditableRow = { label: string; amount: string }

const ALLOWED_KEYS = new Set([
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

const toEditable = (rows: HisabRow[]): EditableRow[] =>
  rows.map((row) => ({
    label: row.label,
    amount: row.amount_paise ? amountInput(row.amount_paise) : '',
  }))

const toSaved = (rows: EditableRow[]): HisabRow[] =>
  rows
    .filter((row) => row.label.trim() || parseAmount(row.amount))
    .map((row) => ({ label: row.label.trim(), amount_paise: parseAmount(row.amount) ?? 0 }))

const sumPaise = (rows: EditableRow[]) =>
  rows.reduce((sum, row) => sum + (parseAmount(row.amount) ?? 0), 0)

function FixedSheetSection({
  endpoint,
  title,
  saveLabel,
  savedToast,
  totalLabel,
  accentClass,
  onSaved,
}: {
  endpoint: string
  title: string
  saveLabel: string
  savedToast: 'hisab.expenses_saved' | 'hisab.pending_saved'
  totalLabel: string
  accentClass: string
  onSaved: () => void
}) {
  const { t, explain } = useI18n()
  const toast = useToast()
  const sheet = useData<DailyFixedSheet>(endpoint)
  const [rows, setRows] = useState<EditableRow[]>([])
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const amountRefs = useRef<(HTMLInputElement | null)[]>([])
  const saveBtnRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!sheet.data) return
    setRows(toEditable(sheet.data.rows))
    setError(null)
    setConfirmDelete(false)
  }, [sheet.data])

  const total = sumPaise(rows)

  async function save() {
    setSaving(true)
    setError(null)
    try {
      await api.put<DailyFixedSheet>(endpoint, { rows: toSaved(rows) })
      toast(savedToast)
      await sheet.reload()
      onSaved()
    } catch (problem) {
      setError(problem)
    } finally {
      setSaving(false)
    }
  }

  async function deleteSheet() {
    setDeleting(true)
    setError(null)
    try {
      await api.delete(endpoint)
      toast('hisab.sheet_deleted')
      setConfirmDelete(false)
      await sheet.reload()
      onSaved()
    } catch (problem) {
      setError(problem)
    } finally {
      setDeleting(false)
    }
  }

  function update(index: number, patch: Partial<EditableRow>) {
    setRows(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)))
  }

  function handleAmountKeyDown(event: KeyboardEvent<HTMLInputElement>, index: number) {
    // Direct TAB shifting rule: move immediately from Amount -> next row's Amount (or Save on last row).
    if (event.key === 'Tab') {
      event.preventDefault()
      if (event.shiftKey) {
        if (index > 0) amountRefs.current[index - 1]?.focus()
      } else if (index + 1 < rows.length) {
        amountRefs.current[index + 1]?.focus()
      } else {
        saveBtnRef.current?.focus()
      }
      return
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (ALLOWED_KEYS.has(event.key) || event.key.length > 1) return
    const input = event.currentTarget
    const start = input.selectionStart ?? input.value.length
    const end = input.selectionEnd ?? input.value.length
    const next = input.value.slice(0, start) + event.key + input.value.slice(end)
    if (!/^\d*(\.\d{0,2})?$/.test(next)) event.preventDefault()
  }

  function handleAmountPaste(event: ClipboardEvent<HTMLInputElement>, index: number) {
    event.preventDefault()
    const input = event.currentTarget
    const start = input.selectionStart ?? input.value.length
    const end = input.selectionEnd ?? input.value.length
    const pasted = event.clipboardData.getData('text')
    const merged = sanitizeAmountInput(input.value.slice(0, start) + pasted + input.value.slice(end))
    update(index, { amount: merged })
  }

  if (!sheet.data) {
    return <Waiting error={sheet.error} retry={sheet.reload} />
  }

  return (
    <section className="panel flex flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-sunken px-4 py-3">
        <h2 className="font-semibold text-ink">{title}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            tabIndex={-1}
            className="inline-flex items-center gap-1 text-xs font-semibold text-accent-text hover:underline"
            onClick={() => setRows([...rows, { label: '', amount: '' }])}
          >
            <Plus size={14} aria-hidden />
            {t('hisab.add_row')}
          </button>
          <button
            type="button"
            className="btn btn-main min-h-9 px-3 py-1 text-sm"
            disabled={saving || deleting}
            onClick={() => void save()}
          >
            <Save size={15} aria-hidden />
            {t(saving ? 'saving' : 'save')}
          </button>
        </div>
      </div>

      {error !== null && (
        <div className="p-3">
          <Problem>{explain(error)}</Problem>
        </div>
      )}

      <div className="divide-y divide-line">
        {rows.map((row, index) => (
          <div key={index} className="flex items-center gap-2 px-3 py-1.5">
            <input
              type="text"
              className="min-h-9 min-w-0 grow rounded-md border border-transparent bg-transparent px-2 py-1 text-sm text-ink hover:border-line focus:border-control focus:bg-surface"
              placeholder={t('hisab.particulars')}
              aria-label={`${title} ${t('hisab.particulars')} ${index + 1}`}
              value={row.label}
              onChange={(event) => update(index, { label: event.target.value })}
              onKeyDown={(event) => {
                if (event.key === 'Tab' && !event.shiftKey) {
                  event.preventDefault()
                  amountRefs.current[index]?.focus()
                }
              }}
            />
            <input
              ref={(el) => {
                amountRefs.current[index] = el
              }}
              type="text"
              inputMode="decimal"
              className="min-h-9 w-28 shrink-0 rounded-md border border-line bg-surface px-2 py-1 text-end text-sm font-medium text-ink focus:border-control"
              placeholder="0"
              aria-label={`${title} ${t('hisab.amount')} ${index + 1}`}
              value={row.amount}
              onKeyDown={(event) => handleAmountKeyDown(event, index)}
              onPaste={(event) => handleAmountPaste(event, index)}
              onChange={(event) =>
                update(index, { amount: sanitizeAmountInput(event.target.value) })
              }
            />
            <button
              type="button"
              tabIndex={-1}
              className="rounded-md p-1.5 text-muted hover:bg-out-soft hover:text-out"
              aria-label={t('hisab.remove_row')}
              onClick={() => setRows(rows.filter((_, i) => i !== index))}
            >
              <Trash2 size={14} aria-hidden />
            </button>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-4 border-t border-line bg-sunken/70 px-4 py-3 font-semibold">
        <span>{totalLabel}</span>
        <Money paise={total} className={`text-lg ${accentClass}`} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface px-4 py-2.5">
        {confirmDelete ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">{t('hisab.delete_sheet_ask')}</span>
            <button
              type="button"
              className="btn btn-out min-h-9 px-3 py-1 text-sm"
              disabled={deleting}
              onClick={() => void deleteSheet()}
            >
              {t('entry.delete_yes')}
            </button>
            <button
              type="button"
              className="btn btn-quiet min-h-9 px-3 py-1 text-sm"
              onClick={() => setConfirmDelete(false)}
            >
              {t('cancel')}
            </button>
          </div>
        ) : (
          sheet.data.saved ? (
            <button
              type="button"
              tabIndex={-1}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-out hover:underline"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 size={15} aria-hidden />
              {t('hisab.delete_sheet')}
            </button>
          ) : (
            <span />
          )
        )}
        <button
          ref={saveBtnRef}
          type="button"
          className="btn btn-main min-h-9 px-3 py-1 text-sm"
          disabled={saving || deleting}
          onClick={() => void save()}
        >
          <Save size={15} aria-hidden />
          {saving ? t('saving') : saveLabel}
        </button>
      </div>
    </section>
  )
}

type SpecialProps = {
  accountId: typeof GENERAL_EXPENSE_ACCOUNT_ID | typeof RECEIVABLE_ACCOUNT_ID
  titleKey: 'account.category_general_expense' | 'account.category_receivable'
  hintKey: 'account.general_expense_hint' | 'account.receivable_hint'
  addKey: 'account.add_general_expense' | 'account.add_receivable'
  accentClass: string
  sheetKind: 'general' | 'receivable'
}

function SpecialAccountPage({
  accountId,
  titleKey,
  hintKey,
  addKey,
  accentClass,
  sheetKind,
}: SpecialProps) {
  const { t, language } = useI18n()
  const isAdmin = useMe().role === 'admin'
  const [params, setParams] = useSearchParams()
  const selectedDate = params.get('date') ?? today()
  const showAll = params.get('all') === '1'

  const dateQuery = showAll ? {} : { start: selectedDate, end: selectedDate }
  const filterStr = query({ account_id: accountId, ...dateQuery })
  const sheetEndpoint =
    sheetKind === 'general'
      ? `/hisab/general-expense-sheet/${selectedDate}`
      : `/hisab/receivable-pending-sheet/${selectedDate}`

  const accounts = useData<Account[]>('/accounts')
  const users = useData<User[]>(isAdmin ? '/users' : null)
  const dayTotals = useData<Totals>(`/entries/totals${filterStr}`)
  const fixedSheet = useData<DailyFixedSheet>(!showAll ? sheetEndpoint : null)
  const entriesPage = useData<EntryPage>(`/entries${filterStr}${filterStr ? '&' : '?'}limit=100`)

  const [target, setTarget] = useState<{ entry: Entry } | 'add' | null>(null)
  const [savedId, setSavedId] = useState<string | null>(null)

  const reloadAll = () => {
    void accounts.reload()
    void dayTotals.reload()
    void fixedSheet.reload()
    void entriesPage.reload()
  }

  const accountName = (id: string) =>
    id === GENERAL_EXPENSE_ACCOUNT_ID
      ? t('account.category_general_expense')
      : id === RECEIVABLE_ACCOUNT_ID
        ? t('account.category_receivable')
        : accounts.data?.find((row) => row.id === id)?.name ?? '—'

  const combinedDayTotal =
    (dayTotals.data?.out_paise ?? 0) + (!showAll ? fixedSheet.data?.total_paise ?? 0 : 0)

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{t(titleKey)}</h1>
          <p className="mt-1 text-muted">{t(hintKey)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to={`/reports?account_id=${accountId}`} className="btn btn-quiet">
            <FileSpreadsheet size={18} aria-hidden />
            {t('account.view_report')}
          </Link>
          <button type="button" className="btn btn-out" onClick={() => setTarget('add')}>
            <Plus size={18} aria-hidden />
            {t(addKey)}
          </button>
        </div>
      </div>

      <section className="panel flex flex-wrap items-end justify-between gap-4 p-4">
        <div className="flex flex-wrap items-end gap-3">
          {!showAll && (
            <Field label={t('entry.date')}>
              {(input) => (
                <input
                  {...input}
                  type="date"
                  className="input w-44"
                  min={FIRST_DAY}
                  max={today()}
                  value={selectedDate}
                  onChange={(event) =>
                    setParams(event.target.value ? { date: event.target.value } : {}, {
                      replace: true,
                    })
                  }
                />
              )}
            </Field>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              className={`btn ${!showAll ? 'btn-main' : 'btn-quiet'}`}
              onClick={() => setParams({ date: selectedDate }, { replace: true })}
            >
              {formatDay(selectedDate, language)}
            </button>
            <button
              type="button"
              className={`btn ${showAll ? 'btn-main' : 'btn-quiet'}`}
              onClick={() => setParams({ all: '1' }, { replace: true })}
            >
              {t('period.all')}
            </button>
          </div>
        </div>

        <div className="text-end">
          <p className="text-sm text-muted">
            {showAll ? t('period.all') : formatDay(selectedDate, language)}
            {dayTotals.data ? ` · ${t('entries_count', { count: dayTotals.data.count })}` : ''}
          </p>
          <Money paise={combinedDayTotal} className={`text-2xl font-semibold ${accentClass}`} />
        </div>
      </section>

      {/* Migrated fixed-format sheet with direct TAB navigation & Delete support */}
      {!showAll && (
        <FixedSheetSection
          key={sheetEndpoint}
          endpoint={sheetEndpoint}
          title={t(sheetKind === 'general' ? 'hisab.expenses' : 'hisab.pending_title')}
          saveLabel={t(sheetKind === 'general' ? 'hisab.expenses_save' : 'hisab.pending_save')}
          savedToast={sheetKind === 'general' ? 'hisab.expenses_saved' : 'hisab.pending_saved'}
          totalLabel={t(sheetKind === 'general' ? 'hisab.total_expenses' : 'report.total')}
          accentClass={accentClass}
          onSaved={() => void fixedSheet.reload()}
        />
      )}

      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Individual Entries</h2>
        <Link
          to={`/closing?date=${selectedDate}`}
          className="text-sm font-medium text-accent-text hover:underline"
        >
          {t('nav.closing')} →
        </Link>
      </div>

      {!entriesPage.data || !accounts.data ? (
        <Waiting error={entriesPage.error ?? accounts.error} retry={reloadAll} />
      ) : !entriesPage.data.entries.length ? (
        <Empty title={t('entry.none')} hint={t(hintKey)}>
          <button type="button" className="btn btn-out" onClick={() => setTarget('add')}>
            <ArrowUpRight size={18} aria-hidden />
            {t(addKey)}
          </button>
        </Empty>
      ) : (
        <EntryList
          entries={entriesPage.data.entries}
          accounts={accounts.data}
          accountName={accountName}
          userName={
            users.data
              ? (id) => users.data?.find((row) => row.id === id)?.name ?? '—'
              : undefined
          }
          savedId={savedId}
          dayHeading="h3"
          onOpen={(entry) => setTarget({ entry })}
        />
      )}

      {target && accounts.data && (
        <EntrySheet
          target={
            target === 'add'
              ? {
                  type: 'out',
                  accountId,
                  lockedAccount: true,
                  defaultDate: showAll ? today() : selectedDate,
                }
              : { entry: target.entry, lockedAccount: true }
          }
          accounts={accounts.data}
          accountName={accountName}
          onClose={() => setTarget(null)}
          onChanged={(saved) => {
            setSavedId(saved?.id ?? null)
            reloadAll()
          }}
        />
      )}
    </>
  )
}

export function GeneralExpensePage() {
  return (
    <SpecialAccountPage
      accountId={GENERAL_EXPENSE_ACCOUNT_ID}
      titleKey="account.category_general_expense"
      hintKey="account.general_expense_hint"
      addKey="account.add_general_expense"
      accentClass="text-out"
      sheetKind="general"
    />
  )
}

export function ReceivableAmountPage() {
  return (
    <SpecialAccountPage
      accountId={RECEIVABLE_ACCOUNT_ID}
      titleKey="account.category_receivable"
      hintKey="account.receivable_hint"
      addKey="account.add_receivable"
      accentClass="text-accent-text"
      sheetKind="receivable"
    />
  )
}
