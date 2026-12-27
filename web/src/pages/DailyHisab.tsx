import { CalendarCheck2, FileDown, FileSpreadsheet, NotebookText, Plus, Save, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import {
  type Account,
  api,
  type EntryPage,
  GENERAL_EXPENSE_ACCOUNT_ID,
  type HisabRow,
  type HisabSheet,
  type HisabStaffRow,
  LEGACY_STANDALONE_ACCOUNT_ID,
  RECEIVABLE_ACCOUNT_ID,
  type User,
} from '../api'
import { Field, Money, Problem, useToast, Waiting } from '../components/ui'
import { amountInput, FIRST_DAY, formatDay, parseAmount, sanitizeAmountInput, today } from '../format'
import { useI18n } from '../i18n'
import { useData } from '../useData'

type EditableRow = { label: string; amount: string }
type EditableStaff = { name: string; remark: string }

const toEditable = (rows: HisabRow[]): EditableRow[] =>
  rows.map((row) => ({ label: row.label, amount: row.amount_paise ? amountInput(row.amount_paise) : '' }))

const toSaved = (rows: EditableRow[]): HisabRow[] =>
  rows
    .filter((row) => row.label.trim() || parseAmount(row.amount))
    .map((row) => ({ label: row.label.trim(), amount_paise: parseAmount(row.amount) ?? 0 }))

const sumPaise = (rows: EditableRow[]) =>
  rows.reduce((sum, row) => sum + (parseAmount(row.amount) ?? 0), 0)

function AmountTable({
  title,
  rows,
  totalLabel,
  totalClass,
  onChange,
}: {
  title: string
  rows: EditableRow[]
  totalLabel: string
  totalClass?: string
  onChange: (next: EditableRow[]) => void
}) {
  const { t } = useI18n()
  const total = sumPaise(rows)

  function update(index: number, patch: Partial<EditableRow>) {
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)))
  }

  return (
    <section className="panel flex flex-col overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-line bg-sunken px-4 py-2.5">
        <h2 className="font-semibold text-ink">{title}</h2>
        <button
          type="button"
          tabIndex={-1}
          className="inline-flex items-center gap-1 text-xs font-semibold text-accent-text hover:underline print:hidden"
          onClick={() => onChange([...rows, { label: '', amount: '' }])}
        >
          <Plus size={14} aria-hidden />
          {t('hisab.add_row')}
        </button>
      </div>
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
            />
            <input
              type="text"
              inputMode="decimal"
              className="min-h-9 w-28 shrink-0 rounded-md border border-line bg-surface px-2 py-1 text-end text-sm font-medium text-ink focus:border-control"
              placeholder="0"
              aria-label={`${title} ${t('hisab.amount')} ${index + 1}`}
              value={row.amount}
              onChange={(event) =>
                update(index, { amount: sanitizeAmountInput(event.target.value) })
              }
            />
            <button
              type="button"
              tabIndex={-1}
              className="rounded-md p-1.5 text-muted hover:bg-out-soft hover:text-out print:hidden"
              aria-label={t('hisab.remove_row')}
              onClick={() => onChange(rows.filter((_, i) => i !== index))}
            >
              <Trash2 size={14} aria-hidden />
            </button>
          </div>
        ))}
      </div>
      <div className="mt-auto flex items-center justify-between gap-4 border-t border-line bg-sunken/70 px-4 py-2.5 font-semibold">
        <span>{totalLabel}</span>
        <Money paise={total} className={totalClass ?? 'text-ink'} />
      </div>
    </section>
  )
}

