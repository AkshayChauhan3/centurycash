import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { ADMIN } from './admin.ts'

const SHOTS = process.env.SHOTS

async function login(page: Page, username: string, secret: string) {
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('PIN or password').fill(secret)
  await page.getByRole('button', { name: 'Log in' }).click()
}

async function go(page: Page, name: string) {
  await page.getByRole('navigation').getByRole('link', { name, exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
}

/** No sideways scrolling, no automatic accessibility failures, and a picture when asked. */
async function inspect(page: Page, name: string) {
  await page.waitForTimeout(450) // Let the sheet finish moving before measuring colours.
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` })
  const extra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect.soft(extra, `${name} scrolls sideways`).toBeLessThanOrEqual(0)
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect.soft(violations.map((v) => `${name}: ${v.id} ${v.nodes.map((n) => n.html).join('\n')}`)).toEqual([])
}

const sheet = (page: Page) => page.getByRole('dialog')

test('from the first account to a locked hisab', async ({ browser }) => {
  const admin = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage()
  const phone = await (await browser.newContext({ viewport: { width: 360, height: 740 } })).newPage()

  await test.step('admin logs in and sees where to start', async () => {
    await login(admin, ADMIN.username, 'wrong-password')
    await expect(admin.getByRole('heading', { name: 'CenturyCash' })).toBeVisible()
    await expect(admin).toHaveTitle('CenturyCash')
    await expect(admin.getByRole('alert')).toContainText('not right')
    await inspect(admin, 'login')
    await login(admin, ADMIN.username, ADMIN.password)
    await expect(admin.getByText('No accounts yet')).toBeVisible()
    await inspect(admin, 'dashboard-empty')
  })

  await test.step('admin adds an account and a user', async () => {
    await go(admin, 'Accounts')
    await admin.getByRole('button', { name: 'Add account' }).click()
    await sheet(admin).getByRole('button', { name: 'Save' }).click()
    await expect(sheet(admin).getByLabel('Account name')).toBeFocused()
    await sheet(admin).getByLabel('Account name').fill('Shop Cash')
    await sheet(admin).getByLabel('Opening balance').fill('1,000.50')
    await sheet(admin).getByRole('button', { name: 'Save' }).click()
    await expect(admin.getByText('₹1,000.50')).toBeVisible()

    await go(admin, 'Users')
    await admin.getByRole('button', { name: 'Add user' }).click()
    await sheet(admin).getByLabel('Name', { exact: true }).fill('Ramesh')
    await sheet(admin).getByLabel('Username').fill('ramesh')
    await sheet(admin).getByLabel('PIN').fill('1234')
    await sheet(admin).getByRole('button', { name: 'Save' }).click()
    await expect(sheet(admin).getByText('Enter exactly 6 digits.')).toBeVisible()
    await sheet(admin).getByLabel('PIN').fill('123456')
    await sheet(admin).getByLabel('Shop Cash', { exact: true }).check()
    await inspect(admin, 'user-sheet')
    await sheet(admin).getByRole('button', { name: 'Save' }).click()
    await expect(admin.getByRole('heading', { name: 'Ramesh' })).toBeVisible()
    await inspect(admin, 'users')
  })

  await test.step('user adds debit; a lost answer and a retry save it once', async () => {
    await login(phone, 'ramesh', '123456')
    await expect(phone.getByText('No entries yet')).toBeVisible()
    await expect(phone.getByRole('heading', { name: 'Balance' })).toHaveCount(0)
    await phone.getByRole('button', { name: 'Debit' }).click()
    await sheet(phone).getByLabel('Amount').fill('0')
    await sheet(phone).getByRole('button', { name: 'Save' }).click()
    await expect(sheet(phone).getByText('Enter an amount above 0')).toBeVisible()
    await sheet(phone).getByLabel('Amount').fill('500')
    await sheet(phone).getByLabel('Note').fill('ચા નાસ્તો')

    // The server saves the entry, but the answer never arrives.
    await phone.route('**/api/entries', async (route) => {
      if (route.request().method() === 'POST') await route.fetch()
      await route.abort()
    })
    await sheet(phone).getByRole('button', { name: 'Save' }).click()
    await expect(sheet(phone).getByRole('alert')).toContainText('No connection')
    await expect(sheet(phone).getByLabel('Note')).toHaveValue('ચા નાસ્તો')
    await inspect(phone, 'phone-entry-sheet')
    await phone.unroute('**/api/entries')
    await sheet(phone).getByRole('button', { name: 'Save' }).dblclick()
    await expect(sheet(phone)).toHaveCount(0)
    await expect(phone.getByRole('listitem').filter({ hasText: 'ચા નાસ્તો' })).toHaveCount(1)
    await inspect(phone, 'phone-home')
  })

  await test.step('admin allows the balance and the user sees it', async () => {
    await admin.getByRole('button', { name: 'Edit' }).click()
    await sheet(admin).getByLabel('Can see balance').check()
    await sheet(admin).getByRole('button', { name: 'Save' }).click()
    await expect(admin.getByText('(sees balance)')).toBeVisible()
    await phone.reload()
    await expect(phone.getByText('₹500.50')).toBeVisible()
  })

  await test.step('admin edits the entry and the change is recorded', async () => {
    await go(admin, 'Entries')
    await admin.getByRole('button', { name: /ચા નાસ્તો/ }).click()
    await sheet(admin).getByLabel('Amount').fill('650')
    await sheet(admin).getByRole('button', { name: 'Save' }).click()
    await expect(admin.getByRole('status').filter({ hasText: 'Entries: 1' })).toContainText('₹650')
    await admin.getByRole('button', { name: /ચા નાસ્તો/ }).click()
    await expect(sheet(admin).getByText('Before: Debit ₹500')).toBeVisible()
    await inspect(admin, 'entry-history')
    await admin.keyboard.press('Escape')
    await expect(sheet(admin)).toHaveCount(0)
  })

  await test.step('the user is told that their open entry is out of date', async () => {
    await phone.getByRole('button', { name: /ચા નાસ્તો/ }).click()
    await sheet(phone).getByLabel('Amount').fill('700')
    await sheet(phone).getByRole('button', { name: 'Save' }).click()
    await expect(sheet(phone).getByRole('alert')).toContainText('Someone else changed')
    await sheet(phone).getByRole('button', { name: 'Close' }).click()
  })

  await test.step('dashboard and filters', async () => {
    await admin.getByRole('button', { name: 'Credit' }).click()
    await sheet(admin).getByLabel('Amount').fill('125000')
    await sheet(admin).getByLabel('Note').fill('Counter sales')
    await sheet(admin).getByRole('button', { name: 'Save' }).click()
    await expect(sheet(admin)).toHaveCount(0)
    await admin.getByLabel('User').selectOption('Ramesh')
    await expect(admin.getByText('Entries: 1')).toBeVisible()
    await expect(admin.getByText('Counter sales')).toHaveCount(0)
    await inspect(admin, 'entries-filtered')
    await admin.getByRole('button', { name: 'Clear filters' }).click()
    await expect(admin.getByText('Entries: 2')).toBeVisible()
    await go(admin, 'Dashboard')
    await expect(admin.getByText('₹1,25,350.50').first()).toBeVisible()
    await inspect(admin, 'dashboard')
    await admin.setViewportSize({ width: 360, height: 740 })
    await inspect(admin, 'phone-dashboard')
    await admin.setViewportSize({ width: 1280, height: 900 })
  })

  await test.step('admin locks today, and the entry is closed for everyone', async () => {
    await go(admin, 'Accounts')
    await inspect(admin, 'accounts')
    await admin.getByRole('button', { name: 'Lock hisab' }).click()
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
    await sheet(admin).getByLabel('Lock up to').fill(today)
    await sheet(admin).getByRole('button', { name: 'Show totals' }).click()
    await sheet(admin).getByRole('button', { name: /^Lock up to/ }).click()
    await expect(sheet(admin).getByText('Tick the box')).toBeVisible()
    await sheet(admin).getByLabel(/I checked these totals/).check()
    await inspect(admin, 'lock-sheet')
    await sheet(admin).getByRole('button', { name: /^Lock up to/ }).click()
    await expect(admin.getByText(/^Locked up to/)).toBeVisible()

    await go(admin, 'Entries')
    await admin.getByRole('button', { name: /Counter sales/ }).click()
    await expect(sheet(admin).getByText('This hisab is locked')).toBeVisible()
    await expect(sheet(admin).getByRole('button', { name: 'Save' })).toHaveCount(0)
    await inspect(admin, 'entry-locked')

    await phone.reload()
    await phone.getByRole('button', { name: 'Credit' }).click()
    await sheet(phone).getByLabel('Amount').fill('10')
    await sheet(phone).getByRole('button', { name: 'Save' }).click()
    await expect(sheet(phone).getByRole('alert')).toContainText('locked up to')
  })
})

test('languages change at once and stay after a new login', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await login(page, ADMIN.username, ADMIN.password)
  await go(page, 'Settings')
  await page.getByRole('group', { name: 'Voice language' }).getByText('हिन्दी').click()
  await page.getByRole('group', { name: 'Screen language' }).getByText('ગુજરાતી').click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('સેટિંગ')
  await expect(page.locator('html')).toHaveAttribute('lang', 'gu')
  await inspect(page, 'phone-settings-gu')
  for (const [name, link] of [
    ['phone-dashboard-gu', 'ડેશબોર્ડ'],
    ['phone-entries-gu', 'એન્ટ્રી'],
    ['phone-accounts-gu', 'ખાતાં'],
  ]) {
    await go(page, link)
    await page.waitForLoadState('networkidle')
    await inspect(page, name)
  }
  // The smallest supported screen, by keyboard only: open, close, and focus comes back.
  await page.setViewportSize({ width: 320, height: 640 })
  const add = page.getByRole('button', { name: 'ખાતું ઉમેરો' })
  await add.focus()
  await page.keyboard.press('Enter')
  await expect(sheet(page)).toBeVisible()
  await inspect(page, 'phone-320-account-gu')
  await page.keyboard.press('Escape')
  await expect(sheet(page)).toHaveCount(0)
  await expect(add).toBeFocused()

  await go(page, 'સેટિંગ')
  await page.getByRole('main').getByRole('button', { name: 'લૉગ આઉટ' }).click()
  await expect(page.getByLabel('યુઝરનેમ')).toBeVisible() // Logout has finished.
  await page.evaluate(() => localStorage.clear())
  await login(page, ADMIN.username, ADMIN.password)
  await expect(page.getByRole('link', { name: 'સેટિંગ' })).toBeVisible()
  await go(page, 'સેટિંગ')
  await expect(page.getByRole('radio', { name: 'हिन्दी' }).nth(1)).toBeChecked()
  await page.getByRole('group').first().getByText('हिन्दी').click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('सेटिंग')
  await go(page, 'डैशबोर्ड')
  await page.waitForLoadState('networkidle')
  await inspect(page, 'phone-dashboard-hi')
})

// Runs last: it takes the total below zero.
test('a total below zero stays readable', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'CenturyCash' })).toBeVisible()
  await inspect(page, 'phone-320-login')
  await login(page, ADMIN.username, ADMIN.password)
  await page.getByRole('navigation').getByRole('link').nth(5).click()
  await page.getByRole('group').first().getByText('English').click()
  await go(page, 'Accounts')
  await page.getByRole('button', { name: 'Add account' }).click()
  await sheet(page).getByLabel('Account name').fill('Below')
  await sheet(page).getByRole('button', { name: 'Save' }).click()
  await expect(sheet(page)).toHaveCount(0)
  await go(page, 'Dashboard')
  await page.getByRole('button', { name: 'Debit', exact: true }).click()
  await sheet(page).getByLabel('Amount').fill('999999999')
  await sheet(page).getByLabel('Account', { exact: true }).selectOption('Below')
  await sheet(page).getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Below zero').first()).toBeVisible()
  await inspect(page, 'phone-320-below-zero')
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.emulateMedia({ colorScheme: 'dark' }) // The app stays light on a dark device.
  for (const name of ['Entries', 'Accounts', 'Users', 'Settings', 'Dashboard']) {
    await go(page, name)
    await page.waitForLoadState('networkidle')
    await inspect(page, `light-${name}`)
  }
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(252, 251, 255)')
})

// After every other test, because it deletes everything they made.
test('admin clears all data, and only with the word and the password', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await login(page, ADMIN.username, ADMIN.password)
  await go(page, 'Settings')
  const open = () => page.getByRole('button', { name: 'Clear all data' }).click()
  const clear = () => sheet(page).getByRole('button', { name: 'Delete everything' }).click()
  await open()
  await expect(sheet(page).getByText(/entries: [1-9]/)).toBeVisible()
  await clear()
  await expect(sheet(page).getByLabel('Type DELETE')).toBeFocused()
  await sheet(page).getByLabel('Type DELETE').fill('delete')
  await sheet(page).getByLabel('Your admin password').fill('wrong-password')
  await clear()
  await expect(sheet(page).getByRole('alert')).toContainText('Nothing was deleted')
  await inspect(page, 'phone-clear-data')
  await sheet(page).getByLabel('Your admin password').fill(ADMIN.password)
  await clear()
  await expect(page.getByText('All data was deleted')).toBeVisible()
  await go(page, 'Dashboard')
  await expect(page.getByText('No accounts yet')).toBeVisible()
  await go(page, 'Users')
  await expect(page.getByText('No users yet')).toBeVisible()
})
