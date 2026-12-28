import { useState } from 'react'
import { Link } from 'react-router'
import { splitAccountsByCategory } from '../accounts'
import {
  type DashboardData,
  GENERAL_EXPENSE_ACCOUNT_ID,
  query,
  RECEIVABLE_ACCOUNT_ID,
} from '../api'
import { DayChart } from '../components/DayChart'
import { AddButtons, TotalsRow } from '../components/EntryList'
import { PeriodPicker } from '../components/PeriodPicker'
import { Balance, Empty, Money, Waiting } from '../components/ui'
import { chosenRange, type Period, type Range } from '../format'
import { useI18n } from '../i18n'
import { useData } from '../useData'
import { useEntries } from './Entries'

export function DashboardPage() {
  const { t } = useI18n()
  const [period, setPeriod] = useState<Period>('today')
  const [custom, setCustom] = useState<Range>({ start: '', end: '' })
  const { data, error, reload } = useData<DashboardData>(
    `/dashboard${query(chosenRange(period, custom))}`,
  )
  const view = useEntries('/entries?limit=5', 'h3', reload)
  const forPeriod = { period, ...(period === 'custom' && custom) }

  if (!data) {
    return (
      <>
        <h1 className="text-2xl font-semibold">{t('nav.dashboard')}</h1>
        <Waiting error={error} retry={reload} />
      </>
    )
  }

  const groups = splitAccountsByCategory(data.accounts)
  const tb = data.today_balance

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold">{t('nav.dashboard')}</h1>
        <AddButtons onAdd={view.add} />
      </div>
      {error !== null && <Waiting error={error} retry={reload} />}

      {/* Today's Closing Balance & Next Day Opening Carry-Forward */}
      <Link
        to="/closing"
        className="panel flex flex-col gap-3 rounded-2xl border-accent/40 bg-accent-soft px-5 py-5 transition-colors hover:bg-accent-soft/80 sm:px-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-accent-text">{t('dash.daily_closing')}</h2>
          <span className="text-sm font-medium text-accent-text underline underline-offset-4">
            {t('nav.closing')} →
          </span>
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
          <div>
            <p className="text-xs text-muted">{t('closing.opening')}</p>
            <Money paise={tb.opening_paise} className="text-lg font-semibold text-ink" />
          </div>
          <div>
            <p className="text-xs text-muted">+ {t('cash_in')}</p>
            <Money paise={tb.credit_paise} className="text-lg font-semibold text-in" />
          </div>
          <div>
            <p className="text-xs text-muted">− {t('dash.general_expense')}</p>
            <Money paise={tb.general_expense_paise} className="text-lg font-semibold text-out" />
          </div>
          <div>
            <p className="text-xs text-muted">− {t('dash.receivable')}</p>
            <Money paise={tb.receivable_paise} className="text-lg font-semibold text-accent-text" />
          </div>
          <div>
            <p className="text-xs font-medium text-accent-text">{t('closing.next_opening')}</p>
            <Money paise={tb.next_opening_paise} className="text-2xl font-bold text-accent-text" />
          </div>
        </div>
      </Link>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-6">
          <section className="panel flex min-w-0 flex-col gap-4 p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">{t('dash.accounts')}</h2>
            </div>

            <div className="flex flex-col gap-4">
              <div>
                <h3 className="mb-1 text-xs font-semibold tracking-wide text-out uppercase">
                  {t('account.category_debit')}
                </h3>
                <div className="mb-2 grid grid-cols-2 gap-2">
                  <Link
                    to={`/entries${query({ account_id: GENERAL_EXPENSE_ACCOUNT_ID })}`}
                    className="rounded-lg border border-out/30 bg-out-soft/30 p-3 hover:bg-out-soft/50"
                  >
                    <p className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-out">
                      <span>{t('dash.general_expense')}</span>
                      <span className="rounded-full bg-out-soft px-1.5 py-0.5 text-[10px] font-semibold text-out">
                        {t('account.special_debit')}
                      </span>
                    </p>
                    <Money paise={data.general_expense.out_paise} className="text-lg font-semibold text-out" />
                    <p className="text-xs text-muted">
                      {t('entries_count', { count: data.general_expense.count })}
                    </p>
                  </Link>
                  <Link
                    to={`/entries${query({ account_id: RECEIVABLE_ACCOUNT_ID })}`}
                    className="rounded-lg border border-accent/30 bg-accent-soft/30 p-3 hover:bg-accent-soft/50"
                  >
                    <p className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-accent-text">
                      <span>{t('dash.receivable')}</span>
                      <span className="rounded-full bg-out-soft px-1.5 py-0.5 text-[10px] font-semibold text-out">
                        {t('account.special_debit')}
                      </span>
                    </p>
                    <Money
                      paise={data.receivable.out_paise}
                      className="text-lg font-semibold text-accent-text"
                    />
                    <p className="text-xs text-muted">
                      {t('entries_count', { count: data.receivable.count })}
                    </p>
                  </Link>
                </div>

                {groups.regularDebit.length > 0 && (
                  <ul className="divide-y divide-line">
                    {groups.regularDebit.map((row) => (
                      <li key={row.id}>
                        <Link
                          to={`/entries${query({ account_id: row.id })}`}
                          className="flex min-h-12 items-start justify-between gap-4 py-2.5"
                        >
                          <span className="min-w-0">
                            <span className="font-medium wrap-anywhere underline decoration-line underline-offset-4">
                              {row.name}
                            </span>
                            {!row.active && (
                              <span className="block text-sm text-muted">{t('account.inactive')}</span>
                            )}
                          </span>
                          <span className="shrink-0 text-end">
                            <Balance paise={row.balance_paise!} className="text-lg font-semibold" />
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {groups.credit.length > 0 && (
                <div>
                  <h3 className="mb-1 text-xs font-semibold tracking-wide text-in uppercase">
                    {t('account.category_credit')}
                  </h3>
                  <ul className="divide-y divide-line">
                    {groups.credit.map((row) => (
                      <li key={row.id}>
                        <Link
                          to={`/entries${query({ account_id: row.id })}`}
                          className="flex min-h-12 items-start justify-between gap-4 py-2.5"
                        >
                          <span className="min-w-0">
                            <span className="font-medium wrap-anywhere underline decoration-line underline-offset-4">
                              {row.name}
                            </span>
                            {!row.active && (
                              <span className="block text-sm text-muted">{t('account.inactive')}</span>
                            )}
                          </span>
                          <span className="shrink-0 text-end">
                            <Balance paise={row.balance_paise!} className="text-lg font-semibold" />
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </section>

          <section className="panel flex min-w-0 flex-col gap-4 p-4">
            <div className="grid grid-cols-2 gap-3">
              <PeriodPicker
                period={period}
                custom={custom}
                onChange={(next, dates) => {
                  setPeriod(next)
                  setCustom(dates)
                }}
              />
            </div>
            <TotalsRow inPaise={data.totals.in_paise} outPaise={data.totals.out_paise} />
            <div className="flex flex-wrap gap-3 text-sm">
              <Link
                to={`/reports?account_id=${GENERAL_EXPENSE_ACCOUNT_ID}`}
                className="text-accent-text hover:underline"
              >
                {t('account.category_general_expense')} report →
              </Link>
              <Link
                to={`/reports?account_id=${RECEIVABLE_ACCOUNT_ID}`}
                className="text-accent-text hover:underline"
              >
                {t('account.category_receivable')} report →
              </Link>
            </div>
            <h2 className="mt-2 text-lg font-semibold">{t('dash.users')}</h2>
            {data.users.length ? (
              <table className="w-full text-end">
                <thead className="text-sm text-muted">
                  <tr>
                    <th className="pb-2 text-start font-medium">{t('user.name')}</th>
                    <th className="pb-2 font-medium">{t('cash_in')}</th>
                    <th className="pb-2 font-medium">{t('cash_out')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.users.map((row) => (
                    <tr key={row.id}>
                      <th className="py-3 text-start font-medium">
                        <Link
                          to={`/entries${query({ user_id: row.id, ...forPeriod })}`}
                          className="wrap-anywhere underline decoration-line underline-offset-4"
                        >
                          {row.name}
                        </Link>
                      </th>
                      <td className="ps-2">
                        <Money paise={row.in_paise} />
                      </td>
                      <td className="ps-2">
                        <Money paise={row.out_paise} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="text-muted">{t('dash.no_users')}</p>
            )}
          </section>
        </div>

        <section className="panel min-w-0 p-4">
          <h2 className="mb-3 text-lg font-semibold">{t('dash.chart')}</h2>
          <DayChart days={data.days} />
        </section>

        <section className="flex min-w-0 flex-col gap-3 lg:col-span-2">
          <h2 className="text-lg font-semibold">{t('dash.recent')}</h2>
          {view.entries?.length ? (
            <>
              {view.list}
              <Link to="/entries" className="btn btn-quiet self-center">
                {t('dash.see_all')}
              </Link>
            </>
          ) : view.entries ? (
            <Empty title={t('entry.none')} hint={t('entry.none_hint')} />
          ) : (
            <Waiting error={view.error} retry={view.reload} />
          )}
        </section>
      </div>
      {view.sheet}
    </>
  )
}
