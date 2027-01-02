/** Helpers for the Ledger-wise Expense Report and Excel export. */

import type { Row, SheetOptions } from 'write-excel-file/browser'
import {
  api,
  type Entry,
  type EntryPage,
  GENERAL_EXPENSE_ACCOUNT_ID,
  LEGACY_STANDALONE_ACCOUNT_ID,
  RECEIVABLE_ACCOUNT_ID,
  type Totals,
} from './api'
import { formatDay, type Range } from './format'

export const REPORT_PAGE_LIMIT = 100
export const MAX_EXPORT_PAGES = 50

export type ReportSummary = {
  debitPaise: number
  creditPaise: number
  /** Carry Forward Balance = Credit − Debit. Negative values mean debits exceed credits. */
  netExpensePaise: number
  count: number
}

export function summarizeReport(totals: Totals): ReportSummary {
  return {
    debitPaise: totals.out_paise,
    creditPaise: totals.in_paise,
    netExpensePaise: totals.in_paise - totals.out_paise,
    count: totals.count,
  }
}

export type AccountReportGroup = {
  accountId: string
  accountName: string
  accountCategory?: 'in' | 'out'
  isSpecialDebit: boolean
  /** All entries in this account within the selected date range, sorted chronologically. */
  entries: Entry[]
  debitEntries: Entry[]
  creditEntries: Entry[]
  debitTotalPaise: number
  creditTotalPaise: number
  /** Net debit for this account: Debit − Credit. Negative values mean net credit. */
  netDebitPaise: number
  hasBothSides: boolean
  count: number
}

/** Filters entries inclusively to the selected date range. */
export function filterEntriesByRange(entries: Entry[], range: Range): Entry[] {
  return entries.filter((entry) => {
    if (range.start && entry.date < range.start) return false
    if (range.end && entry.date > range.end) return false
    return true
  })
}

/**
 * Groups entries account-wise for PDF export.
 * - Filters strictly to the selected date range.
 * - Normalizes legacy standalone entries into General Expense.
 * - Separates Debit and Credit entries under the same account heading.
 * - Omits empty account sections.
 */
export function groupEntriesByAccount(
  entries: Entry[],
  options: {
    range?: Range
    accountName: (id: string) => string
    accountCategory?: (id: string) => 'in' | 'out' | undefined
    /** When true, merges distinct Credit/Debit accounts that share the same name under one heading. */
    mergeByName?: boolean
  },
): AccountReportGroup[] {
  const inRange = options.range ? filterEntriesByRange(entries, options.range) : entries
  const byKey = new Map<
    string,
    {
      accountId: string
      accountName: string
      accountCategory?: 'in' | 'out'
      isSpecialDebit: boolean
      debitEntries: Entry[]
      creditEntries: Entry[]
    }
  >()

  for (const entry of inRange) {
    const id =
      entry.account_id === LEGACY_STANDALONE_ACCOUNT_ID
        ? GENERAL_EXPENSE_ACCOUNT_ID
        : entry.account_id
    const resolvedName = options.accountName(id)
    const key = options.mergeByName ? resolvedName.trim().toUpperCase() : id
    const special = id === GENERAL_EXPENSE_ACCOUNT_ID || id === RECEIVABLE_ACCOUNT_ID
    let bucket = byKey.get(key)
    if (!bucket) {
      bucket = {
        accountId: options.mergeByName ? key : id,
        accountName: options.mergeByName ? key : resolvedName,
        accountCategory: special ? 'out' : options.accountCategory?.(id),
        isSpecialDebit: special,
        debitEntries: [],
        creditEntries: [],
      }
      byKey.set(key, bucket)
    } else if (options.mergeByName) {
      if (special) bucket.isSpecialDebit = true
      if (bucket.accountCategory !== (special ? 'out' : options.accountCategory?.(id))) {
        bucket.accountCategory = undefined
      }
    }
    if (entry.type === 'out') bucket.debitEntries.push(entry)
    else bucket.creditEntries.push(entry)
  }

  const byDateAsc = (a: Entry, b: Entry) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : a.id.localeCompare(b.id)

  const groups: AccountReportGroup[] = []
  for (const bucket of byKey.values()) {
    const count = bucket.debitEntries.length + bucket.creditEntries.length
    if (count === 0) continue

    const debitEntries = [...bucket.debitEntries].sort(byDateAsc)
    const creditEntries = [...bucket.creditEntries].sort(byDateAsc)
    const entriesInAccount = [...bucket.creditEntries, ...bucket.debitEntries].sort(byDateAsc)
    const debitTotalPaise = debitEntries.reduce((sum, entry) => sum + entry.amount_paise, 0)
    const creditTotalPaise = creditEntries.reduce((sum, entry) => sum + entry.amount_paise, 0)

    groups.push({
      accountId: bucket.accountId,
      accountName: bucket.accountName,
      accountCategory: bucket.accountCategory,
      isSpecialDebit: bucket.isSpecialDebit,
      entries: entriesInAccount,
      debitEntries,
      creditEntries,
      debitTotalPaise,
      creditTotalPaise,
      netDebitPaise: debitTotalPaise - creditTotalPaise,
      hasBothSides: debitEntries.length > 0 && creditEntries.length > 0,
      count,
    })
  }

  return groups.sort((a, b) => {
    const byName = a.accountName.localeCompare(b.accountName, undefined, {
      sensitivity: 'base',
    })
    if (byName !== 0) return byName
    if (a.accountCategory !== b.accountCategory) {
      return a.accountCategory === 'in' ? -1 : 1
    }
    return a.accountId.localeCompare(b.accountId)
  })
}

