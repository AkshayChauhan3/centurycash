import { type FormEvent, useState } from 'react'
import {
  type Account,
  api,
  type Entry,
  type EntryChange,
  type EntryContent,
  type EntryType,
} from '../api'
import {
  addDays,
  amountInput,
  FIRST_DAY,
  formatDay,
  formatMoment,
  formatMoney,
  MAX_PAISE,
  parseAmount,
  today,
} from '../format'
import { type Key, useI18n } from '../i18n'
import { useMe } from '../session'
import { useData } from '../useData'
import { Field, focusFirstMistake, Money, Problem, Sheet, useToast } from './ui'
import { VoiceNote } from './VoiceNote'

export type SheetTarget = { type: EntryType } | { entry: Entry }

type Props = {
  target: SheetTarget
  accounts: Account[]
  accountName: (id: string) => string
  onClose: () => void
  /** Called with the entry after a save, or null after a delete. */
  onChanged: (entry: Entry | null) => void
}

export function EntrySheet({ target, accounts, accountName, onClose, onChanged }: Props) {
  const { t } = useI18n()
  const entry = 'entry' in target ? target.entry : null
  const type = 'entry' in target ? target.entry.type : target.type
  const title = entry ? t('entry.edit') : t(type === 'in' ? 'entry.add_in' : 'entry.add_out')
  const account = entry && accounts.find((row) => row.id === entry.account_id)
  const locked = !!entry && !!account?.locked_through && entry.date <= account.locked_through
  const closed = !!entry && (locked || !account?.active)

  return (
    <Sheet title={title} onClose={onClose}>
      {(close) => (
        <div className="flex flex-col gap-6">
          {entry && closed ? (
            <ClosedEntry entry={entry} accountName={accountName} locked={locked} />
          ) : (
            <EntryForm
              entry={entry}
              startType={type}
              accounts={accounts.filter((row) => row.active)}
              onDone={(saved) => {
                onChanged(saved)
                close()
              }}
            />
          )}
          {entry && entry.version > 1 && <History entry={entry} accountName={accountName} />}
        </div>
      )}
    </Sheet>
  )
}

