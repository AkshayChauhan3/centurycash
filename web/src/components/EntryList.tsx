import { ArrowDownLeft, ArrowUpRight, Lock } from 'lucide-react'
import {
  type Account,
  type Entry,
  GENERAL_EXPENSE_ACCOUNT_ID,
  LEGACY_STANDALONE_ACCOUNT_ID,
  RECEIVABLE_ACCOUNT_ID,
} from '../api'
import { formatDay } from '../format'
import { useI18n } from '../i18n'
import { Money } from './ui'

type Props = {
  entries: Entry[]
  accounts: Account[]
  accountName: (id: string) => string
  /** Given for the admin, who sees entries of several people. */
  userName?: (id: string) => string
  savedId: string | null
  /** The heading level of each day, one below the heading above the list. */
  dayHeading: 'h2' | 'h3'
  onOpen: (entry: Entry) => void
}

/** The ledger: entries by day, clearly showing Credit, Debit, General Expense, and Receivable Amount. */
export function EntryList({
  entries,
  accounts,
  accountName,
  userName,
  savedId,
  dayHeading: DayHeading,
  onOpen,
}: Props) {
  const { t, language } = useI18n()
  const days = new Map<string, Entry[]>()
  for (const entry of entries) days.set(entry.date, [...(days.get(entry.date) ?? []), entry])

  return (
    <div className="flex flex-col gap-5">
      {[...days].map(([day, rows]) => (
        <section key={day}>
          <DayHeading className="mb-2 text-sm font-semibold text-muted">{formatDay(day, language)}</DayHeading>
          <ul className="panel divide-y divide-line overflow-hidden">
            {rows.map((entry) => {
              const isIn = entry.type === 'in'
              const isGeneral =
                entry.account_id === GENERAL_EXPENSE_ACCOUNT_ID ||
                entry.account_id === LEGACY_STANDALONE_ACCOUNT_ID
              const isReceivable = entry.account_id === RECEIVABLE_ACCOUNT_ID
              const Arrow = isIn ? ArrowDownLeft : ArrowUpRight
              const until = accounts.find((row) => row.id === entry.account_id)?.locked_through ?? null
              const title = isGeneral
                ? t('account.category_general_expense')
                : isReceivable
                  ? t('account.category_receivable')
                  : accountName(entry.account_id)
              const description = entry.note || entry.expense_name || ''
              return (
                <li
                  key={entry.id}
                  className={entry.id === savedId ? 'just-saved' : undefined}
                >
                  <button
                    type="button"
                    className="flex min-h-16 w-full items-center gap-3 px-3 py-2 text-start -outline-offset-2 hover:bg-page"
                    onClick={() => onOpen(entry)}
                  >
                    <span
                      className={`grid size-9 shrink-0 place-items-center rounded-full ${
                        isIn ? 'bg-in-soft text-in' : 'bg-out-soft text-out'
                      }`}
                    >
                      <Arrow size={20} aria-hidden />
                    </span>
                    <span className="min-w-0 grow">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-medium wrap-anywhere">{title}</span>
                        {isGeneral && (
                          <span className="rounded-full bg-out-soft px-2 py-0.5 text-xs font-medium text-out">
                            {t('account.category_general_expense')}
                          </span>
                        )}
                        {isReceivable && (
                          <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent-text">
                            {t('account.category_receivable')}
                          </span>
                        )}
                      </span>
                      {description && (
                        <span className="line-clamp-1 text-sm wrap-anywhere text-ink/80">
                          {description}
                        </span>
                      )}
                      <span className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
                        <span>{t(isIn ? 'cash_in' : 'cash_out')}</span>
                        {userName && <span className="wrap-anywhere">{userName(entry.user_id)}</span>}
                        {until && entry.date <= until && (
                          <span className="inline-flex items-center gap-1">
                            <Lock size={14} aria-hidden />
                            {t('entry.locked')}
                          </span>
                        )}
                      </span>
                    </span>
                    <span className="shrink-0 text-end lg:grid lg:w-72 lg:grid-cols-2">
                      <span className={isIn ? '' : 'lg:col-start-2'}>
                        <span className="sr-only">{t(isIn ? 'cash_in' : 'cash_out')} </span>
                        <Money
                          paise={entry.amount_paise}
                          className={`text-lg font-semibold ${isIn ? 'text-in' : 'text-out'}`}
                        />
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

/** The two actions this app exists for. */
export function AddButtons({ onAdd, large }: { onAdd: (type: 'in' | 'out') => void; large?: boolean }) {
  const { t } = useI18n()
  const size = large ? 'min-h-20 flex-col gap-1 text-lg sm:flex-row sm:gap-2' : ''
  return (
    <div className="grid grid-cols-2 gap-3">
      <button type="button" className={`btn btn-in ${size}`} onClick={() => onAdd('in')}>
        <ArrowDownLeft size={large ? 26 : 20} aria-hidden />
        {t('cash_in')}
      </button>
      <button type="button" className={`btn btn-out ${size}`} onClick={() => onAdd('out')}>
        <ArrowUpRight size={large ? 26 : 20} aria-hidden />
        {t('cash_out')}
      </button>
    </div>
  )
}

export function TotalsRow({ inPaise, outPaise }: { inPaise: number; outPaise: number }) {
  const { t } = useI18n()
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-3">
      {(
        [
          ['cash_in', inPaise, 'text-in', ArrowDownLeft],
          ['cash_out', outPaise, 'text-out', ArrowUpRight],
        ] as const
      ).map(([label, paise, color, Arrow]) => (
        <div key={label}>
          <dt className="flex items-center gap-1 text-muted">
            <Arrow size={16} className={color} aria-hidden />
            {t(label)}
          </dt>
          <dd>
            <Money paise={paise} className="text-2xl font-semibold" />
          </dd>
        </div>
      ))}
    </dl>
  )
}
