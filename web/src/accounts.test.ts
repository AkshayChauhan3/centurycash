import {
  accountMatchesFilterType,
  filterAccountsByType,
  isNameTakenInCategory,
  isSpecialDebitAccount,
  splitAccountsByCategory,
} from './accounts'
import { type Account, GENERAL_EXPENSE_ACCOUNT_ID, RECEIVABLE_ACCOUNT_ID } from './api'

const sample: Account[] = [
  { id: 'c1', name: 'Cash Sales', category: 'in', active: true, locked_through: null },
  { id: 'd1', name: 'Fuel Expenses', category: 'out', active: true, locked_through: null },
  { id: 'c2', name: 'Bank Receipt', category: 'in', active: true, locked_through: null },
  { id: 'd2', name: 'Office Rent', category: 'out', active: true, locked_through: null },
  {
    id: GENERAL_EXPENSE_ACCOUNT_ID,
    name: 'General Expense',
    category: 'out',
    active: true,
    locked_through: null,
    system: true,
  },
  {
    id: RECEIVABLE_ACCOUNT_ID,
    name: 'Receivable Amount',
    category: 'out',
    active: true,
    locked_through: null,
    system: true,
  },
]

test('isSpecialDebitAccount identifies General Expense and Receivable Amount only', () => {
  expect(isSpecialDebitAccount(sample[4])).toBe(true)
  expect(isSpecialDebitAccount(sample[5])).toBe(true)
  expect(isSpecialDebitAccount(GENERAL_EXPENSE_ACCOUNT_ID)).toBe(true)
  expect(isSpecialDebitAccount(RECEIVABLE_ACCOUNT_ID)).toBe(true)
  expect(isSpecialDebitAccount(sample[0])).toBe(false)
  expect(isSpecialDebitAccount(sample[1])).toBe(false)
})

test('filterAccountsByType includes Special Debit Accounts under Debit only', () => {
  expect(filterAccountsByType(sample, 'in').map((a) => a.id)).toEqual(['c1', 'c2'])
  expect(filterAccountsByType(sample, 'out').map((a) => a.id)).toEqual([
    'd1',
    'd2',
    GENERAL_EXPENSE_ACCOUNT_ID,
    RECEIVABLE_ACCOUNT_ID,
  ])
})

test('splitAccountsByCategory keeps Special Debit Accounts inside the Debit structure', () => {
  const groups = splitAccountsByCategory(sample)
  expect(groups.credit.map((a) => a.name)).toEqual(['Cash Sales', 'Bank Receipt'])
  expect(groups.regularDebit.map((a) => a.name)).toEqual(['Fuel Expenses', 'Office Rent'])
  expect(groups.specialDebit.map((a) => a.id)).toEqual([
    GENERAL_EXPENSE_ACCOUNT_ID,
    RECEIVABLE_ACCOUNT_ID,
  ])
  expect(groups.debit.map((a) => a.id)).toEqual([
    'd1',
    'd2',
    GENERAL_EXPENSE_ACCOUNT_ID,
    RECEIVABLE_ACCOUNT_ID,
  ])
})

test('accountMatchesFilterType keeps Credit, Debit, and Special Debit Accounts consistent', () => {
  expect(accountMatchesFilterType(sample, 'd1', 'out')).toBe(true)
  expect(accountMatchesFilterType(sample, 'd1', 'in')).toBe(false)
  expect(accountMatchesFilterType(sample, 'c1', 'in')).toBe(true)
  expect(accountMatchesFilterType(sample, 'c1', 'out')).toBe(false)
  expect(accountMatchesFilterType(sample, GENERAL_EXPENSE_ACCOUNT_ID, 'out')).toBe(true)
  expect(accountMatchesFilterType(sample, GENERAL_EXPENSE_ACCOUNT_ID, 'in')).toBe(false)
  expect(accountMatchesFilterType(sample, RECEIVABLE_ACCOUNT_ID, 'out')).toBe(true)
  expect(accountMatchesFilterType(sample, RECEIVABLE_ACCOUNT_ID, 'in')).toBe(false)
})

test('isNameTakenInCategory allows the same account name in Credit and Debit, but blocks duplicates in the same entity', () => {
  // "Cash Sales" exists in Credit ('in') -> allowed in Debit ('out'), blocked in Credit ('in').
  expect(isNameTakenInCategory(sample, 'Cash Sales', 'out')).toBe(false)
  expect(isNameTakenInCategory(sample, '  cash sales  ', 'in')).toBe(true)
  // Editing the same Credit account keeps its own name valid.
  expect(isNameTakenInCategory(sample, 'Cash Sales', 'in', 'c1')).toBe(false)
  // "Fuel Expenses" exists in Debit ('out') -> allowed in Credit ('in'), blocked in Debit ('out').
  expect(isNameTakenInCategory(sample, 'Fuel Expenses', 'in')).toBe(false)
  expect(isNameTakenInCategory(sample, 'fuel expenses', 'out')).toBe(true)
  // Special Debit Accounts block duplicate names within Debit ('out'), but not Credit ('in').
  expect(isNameTakenInCategory(sample, 'General Expense', 'out')).toBe(true)
  expect(isNameTakenInCategory(sample, 'General Expense', 'in')).toBe(false)
})