export function DailyHisabPage() {
  const { t, language, explain } = useI18n()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const date = params.get('date') || today()

  const sheet = useData<HisabSheet>(`/hisab/${date}`)
  const entries = useData<EntryPage>(`/entries?start=${date}&end=${date}&limit=50`)
  const accounts = useData<Account[]>('/accounts')
  const users = useData<User[]>('/users')

  const [branch, setBranch] = useState('RAOPURA')
  const [receipts, setReceipts] = useState<EditableRow[]>([])
  const [payables, setPayables] = useState<EditableRow[]>([])
  const [staffAbsent, setStaffAbsent] = useState<EditableStaff[]>([])
  const [onlineIn, setOnlineIn] = useState<EditableRow[]>([])
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [saveError, setSaveError] = useState<unknown>(null)

  useEffect(() => {
    if (!sheet.data) return
    setBranch(sheet.data.branch)
    setReceipts(toEditable(sheet.data.receipts))
    setPayables(toEditable(sheet.data.payables))
    setStaffAbsent(sheet.data.staff_absent.map((row: HisabStaffRow) => ({ ...row })))
    setOnlineIn(toEditable(sheet.data.online_in))
    setSaveError(null)
    setConfirmDelete(false)
  }, [sheet.data])

  const totalReceipts = sumPaise(receipts)
  const totalPayables = sumPaise(payables)
  const totalOnlineIn = sumPaise(onlineIn)
  const leftTotal = totalReceipts + totalPayables + totalOnlineIn

  const migratedExpenses = sheet.data?.general_expense_sheet_paise ?? 0
  const migratedPending = sheet.data?.pending_to_receive_paise ?? 0
  const rightTotal = migratedExpenses + migratedPending
  const difference = leftTotal - rightTotal

  async function save() {
    setSaving(true)
    setSaveError(null)
    try {
      await api.put<HisabSheet>(`/hisab/${date}`, {
        branch: branch.trim() || 'RAOPURA',
        receipts: toSaved(receipts),
        payables: toSaved(payables),
        staff_absent: staffAbsent.filter((row) => row.name.trim()),
        online_in: toSaved(onlineIn),
      })
      toast('hisab.saved')
      void sheet.reload()
    } catch (problem) {
      setSaveError(problem)
    } finally {
      setSaving(false)
    }
  }

  async function deleteSheet() {
    setDeleting(true)
    setSaveError(null)
    try {
      await api.delete(`/hisab/${date}`)
      toast('hisab.sheet_deleted')
      setConfirmDelete(false)
      void sheet.reload()
    } catch (problem) {
      setSaveError(problem)
    } finally {
      setDeleting(false)
    }
  }

  function changeDate(next: string) {
    setParams(next ? { date: next } : {}, { replace: true })
  }

  const accountName = (id: string) =>
    id === GENERAL_EXPENSE_ACCOUNT_ID || id === LEGACY_STANDALONE_ACCOUNT_ID
      ? t('account.category_general_expense')
      : id === RECEIVABLE_ACCOUNT_ID
        ? t('account.category_receivable')
        : accounts.data?.find((row) => row.id === id)?.name ?? '—'

  if (!sheet.data) {
    return (
      <>
        <h1 className="text-2xl font-semibold">{t('hisab.title')}</h1>
        <Waiting error={sheet.error} retry={sheet.reload} />
      </>
    )
  }

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between print:hidden">
        <div>
          <h1 className="text-2xl font-semibold">{t('hisab.title')}</h1>
          <p className="mt-1 text-muted">{t('hisab.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {sheet.data.saved && !confirmDelete && (
            <button
              type="button"
              className="btn btn-quiet text-out"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 size={18} aria-hidden />
              {t('hisab.delete_sheet')}
            </button>
          )}
          <button
            type="button"
            className="btn btn-quiet"
            onClick={() => window.print()}
          >
            <FileDown size={18} aria-hidden />
            {t('hisab.print')}
          </button>
          <button
            type="button"
            className="btn btn-main"
            disabled={saving || deleting}
            onClick={() => void save()}
          >
            <Save size={18} aria-hidden />
            {t(saving ? 'hisab.saving' : 'hisab.save')}
          </button>
        </div>
      </div>

      {confirmDelete && (
        <div className="panel flex flex-wrap items-center justify-between gap-3 bg-sunken p-4 print:hidden">
          <p className="font-medium">{t('hisab.delete_sheet_ask')}</p>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn btn-out"
              disabled={deleting}
              onClick={() => void deleteSheet()}
            >
              {t('entry.delete_yes')}
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setConfirmDelete(false)}>
              {t('cancel')}
            </button>
          </div>
        </div>
      )}

      {/* Print heading */}
      <header className="hidden items-baseline justify-between border-b border-line pb-2 print:flex">
        <h1 className="text-xl font-bold">{branch} — {t('hisab.title')}</h1>
        <p className="text-sm font-medium">{formatDay(date, language)}</p>
      </header>

      <section className="panel flex flex-wrap items-end justify-between gap-4 p-4 print:hidden">
        <div className="flex flex-wrap gap-3">
          <Field label={t('hisab.branch')}>
            {(input) => (
              <input
                {...input}
                className="input w-48 font-semibold uppercase"
                maxLength={60}
                value={branch}
                onChange={(event) => setBranch(event.target.value)}
              />
            )}
          </Field>
          <Field label={t('entry.date')}>
            {(input) => (
              <input
                {...input}
                type="date"
                className="input w-44"
                min={FIRST_DAY}
                max={today()}
                value={date}
                onChange={(event) => changeDate(event.target.value)}
              />
            )}
          </Field>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to={`/closing?date=${date}`} className="btn btn-quiet">
            <CalendarCheck2 size={16} aria-hidden />
            {t('nav.closing')}
          </Link>
          <Link
            to={`/entries?period=custom&start=${date}&end=${date}`}
            className="btn btn-quiet"
          >
            <NotebookText size={16} aria-hidden />
            {t('hisab.view_entries')}
          </Link>
          <Link
            to={`/reports?period=custom&start=${date}&end=${date}`}
            className="btn btn-quiet"
          >
            <FileSpreadsheet size={16} aria-hidden />
            {t('hisab.view_report')}
          </Link>
        </div>
      </section>

      {saveError !== null && <Problem>{explain(saveError)}</Problem>}

      {/* Two-column layout: Settlement & Balance Forward moved to Receivable Amount; Delivery & Daily Expenses moved to General Expense */}
      <div className="grid items-start gap-4 lg:grid-cols-2 print:grid-cols-2">
        <div className="flex flex-col gap-4">
          <AmountTable
            title={t('hisab.receipts')}
            rows={receipts}
            totalLabel={t('hisab.total_receipts')}
            totalClass="text-in"
            onChange={setReceipts}
          />
          <AmountTable
            title={t('hisab.payables')}
            rows={payables}
            totalLabel={t('report.total')}
            onChange={setPayables}
          />
          <AmountTable
            title={t('hisab.online_in')}
            rows={onlineIn}
            totalLabel={t('report.total')}
            totalClass="text-in"
            onChange={setOnlineIn}
          />
        </div>

        <div className="flex flex-col gap-4">
          <section className="panel flex flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-line bg-sunken px-4 py-2.5">
              <h2 className="font-semibold text-ink">{t('hisab.staff_absent')}</h2>
              <button
                type="button"
                tabIndex={-1}
                className="inline-flex items-center gap-1 text-xs font-semibold text-accent-text hover:underline print:hidden"
                onClick={() => setStaffAbsent([...staffAbsent, { name: '', remark: '' }])}
              >
                <Plus size={14} aria-hidden />
                {t('hisab.add_row')}
              </button>
            </div>
            <div className="divide-y divide-line">
              {staffAbsent.map((row, index) => (
                <div key={index} className="flex items-center gap-2 px-3 py-1.5">
                  <input
                    type="text"
                    className="min-h-9 min-w-0 grow rounded-md border border-transparent bg-transparent px-2 py-1 text-sm focus:border-control focus:bg-surface"
                    placeholder={t('hisab.staff_name')}
                    aria-label={`${t('hisab.staff_name')} ${index + 1}`}
                    value={row.name}
                    onChange={(event) =>
                      setStaffAbsent(
                        staffAbsent.map((item, i) =>
                          i === index ? { ...item, name: event.target.value } : item,
                        ),
                      )
                    }
                  />
                  <input
                    type="text"
                    className="min-h-9 w-36 shrink-0 rounded-md border border-line bg-surface px-2 py-1 text-sm focus:border-control"
                    placeholder={t('hisab.remark')}
                    aria-label={`${t('hisab.remark')} ${index + 1}`}
                    value={row.remark}
                    onChange={(event) =>
                      setStaffAbsent(
                        staffAbsent.map((item, i) =>
                          i === index ? { ...item, remark: event.target.value } : item,
                        ),
                      )
                    }
                  />
                  <button
                    type="button"
                    tabIndex={-1}
                    className="rounded-md p-1.5 text-muted hover:bg-out-soft hover:text-out print:hidden"
                    aria-label={t('hisab.remove_row')}
                    onClick={() => setStaffAbsent(staffAbsent.filter((_, i) => i !== index))}
                  >
                    <Trash2 size={14} aria-hidden />
                  </button>
                </div>
              ))}
              {!staffAbsent.length && (
                <p className="px-4 py-3 text-sm text-muted">No staff marked absent.</p>
              )}
            </div>
          </section>

          {/* Read-only live summary of migrated modules */}
          <section className="panel flex flex-col gap-3 p-4">
            <h2 className="font-semibold text-ink">{t('hisab.till_balance_forward')}</h2>
            <div className="flex flex-col gap-2">
              <Link
                to={`/general-expense?date=${date}`}
                className="flex items-center justify-between gap-3 rounded-lg border border-out/30 bg-out-soft/20 px-3 py-2.5 hover:bg-out-soft/40"
              >
                <span className="min-w-0">
                  <span className="block font-medium text-out">{t('hisab.expenses')}</span>
                  <span className="text-xs text-muted">{t('hisab.manage_in_general')} →</span>
                </span>
                <Money paise={migratedExpenses} className="shrink-0 font-semibold text-out" />
              </Link>
              <Link
                to={`/receivable-amount?date=${date}`}
                className="flex items-center justify-between gap-3 rounded-lg border border-accent/30 bg-accent-soft/20 px-3 py-2.5 hover:bg-accent-soft/40"
              >
                <span className="min-w-0">
                  <span className="block font-medium text-accent-text">
                    {t('hisab.pending_title')}
                  </span>
                  <span className="text-xs text-muted">{t('hisab.manage_in_receivable')} →</span>
                </span>
                <Money paise={migratedPending} className="shrink-0 font-semibold text-accent-text" />
              </Link>
            </div>
          </section>
        </div>
      </div>

      {/* Live summary & reconciliation bar */}
      <section className="panel grid grid-cols-1 gap-3 p-4 sm:grid-cols-3 print:grid-cols-3">
        <div>
          <p className="text-sm text-muted">{t('hisab.left_total')}</p>
          <Money paise={leftTotal} className="text-xl font-semibold text-in" />
        </div>
        <div>
          <p className="text-sm text-muted">{t('hisab.right_total')}</p>
          <Money paise={rightTotal} className="text-xl font-semibold text-out" />
        </div>
        <div>
          <p className="text-sm text-muted">{t('hisab.difference')}</p>
          <Money
            paise={difference}
            className={`text-xl font-semibold ${difference === 0 ? 'text-in' : 'text-out'}`}
          />
        </div>
      </section>

      {/* Linked actual entries recorded on this date */}
      <section className="panel flex flex-col gap-3 p-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{t('hisab.recorded_entries')}</h2>
          <Link
            to={`/entries?period=custom&start=${date}&end=${date}`}
            className="text-sm font-medium text-accent-text hover:underline"
          >
            {t('dash.see_all')}
          </Link>
        </div>
        {entries.data?.entries.length ? (
          <ul className="divide-y divide-line">
            {entries.data.entries.map((entry) => {
              const isGeneral =
                entry.account_id === GENERAL_EXPENSE_ACCOUNT_ID ||
                entry.account_id === LEGACY_STANDALONE_ACCOUNT_ID
              const isReceivable = entry.account_id === RECEIVABLE_ACCOUNT_ID
              const label = accountName(entry.account_id)
              const linkTo = isGeneral
                ? `/general-expense?date=${date}`
                : isReceivable
                  ? `/receivable-amount?date=${date}`
                  : `/entries?account_id=${encodeURIComponent(entry.account_id)}&period=custom&start=${date}&end=${date}`
              const user = users.data?.find((u) => u.id === entry.user_id)
              return (
                <li key={entry.id} className="flex items-center justify-between gap-4 py-2 text-sm">
                  <div className="min-w-0">
                    <Link
                      to={linkTo}
                      className="font-medium underline decoration-line underline-offset-4 hover:decoration-accent"
                    >
                      {label}
                    </Link>
                    {entry.note && <span className="ms-2 text-muted">{entry.note}</span>}
                    {user && (
                      <Link
                        to={`/entries?user_id=${encodeURIComponent(user.id)}`}
                        className="ms-2 text-muted hover:underline"
                      >
                        {user.name}
                      </Link>
                    )}
                  </div>
                  <Money
                    paise={entry.amount_paise}
                    className={`shrink-0 font-semibold ${entry.type === 'in' ? 'text-in' : 'text-out'}`}
                  />
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted">No entries recorded on {formatDay(date, language)}.</p>
        )}
      </section>
    </>
  )
}
