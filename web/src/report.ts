/** Helpers for the Ledger-wise Expense Report and Excel export. */

import type { Row, SheetOptions } from 'write-excel-file/browser'
import { api, type Entry, type EntryPage, type Totals } from './api'
import { formatDay, type Range } from './format'

export const REPORT_PAGE_LIMIT = 100
export const MAX_EXPORT_PAGES = 50

export type ReportSummary = {
  debitPaise: number
  creditPaise: number
  /** Net expense = Debit − Credit. Negative values mean net credit. */
  netExpensePaise: number
  count: number
}

export function summarizeReport(totals: Totals): ReportSummary {
  return {
    debitPaise: totals.out_paise,
    creditPaise: totals.in_paise,
    netExpensePaise: totals.out_paise - totals.in_paise,
    count: totals.count,
  }
}

export function paiseToRupees(paise: number): number {
  return Math.round(paise) / 100
}

/** Fetches every page matching a `/entries?...` filter query using the server cursor. */
export async function fetchAllEntries(
  filtersQuery: string,
  getter: <T>(path: string) => Promise<T> = api.get,
  maxPages = MAX_EXPORT_PAGES,
): Promise<{ entries: Entry[]; truncated: boolean }> {
  const entries: Entry[] = []
  let after: string | null = null
  const join = filtersQuery.includes('?') ? '&' : '?'

  for (let pageIndex = 0; pageIndex < maxPages; pageIndex++) {
    const cursor: string = after ? `&after=${encodeURIComponent(after)}` : ''
    const page: EntryPage = await getter<EntryPage>(
      `/entries${filtersQuery}${join}limit=${REPORT_PAGE_LIMIT}${cursor}`,
    )
    entries.push(...page.entries)
    if (!page.next) return { entries, truncated: false }
    after = page.next
  }

  return { entries, truncated: true }
}

/** Safe file name base for exported Excel and PDF reports. */
export function reportFileName(ledgerLabel: string, range: Range): string {
  const slug = (value: string) =>
    value
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '')

  const parts = ['expense-ledger-report']
  const ledgerSlug = slug(ledgerLabel)
  if (ledgerSlug) parts.push(ledgerSlug)
  if (range.start && range.end) {
    parts.push(range.start === range.end ? range.start : `${range.start}-to-${range.end}`)
  } else if (range.start) {
    parts.push(`from-${range.start}`)
  } else if (range.end) {
    parts.push(`to-${range.end}`)
  } else {
    parts.push('all-time')
  }
  return parts.join('-')
}

export type ExcelLabels = {
  title: string
  ledger: string
  period: string
  user?: string
  generated: string
  totalDebit: string
  totalCredit: string
  netExpense: string
  transactions: string
  colDate: string
  colLedger: string
  colNote: string
  colDebit: string
  colCredit: string
  total: string
  noNote: string
}

export type ExcelReportInput = {
  entries: Entry[]
  summary: ReportSummary
  ledgerLabel: string
  periodLabel: string
  userLabel?: string
  generatedLabel: string
  accountName: (id: string) => string
  language: string
  labels: ExcelLabels
}

const MONEY_FORMAT = '#,##0.00'

