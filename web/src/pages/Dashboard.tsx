import { useState } from 'react'
import { Link } from 'react-router'
import { type DashboardData, query } from '../api'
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
  const [period, setPeriod] = useState<Period>('month')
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
  if (!data.accounts.length) {
    return (
      <>
        <h1 className="text-2xl font-semibold">{t('nav.dashboard')}</h1>
        <Empty title={t('account.none')} hint={t('account.none_hint')}>
          <Link to="/accounts" className="btn btn-main">
            {t('nav.accounts')}
          </Link>
        </Empty>
      </>
    )
  }
  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold">{t('nav.dashboard')}</h1>
        <AddButtons onAdd={view.add} />
      </div>
      {error !== null && <Waiting error={error} retry={reload} />}

      <section className="flex flex-col gap-1 rounded-2xl bg-accent-soft px-5 py-5 sm:px-6">
        <h2 className="text-muted">{t('total_balance')}</h2>
        <Balance paise={data.balance_paise} className="text-[clamp(1.5rem,8.5vw,2.25rem)] font-semibold sm:text-5xl" />
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-6">
        <section className="panel flex min-w-0 flex-col gap-4 p-4">
          <h2 className="text-lg font-semibold">{t('dash.accounts')}</h2>
          <ul className="divide-y divide-line">
            {data.accounts.map((row) => (
              <li key={row.id}>
                <Link
                  to={`/entries${query({ account_id: row.id })}`}
                  className="flex min-h-12 items-start justify-between gap-4 py-3"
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
