/** Strict 4-category account helpers: Credit, Debit, General Expense, Receivable Amount. */

import {
  type Account,
  type EntryType,
  GENERAL_EXPENSE_ACCOUNT_ID,
  LEGACY_STANDALONE_ACCOUNT_ID,
  RECEIVABLE_ACCOUNT_ID,
} from './api'

/** Ordinary Credit or Debit accounts only (excludes General Expense & Receivable Amount). */
export function filterAccountsByType(accounts: Account[], type: EntryType): Account[] {
  return accounts.filter(
    (account) => !account.system && account.category === type,
  )
}

export function splitAccountsByCategory(accounts: Account[]): {
  credit: Account[]
  debit: Account[]
  generalExpense: Account[]
  receivable: Account[]
} {
  const credit: Account[] = []
  const debit: Account[] = []
  const generalExpense: Account[] = []
  const receivable: Account[] = []
  for (const account of accounts) {
    if (account.id === GENERAL_EXPENSE_ACCOUNT_ID || account.category === 'general_expense') {
      generalExpense.push(account)
    } else if (account.id === RECEIVABLE_ACCOUNT_ID || account.category === 'receivable') {
      receivable.push(account)
    } else if (account.category === 'in') {
      credit.push(account)
    } else {
      debit.push(account)
    }
  }
  return { credit, debit, generalExpense, receivable }
}

/** Returns true when the selected account ID matches the requested transaction type filter. */
export function accountMatchesFilterType(
  accounts: Account[],
  accountId: string,
  filterType: string,
): boolean {
  if (!accountId || (filterType !== 'in' && filterType !== 'out')) return true
  if (
    accountId === GENERAL_EXPENSE_ACCOUNT_ID ||
    accountId === RECEIVABLE_ACCOUNT_ID ||
    accountId === LEGACY_STANDALONE_ACCOUNT_ID
  ) {
    return filterType === 'out'
  }
  const found = accounts.find((account) => account.id === accountId)
  return !found || found.category === filterType
}
