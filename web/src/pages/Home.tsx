import { Link } from 'react-router'
import {
  GENERAL_EXPENSE_ACCOUNT_ID,
  query,
  RECEIVABLE_ACCOUNT_ID,
  type Totals,
} from '../api'
import { AddButtons, TotalsRow } from '../components/EntryList'
import { Balance, Empty, Waiting } from '../components/ui'
import { periodRange } from '../format'
import { useI18n } from '../i18n'
import { useMe } from '../session'
import { useData } from '../useData'
import { NoAccount, useEntries } from './Entries'

export function HomePage() {
  const { t } = useI18n()
  const me = useMe()
  const totals = useData<Totals>(`/entries/totals${query(periodRange('today'))}`)
  const view = useEntries('/entries?limit=5', 'h3', totals.reload)
  const balances =
    view.accounts?.filter((row) => !row.system && row.balance_paise !== undefined) ?? []

  if (view.error !== null || !view.entries || !view.accounts) {
    return (
      <>
        <h1 className="text-2xl font-semibold">{me.name}</h1>
        <Waiting error={view.error} retry={view.reload} />
      </>
    )
  }
  return (
    <>
      <h1 className="text-2xl font-semibold wrap-anywhere">{me.name}</h1>
      <AddButtons onAdd={view.add} large />

      <div className="grid grid-cols-2 gap-3">
        <Link
          to={`/entries${query({ account_id: GENERAL_EXPENSE_ACCOUNT_ID })}`}
          className="btn btn-quiet"
        >
          {t('account.category_general_expense')}
        </Link>
        <Link
          to={`/entries${query({ account_id: RECEIVABLE_ACCOUNT_ID })}`}
          className="btn btn-quiet"
        >
          {t('account.category_receivable')}
        </Link>
      </div>

      {totals.data && (
        <section className="panel flex flex-col gap-3 p-4">
          <h2 className="font-semibold">{t('period.today')}</h2>
          <TotalsRow inPaise={totals.data.in_paise} outPaise={totals.data.out_paise} />
        </section>
      )}
      {balances.length > 0 && (
        <section className="panel p-4">
          <h2 className="font-semibold">{t('balance')}</h2>
          <ul className="divide-y divide-line">
            {balances.map((row) => (
              <li key={row.id}>
                <Link
                  to={`/entries${query({ account_id: row.id })}`}
                  className="flex items-start justify-between gap-4 py-3 last:pb-0"
                >
                  <span className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="wrap-anywhere underline decoration-line underline-offset-4">
                      {row.name}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                        row.category === 'in' ? 'bg-in-soft text-in' : 'bg-out-soft text-out'
                      }`}
                    >
                      {t(row.category === 'in' ? 'cash_in' : 'cash_out')}
                    </span>
                  </span>
                  <span className="shrink-0 text-end">
                    <Balance paise={row.balance_paise!} className="text-lg font-semibold" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t('dash.recent')}</h2>
        {view.entries.length ? (
          <>
            {view.list}
            <Link to="/entries" className="btn btn-quiet self-center">
              {t('dash.see_all')}
            </Link>
          </>
        ) : view.accounts.length ? (
          <Empty title={t('entry.none')} hint={t('entry.none_hint')} />
        ) : (
          <NoAccount />
        )}
      </section>
      {view.sheet}
    </>
  )
}
