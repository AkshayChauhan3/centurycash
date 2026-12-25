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
import {
  type Account,
  api,
  type Entry,
  type EntryPage,
  query,
  STANDALONE_ACCOUNT_ID,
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
  const userId = isAdmin ? value('user_id') : ''
  const period = (value('period') || 'month') as Period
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
    id === STANDALONE_ACCOUNT_ID
      ? t('account.standalone_short')
      : accounts.data?.find((row) => row.id === id)?.name ?? '—'
  const entryLedgerLabel = (entry: Entry) =>
    entry.account_id === STANDALONE_ACCOUNT_ID
      ? `${entry.expense_name || t('account.standalone_short')} (${t('account.standalone_short')})`
      : accountName(entry.account_id)
  const userName = (id: string) => users.data?.find((row) => row.id === id)?.name ?? '—'

  const ledgerLabel =
    accountId === STANDALONE_ACCOUNT_ID
      ? t('account.standalone')
      : accountId
        ? accountName(accountId)
        : t('report.all_ledgers')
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
  const isFiltered = Boolean(accountId || userId || period !== 'month')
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
          accountName: (id) =>
            id === STANDALONE_ACCOUNT_ID ? t('account.standalone_short') : accountName(id),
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

      {/* Print-only formal report heading */}
      <header className="hidden flex-col gap-1 border-b border-line pb-4 print:flex">
        <p className="text-sm font-medium text-muted">{t('app')}</p>
        <h1 className="text-2xl font-semibold text-ink">{t('report.title')}</h1>
        <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm text-ink">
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
          <p className="text-xs text-muted">
            {t('report.generated', { when: formatMoment(printedAt, language) })}
          </p>
        )}
      </header>

      <section
        aria-label={t('filter.title')}
        className="panel flex flex-col gap-4 p-4 print:hidden"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]">
          <Field label={t('report.ledger')}>
            {(input) => (
              <select
                {...input}
                className="input"
                value={accountId}
                onChange={(event) => change({ account_id: event.target.value })}
              >
                <option value="">{t('report.all_ledgers')}</option>
                <option value={STANDALONE_ACCOUNT_ID}>{t('account.standalone')}</option>
                {(accounts.data ?? []).map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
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
          className="grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4"
        >
          <div className="panel flex flex-col gap-1 p-4">
            <p className="flex items-center gap-1.5 text-sm text-muted">
              <ArrowUpRight size={16} className="shrink-0 text-out" aria-hidden />
              {t('report.total_debit')}
            </p>
            <Money paise={summary.debitPaise} className="text-xl font-semibold text-out sm:text-2xl" />
          </div>

          <div className="panel flex flex-col gap-1 p-4">
            <p className="flex items-center gap-1.5 text-sm text-muted">
              <ArrowDownLeft size={16} className="shrink-0 text-in" aria-hidden />
              {t('report.total_credit')}
            </p>
            <Money paise={summary.creditPaise} className="text-xl font-semibold text-in sm:text-2xl" />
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
            <table className="w-full min-w-[34rem] border-collapse text-start text-sm sm:text-base print:min-w-0 print:text-xs">
              <thead className="border-b border-line bg-sunken text-ink">
                <tr>
                  <th className="whitespace-nowrap px-4 py-3 text-start font-semibold">
                    {t('report.col_date')}
                  </th>
                  <th className="px-4 py-3 text-start font-semibold">{t('report.col_ledger')}</th>
                  <th className="whitespace-nowrap px-4 py-3 text-end font-semibold text-out">
                    {t('report.col_debit')}
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 text-end font-semibold text-in">
                    {t('report.col_credit')}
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
                      <td className="whitespace-nowrap px-4 py-3 align-top text-muted">
                        {formatDay(entry.date, language)}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <span className="flex flex-wrap items-center gap-2">
                          <Link
                            to={`/entries?account_id=${encodeURIComponent(entry.account_id)}`}
                            onClick={(event) => event.stopPropagation()}
                            className="text-start font-medium wrap-anywhere underline-offset-2 hover:underline print:no-underline"
                          >
                            {entry.account_id === STANDALONE_ACCOUNT_ID
                              ? entry.expense_name || t('account.standalone_short')
                              : accountName(entry.account_id)}
                          </Link>
                          {entry.account_id === STANDALONE_ACCOUNT_ID && (
                            <span className="rounded-full bg-sunken px-2 py-0.5 text-xs font-medium text-accent-text">
                              {t('account.standalone_short')}
                            </span>
                          )}
                        </span>
                        {entry.account_id !== STANDALONE_ACCOUNT_ID && locked && (
                          <span className="mt-0.5 flex items-center gap-1 text-xs text-muted">
                            <Lock size={12} aria-hidden />
                            {t('entry.locked')}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-end align-top">
                        {isDebit ? (
                          <Money paise={entry.amount_paise} className="font-semibold text-out" />
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-end align-top">
                        {!isDebit ? (
                          <Money paise={entry.amount_paise} className="font-semibold text-in" />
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
                  <td className="px-4 py-3">{t('report.total')}</td>
                  <td className="px-4 py-3 text-sm font-normal text-muted">
                    {t('entries_count', { count: summary.count })}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-end">
                    <Money paise={summary.debitPaise} className="font-semibold text-out" />
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-end">
                    <Money paise={summary.creditPaise} className="font-semibold text-in" />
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
