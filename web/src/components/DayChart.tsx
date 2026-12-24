import { useState } from 'react'
import type { DashboardData } from '../api'
import { formatDay, formatMoney } from '../format'
import { useI18n } from '../i18n'

const HALF = 80
const SLOT = 40
const BAR = 20
const MIN = 2

/** A bar whose far end is rounded and whose near end sits on the middle line. */
function bar(x: number, height: number, up: boolean): string {
  const r = Math.min(4, height)
  const base = up ? HALF - 1 : HALF + 1
  const s = up ? -1 : 1
  const end = base + s * height
  return `M${x} ${base}V${end - s * r}Q${x} ${end} ${x + r} ${end}H${x + BAR - r}Q${x + BAR} ${end} ${x + BAR} ${end - s * r}V${base}Z`
}

/** Cash in rises above the line, cash out hangs below it, so colour is never the only cue. */
export function DayChart({ days }: { days: DashboardData['days'] }) {
  const { t, language } = useI18n()
  const [picked, setPicked] = useState(days.length - 1)
  const max = Math.max(1, ...days.flatMap((day) => [day.in_paise, day.out_paise]))
  const height = (paise: number) => (paise ? Math.max(MIN, (paise / max) * (HALF - 4)) : 0)
  const day = days[picked]
  const width = days.length * SLOT

  return (
    <figure>
      <figcaption className="flex flex-wrap items-baseline gap-x-5 gap-y-1" aria-live="polite">
        <span className="font-semibold">{formatDay(day.date, language)}</span>
        <span className="flex items-center gap-2">
          <i className="size-3 shrink-0 rounded-sm bg-in-bar" />
          {t('cash_in')} {formatMoney(day.in_paise)}
        </span>
        <span className="flex items-center gap-2">
          <i className="size-3 shrink-0 rounded-sm bg-out-bar" />
          {t('cash_out')} {formatMoney(day.out_paise)}
        </span>
      </figcaption>

      <div className="relative mt-4">
        <svg
          viewBox={`0 0 ${width} ${HALF * 2}`}
          preserveAspectRatio="none"
          className="h-44 w-full"
          aria-hidden
        >
          {days.map((row, index) => {
            const x = index * SLOT + (SLOT - BAR) / 2
            return (
              <g key={row.date}>
                {index === picked && (
                  <rect x={index * SLOT} width={SLOT} height={HALF * 2} className="fill-sunken" />
                )}
                {row.in_paise > 0 && <path d={bar(x, height(row.in_paise), true)} className="fill-in-bar" />}
                {row.out_paise > 0 && (
                  <path d={bar(x, height(row.out_paise), false)} className="fill-out-bar" />
                )}
              </g>
            )
          })}
          <line x2={width} y1={HALF} y2={HALF} className="stroke-control" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="absolute inset-0 flex">
          {days.map((row, index) => (
            <button
              key={row.date}
              type="button"
              className="min-w-0 grow basis-0"
              aria-pressed={index === picked}
              aria-label={formatDay(row.date, language)}
              onPointerEnter={() => setPicked(index)}
              onFocus={() => setPicked(index)}
              onClick={() => setPicked(index)}
            />
          ))}
        </div>
      </div>
      <div className="mt-1 flex justify-between text-sm text-muted" aria-hidden>
        <span>{formatDay(days[0].date, language, true)}</span>
        <span>{formatDay(days[days.length - 1].date, language, true)}</span>
      </div>

      <details className="mt-3">
        <summary className="min-h-11 cursor-pointer py-2 font-medium text-accent-text">
          {t('dash.table')}
        </summary>
        <table className="w-full text-end">
          <thead className="text-sm text-muted">
            <tr>
              <th className="py-2 text-start font-medium">{t('entry.date')}</th>
              <th className="font-medium">{t('cash_in')}</th>
              <th className="font-medium">{t('cash_out')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {days.toReversed().map((row) => (
              <tr key={row.date}>
                <th className="py-2 text-start font-normal">{formatDay(row.date, language, true)}</th>
                <td>{formatMoney(row.in_paise)}</td>
                <td>{formatMoney(row.out_paise)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  )
}
