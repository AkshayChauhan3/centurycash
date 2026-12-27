import { calculateDailyBalance, recalculateBalanceChain } from './daily-balance'

test('calculates the exact ₹200 next day opening balance example', () => {
  // Credit ₹1,500 − General Expense ₹1,000 − Receivable Amount ₹300 = ₹200
  const result = calculateDailyBalance({
    opening_paise: 0,
    credit_paise: 150000,
    general_expense_paise: 100000,
    receivable_paise: 30000,
  })
  expect(result).toEqual({
    opening_paise: 0,
    credit_paise: 150000,
    general_expense_paise: 100000,
    receivable_paise: 30000,
    day_net_paise: 20000,
    closing_paise: 20000,
    next_opening_paise: 20000,
  })
})

test('carries forward closing balance across days and recalculates after corrections', () => {
  const chain = recalculateBalanceChain(0, [
    { date: '2026-12-27', credit_paise: 150000, general_expense_paise: 100000, receivable_paise: 30000 },
    { date: '2026-12-28', credit_paise: 50000, general_expense_paise: 10000, receivable_paise: 0 },
  ])
  expect(chain[0].closing_paise).toBe(20000)
  expect(chain[0].next_opening_paise).toBe(20000)
  expect(chain[1].opening_paise).toBe(20000)
  expect(chain[1].closing_paise).toBe(60000)

  // Authorized correction on day 1: General Expense ₹1,000 -> ₹900
  const corrected = recalculateBalanceChain(0, [
    { date: '2026-12-27', credit_paise: 150000, general_expense_paise: 90000, receivable_paise: 30000 },
    { date: '2026-12-28', credit_paise: 50000, general_expense_paise: 10000, receivable_paise: 0 },
  ])
  expect(corrected[0].closing_paise).toBe(30000)
  expect(corrected[1].opening_paise).toBe(30000)
  expect(corrected[1].closing_paise).toBe(70000)
})
