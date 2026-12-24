import { chosenRange, FIRST_DAY, type Period, type Range, today } from '../format'
import { type Key, useI18n } from '../i18n'
import { Field } from './ui'

const periods: Period[] = ['today', 'month', 'last_month', 'all', 'custom']

export function PeriodPicker({
  period,
  custom,
  onChange,
}: {
  period: Period
  custom: Range
  onChange: (period: Period, custom: Range) => void
}) {
  const { t } = useI18n()
  return (
    <>
      <Field label={t('filter.period')}>
        {(input) => (
          <select
            {...input}
            className="input"
            value={period}
            onChange={(event) => {
              const next = event.target.value as Period
              // Start custom dates from what was on screen.
              onChange(next, next === 'custom' ? chosenRange(period, custom) : custom)
            }}
          >
            {periods.map((name) => (
              <option key={name} value={name}>
                {t(`period.${name}` as Key)}
              </option>
            ))}
          </select>
        )}
      </Field>
      {period === 'custom' &&
        (['start', 'end'] as const).map((side) => (
          <Field key={side} label={t(side === 'start' ? 'filter.from' : 'filter.to')}>
            {(input) => (
              <input
                {...input}
                type="date"
                className="input"
                min={(side === 'end' && custom.start) || FIRST_DAY}
                max={(side === 'start' && custom.end) || today()}
                value={custom[side]}
                onChange={(event) =>
                  onChange('custom', { ...custom, [side]: event.target.value })
                }
              />
            )}
          </Field>
        ))}
    </>
  )
}
