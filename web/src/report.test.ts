import type { Entry } from './api'
import {
  buildExcelRows,
  fetchAllEntries,
  paiseToRupees,
  reportFileName,
  summarizeReport,
} from './report'

const sampleEntries: Entry[] = [
  {
    id: '11111111-1111-1111-1111-111111111111',
    account_id: 'fuel',
    user_id: 'u1',
    type: 'out',
    amount_paise: 150050,
    date: '2026-12-10',
    note: 'Diesel – office van',
    version: 1,
  },
  {
    id: '22222222-2222-2222-2222-222222222222',
    account_id: 'fuel',
    user_id: 'u1',
    type: 'in',
    amount_paise: 20000,
    date: '2026-12-12',
    note: 'ચા નાસ્તો refund',
    version: 1,
  },
]

test('summarizeReport calculates debit, credit, net expense, and count', () => {
  expect(summarizeReport({ in_paise: 20000, out_paise: 150050, count: 2 })).toEqual({
    debitPaise: 150050,
    creditPaise: 20000,
    netExpensePaise: 130050,
    count: 2,
  })
  // Net credit when credits exceed debits.
  expect(summarizeReport({ in_paise: 50000, out_paise: 10000, count: 3 })).toEqual({
    debitPaise: 10000,
    creditPaise: 50000,
    netExpensePaise: -40000,
    count: 3,
  })
  expect(summarizeReport({ in_paise: 0, out_paise: 0, count: 0 })).toEqual({
    debitPaise: 0,
    creditPaise: 0,
    netExpensePaise: 0,
    count: 0,
  })
})

test('paiseToRupees converts integer paise cleanly', () => {
  expect(paiseToRupees(150050)).toBe(1500.5)
  expect(paiseToRupees(0)).toBe(0)
  expect(paiseToRupees(-40025)).toBe(-400.25)
})

test('reportFileName builds safe names for ranges, single days, and all time', () => {
  expect(reportFileName('Fuel Expenses / Office', { start: '2026-12-01', end: '2026-12-31' })).toBe(
    'expense-ledger-report-fuel-expenses-office-2026-12-01-to-2026-12-31',
  )
  expect(reportFileName('Shop Cash', { start: '2026-12-25', end: '2026-12-25' })).toBe(
    'expense-ledger-report-shop-cash-2026-12-25',
  )
  expect(reportFileName('All ledgers', { start: '', end: '' })).toBe(
    'expense-ledger-report-all-ledgers-all-time',
  )
})

test('buildExcelRows places debit and credit in separate numeric columns with matching totals', () => {
  const summary = summarizeReport({ in_paise: 20000, out_paise: 150050, count: 2 })
  const rows = buildExcelRows({
    entries: sampleEntries,
    summary,
    ledgerLabel: 'Fuel Expenses',
    periodLabel: '1 Dec 2026 – 31 Dec 2026',
    generatedLabel: 'Generated on 25 Dec 2026',
    accountName: (id) => (id === 'fuel' ? 'Fuel Expenses' : '—'),
    language: 'en',
    labels: {
      title: 'Expense Ledger Report',
      ledger: 'Ledger / Account',
      period: 'Period',
      generated: 'Generated on 25 Dec 2026',
      totalDebit: 'Total Debit',
      totalCredit: 'Total Credit',
      netExpense: 'Net Expense',
      transactions: 'Transactions',
      colDate: 'Date',
      colLedger: 'Ledger',
      colNote: 'Description / Narration',
      colDebit: 'Debit',
      colCredit: 'Credit',
      total: 'Total',
      noNote: 'No note',
    },
  })

  // Header + 2 data rows + totals row.
  const dataRows = rows.slice(-3, -1)
  expect(dataRows[0][3]).toMatchObject({ value: 1500.5, type: Number })
  expect(dataRows[0][4]).toBeNull()
  expect(dataRows[1][2]).toMatchObject({ value: 'ચા નાસ્તો refund' })
  expect(dataRows[1][3]).toBeNull()
  expect(dataRows[1][4]).toMatchObject({ value: 200, type: Number })

  const totalRow = rows.at(-1)!
  expect(totalRow[0]).toMatchObject({ value: 'Total' })
  expect(totalRow[2]).toMatchObject({ value: 'Transactions: 2' })
  expect(totalRow[3]).toMatchObject({ value: 1500.5, type: Number })
  expect(totalRow[4]).toMatchObject({ value: 200, type: Number })
})

test('fetchAllEntries follows cursor pages and reports truncation when capped', async () => {
  const calls: string[] = []
  const fakeGet = async <T,>(path: string): Promise<T> => {
    calls.push(path)
    if (!path.includes('after=')) {
      return { entries: [sampleEntries[0]], next: 'cursor-1' } as T
    }
    return { entries: [sampleEntries[1]], next: null } as T
  }

  const result = await fetchAllEntries('?account_id=fuel', fakeGet, 5)
  expect(result.truncated).toBe(false)
  expect(result.entries).toHaveLength(2)
  expect(calls).toEqual([
    '/entries?account_id=fuel&limit=100',
    '/entries?account_id=fuel&limit=100&after=cursor-1',
  ])

  const capped = await fetchAllEntries(
    '',
    async <T,>() => ({ entries: [sampleEntries[0]], next: 'more' }) as T,
    2,
  )
  expect(capped.truncated).toBe(true)
  expect(capped.entries).toHaveLength(2)
})
