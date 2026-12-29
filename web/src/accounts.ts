/** Account category helpers: Credit and Debit (with General Expense & Receivable Amount as Special Debit Accounts). */

import {
  type Account,
  type EntryType,
  GENERAL_EXPENSE_ACCOUNT_ID,
  LEGACY_STANDALONE_ACCOUNT_ID,
  RECEIVABLE_ACCOUNT_ID,
} from './api.ts'

/** Returns true for General Expense and Receivable Amount (both are Special Debit Accounts). */
export function isSpecialDebitAccount(
  accountOrId: Pick<Account, 'id' | 'category' | 'system'> | string,
): boolean {
  if (typeof accountOrId === 'string') {
    return (
      accountOrId === GENERAL_EXPENSE_ACCOUNT_ID ||
      accountOrId === RECEIVABLE_ACCOUNT_ID
    )
  }
  return (
    accountOrId.id === GENERAL_EXPENSE_ACCOUNT_ID ||
    accountOrId.id === RECEIVABLE_ACCOUNT_ID ||
    Boolean(accountOrId.system && accountOrId.category === 'out')
  )
}

/**
 * Accounts matching an entry type.
 * - Credit ('in'): Credit accounts only.
 * - Debit ('out'): Ordinary Debit accounts followed by Special Debit Accounts (General Expense & Receivable Amount).
 */
export function filterAccountsByType(accounts: Account[], type: EntryType): Account[] {
  if (type === 'in') {
    return accounts.filter((account) => !isSpecialDebitAccount(account) && account.category === 'in')
  }
  const regular: Account[] = []
  const special: Account[] = []
  for (const account of accounts) {
    if (isSpecialDebitAccount(account)) special.push(account)
    else if (account.category === 'out') regular.push(account)
  }
  return [...regular, ...special]
}

export function splitAccountsByCategory(accounts: Account[]): {
  credit: Account[]
  debit: Account[]
  regularDebit: Account[]
  specialDebit: Account[]
} {
  const credit: Account[] = []
  const regularDebit: Account[] = []
  const specialDebit: Account[] = []
  for (const account of accounts) {
    if (isSpecialDebitAccount(account)) {
      specialDebit.push(account)
    } else if (account.category === 'in') {
      credit.push(account)
    } else {
      regularDebit.push(account)
    }
  }
  return {
    credit,
    debit: [...regularDebit, ...specialDebit],
    regularDebit,
    specialDebit,
  }
}

/** True if another account in the same Credit/Debit category already uses this name. */
export function isNameTakenInCategory(
  existing: Pick<Account, 'id' | 'name' | 'category'>[],
  wanted: string,
  category: EntryType,
  ownId?: string,
): boolean {
  const target = wanted.trim().toLowerCase()
  return existing.some(
    (account) =>
      account.id !== ownId &&
      account.category === category &&
      account.name.trim().toLowerCase() === target,
  )
}

/** Returns true when the selected account ID matches the requested transaction type filter. */
export function accountMatchesFilterType(
  accounts: Account[],
  accountId: string,
  filterType: string,
): boolean {
  if (!accountId || (filterType !== 'in' && filterType !== 'out')) return true
  if (
    isSpecialDebitAccount(accountId) ||
    accountId === LEGACY_STANDALONE_ACCOUNT_ID
  ) {
    return filterType === 'out'
  }
  const found = accounts.find((account) => account.id === accountId)
  return !found || found.category === filterType
}
