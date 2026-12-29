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
  groupEntriesByAccount,
  REPORT_PAGE_LIMIT,
  reportFileName,
  summarizeGroups,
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
  const [printEntries, setPrintEntries] = useState<Entry[] | null>(null)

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

  const accountCategory = (id: string): 'in' | 'out' | undefined =>
    id === GENERAL_EXPENSE_ACCOUNT_ID ||
    id === LEGACY_STANDALONE_ACCOUNT_ID ||
    id === RECEIVABLE_ACCOUNT_ID
      ? 'out'
      : accounts.data?.find((row) => row.id === id)?.category

  const rows = [...(page.data?.entries ?? []), ...(older?.entries ?? [])]
  const last = older ?? page.data
  const summary = totals.data ? summarizeReport(totals.data) : null
  const pdfGroups = groupEntriesByAccount(printEntries ?? rows, {
    range,
    accountName,
    accountCategory,
  })
  const pdfSummary = summarizeGroups(pdfGroups)
  const pdfCreditCount = pdfGroups.reduce((sum, group) => sum + group.creditEntries.length, 0)
  const pdfDebitCount = pdfGroups.reduce((sum, group) => sum + group.debitEntries.length, 0)
  const nameCounts = new Map<string, number>()
  for (const group of pdfGroups) {
    const key = group.accountName.trim().toLowerCase()
    nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1)
  }
  const isSingleDay = Boolean(range.start && range.end && range.start === range.end)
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
      const allRows = await loadAllForOutput()
      setPrintEntries(allRows)
      setPrintedAt(new Date().toISOString())
      // Give React a frame to paint any newly fetched rows and timestamp before printing.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      document.title = fileBaseName
      window.print()
    } catch {
      setExportError(t('report.export_failed'))
    } finally {
      document.title = previousTitle
      setPrintEntries(null)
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
                  filteredAccounts.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.id === GENERAL_EXPENSE_ACCOUNT_ID
                        ? `${t('account.category_general_expense')} (${t('account.special_debit')})`
                        : row.id === RECEIVABLE_ACCOUNT_ID
                          ? `${t('account.category_receivable')} (${t('account.special_debit')})`
                          : row.name}
                    </option>
                  ))
                ) : (
                  <>
                    <optgroup label={t('account.category_debit')}>
                      {accountGroups.regularDebit.map((row) => (
                        <option key={row.id} value={row.id}>
                          {row.name}
                        </option>
                      ))}
                      <option value={GENERAL_EXPENSE_ACCOUNT_ID}>
                        {t('account.category_general_expense')} ({t('account.special_debit')})
                      </option>
                      <option value={RECEIVABLE_ACCOUNT_ID}>
                        {t('account.category_receivable')} ({t('account.special_debit')})
                      </option>
                    </optgroup>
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
        <>
          <section className="panel overflow-hidden print:hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[34rem] border-collapse text-start text-sm sm:text-base">
                <thead className="border-b border-line bg-sunken text-ink">
                  <tr>
                    <th className="whitespace-nowrap px-4 py-3 text-start font-semibold">
                      {t('report.col_date')}
                    </th>
                    <th className="px-4 py-3 text-start font-semibold">
                      {t('report.col_ledger')}
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 text-end font-semibold text-in">
                      {t('report.col_credit')}
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 text-end font-semibold text-out">
                      {t('report.col_debit')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((entry) => {
                    const isDebit = entry.type === 'out'
                    const until = accounts.data?.find((row) => row.id === entry.account_id)?.locked_through
                    const locked = Boolean(until && entry.date <= until)
                    const description = entry.note?.trim() || entry.expense_name?.trim() || ''
                    return (
                      <tr
                        key={entry.id}
                        onClick={() => setSelected(entry)}
                        className="cursor-pointer transition-colors hover:bg-page"
                      >
                        <td className="whitespace-nowrap px-4 py-3 align-top text-muted">
                          {formatDay(entry.date, language)}
                        </td>
                        <td className="px-4 py-3 align-top">
                          <span className="flex flex-wrap items-center gap-2">
                            <Link
                              to={
                                entry.account_id === GENERAL_EXPENSE_ACCOUNT_ID ||
                                entry.account_id === LEGACY_STANDALONE_ACCOUNT_ID
                                  ? `/entries?account_id=${GENERAL_EXPENSE_ACCOUNT_ID}`
                                  : entry.account_id === RECEIVABLE_ACCOUNT_ID
                                    ? `/entries?account_id=${RECEIVABLE_ACCOUNT_ID}`
                                    : `/entries?account_id=${encodeURIComponent(entry.account_id)}`
                              }
                              onClick={(event) => event.stopPropagation()}
                              className="text-start font-medium wrap-anywhere underline-offset-2 hover:underline"
                            >
                              {entryLedgerLabel(entry)}
                            </Link>
                            {entry.account_id === GENERAL_EXPENSE_ACCOUNT_ID ||
                            entry.account_id === LEGACY_STANDALONE_ACCOUNT_ID ||
                            entry.account_id === RECEIVABLE_ACCOUNT_ID ? (
                              <span className="rounded-full bg-out-soft px-2 py-0.5 text-xs font-semibold text-out">
                                {t('account.special_debit')}
                              </span>
                            ) : (
                              (() => {
                                const acct = accounts.data?.find((row) => row.id === entry.account_id)
                                if (!acct) return null
                                return (
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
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
                          {description && (
                            <span className="mt-0.5 block text-xs wrap-anywhere text-muted">
                              {description}
                            </span>
                          )}
                          {locked && (
                            <span className="mt-0.5 flex items-center gap-1 text-xs text-muted">
                              <Lock size={12} aria-hidden />
                              {t('entry.locked')}
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-end align-top">
                          {!isDebit ? (
                            <Money paise={entry.amount_paise} className="font-semibold text-in" />
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-end align-top">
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
                    <td className="px-4 py-3">{t('report.total')}</td>
                    <td className="px-4 py-3 text-sm font-normal text-muted">
                      {t('entries_count', { count: summary.count })}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-end">
                      <Money paise={summary.creditPaise} className="font-semibold text-in" />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-end">
                      <Money paise={summary.debitPaise} className="font-semibold text-out" />
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          {/* Print-only account-wise grouped PDF layout (side-by-side Credit & Debit columns with entry counts) */}
          <div className="hidden print:block">
            <div className="flex flex-col gap-4">
              {pdfGroups.map((group) => {
                const showCategoryBadge =
                  !group.isSpecialDebit &&
                  Boolean(group.accountCategory) &&
                  (nameCounts.get(group.accountName.trim().toLowerCase()) ?? 0) > 1
                return (
                <section
                  key={group.accountId}
                  className="pdf-account-section overflow-hidden rounded-md border border-line"
                >
                  <table className="w-full table-fixed border-collapse text-[11px] leading-snug">
                    <thead className="pdf-account-heading border-b border-control/30 bg-sunken">
                      <tr>
                        <th className="px-3 py-1.5 text-start">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-[12px] font-bold tracking-wide text-ink uppercase">
                              {group.accountName}
                            </h2>
                            {group.isSpecialDebit && (
                              <span className="rounded bg-out-soft px-1.5 py-0.5 text-[9px] font-semibold text-out uppercase">
                                {t('account.special_debit')}
                              </span>
                            )}
                            {showCategoryBadge && (
                              <span
                                className={`rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
                                  group.accountCategory === 'in'
                                    ? 'bg-in-soft text-in'
                                    : 'bg-out-soft text-out'
                                }`}
                              >
                                {t(group.accountCategory === 'in' ? 'cash_in' : 'cash_out')}
                              </span>
                            )}
                          </div>
                        </th>
                        <th className="w-32 whitespace-nowrap px-3 py-1.5 text-end font-semibold text-in">
                          {t('report.col_credit')} ({group.creditEntries.length})
                        </th>
                        <th className="w-32 whitespace-nowrap px-3 py-1.5 text-end font-semibold text-out">
                          {t('report.col_debit')} ({group.debitEntries.length})
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {group.entries.map((entry) => {
                        const isCredit = entry.type === 'in'
                        const desc =
                          entry.note?.trim() ||
                          entry.expense_name?.trim() ||
                          t('report.no_description')
                        return (
                          <tr key={entry.id}>
                            <td className="px-3 py-1 align-top">
                              <span className="wrap-anywhere text-ink">{desc}</span>
                              {!isSingleDay && (
                                <span className="ms-2 whitespace-nowrap text-[9.5px] text-muted">
                                  {formatDay(entry.date, language)}
                                </span>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-3 py-1 text-end align-top">
                              {isCredit ? (
                                <Money paise={entry.amount_paise} className="font-medium text-in" />
                              ) : (
                                <span className="text-muted">-</span>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-3 py-1 text-end align-top">
                              {!isCredit ? (
                                <Money paise={entry.amount_paise} className="font-medium text-out" />
                              ) : (
                                <span className="text-muted">-</span>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                    <tfoot className="pdf-account-footer border-t border-control/40 bg-sunken/70 font-semibold">
                      <tr>
                        <td className="px-3 py-1.5 text-ink">{t('report.total')}</td>
                        <td className="whitespace-nowrap px-3 py-1.5 text-end text-in">
                          <Money paise={group.creditTotalPaise} />
                        </td>
                        <td className="whitespace-nowrap px-3 py-1.5 text-end text-out">
                          <Money paise={group.debitTotalPaise} />
                        </td>
                      </tr>
                    </tfoot>
                  </table>

                  {group.hasBothSides && (
                    <footer className="pdf-account-footer flex items-center justify-between gap-3 border-t border-line bg-sunken px-3 py-1 text-[10px] font-semibold text-ink">
                      <span>{t('report.account_total')}</span>
                      <span className={group.netDebitPaise >= 0 ? 'text-out' : 'text-in'}>
                        {group.netDebitPaise >= 0
                          ? t('report.net_debit')
                          : t('report.net_credit')}
                        : <Money paise={Math.abs(group.netDebitPaise)} />
                      </span>
                    </footer>
                  )}
                </section>
                )
              })}

              {pdfGroups.length > 0 && (
                <section className="pdf-account-footer rounded-md border border-control/40 bg-sunken px-3 py-2">
                  <div className="mb-1 flex items-center justify-between border-b border-line pb-1">
                    <h2 className="text-[11px] font-bold tracking-wide text-ink uppercase">
                      {t('report.grand_summary')}
                    </h2>
                    <span className="text-[10px] text-muted">
                      {t('entries_count', { count: pdfSummary.count })}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-3 text-[11px]">
                    <div>
                      <p className="text-[9.5px] text-muted">
                        {t('report.total_credit')} ({pdfCreditCount})
                      </p>
                      <Money paise={pdfSummary.creditPaise} className="font-bold text-in" />
                    </div>
                    <div>
                      <p className="text-[9.5px] text-muted">
                        {t('report.total_debit')} ({pdfDebitCount})
                      </p>
                      <Money paise={pdfSummary.debitPaise} className="font-bold text-out" />
                    </div>
                    <div className="text-end">
                      <p className="text-[9.5px] text-muted">{t('report.net_expense')}</p>
                      <Money paise={pdfSummary.netExpensePaise} className="font-bold text-ink" />
                    </div>
                  </div>
                </section>
              )}
            </div>
          </div>
        </>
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
