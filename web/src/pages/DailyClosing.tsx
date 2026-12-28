import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  RefreshCw,
  Scale,
} from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import {
  api,
  ApiError,
  type DailyBalance,
  GENERAL_EXPENSE_ACCOUNT_ID,
  RECEIVABLE_ACCOUNT_ID,
} from '../api'
import { Check, Field, Money, Problem, useToast, Waiting } from '../components/ui'
import { FIRST_DAY, formatDay, formatMoment, today } from '../format'
import { useI18n } from '../i18n'
import { useData } from '../useData'

export function DailyClosingPage() {
  const { t, language, explain } = useI18n()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const selectedDate = params.get('date') || today()

  const summary = useData<DailyBalance>(`/daily-balance/${selectedDate}`)
  const history = useData<DailyBalance[]>('/daily-balance')

  const [confirmed, setConfirmed] = useState(false)
  const [mustConfirm, setMustConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const reloadAll = () => {
    void summary.reload()
    void history.reload()
  }

  async function finalize() {
    if (!summary.data) return
    setMustConfirm(!confirmed)
    if (!confirmed) return
    setBusy(true)
    setError(null)
    try {
      await api.post<DailyBalance>(`/daily-balance/${selectedDate}/finalize`, {
        opening_paise: summary.data.opening_paise,
        credit_paise: summary.data.credit_paise,
        general_expense_paise: summary.data.general_expense_paise,
        receivable_paise: summary.data.receivable_paise,
        closing_paise: summary.data.closing_paise,
      })
      toast('closing.done')
      setConfirmed(false)
      reloadAll()
    } catch (problem) {
      setError(problem)
      if (problem instanceof ApiError && problem.code === 'LOCK_TOTALS_CHANGED') {
        reloadAll()
        setConfirmed(false)
      }
    } finally {
      setBusy(false)
    }
  }

  async function recalculate() {
    setBusy(true)
    setError(null)
    try {
      await api.post(`/daily-balance/recalculate?from=${selectedDate}`, {})
      toast('closing.recalculated')
      reloadAll()
    } catch (problem) {
      setError(problem)
    } finally {
      setBusy(false)
    }
  }

  const day = formatDay(selectedDate, language)
  const data = summary.data

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{t('closing.title')}</h1>
          <p className="mt-1 text-muted">{t('closing.subtitle')}</p>
        </div>
        <Field label={t('entry.date')}>
          {(input) => (
            <input
              {...input}
              type="date"
              className="input w-44"
              min={FIRST_DAY}
              max={today()}
              value={selectedDate}
              onChange={(event) => {
                setConfirmed(false)
                setMustConfirm(false)
                setError(null)
                setParams(event.target.value ? { date: event.target.value } : {}, { replace: true })
              }}
            />
          )}
        </Field>
      </div>

      {!data ? (
        <Waiting error={summary.error} retry={reloadAll} />
      ) : (
        <>
          {/* Three-Way Cross-Verification cards */}
          <section className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">{t('closing.verify_heading')}</h2>
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  data.finalized
                    ? data.needs_recalculation
                      ? 'bg-out-soft text-out'
                      : 'bg-in-soft text-in'
                    : 'bg-sunken text-muted'
                }`}
              >
                {data.finalized
                  ? data.needs_recalculation
                    ? t('closing.needs_recalc')
                    : t('closing.finalized')
                  : t('closing.open')}
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <Link
                to={`/entries?type=in&period=custom&start=${selectedDate}&end=${selectedDate}`}
                className="panel flex flex-col gap-1 p-4 hover:bg-page"
              >
                <p className="flex items-center gap-1.5 text-sm text-muted">
                  <ArrowDownLeft size={16} className="text-in" aria-hidden />
                  {t('closing.credit')}
                </p>
                <Money paise={data.credit_paise} className="text-2xl font-semibold text-in" />
                <p className="text-xs text-muted">{t('entries_count', { count: data.credit_count })}</p>
              </Link>

              <Link
                to={`/entries?account_id=${GENERAL_EXPENSE_ACCOUNT_ID}&period=custom&start=${selectedDate}&end=${selectedDate}`}
                className="panel flex flex-col gap-1 p-4 hover:bg-page"
              >
                <p className="flex items-center gap-1.5 text-sm text-muted">
                  <ArrowUpRight size={16} className="text-out" aria-hidden />
                  {t('closing.general_expense')}
                </p>
                <Money
                  paise={data.general_expense_paise}
                  className="text-2xl font-semibold text-out"
                />
                <p className="text-xs text-muted">
                  {t('entries_count', { count: data.general_expense_count })}
                </p>
              </Link>

              <Link
                to={`/entries?account_id=${RECEIVABLE_ACCOUNT_ID}&period=custom&start=${selectedDate}&end=${selectedDate}`}
                className="panel flex flex-col gap-1 p-4 hover:bg-page"
              >
                <p className="flex items-center gap-1.5 text-sm text-muted">
                  <Scale size={16} className="text-accent-text" aria-hidden />
                  {t('closing.receivable')}
                </p>
                <Money
                  paise={data.receivable_paise}
                  className="text-2xl font-semibold text-accent-text"
                />
                <p className="text-xs text-muted">
                  {t('entries_count', { count: data.receivable_count })}
                </p>
              </Link>
            </div>
          </section>

          {/* Daily Calculation Breakdown */}
          <section className="panel flex flex-col gap-4 p-4">
            <p className="text-xs font-medium text-muted">{t('closing.formula')}</p>
            <dl className="divide-y divide-line">
              <div className="flex items-baseline justify-between gap-4 py-2.5">
                <dt>
                  <span className="font-medium">{t('closing.opening')}</span>
                  <span className="ms-2 text-xs text-muted">
                    {data.previous_date
                      ? t('closing.from_prev', { date: formatDay(data.previous_date, language) })
                      : t('closing.no_prev')}
                  </span>
                </dt>
                <dd>
                  <Money paise={data.opening_paise} className="text-lg font-semibold" />
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-2.5">
                <dt className="text-in">+ {t('closing.credit')}</dt>
                <dd>
                  <Money paise={data.credit_paise} className="text-lg font-semibold text-in" />
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-2.5">
                <dt className="text-out">− {t('closing.general_expense')}</dt>
                <dd>
                  <Money
                    paise={data.general_expense_paise}
                    className="text-lg font-semibold text-out"
                  />
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-2.5">
                <dt className="text-accent-text">− {t('closing.receivable')}</dt>
                <dd>
                  <Money
                    paise={data.receivable_paise}
                    className="text-lg font-semibold text-accent-text"
                  />
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-2.5 text-sm text-muted">
                <dt>{t('closing.day_net')}</dt>
                <dd>
                  <Money paise={data.day_net_paise} className="font-semibold text-ink" />
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-3">
                <dt className="font-semibold">{t('closing.calculated')}</dt>
                <dd>
                  <Money paise={data.closing_paise} className="text-xl font-semibold text-ink" />
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 rounded-lg bg-accent-soft px-3 py-3">
                <dt className="font-semibold text-accent-text">{t('closing.next_opening')}</dt>
                <dd>
                  <Money
                    paise={data.next_opening_paise}
                    className="text-2xl font-bold text-accent-text"
                  />
                </dd>
              </div>
            </dl>

            {error !== null && <Problem>{explain(error)}</Problem>}

            {data.finalized && data.finalized_by_name && data.finalized_at && (
              <p className="flex items-center gap-2 text-sm text-in">
                <CheckCircle2 size={16} aria-hidden />
                {t('closing.finalized_by', {
                  name: data.finalized_by_name,
                  when: formatMoment(data.finalized_at, language),
                })}
              </p>
            )}

            <div className="flex flex-col gap-3 border-t border-line pt-4">
              {(!data.finalized || data.needs_recalculation) && (
                <>
                  <Check
                    label={t('closing.confirm', { date: day })}
                    checked={confirmed}
                    aria-invalid={mustConfirm && !confirmed ? true : undefined}
                    onChange={(event) => {
                      setConfirmed(event.target.checked)
                      if (event.target.checked) setMustConfirm(false)
                    }}
                  />
                  {mustConfirm && !confirmed && (
                    <p role="alert" className="text-sm font-medium text-out">
                      {t('closing.confirm_first')}
                    </p>
                  )}
                </>
              )}
              <div className="flex flex-wrap gap-2">
                {(!data.finalized || data.needs_recalculation) && (
                  <button
                    type="button"
                    className="btn btn-main"
                    disabled={busy}
                    onClick={() => void finalize()}
                  >
                    <CheckCircle2 size={18} aria-hidden />
                    {t(busy ? 'saving' : 'closing.finalize')}
                  </button>
                )}
                {data.finalized && (
                  <button
                    type="button"
                    className="btn btn-quiet"
                    disabled={busy}
                    onClick={() => void recalculate()}
                  >
                    <RefreshCw size={18} aria-hidden />
                    {t('closing.recalculate')}
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Separate daily record of opening & closing balances */}
          <section className="panel overflow-hidden">
            <h2 className="border-b border-line bg-sunken px-4 py-3 text-lg font-semibold">
              {t('closing.history')}
            </h2>
            {!history.data ? (
              <Waiting error={history.error} retry={history.reload} />
            ) : !history.data.length ? (
              <p className="px-4 py-6 text-center text-muted">{t('closing.no_history')}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[40rem] border-collapse text-sm">
                  <thead className="border-b border-line bg-sunken/60 text-muted">
                    <tr>
                      <th className="px-4 py-2.5 text-start font-medium">{t('entry.date')}</th>
                      <th className="px-4 py-2.5 text-end font-medium">{t('closing.opening')}</th>
                      <th className="px-4 py-2.5 text-end font-medium text-in">{t('cash_in')}</th>
                      <th className="px-4 py-2.5 text-end font-medium text-out">
                        {t('account.category_general_expense')}
                      </th>
                      <th className="px-4 py-2.5 text-end font-medium text-accent-text">
                        {t('account.category_receivable')}
                      </th>
                      <th className="px-4 py-2.5 text-end font-medium">
                        {t('closing.next_opening')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {history.data.map((row) => (
                      <tr key={row.date} className="hover:bg-page">
                        <td className="px-4 py-2.5">
                          <Link
                            to={`/closing?date=${row.date}`}
                            className="font-medium underline decoration-line underline-offset-4 hover:decoration-accent"
                          >
                            {formatDay(row.date, language)}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5 text-end">
                          <Money paise={row.opening_paise} />
                        </td>
                        <td className="px-4 py-2.5 text-end text-in">
                          <Money paise={row.credit_paise} />
                        </td>
                        <td className="px-4 py-2.5 text-end text-out">
                          <Money paise={row.general_expense_paise} />
                        </td>
                        <td className="px-4 py-2.5 text-end text-accent-text">
                          <Money paise={row.receivable_paise} />
                        </td>
                        <td className="px-4 py-2.5 text-end font-semibold">
                          <Money paise={row.next_opening_paise} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </>
  )
}
