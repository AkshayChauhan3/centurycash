import {
  ArrowDownLeft,
  ArrowUpRight,
  FileDown,
  FileSpreadsheet,
  Lock,
  ReceiptText,
  Scale,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { accountMatchesFilterType, filterAccountsByType, splitAccountsByCategory } from '../accounts'
import {
  type Account,
  api,
  type Entry,
  type EntryPage,
  GENERAL_EXPENSE_ACCOUNT_ID,
  LEGACY_STANDALONE_ACCOUNT_ID,
  query,
  RECEIVABLE_ACCOUNT_ID,
  type Totals,
  type User,
} from '../api'
import { EntrySheet } from '../components/EntrySheet'
import { PeriodPicker } from '../components/PeriodPicker'
import { Empty, Field, Money, Problem, Waiting } from '../components/ui'
import { chosenRange, formatDay, formatMoment, type Period } from '../format'
import { type Key, useI18n } from '../i18n'
import {
  exportReportExcel,
  fetchAllEntries,
  REPORT_PAGE_LIMIT,
  reportFileName,
  summarizeReport,
} from '../report'
import { useMe } from '../session'
import { useData } from '../useData'

export function ExpenseReportPage() {
  const { t, language } = useI18n()
  const isAdmin = useMe().role === 'admin'
  const [params, setParams] = useSearchParams()

  const value = (name: string) => params.get(name) ?? ''
  const accountId = value('account_id')
  const typeFilter = value('type')
  const userId = isAdmin ? value('user_id') : ''
  const period = (value('period') || 'today') as Period
  const custom = { start: value('start'), end: value('end') }
  const range = chosenRange(period, custom)

  function change(changes: Record<string, string>) {
    setParams(
      (old) => {
        const next = new URLSearchParams(old)
        for (const [name, text] of Object.entries(changes)) {
          if (text) next.set(name, text)
          else next.delete(name)
        }
        return next
      },
      { replace: true },
    )
  }

  const filters = query({
    account_id: accountId,
    type: typeFilter,
    user_id: userId,
    ...range,
  })
  const pagePath = `/entries${filters}${filters ? '&' : '?'}limit=${REPORT_PAGE_LIMIT}`

  const accounts = useData<Account[]>('/accounts')
  const users = useData<User[]>(isAdmin ? '/users' : null)
  const totals = useData<Totals>(`/entries/totals${filters}`)
  const page = useData<EntryPage>(pagePath)

  const [older, setOlder] = useState<EntryPage | null>(null)
  const [olderError, setOlderError] = useState<unknown>(null)
  const [selected, setSelected] = useState<Entry | null>(null)
  const [exporting, setExporting] = useState<'excel' | 'pdf' | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)
  const [truncated, setTruncated] = useState(false)
  const [printedAt, setPrintedAt] = useState<string | null>(null)

  useEffect(() => {
    setOlder(null)
    setOlderError(null)
    setTruncated(false)
    setExportError(null)
  }, [page.data, filters])

  const accountName = (id: string) =>
    id === GENERAL_EXPENSE_ACCOUNT_ID || id === LEGACY_STANDALONE_ACCOUNT_ID
      ? t('account.category_general_expense')
      : id === RECEIVABLE_ACCOUNT_ID
        ? t('account.category_receivable')
        : accounts.data?.find((row) => row.id === id)?.name ?? '—'
  const entryLedgerLabel = (entry: Entry) =>
    entry.account_id === GENERAL_EXPENSE_ACCOUNT_ID ||
    entry.account_id === LEGACY_STANDALONE_ACCOUNT_ID
      ? t('account.category_general_expense')
      : entry.account_id === RECEIVABLE_ACCOUNT_ID
        ? t('account.category_receivable')
        : accountName(entry.account_id)
  const userName = (id: string) => users.data?.find((row) => row.id === id)?.name ?? '—'

  const ledgerLabel = accountId ? accountName(accountId) : t('report.all_ledgers')
  const userLabel = userId ? userName(userId) : undefined
  const periodLabel =
    range.start && range.end
      ? range.start === range.end
        ? formatDay(range.start, language)
        : `${formatDay(range.start, language)} – ${formatDay(range.end, language)}`
      : t(`period.${period}` as Key)

  const rows = [...(page.data?.entries ?? []), ...(older?.entries ?? [])]
  const last = older ?? page.data
  const summary = totals.data ? summarizeReport(totals.data) : null
  const accountGroups = splitAccountsByCategory(accounts.data ?? [])
  const filteredAccounts =
    typeFilter === 'in' || typeFilter === 'out'
      ? filterAccountsByType(accounts.data ?? [], typeFilter)
      : null
  const isFiltered = Boolean(accountId || typeFilter || userId || period !== 'today')
  const fileBaseName = reportFileName(ledgerLabel, range)
  const canExport = Boolean(summary && summary.count > 0 && accounts.data && !exporting)

  async function loadMore() {
    if (!last?.next) return
    setOlderError(null)
    try {
      const next = await api.get<EntryPage>(`${pagePath}&after=${encodeURIComponent(last.next)}`)
      setOlder({
        entries: [...(older?.entries ?? []), ...next.entries],
        next: next.next,
      })
    } catch (error) {
      setOlderError(error)
    }
  }

  async function loadAllForOutput(): Promise<Entry[]> {
    if (!last?.next) return rows
    const loaded = await fetchAllEntries(filters)
    setTruncated(loaded.truncated)
    const rest = loaded.entries.slice(page.data?.entries.length ?? 0)
    setOlder({ entries: rest, next: null })
    return loaded.entries
  }

  async function handleExportExcel() {
    if (!summary) return
    setExportError(null)
    setExporting('excel')
    try {
      const allRows = await loadAllForOutput()
      const generatedLabel = t('report.generated', {
        when: formatMoment(new Date().toISOString(), language),
      })
      await exportReportExcel(
        {
          entries: allRows,
          summary,
          ledgerLabel,
          periodLabel,
          userLabel,
          generatedLabel,
          accountName,
          ledgerEntryLabel: entryLedgerLabel,
          language,
          labels: {
            title: t('report.title'),
            ledger: t('report.ledger'),
            period: t('report.period_label'),
            user: t('filter.user'),
            generated: generatedLabel,
            totalDebit: t('report.total_debit'),
            totalCredit: t('report.total_credit'),
            netExpense: t('report.net_expense'),
            transactions: t('report.transactions'),
            colDate: t('report.col_date'),
            colLedger: t('report.col_ledger'),
            colDebit: t('report.col_debit'),
            colCredit: t('report.col_credit'),
            total: t('report.total'),
          },
        },
        fileBaseName,
      )
    } catch {
      setExportError(t('report.export_failed'))
    } finally {
      setExporting(null)
    }
  }

  async function handleExportPdf() {
    if (!summary) return
    setExportError(null)
    setExporting('pdf')
    const previousTitle = document.title
    try {
      await loadAllForOutput()
      setPrintedAt(new Date().toISOString())
      // Give React a frame to paint any newly fetched rows and timestamp before printing.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      document.title = fileBaseName
      window.print()
    } catch {
      setExportError(t('report.export_failed'))
    } finally {
      document.title = previousTitle
      setExporting(null)
    }
  }

  function reloadAll() {
    void accounts.reload()
    void totals.reload()
    void page.reload()
  }

  const error = page.error ?? totals.error ?? accounts.error

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between print:hidden">
        <div>
          <h1 className="text-2xl font-semibold">{t('report.title')}</h1>
          <p className="mt-1 text-muted">{t('report.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-in"
            disabled={!canExport}
            onClick={handleExportExcel}
          >
            <FileSpreadsheet size={18} aria-hidden />
            {exporting === 'excel' ? t('report.exporting') : t('report.export_excel')}
          </button>
          <button
            type="button"
            className="btn btn-main"
            disabled={!canExport}
            onClick={handleExportPdf}
          >
            <FileDown size={18} aria-hidden />
            {exporting === 'pdf' ? t('report.exporting') : t('report.export_pdf')}
          </button>
        </div>
      </div>

      {/* Print-only compact report heading: details placed beside the title to save vertical space */}
      <header className="hidden items-end justify-between gap-4 border-b border-line pb-2 print:flex">
        <div className="min-w-0">
          <p className="text-[10px] font-medium leading-tight text-muted">{t('app')}</p>
          <h1 className="text-lg font-semibold leading-tight text-ink">{t('report.title')}</h1>
        </div>
        <div className="flex flex-col items-end gap-0.5 text-end text-[11px] leading-tight text-ink">
          <div className="flex flex-wrap justify-end gap-x-4 gap-y-0.5">
            <span>
              <strong>{t('report.ledger')}:</strong> {ledgerLabel}
            </span>
            <span>
              <strong>{t('report.period_label')}:</strong> {periodLabel}
            </span>
            {userLabel && (
              <span>
                <strong>{t('filter.user')}:</strong> {userLabel}
              </span>
            )}
          </div>
          {printedAt && (
            <p className="text-[10px] text-muted">
              {t('report.generated', { when: formatMoment(printedAt, language) })}
            </p>
          )}
        </div>
      </header>

      <section
        aria-label={t('filter.title')}
        className="panel flex flex-col gap-4 p-4 print:hidden"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]">
          <Field label={t('filter.type')}>
            {(input) => (
              <select
                {...input}
                className="input"
                value={typeFilter}
                onChange={(event) => {
                  const nextType = event.target.value
                  if (!accountMatchesFilterType(accounts.data ?? [], accountId, nextType)) {
                    change({ type: nextType, account_id: '' })
                  } else {
                    change({ type: nextType })
                  }
                }}
              >
                <option value="">{t('all')}</option>
                <option value="out">{t('cash_out')}</option>
                <option value="in">{t('cash_in')}</option>
              </select>
            )}
          </Field>

          <Field label={t('report.ledger')}>
            {(input) => (
              <select
                {...input}
                className="input"
                value={accountId}
                onChange={(event) => change({ account_id: event.target.value })}
              >
                <option value="">{t('report.all_ledgers')}</option>
                {filteredAccounts ? (
                  <>
                    {typeFilter === 'out' && (
                      <>
                        <option value={GENERAL_EXPENSE_ACCOUNT_ID}>
                          {t('account.category_general_expense')}
                        </option>
                        <option value={RECEIVABLE_ACCOUNT_ID}>
                          {t('account.category_receivable')}
                        </option>
                      </>
                    )}
                    {filteredAccounts.map((row) => (
                      <option key={row.id} value={row.id}>
                        {row.name}
                      </option>
                    ))}
                  </>
                ) : (
                  <>
                    <optgroup label="Daily Closing Accounts">
                      <option value={GENERAL_EXPENSE_ACCOUNT_ID}>
                        {t('account.category_general_expense')}
                      </option>
                      <option value={RECEIVABLE_ACCOUNT_ID}>
                        {t('account.category_receivable')}
                      </option>
                    </optgroup>
                    {accountGroups.debit.length > 0 && (
                      <optgroup label={t('account.category_debit')}>
                        {accountGroups.debit.map((row) => (
                          <option key={row.id} value={row.id}>
                            {row.name}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {accountGroups.credit.length > 0 && (
                      <optgroup label={t('account.category_credit')}>
                        {accountGroups.credit.map((row) => (
                          <option key={row.id} value={row.id}>
                            {row.name}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </>
                )}
              </select>
            )}
          </Field>

          {isAdmin && (
            <Field label={t('filter.user')}>
              {(input) => (
                <select
                  {...input}
                  className="input"
                  value={userId}
                  onChange={(event) => change({ user_id: event.target.value })}
                >
                  <option value="">{t('all')}</option>
                  {(users.data ?? []).map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}

          <PeriodPicker
            period={period}
            custom={custom}
            onChange={(next, dates) =>
              change({ period: next, ...(next === 'custom' ? dates : { start: '', end: '' }) })
            }
          />
        </div>

        {isFiltered && (
          <button
            type="button"
            className="btn btn-quiet self-start"
            onClick={() => setParams({}, { replace: true })}
          >
            {t('filter.clear')}
          </button>
        )}
      </section>

      {exportError && <Problem>{exportError}</Problem>}

      {summary && (
        <section
          aria-label={t('report.title')}
          className="grid grid-cols-2 gap-3 lg:grid-cols-4 print:hidden"
        >
          <div className="panel flex flex-col gap-1 p-4">
            <p className="flex items-center gap-1.5 text-sm text-muted">
              <ArrowDownLeft size={16} className="shrink-0 text-in" aria-hidden />
              {t('report.total_credit')}
            </p>
            <Money paise={summary.creditPaise} className="text-xl font-semibold text-in sm:text-2xl" />
          </div>

          <div className="panel flex flex-col gap-1 p-4">
            <p className="flex items-center gap-1.5 text-sm text-muted">
              <ArrowUpRight size={16} className="shrink-0 text-out" aria-hidden />
              {t('report.total_debit')}
            </p>
            <Money paise={summary.debitPaise} className="text-xl font-semibold text-out sm:text-2xl" />
          </div>

          <div className="panel flex flex-col gap-1 p-4">
            <p className="flex items-center gap-1.5 text-sm text-muted">
              <Scale size={16} className="shrink-0 text-accent-text" aria-hidden />
              {t('report.net_expense')}
            </p>
            <Money
              paise={summary.netExpensePaise}
              className="text-xl font-semibold text-ink sm:text-2xl"
            />
            {summary.netExpensePaise < 0 && (
              <p className="text-xs text-muted">{t('report.net_credit_hint')}</p>
            )}
          </div>

          <div className="panel flex flex-col gap-1 p-4">
            <p className="flex items-center gap-1.5 text-sm text-muted">
              <ReceiptText size={16} className="shrink-0 text-muted" aria-hidden />
              {t('report.transactions')}
            </p>
            <p className="text-xl font-semibold text-ink sm:text-2xl">{summary.count}</p>
          </div>
        </section>
      )}

      {truncated && summary && (
        <Problem>
          {t('report.truncated', { shown: rows.length, total: summary.count })}
        </Problem>
      )}

      {error !== null || !page.data || !accounts.data || !summary ? (
        <Waiting error={error} retry={reloadAll} />
      ) : !rows.length ? (
        <Empty title={t('report.none')} hint={t('report.none_hint')} />
      ) : (
        <section className="panel overflow-hidden print:rounded-none print:border-line">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[34rem] border-collapse text-start text-sm sm:text-base print:min-w-0 print:text-[11px] print:leading-tight">
              <thead className="border-b border-line bg-sunken text-ink">
                <tr>
                  <th className="whitespace-nowrap px-4 py-3 text-start font-semibold print:px-2 print:py-1.5">
                    {t('report.col_date')}
                  </th>
                  <th className="px-4 py-3 text-start font-semibold print:px-2 print:py-1.5">
                    {t('report.col_ledger')}
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-end font-semibold text-in print:px-2 print:py-1.5">
                    {t('report.col_credit')}
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-end font-semibold text-out print:px-2 print:py-1.5">
                    {t('report.col_debit')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((entry) => {
                  const isDebit = entry.type === 'out'
                  const until = accounts.data?.find((row) => row.id === entry.account_id)?.locked_through
                  const locked = Boolean(until && entry.date <= until)
                  return (
                    <tr
                      key={entry.id}
                      onClick={() => setSelected(entry)}
                      className="cursor-pointer transition-colors hover:bg-page print:cursor-auto"
                    >
                      <td className="whitespace-nowrap px-4 py-3 align-top text-muted print:px-2 print:py-1">
                        {formatDay(entry.date, language)}
                      </td>
                      <td className="px-4 py-3 align-top print:px-2 print:py-1">
                        <span className="flex flex-wrap items-center gap-2 print:gap-1">
                          <Link
                            to={
                              entry.account_id === GENERAL_EXPENSE_ACCOUNT_ID ||
                              entry.account_id === LEGACY_STANDALONE_ACCOUNT_ID
                                ? '/general-expense'
                                : entry.account_id === RECEIVABLE_ACCOUNT_ID
                                  ? '/receivable-amount'
                                  : `/entries?account_id=${encodeURIComponent(entry.account_id)}`
                            }
                            onClick={(event) => event.stopPropagation()}
                            className="text-start font-medium wrap-anywhere underline-offset-2 hover:underline print:no-underline"
                          >
                            {entryLedgerLabel(entry)}
                          </Link>
                          {entry.account_id === GENERAL_EXPENSE_ACCOUNT_ID ||
                          entry.account_id === LEGACY_STANDALONE_ACCOUNT_ID ? (
                            <span className="rounded-full bg-out-soft px-2 py-0.5 text-xs font-medium text-out print:hidden">
                              {t('account.category_general_expense')}
                            </span>
                          ) : entry.account_id === RECEIVABLE_ACCOUNT_ID ? (
                            <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent-text print:hidden">
                              {t('account.category_receivable')}
                            </span>
                          ) : (
                            (() => {
                              const acct = accounts.data?.find((row) => row.id === entry.account_id)
                              if (!acct) return null
                              return (
                                <span
                                  className={`rounded-full px-2 py-0.5 text-xs font-semibold print:hidden ${
                                    acct.category === 'in'
                                      ? 'bg-in-soft text-in'
                                      : 'bg-out-soft text-out'
                                  }`}
                                >
                                  {t(acct.category === 'in' ? 'cash_in' : 'cash_out')}
                                </span>
                              )
                            })()
                          )}
                        </span>
                        {locked && (
                          <span className="mt-0.5 flex items-center gap-1 text-xs text-muted print:hidden">
                            <Lock size={12} aria-hidden />
                            {t('entry.locked')}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-end align-top print:px-2 print:py-1">
                        {!isDebit ? (
                          <Money paise={entry.amount_paise} className="font-semibold text-in" />
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-end align-top print:px-2 print:py-1">
                        {isDebit ? (
                          <Money paise={entry.amount_paise} className="font-semibold text-out" />
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot className="border-t-2 border-control/40 bg-sunken font-semibold">
                <tr>
                  <td className="px-4 py-3 print:px-2 print:py-1.5">{t('report.total')}</td>
                  <td className="px-4 py-3 text-sm font-normal text-muted print:px-2 print:py-1.5 print:text-[11px]">
                    {t('entries_count', { count: summary.count })}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-end print:px-2 print:py-1.5">
                    <Money paise={summary.creditPaise} className="font-semibold text-in" />
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-end print:px-2 print:py-1.5">
                    <Money paise={summary.debitPaise} className="font-semibold text-out" />
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}

      {summary && rows.length > 0 && (
        <div className="flex flex-col items-center gap-3 print:hidden">
          <p className="text-sm text-muted">
            {t('report.showing_count', { shown: rows.length, total: summary.count })}
          </p>
          {olderError !== null && <OlderReportError error={olderError} />}
          {last?.next && (
            <button type="button" className="btn btn-quiet" onClick={loadMore}>
              {t('more')}
            </button>
          )}
        </div>
      )}

      {selected && accounts.data && (
        <EntrySheet
          target={{ entry: selected }}
          accounts={accounts.data}
          accountName={accountName}
          onClose={() => setSelected(null)}
          onAccountCreated={() => void accounts.reload()}
          onChanged={() => {
            setSelected(null)
            reloadAll()
          }}
        />
      )}
    </>
  )
}

function OlderReportError({ error }: { error: unknown }) {
  const { explain } = useI18n()
  return <Problem>{explain(error)}</Problem>
}
