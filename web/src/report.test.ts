import { type Entry, GENERAL_EXPENSE_ACCOUNT_ID, LEGACY_STANDALONE_ACCOUNT_ID } from './api'
import {
  buildExcelRows,
  fetchAllEntries,
  groupEntriesByAccount,
  paiseToRupees,
  reportFileName,
  summarizeGroups,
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
    note: '',
    version: 1,
  },
  {
    id: '22222222-2222-2222-2222-222222222222',
    account_id: 'fuel',
    user_id: 'u1',
    type: 'in',
    amount_paise: 20000,
    date: '2026-12-12',
    note: '',
    version: 1,
  },
]

test('summarizeReport calculates debit, credit, net expense (Credit − Debit), and count', () => {
  expect(summarizeReport({ in_paise: 20000, out_paise: 150050, count: 2 })).toEqual({
    debitPaise: 150050,
    creditPaise: 20000,
    netExpensePaise: -130050,
    count: 2,
  })
  // Positive when credits exceed debits.
  expect(summarizeReport({ in_paise: 50000, out_paise: 10000, count: 3 })).toEqual({
    debitPaise: 10000,
    creditPaise: 50000,
    netExpensePaise: 40000,
    count: 3,
  })
  // Example: 500 − 600 = -100.
  expect(summarizeReport({ in_paise: 50000, out_paise: 60000, count: 2 })).toEqual({
    debitPaise: 60000,
    creditPaise: 50000,
    netExpensePaise: -10000,
    count: 2,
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
      netExpense: 'Carry Forward Balance',
      transactions: 'Transactions',
      colDate: 'Date',
      colLedger: 'Ledger',
      colDebit: 'Debit',
      colCredit: 'Credit',
      total: 'Total',
    },
  })

  // Header + 2 data rows + totals row. Credit is column 2, Debit is column 3.
  const dataRows = rows.slice(-3, -1)
  expect(dataRows[0][2]).toBeNull()
  expect(dataRows[0][3]).toMatchObject({ value: 1500.5, type: Number })
  expect(dataRows[1][1]).toMatchObject({ value: 'Fuel Expenses' })
  expect(dataRows[1][2]).toMatchObject({ value: 200, type: Number })
  expect(dataRows[1][3]).toBeNull()

  const totalRow = rows.at(-1)!
  expect(totalRow[0]).toMatchObject({ value: 'Total' })
  expect(totalRow[1]).toMatchObject({ value: 'Transactions: 2' })
  expect(totalRow[2]).toMatchObject({ value: 200, type: Number })
  expect(totalRow[3]).toMatchObject({ value: 1500.5, type: Number })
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

test('groupEntriesByAccount groups transactions account-wise, filters dates, separates Debit/Credit, and matches totals', () => {
  const entries: Entry[] = [
    {
      id: 'a1',
      account_id: 'suspense',
      user_id: 'u1',
      type: 'out',
      amount_paise: 50000,
      date: '2026-12-10',
      note: 'First suspense debit',
      version: 1,
    },
    {
      id: 'a2',
      account_id: 'suspense',
      user_id: 'u1',
      type: 'in',
      amount_paise: 30000,
      date: '2026-12-11',
      note: 'Suspense credit',
      version: 1,
    },
    {
      id: 'a3',
      account_id: GENERAL_EXPENSE_ACCOUNT_ID,
      user_id: 'u1',
      type: 'out',
      amount_paise: 20000,
      date: '2026-12-12',
      note: 'Delivery expense',
      version: 1,
    },
    {
      id: 'a4',
      account_id: LEGACY_STANDALONE_ACCOUNT_ID,
      user_id: 'u1',
      type: 'out',
      amount_paise: 15000,
      date: '2026-12-12',
      note: 'Legacy transport',
      version: 1,
    },
    {
      // Outside the selected date range — must be excluded.
      id: 'a5',
      account_id: 'empty-in-range',
      user_id: 'u1',
      type: 'out',
      amount_paise: 99900,
      date: '2026-11-30',
      note: 'Old entry',
      version: 1,
    },
  ]

  const names: Record<string, string> = {
    suspense: 'Suspense Account',
    [GENERAL_EXPENSE_ACCOUNT_ID]: 'General Expense',
    'empty-in-range': 'Empty Account',
  }

  const groups = groupEntriesByAccount(entries, {
    range: { start: '2026-12-01', end: '2026-12-31' },
    accountName: (id) => names[id] ?? id,
  })

  // Empty/out-of-range accounts must be omitted; legacy standalone merges into General Expense.
  expect(groups.map((g) => g.accountName)).toEqual(['General Expense', 'Suspense Account'])

  const general = groups[0]
  expect(general.isSpecialDebit).toBe(true)
  expect(general.hasBothSides).toBe(false)
  expect(general.debitEntries.map((e) => e.note)).toEqual(['Delivery expense', 'Legacy transport'])
  expect(general.debitTotalPaise).toBe(35000)
  expect(general.creditTotalPaise).toBe(0)
  expect(general.count).toBe(2)

  const suspense = groups[1]
  expect(suspense.isSpecialDebit).toBe(false)
  expect(suspense.hasBothSides).toBe(true)
  expect(suspense.entries.map((e) => e.note)).toEqual([
    'First suspense debit',
    'Suspense credit',
  ])
  expect(suspense.debitTotalPaise).toBe(50000)
  expect(suspense.creditTotalPaise).toBe(30000)
  expect(suspense.netDebitPaise).toBe(20000)
  expect(suspense.count).toBe(2)

  expect(summarizeGroups(groups)).toEqual({
    debitPaise: 85000,
    creditPaise: 30000,
    netExpensePaise: -55000,
    count: 4,
  })
})

test('groupEntriesByAccount keeps same-name Credit and Debit accounts strictly separated', () => {
  const entries: Entry[] = [
    {
      id: 'd-1',
      account_id: 'suspense-debit',
      user_id: 'u1',
      type: 'out',
      amount_paise: 40000,
      date: '2026-12-10',
      note: 'Debit entry',
      version: 1,
    },
    {
      id: 'c-1',
      account_id: 'suspense-credit',
      user_id: 'u1',
      type: 'in',
      amount_paise: 70000,
      date: '2026-12-10',
      note: 'Credit entry',
      version: 1,
    },
    {
      id: 'c-2',
      account_id: 'suspense-credit',
      user_id: 'u1',
      type: 'in',
      amount_paise: 10000,
      date: '2026-12-11',
      note: 'Second credit entry',
      version: 1,
    },
  ]

  const categories: Record<string, 'in' | 'out'> = {
    'suspense-credit': 'in',
    'suspense-debit': 'out',
  }

  const groups = groupEntriesByAccount(entries, {
    range: { start: '2026-12-01', end: '2026-12-31' },
    accountName: () => 'Suspense',
    accountCategory: (id) => categories[id],
  })

  expect(groups).toHaveLength(2)
  // Credit account sorted before Debit account when names match.
  expect(groups[0]).toMatchObject({
    accountId: 'suspense-credit',
    accountName: 'Suspense',
    accountCategory: 'in',
    creditTotalPaise: 80000,
    debitTotalPaise: 0,
    count: 2,
  })
  expect(groups[0].creditEntries).toHaveLength(2)
  expect(groups[0].debitEntries).toHaveLength(0)

  expect(groups[1]).toMatchObject({
    accountId: 'suspense-debit',
    accountName: 'Suspense',
    accountCategory: 'out',
    creditTotalPaise: 0,
    debitTotalPaise: 40000,
    count: 1,
  })
  expect(groups[1].creditEntries).toHaveLength(0)
  expect(groups[1].debitEntries).toHaveLength(1)

  // With mergeByName: true (PDF export), both appear side by side under a single heading.
  const merged = groupEntriesByAccount(entries, {
    range: { start: '2026-12-01', end: '2026-12-31' },
    accountName: (id) => (id === 'suspense-credit' ? 'SUSPENSE' : 'suspense'),
    accountCategory: (id) => categories[id],
    mergeByName: true,
  })
  expect(merged).toHaveLength(1)
  expect(merged[0]).toMatchObject({
    accountName: 'SUSPENSE',
    hasBothSides: true,
    creditTotalPaise: 80000,
    debitTotalPaise: 40000,
    netDebitPaise: -40000,
    count: 3,
  })
  expect(merged[0].creditEntries).toHaveLength(2)
  expect(merged[0].debitEntries).toHaveLength(1)
})
