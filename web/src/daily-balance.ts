/** Pure daily closing balance & carry-forward calculations (integer paise). */

export type DailyFigures = {
  opening_paise: number
  credit_paise: number
  general_expense_paise: number
  receivable_paise: number
}

export type DailyCalculation = DailyFigures & {
  /** credit − general_expense − receivable */
  day_net_paise: number
  /** opening + credit − general_expense − receivable */
  closing_paise: number
  /** Always carried forward as the next day's opening balance. */
  next_opening_paise: number
}

export function calculateDailyBalance(figures: DailyFigures): DailyCalculation {
  const day_net_paise =
    figures.credit_paise - figures.general_expense_paise - figures.receivable_paise
  const closing_paise = figures.opening_paise + day_net_paise
  return {
    ...figures,
    day_net_paise,
    closing_paise,
    next_opening_paise: closing_paise,
  }
}

export type DayTotalsInput = {
  date: string
  credit_paise: number
  general_expense_paise: number
  receivable_paise: number
}

/** Recalculates a chronological chain of days starting from an initial opening balance. */
export function recalculateBalanceChain(
  initialOpeningPaise: number,
  days: DayTotalsInput[],
): (DailyCalculation & { date: string })[] {
  const sorted = [...days].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  let runningOpening = initialOpeningPaise
  return sorted.map((day) => {
    const calculated = calculateDailyBalance({
      opening_paise: runningOpening,
      credit_paise: day.credit_paise,
      general_expense_paise: day.general_expense_paise,
      receivable_paise: day.receivable_paise,
    })
    runningOpening = calculated.next_opening_paise
    return { date: day.date, ...calculated }
  })
}
