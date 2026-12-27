import { addDays, amountInput, chosenRange, formatDay, formatMoney, parseAmount, periodRange, sanitizeAmountInput, today } from './format'

test.each([
  ['500', 50000],
  ['1,500.5', 150050],
  ['₹ 1,00,000', 10000000],
  ['.75', 75],
  ['0', 0],
  ['૫૦૦.૨૫', 50025],
  ['५००', 50000],
  ['999999999.01', 99999999901],
])('reads %s', (text, paise) => expect(parseAmount(text)).toBe(paise))

test.each(['', ' ', '.', '-5', '10.555', '1e3', 'abc', '1.2.3'])('refuses "%s"', (text) =>
  expect(parseAmount(text)).toBeNull(),
)

test.each([
  ['', ''],
  ['1234', '1234'],
  ['123.4', '123.4'],
  ['123.45', '123.45'],
  ['123.4567', '123.45'],
  ['12.3.4', '12.34'],
  ['abc12def.34xyz', '12.34'],
  ['₹1,250.50', '1250.50'],
  ['-500', '500'],
  ['1e5', '15'],
  ['hello', ''],
  ['.75', '.75'],
  ['૫૦૦.૨૫', '500.25'],
])('sanitizeAmountInput("%s") -> "%s"', (raw, expected) =>
  expect(sanitizeAmountInput(raw)).toBe(expected),
)

test('money uses Indian grouping and shows paise only when there are some', () => {
  expect(formatMoney(10000000)).toBe('₹1,00,000')
  expect(formatMoney(1050)).toBe('₹10.50')
  expect(formatMoney(-50000)).toBe('−₹500')
  expect(parseAmount(amountInput(1005))).toBe(1005)
})

test('today follows India, not the device', () => {
  expect(today(new Date('2026-01-31T18:29:00Z'))).toBe('2026-01-31')
  expect(today(new Date('2026-01-31T18:31:00Z'))).toBe('2026-02-01')
})

test('days and periods cross month, year and leap-day borders', () => {
  expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  expect(periodRange('last_month', '2026-01-15')).toEqual({ start: '2025-12-01', end: '2025-12-31' })
  expect(periodRange('month', '2026-01-15')).toEqual({ start: '2026-01-01', end: '2026-01-15' })
  expect(chosenRange('custom', { start: 'a', end: 'b' })).toEqual({ start: 'a', end: 'b' })
  expect(formatDay('2026-01-31', 'gu')).toContain('31')
})