function ClosedEntry({
  entry,
  accountName,
  locked,
}: {
  entry: Entry
  accountName: (id: string) => string
  locked: boolean
}) {
  const { t, language } = useI18n()
  const rows: [Key, string][] = [
    ['entry.account', accountName(entry.account_id)],
    ['entry.date', formatDay(entry.date, language)],
    ['entry.note', entry.note || t('entry.no_note')],
  ]
  return (
    <>
      <p className="rounded-lg bg-sunken p-3">
        {t(locked ? 'entry.locked_why' : 'entry.cannot_change')}
      </p>
      <div>
        <p className="font-medium">{t(entry.type === 'in' ? 'cash_in' : 'cash_out')}</p>
        <Money
          paise={entry.amount_paise}
          className={`text-3xl font-semibold ${entry.type === 'in' ? 'text-in' : 'text-out'}`}
        />
      </div>
      <dl className="flex flex-col gap-3">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm text-muted">{t(label)}</dt>
            <dd className="wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}

type Mistakes = Partial<Record<'amount' | 'account' | 'date', Key>>

function EntryForm({
  entry,
  startType,
  accounts,
  onDone,
}: {
  entry: Entry | null
  startType: EntryType
  accounts: Account[]
  onDone: (entry: Entry | null) => void
}) {
  const { t, explain } = useI18n()
  const me = useMe()
  const toast = useToast()
  // One id per form: sending it again after a failure can never save twice.
  const [id] = useState(() => entry?.id ?? crypto.randomUUID())
  const [type, setType] = useState(startType)
  const [amount, setAmount] = useState(entry ? amountInput(entry.amount_paise) : '')
  const [accountId, setAccountId] = useState(
    entry?.account_id ?? (accounts.length === 1 ? accounts[0].id : ''),
  )
  const [date, setDate] = useState(entry?.date ?? today())
  const [note, setNote] = useState(entry?.note ?? '')
  const [mistakes, setMistakes] = useState<Mistakes>({})
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)

  const locked = accounts.find((row) => row.id === accountId)?.locked_through

  async function run(work: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await work()
    } catch (problem) {
      setError(problem)
    } finally {
      setBusy(false)
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const paise = parseAmount(amount)
    const found: Mistakes = {}
    if (!paise) found.amount = 'error.amount'
    else if (paise > MAX_PAISE) found.amount = 'error.amount_max'
    if (!accountId) found.account = 'error.account'
    if (!date || date > today() || date < FIRST_DAY) found.date = 'error.date'
    setMistakes(found)
    if (!paise || Object.keys(found).length) return focusFirstMistake(event.currentTarget)

    const content: EntryContent = {
      account_id: accountId,
      type,
      amount_paise: paise,
      date,
      note: note.trim(),
    }
    void run(async () => {
      const saved = entry
        ? await api.patch<Entry>(`/entries/${id}`, { ...content, version: entry.version })
        : await api.post<Entry>('/entries', { ...content, id })
      toast('entry.saved')
      onDone(saved)
    })
  }

  const remove = () =>
    run(async () => {
      await api.delete(`/entries/${id}?version=${entry!.version}`)
      toast('entry.deleted')
      onDone(null)
    })

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-4">
      {entry && (
        <fieldset className="grid grid-cols-2 gap-1 rounded-lg bg-sunken p-1">
          <legend className="sr-only">{t('entry.type')}</legend>
          {(['in', 'out'] as const).map((kind) => (
            <label
              key={kind}
              className={`btn px-2 has-focus-visible:outline-2 has-focus-visible:outline-accent-text ${
                type === kind ? `border border-current ${kind === 'in' ? 'btn-in' : 'btn-out'}` : ''
              }`}
            >
              <input
                type="radio"
                name="type"
                className="sr-only"
                checked={type === kind}
                onChange={() => setType(kind)}
              />
              {t(kind === 'in' ? 'cash_in' : 'cash_out')}
            </label>
          ))}
        </fieldset>
      )}
      <Field label={t('entry.amount')} error={mistakes.amount && t(mistakes.amount)}>
        {(input) => (
          <input
            {...input}
            name="amount"
            className="input py-3 text-3xl font-semibold"
            inputMode="decimal"
            autoComplete="off"
            // Opening "Add cash" is a request to type the amount.
            autoFocus={!entry}
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        )}
      </Field>
      <Field label={t('entry.account')} error={mistakes.account && t(mistakes.account)}>
        {(input) => (
          <select
            {...input}
            name="account"
            className="input"
            value={accountId}
            onChange={(event) => setAccountId(event.target.value)}
          >
            {accounts.length !== 1 && <option value="">{t('entry.choose_account')}</option>}
            {accounts.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label={t('entry.date')} error={mistakes.date && t(mistakes.date)}>
        {(input) => (
          <input
            {...input}
            name="date"
            type="date"
            className="input"
            min={locked ? addDays(locked, 1) : FIRST_DAY}
            max={today()}
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        )}
      </Field>
      <VoiceNote value={note} onChange={setNote} startLanguage={me.voice_lang} />

      {error !== null && <Problem>{explain(error)}</Problem>}
      {asking ? (
        <div className="flex flex-col gap-3 rounded-lg bg-sunken p-3">
          <p className="font-medium">{t('entry.delete_ask')}</p>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn btn-out grow" disabled={busy} onClick={remove}>
              {t('entry.delete_yes')}
            </button>
            <button type="button" className="btn btn-quiet grow" onClick={() => setAsking(false)}>
              {t('cancel')}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-3">
          <button
            className={`btn grow-3 ${type === 'in' ? 'btn-in' : 'btn-out'}`}
            disabled={busy}
          >
            {t(busy ? 'saving' : 'save')}
          </button>
          {entry && (
            <button
              type="button"
              className="btn btn-quiet grow"
              disabled={busy}
              onClick={() => setAsking(true)}
            >
              {t('entry.delete')}
            </button>
          )}
        </div>
      )}
    </form>
  )
}

function History({ entry, accountName }: { entry: Entry; accountName: (id: string) => string }) {
  const { t, language } = useI18n()
  const { data } = useData<EntryChange[]>(`/entries/${entry.id}/history`)
  if (!data) return null
  return (
    <section className="border-t border-line pt-4">
      <h3 className="font-semibold">{t('entry.history')}</h3>
      <ol className="mt-2 flex flex-col gap-3">
        {data.toReversed().map((change) => (
          <li key={change.version} className="text-sm">
            <p>
              {t('entry.changed_by', {
                name: change.by_name,
                when: formatMoment(change.at, language),
              })}
            </p>
            <p className="wrap-anywhere text-muted">
              {t('entry.was', {
                amount: `${t(change.before.type === 'in' ? 'cash_in' : 'cash_out')} ${formatMoney(change.before.amount_paise)}`,
                date: formatDay(change.before.date, language),
                account: accountName(change.before.account_id),
              })}
              {change.before.note && ` · ${change.before.note}`}
            </p>
          </li>
        ))}
      </ol>
    </section>
  )
}
