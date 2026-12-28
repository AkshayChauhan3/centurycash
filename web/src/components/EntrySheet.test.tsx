// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { type Account, api, GENERAL_EXPENSE_ACCOUNT_ID, RECEIVABLE_ACCOUNT_ID } from '../api'
import { I18nProvider } from '../i18n'
import { EntrySheet } from './EntrySheet'
import { ToastProvider } from './ui'

vi.mock('../session', () => ({
  useMe: () => ({ id: 'u1', name: 'Admin', role: 'admin', screen_lang: 'en', voice_lang: 'en' }),
}))

const accounts: Account[] = [
  { id: 'sales', name: 'Cash Sales', category: 'in', active: true, locked_through: null },
  { id: 'rent', name: 'Shop Rent', category: 'out', active: true, locked_through: null },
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

beforeEach(() => {
  // jsdom does not implement HTMLDialogElement.showModal/close natively.
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true
    }
  }
  if (!HTMLDialogElement.prototype.close) {
    HTMLDialogElement.prototype.close = function () {
      this.open = false
      this.dispatchEvent(new Event('close'))
    }
  }
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

test('keeps EntrySheet open after creating entries, clears fields, generates fresh IDs, and shows 3s toast', async () => {
  const postedIds: string[] = []
  vi.spyOn(api, 'post').mockImplementation(async (_path, body) => {
    const payload = body as { id: string; account_id: string; type: 'in' | 'out'; amount_paise: number; date: string; note: string }
    postedIds.push(payload.id)
    return { ...payload, user_id: 'u1', version: 1 }
  })

  const onClose = vi.fn()
  const onChanged = vi.fn()
  const user = userEvent.setup()

  render(
    <I18nProvider>
      <ToastProvider>
        <MemoryRouter>
          <EntrySheet
            target={{ type: 'in' }}
            accounts={accounts}
            accountName={(id) => accounts.find((a) => a.id === id)?.name ?? '—'}
            onClose={onClose}
            onChanged={onChanged}
          />
        </MemoryRouter>
      </ToastProvider>
    </I18nProvider>,
  )

  const dialog = screen.getByRole('dialog')
  expect(dialog.hasAttribute('open')).toBe(true)

  // Save first entry (single Credit account is auto-selected).
  const descInput = screen.getByLabelText('Description') as HTMLInputElement
  const amountInput = screen.getByLabelText('Amount (₹)') as HTMLInputElement
  await user.type(descInput, 'First sale')
  await user.type(amountInput, '500')
  await user.click(screen.getByRole('button', { name: 'Save' }))

  await waitFor(() => {
    expect(document.querySelector('[role="status"]')?.textContent).toBe(
      'Entry Successfully Created',
    )
  })
  expect(onChanged).toHaveBeenCalledTimes(1)
  expect(onClose).not.toHaveBeenCalled()
  expect(dialog.hasAttribute('open')).toBe(true)
  expect(descInput.value).toBe('')
  expect(amountInput.value).toBe('')

  // Save second consecutive entry without reopening modal.
  await user.type(descInput, 'Second sale')
  await user.type(amountInput, '250')
  await user.click(screen.getByRole('button', { name: 'Save' }))

  await waitFor(() => {
    expect(onChanged).toHaveBeenCalledTimes(2)
  })
  expect(postedIds).toHaveLength(2)
  expect(postedIds[0]).not.toBe(postedIds[1])
  expect(dialog.hasAttribute('open')).toBe(true)

  // Manual close button still closes the popup.
  await user.click(screen.getByRole('button', { name: 'Close' }))
  expect(dialog.hasAttribute('open')).toBe(false)
})

test('success toast appears at bottom-right and auto-dismisses after exactly 3 seconds', async () => {
  vi.useFakeTimers()
  vi.spyOn(api, 'post').mockImplementation(async (_path, body) => ({
    ...(body as { id: string; account_id: string; type: 'in' | 'out'; amount_paise: number; date: string; note: string }),
    user_id: 'u1',
    version: 1,
  }))

  render(
    <I18nProvider>
      <ToastProvider>
        <MemoryRouter>
          <EntrySheet
            target={{ type: 'in' }}
            accounts={accounts}
            accountName={(id) => accounts.find((a) => a.id === id)?.name ?? '—'}
            onClose={() => {}}
            onChanged={() => {}}
          />
        </MemoryRouter>
      </ToastProvider>
    </I18nProvider>,
  )

  fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '100' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))

  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
  const status = document.querySelector('[role="status"]')!
  expect(status.textContent).toBe('Entry Successfully Created')
  expect(status.className).toContain('right-4')
  expect(status.className).toContain('md:right-6')
  expect(status.className).toContain('md:bottom-6')

  await act(async () => {
    vi.advanceTimersByTime(2999)
  })
  expect(status.textContent).toBe('Entry Successfully Created')

  await act(async () => {
    vi.advanceTimersByTime(1)
  })
  expect(status.textContent).toBe('')
})

test('clears unlocked account selection after save when multiple Credit accounts exist', async () => {
  const twoCreditAccounts: Account[] = [
    ...accounts,
    { id: 'bank', name: 'Bank Receipt', category: 'in', active: true, locked_through: null },
  ]
  vi.spyOn(api, 'post').mockImplementation(async (_path, body) => ({
    ...(body as { id: string; account_id: string; type: 'in' | 'out'; amount_paise: number; date: string; note: string }),
    user_id: 'u1',
    version: 1,
  }))

  const user = userEvent.setup()
  render(
    <I18nProvider>
      <ToastProvider>
        <MemoryRouter>
          <EntrySheet
            target={{ type: 'in' }}
            accounts={twoCreditAccounts}
            accountName={(id) => twoCreditAccounts.find((a) => a.id === id)?.name ?? '—'}
            onClose={() => {}}
            onChanged={() => {}}
          />
        </MemoryRouter>
      </ToastProvider>
    </I18nProvider>,
  )

  const select = screen.getByRole('combobox') as HTMLSelectElement
  const desc = screen.getByLabelText('Description') as HTMLInputElement
  const amount = screen.getByLabelText('Amount (₹)') as HTMLInputElement

  await user.selectOptions(select, 'sales')
  await user.type(desc, 'Counter sale')
  await user.type(amount, '300')
  await user.click(screen.getByRole('button', { name: 'Save' }))

  await waitFor(() => {
    expect(document.querySelector('[role="status"]')?.textContent).toBe(
      'Entry Successfully Created',
    )
  })
  expect(select.value).toBe('')
  expect(desc.value).toBe('')
  expect(amount.value).toBe('')
  expect(screen.getByRole('dialog').hasAttribute('open')).toBe(true)
})

test('Debit EntrySheet dropdown includes Special Debit Accounts (General Expense & Receivable Amount)', () => {
  render(
    <I18nProvider>
      <ToastProvider>
        <MemoryRouter>
          <EntrySheet
            target={{ type: 'out' }}
            accounts={accounts}
            accountName={(id) => accounts.find((a) => a.id === id)?.name ?? '—'}
            onClose={() => {}}
            onChanged={() => {}}
          />
        </MemoryRouter>
      </ToastProvider>
    </I18nProvider>,
  )

  const options = screen.getAllByRole('option').map((o) => o.textContent)
  expect(options).toContain('Shop Rent')
  expect(options).toContain('General Expense (Special Debit)')
  expect(options).toContain('Receivable Amount (Special Debit)')
  expect(options).not.toContain('Cash Sales')
})
