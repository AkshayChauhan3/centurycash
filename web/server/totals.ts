/** Totals are always added up by Firestore from the entries, never stored. */

import { AggregateField, type Query, type Transaction } from 'firebase-admin/firestore'
import { db } from './firebase.ts'

const FIRST_DAY = '0000-00-00'
const LAST_DAY = '9999-99-99'

export type Filters = {
  account_id?: string
  user_id?: string
  type?: 'in' | 'out'
  start?: string
  end?: string
}
export type Totals = { in_paise: number; out_paise: number; count: number }

export function entryQuery({ start, end, ...equal }: Filters): Query {
  let query = db().collection('entries').where('deleted', '==', false)
  for (const [name, value] of Object.entries(equal)) {
    if (value !== undefined) query = query.where(name, '==', value)
  }
  // Always limit by date, so that one set of indexes serves every query.
  return query.where('date', '>=', start ?? FIRST_DAY).where('date', '<=', end ?? LAST_DAY)
}

export async function totals(filters: Filters, transaction?: Transaction): Promise<Totals> {
  const add = async (type: 'in' | 'out') => {
    if (filters.type && filters.type !== type) return { count: 0, sum: 0 }
    const query = entryQuery({ ...filters, type }).aggregate({
      count: AggregateField.count(),
      sum: AggregateField.sum('amount_paise'),
    })
    return (await (transaction ? transaction.get(query) : query.get())).data()
  }
  const [cashIn, cashOut] = await Promise.all([add('in'), add('out')])
  return { in_paise: cashIn.sum, out_paise: cashOut.sum, count: cashIn.count + cashOut.count }
}

export async function balance(accountId: string, opening: number): Promise<number> {
  const sums = await totals({ account_id: accountId })
  return opening + sums.in_paise - sums.out_paise
}
