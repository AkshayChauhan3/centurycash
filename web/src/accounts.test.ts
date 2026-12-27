import { accountMatchesFilterType, filterAccountsByType, splitAccountsByCategory } from './accounts'
import { type Account, GENERAL_EXPENSE_ACCOUNT_ID, RECEIVABLE_ACCOUNT_ID } from './api'

const sample: Account[] = [
  { id: 'c1', name: 'Cash Sales', category: 'in', active: true, locked_through: null },
  { id: 'd1', name: 'Fuel Expenses', category: 'out', active: true, locked_through: null },
  { id: 'c2', name: 'Bank Receipt', category: 'in', active: true, locked_through: null },
  { id: 'd2', name: 'Office Rent', category: 'out', active: true, locked_through: null },
  {
    id: GENERAL_EXPENSE_ACCOUNT_ID,
    name: 'General Expense',
    category: 'general_expense',
    active: true,
    locked_through: null,
    system: true,
  },
  {
    id: RECEIVABLE_ACCOUNT_ID,
    name: 'Receivable Amount',
    category: 'receivable',
    active: true,
    locked_through: null,
    system: true,
  },
]

test('filterAccountsByType returns only ordinary Debit or Credit accounts', () => {
  expect(filterAccountsByType(sample, 'in').map((a) => a.id)).toEqual(['c1', 'c2'])
  expect(filterAccountsByType(sample, 'out').map((a) => a.id)).toEqual(['d1', 'd2'])
})

test('splitAccountsByCategory separates all 4 account categories cleanly', () => {
  const groups = splitAccountsByCategory(sample)
  expect(groups.credit.map((a) => a.name)).toEqual(['Cash Sales', 'Bank Receipt'])
  expect(groups.debit.map((a) => a.name)).toEqual(['Fuel Expenses', 'Office Rent'])
  expect(groups.generalExpense.map((a) => a.id)).toEqual([GENERAL_EXPENSE_ACCOUNT_ID])
  expect(groups.receivable.map((a) => a.id)).toEqual([RECEIVABLE_ACCOUNT_ID])
})

test('accountMatchesFilterType keeps all 4 categories consistent with entry type filter', () => {
  expect(accountMatchesFilterType(sample, 'd1', 'out')).toBe(true)
  expect(accountMatchesFilterType(sample, 'd1', 'in')).toBe(false)
  expect(accountMatchesFilterType(sample, 'c1', 'in')).toBe(true)
  expect(accountMatchesFilterType(sample, 'c1', 'out')).toBe(false)
  expect(accountMatchesFilterType(sample, GENERAL_EXPENSE_ACCOUNT_ID, 'out')).toBe(true)
  expect(accountMatchesFilterType(sample, GENERAL_EXPENSE_ACCOUNT_ID, 'in')).toBe(false)
  expect(accountMatchesFilterType(sample, RECEIVABLE_ACCOUNT_ID, 'out')).toBe(true)
  expect(accountMatchesFilterType(sample, RECEIVABLE_ACCOUNT_ID, 'in')).toBe(false)
})
