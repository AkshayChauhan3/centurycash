import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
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
import { AddButtons, EntryList, TotalsRow } from '../components/EntryList'
import { EntrySheet, type SheetTarget } from '../components/EntrySheet'
import { PeriodPicker } from '../components/PeriodPicker'
import { Empty, Field, Problem, Waiting } from '../components/ui'
import { chosenRange, type Period } from '../format'
import { useI18n } from '../i18n'
import { useMe } from '../session'
import { useData } from '../useData'

/** Everything a page needs to show entries and open the entry form. */
export function useEntries(path: string, dayHeading: 'h2' | 'h3', onChanged: () => void) {
  const isAdmin = useMe().role === 'admin'
  const accounts = useData<Account[]>('/accounts')
  const users = useData<User[]>(isAdmin ? '/users' : null)
  const page = useData<EntryPage>(path)
  const [older, setOlder] = useState<EntryPage | null>(null)
  const [olderError, setOlderError] = useState<unknown>(null)
  const [target, setTarget] = useState<SheetTarget | null>(null)
  const [savedId, setSavedId] = useState<string | null>(null)
  const { t } = useI18n()

  useEffect(() => setOlder(null), [page.data])

  const accountName = (id: string) =>
    id === GENERAL_EXPENSE_ACCOUNT_ID || id === LEGACY_STANDALONE_ACCOUNT_ID
      ? t('account.category_general_expense')
      : id === RECEIVABLE_ACCOUNT_ID
        ? t('account.category_receivable')
        : accounts.data?.find((row) => row.id === id)?.name ?? '—'
  const people = users.data
  const last = older ?? page.data

  async function loadMore() {
    setOlderError(null)
    try {
      const join = path.includes('?') ? '&' : '?'
      const next = await api.get<EntryPage>(`${path}${join}after=${last!.next}`)
      setOlder({ entries: [...(older?.entries ?? []), ...next.entries], next: next.next })
    } catch (error) {
      setOlderError(error)
    }
  }

  const list = (
    <EntryList
      entries={[...(page.data?.entries ?? []), ...(older?.entries ?? [])]}
      accounts={accounts.data ?? []}
      accountName={accountName}
      userName={people ? (id) => people.find((row) => row.id === id)?.name ?? '—' : undefined}
      savedId={savedId}
      dayHeading={dayHeading}
      onOpen={(entry) => setTarget({ entry })}
    />
  )
  const sheet = target && accounts.data && (
    <EntrySheet
      target={target}
      accounts={accounts.data}
      accountName={accountName}
      onClose={() => setTarget(null)}
      onAccountCreated={() => void accounts.reload()}
      onChanged={(entry: Entry | null) => {
        setSavedId(entry?.id ?? null)
        void page.reload()
        void accounts.reload()
        onChanged()
      }}
    />
  )
  const more = last?.next && (
    <div className="flex flex-col items-center gap-3">
      {olderError !== null && <OlderProblem error={olderError} />}
      <button type="button" className="btn btn-quiet" onClick={loadMore}>
        {t('more')}
      </button>
    </div>
  )

  return {
    accounts: accounts.data,
    people,
    entries: page.data?.entries ?? null,
    error: page.error ?? accounts.error,
    reload: () => {
      void page.reload()
      void accounts.reload()
    },
    add: (type: 'in' | 'out', accountId?: string) => setTarget({ type, accountId }),
    list,
    sheet,
    more,
  }
}

function OlderProblem({ error }: { error: unknown }) {
  const { explain } = useI18n()
  return <Problem>{explain(error)}</Problem>
}

export function NoAccount() {
  const { t } = useI18n()
  const admin = useMe().role === 'admin'
  return (
    <Empty
      title={t(admin ? 'entry.no_account_admin' : 'entry.no_account')}
      hint={t(admin ? 'entry.no_account_admin_hint' : 'entry.no_account_hint')}
    />
  )
}

export function EntriesPage() {
  const { t } = useI18n()
  const isAdmin = useMe().role === 'admin'
  // Filters live in the address, so the dashboard can link to them and Back works.
  const [params, setParams] = useSearchParams()
  const value = (name: string) => params.get(name) ?? ''
  const period = (value('period') || 'today') as Period
  const custom = { start: value('start'), end: value('end') }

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
    account_id: value('account_id'),
    user_id: isAdmin ? value('user_id') : '',
    type: value('type'),
    ...chosenRange(period, custom),
  })
  const totals = useData<Totals>(`/entries/totals${filters}`)
  const view = useEntries(`/entries${filters}`, 'h2', totals.reload)

  const accountFilter = value('account_id')
  const typeFilter = value('type')
  const accountGroups = splitAccountsByCategory(view.accounts ?? [])
  const visibleAccountOptions =
    typeFilter === 'in' || typeFilter === 'out'
      ? filterAccountsByType(view.accounts ?? [], typeFilter)
      : null

  const select = (name: string, label: string, options: [string, string][]) => (
    <Field label={label}>
      {(input) => (
        <select
          {...input}
          className="input"
          value={value(name)}
          onChange={(event) => {
            const nextVal = event.target.value
            if (name === 'type' && !accountMatchesFilterType(view.accounts ?? [], accountFilter, nextVal)) {
              change({ type: nextVal, account_id: '' })
            } else {
              change({ [name]: nextVal })
            }
          }}
        >
          <option value="">{t('all')}</option>
          {options.map(([id, text]) => (
            <option key={id} value={id}>
              {text}
            </option>
          ))}
        </select>
      )}
    </Field>
  )

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold">{t(isAdmin ? 'nav.entries' : 'nav.my_entries')}</h1>
        {view.accounts && <AddButtons onAdd={view.add} />}
      </div>

      <section aria-label={t('filter.title')} className="panel flex flex-col gap-4 p-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]">
          <Field label={t('filter.account')}>
            {(input) => (
              <select
                {...input}
                className="input"
                value={accountFilter}
                onChange={(event) => change({ account_id: event.target.value })}
              >
                <option value="">{t('all')}</option>
                {visibleAccountOptions ? (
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
                    {visibleAccountOptions.map((row) => (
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
          {isAdmin &&
            select(
              'user_id',
              t('filter.user'),
              (view.people ?? []).map((row) => [row.id, row.name]),
            )}
          {select('type', t('filter.type'), [
            ['in', t('cash_in')],
            ['out', t('cash_out')],
          ])}
          <PeriodPicker
            period={period}
            custom={custom}
            onChange={(next, dates) =>
              change({ period: next, ...(next === 'custom' ? dates : { start: '', end: '' }) })
            }
          />
        </div>
        {!!filters && (
          <button type="button" className="btn btn-quiet self-start" onClick={() => setParams({}, { replace: true })}>
            {t('filter.clear')}
          </button>
        )}
      </section>

      {totals.data && (
        <div role="status" className="flex flex-wrap items-end justify-between gap-3">
          <TotalsRow inPaise={totals.data.in_paise} outPaise={totals.data.out_paise} />
          <p className="text-muted">{t('entries_count', { count: totals.data.count })}</p>
        </div>
      )}

      {view.error !== null || !view.entries || !view.accounts ? (
        <Waiting error={view.error} retry={view.reload} />
      ) : view.entries.length ? (
        view.list
      ) : filters ? (
        <Empty title={t('entry.none_filter')} hint={t('entry.none_filter_hint')} />
      ) : view.accounts.length ? (
        <Empty title={t('entry.none')} hint={t('entry.none_hint')} />
      ) : (
        <NoAccount />
      )}
      {view.more}
      {view.sheet}
    </>
  )
}