export function buildExcelRows(input: ExcelReportInput): Row[] {
  const { entries, summary, ledgerLabel, periodLabel, userLabel, generatedLabel, accountName, language, labels } =
    input

  const rows: Row[] = [
    [
      {
        value: labels.title,
        type: String,
        fontWeight: 'bold',
        fontSize: 14,
        textColor: '#2f2a42',
        backgroundColor: '#eee9fc',
        columnSpan: 5,
        height: 26,
        alignVertical: 'center',
      },
      null,
      null,
      null,
      null,
    ],
    [
      { value: labels.ledger, type: String, fontWeight: 'bold', textColor: '#676080' },
      { value: ledgerLabel, type: String, columnSpan: 4 },
      null,
      null,
      null,
    ],
    [
      { value: labels.period, type: String, fontWeight: 'bold', textColor: '#676080' },
      { value: periodLabel, type: String, columnSpan: 4 },
      null,
      null,
      null,
    ],
  ]

  if (userLabel) {
    rows.push([
      { value: labels.user ?? 'User', type: String, fontWeight: 'bold', textColor: '#676080' },
      { value: userLabel, type: String, columnSpan: 4 },
      null,
      null,
      null,
    ])
  }

  rows.push(
    [
      { value: generatedLabel, type: String, textColor: '#676080', fontStyle: 'italic', columnSpan: 5 },
      null,
      null,
      null,
      null,
    ],
    [],
    [
      { value: `${labels.totalDebit} (₹)`, type: String, fontWeight: 'bold', backgroundColor: '#fde5e1', textColor: '#ad3d2b' },
      { value: `${labels.totalCredit} (₹)`, type: String, fontWeight: 'bold', backgroundColor: '#dcf3e7', textColor: '#1c7352' },
      { value: `${labels.netExpense} (₹)`, type: String, fontWeight: 'bold', backgroundColor: '#eee9fc', textColor: '#5f45b5' },
      { value: labels.transactions, type: String, fontWeight: 'bold', backgroundColor: '#f5f2fd', textColor: '#2f2a42' },
      null,
    ],
    [
      {
        value: paiseToRupees(summary.debitPaise),
        type: Number,
        format: MONEY_FORMAT,
        fontWeight: 'bold',
        textColor: '#ad3d2b',
        align: 'right',
        bottomBorderStyle: 'thin',
        bottomBorderColor: '#ebe6f8',
      },
      {
        value: paiseToRupees(summary.creditPaise),
        type: Number,
        format: MONEY_FORMAT,
        fontWeight: 'bold',
        textColor: '#1c7352',
        align: 'right',
        bottomBorderStyle: 'thin',
        bottomBorderColor: '#ebe6f8',
      },
      {
        value: paiseToRupees(summary.netExpensePaise),
        type: Number,
        format: MONEY_FORMAT,
        fontWeight: 'bold',
        textColor: '#2f2a42',
        align: 'right',
        bottomBorderStyle: 'thin',
        bottomBorderColor: '#ebe6f8',
      },
      {
        value: summary.count,
        type: Number,
        format: '#,##0',
        fontWeight: 'bold',
        textColor: '#2f2a42',
        align: 'right',
        bottomBorderStyle: 'thin',
        bottomBorderColor: '#ebe6f8',
      },
      null,
    ],
    [],
    [
      { value: labels.colDate, type: String, fontWeight: 'bold', backgroundColor: '#f5f2fd', bottomBorderStyle: 'thin', bottomBorderColor: '#8d84a8' },
      { value: labels.colLedger, type: String, fontWeight: 'bold', backgroundColor: '#f5f2fd', bottomBorderStyle: 'thin', bottomBorderColor: '#8d84a8' },
      { value: labels.colNote, type: String, fontWeight: 'bold', backgroundColor: '#f5f2fd', bottomBorderStyle: 'thin', bottomBorderColor: '#8d84a8' },
      { value: `${labels.colDebit} (₹)`, type: String, fontWeight: 'bold', align: 'right', backgroundColor: '#f5f2fd', bottomBorderStyle: 'thin', bottomBorderColor: '#8d84a8' },
      { value: `${labels.colCredit} (₹)`, type: String, fontWeight: 'bold', align: 'right', backgroundColor: '#f5f2fd', bottomBorderStyle: 'thin', bottomBorderColor: '#8d84a8' },
    ],
  )

  for (const entry of entries) {
    const isDebit = entry.type === 'out'
    rows.push([
      { value: formatDay(entry.date, language), type: String },
      { value: accountName(entry.account_id), type: String, wrap: true },
      { value: entry.note || labels.noNote, type: String, wrap: true },
      isDebit
        ? { value: paiseToRupees(entry.amount_paise), type: Number, format: MONEY_FORMAT, textColor: '#ad3d2b', align: 'right' }
        : null,
      !isDebit
        ? { value: paiseToRupees(entry.amount_paise), type: Number, format: MONEY_FORMAT, textColor: '#1c7352', align: 'right' }
        : null,
    ])
  }

  rows.push([
    {
      value: labels.total,
      type: String,
      fontWeight: 'bold',
      backgroundColor: '#f5f2fd',
      topBorderStyle: 'thin',
      topBorderColor: '#8d84a8',
      bottomBorderStyle: 'double',
      bottomBorderColor: '#8d84a8',
    },
    {
      value: '',
      type: String,
      backgroundColor: '#f5f2fd',
      topBorderStyle: 'thin',
      topBorderColor: '#8d84a8',
      bottomBorderStyle: 'double',
      bottomBorderColor: '#8d84a8',
    },
    {
      value: `${labels.transactions}: ${summary.count}`,
      type: String,
      fontWeight: 'bold',
      backgroundColor: '#f5f2fd',
      topBorderStyle: 'thin',
      topBorderColor: '#8d84a8',
      bottomBorderStyle: 'double',
      bottomBorderColor: '#8d84a8',
    },
    {
      value: paiseToRupees(summary.debitPaise),
      type: Number,
      format: MONEY_FORMAT,
      fontWeight: 'bold',
      textColor: '#ad3d2b',
      align: 'right',
      backgroundColor: '#f5f2fd',
      topBorderStyle: 'thin',
      topBorderColor: '#8d84a8',
      bottomBorderStyle: 'double',
      bottomBorderColor: '#8d84a8',
    },
    {
      value: paiseToRupees(summary.creditPaise),
      type: Number,
      format: MONEY_FORMAT,
      fontWeight: 'bold',
      textColor: '#1c7352',
      align: 'right',
      backgroundColor: '#f5f2fd',
      topBorderStyle: 'thin',
      topBorderColor: '#8d84a8',
      bottomBorderStyle: 'double',
      bottomBorderColor: '#8d84a8',
    },
  ])

  return rows
}

export async function exportReportExcel(input: ExcelReportInput, fileBaseName: string): Promise<void> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  const options: SheetOptions<Blob> = {
    sheet: 'Expense Report',
    orientation: 'landscape',
    columns: [
      { width: 16 },
      { width: 24 },
      { width: 38 },
      { width: 16 },
      { width: 16 },
    ],
  }
  await writeXlsxFile(buildExcelRows(input), options).toFile(`${fileBaseName}.xlsx`)
}