/** Exact grand totals computed from account-wise report groups. */
export function summarizeGroups(groups: AccountReportGroup[]): ReportSummary {
  let debitPaise = 0
  let creditPaise = 0
  let count = 0
  for (const group of groups) {
    debitPaise += group.debitTotalPaise
    creditPaise += group.creditTotalPaise
    count += group.count
  }
  return {
    debitPaise,
    creditPaise,
    netExpensePaise: creditPaise - debitPaise,
    count,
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
  colDebit: string
  colCredit: string
  total: string
}

export type ExcelReportInput = {
  entries: Entry[]
  summary: ReportSummary
  ledgerLabel: string
  periodLabel: string
  userLabel?: string
  generatedLabel: string
  accountName: (id: string) => string
  ledgerEntryLabel?: (entry: Entry) => string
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
        columnSpan: 4,
        height: 26,
        alignVertical: 'center',
      },
      null,
      null,
      null,
    ],
    [
      { value: labels.ledger, type: String, fontWeight: 'bold', textColor: '#676080' },
      { value: ledgerLabel, type: String, columnSpan: 3 },
      null,
      null,
    ],
    [
      { value: labels.period, type: String, fontWeight: 'bold', textColor: '#676080' },
      { value: periodLabel, type: String, columnSpan: 3 },
      null,
      null,
    ],
  ]

  if (userLabel) {
    rows.push([
      { value: labels.user ?? 'User', type: String, fontWeight: 'bold', textColor: '#676080' },
      { value: userLabel, type: String, columnSpan: 3 },
      null,
      null,
    ])
  }

  rows.push(
    [
      { value: generatedLabel, type: String, textColor: '#676080', fontStyle: 'italic', columnSpan: 4 },
      null,
      null,
      null,
    ],
    [],
    [
      { value: `${labels.totalCredit} (₹)`, type: String, fontWeight: 'bold', backgroundColor: '#dcf3e7', textColor: '#1c7352' },
      { value: `${labels.totalDebit} (₹)`, type: String, fontWeight: 'bold', backgroundColor: '#fde5e1', textColor: '#ad3d2b' },
      { value: `${labels.netExpense} (₹)`, type: String, fontWeight: 'bold', backgroundColor: '#eee9fc', textColor: '#5f45b5' },
      { value: labels.transactions, type: String, fontWeight: 'bold', backgroundColor: '#f5f2fd', textColor: '#2f2a42' },
    ],
    [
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
    ],
    [],
    [
      { value: labels.colDate, type: String, fontWeight: 'bold', backgroundColor: '#f5f2fd', bottomBorderStyle: 'thin', bottomBorderColor: '#8d84a8' },
      { value: labels.colLedger, type: String, fontWeight: 'bold', backgroundColor: '#f5f2fd', bottomBorderStyle: 'thin', bottomBorderColor: '#8d84a8' },
      { value: `${labels.colCredit} (₹)`, type: String, fontWeight: 'bold', align: 'right', backgroundColor: '#f5f2fd', bottomBorderStyle: 'thin', bottomBorderColor: '#8d84a8' },
      { value: `${labels.colDebit} (₹)`, type: String, fontWeight: 'bold', align: 'right', backgroundColor: '#f5f2fd', bottomBorderStyle: 'thin', bottomBorderColor: '#8d84a8' },
    ],
  )

  for (const entry of entries) {
    const isDebit = entry.type === 'out'
    const ledgerText = input.ledgerEntryLabel
      ? input.ledgerEntryLabel(entry)
      : accountName(entry.account_id)
    rows.push([
      { value: formatDay(entry.date, language), type: String },
      { value: ledgerText, type: String, wrap: true },
      !isDebit
        ? { value: paiseToRupees(entry.amount_paise), type: Number, format: MONEY_FORMAT, textColor: '#1c7352', align: 'right' }
        : null,
      isDebit
        ? { value: paiseToRupees(entry.amount_paise), type: Number, format: MONEY_FORMAT, textColor: '#ad3d2b', align: 'right' }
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
  ])

  return rows
}

export async function exportReportExcel(input: ExcelReportInput, fileBaseName: string): Promise<void> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  const options: SheetOptions<Blob> = {
    sheet: 'Expense Report',
    orientation: 'landscape',
    columns: [
      { width: 18 },
      { width: 32 },
      { width: 18 },
      { width: 18 },
    ],
  }
  await writeXlsxFile(buildExcelRows(input), options).toFile(`${fileBaseName}.xlsx`)
}
