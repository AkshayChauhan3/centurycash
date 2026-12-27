import {
  CalendarCheck2,
  ChartColumn,
  ClipboardList,
  FileSpreadsheet,
  House,
  LogOut,
  NotebookText,
  Receipt,
  Scale,
  Settings,
  Users,
  Wallet,
} from 'lucide-react'
import { useEffect, useRef } from 'react'
import { BrowserRouter, Navigate, NavLink, Outlet, Route, Routes, useLocation } from 'react-router'
import { ErrorBoundary } from './components/ErrorBoundary'
import { ToastProvider, Waiting } from './components/ui'
import { I18nProvider, type Key, useI18n } from './i18n'
import { AccountsPage } from './pages/Accounts'
import { DailyClosingPage } from './pages/DailyClosing'
import { DailyHisabPage } from './pages/DailyHisab'
import { DashboardPage } from './pages/Dashboard'
import { EntriesPage } from './pages/Entries'
import { ExpenseReportPage } from './pages/ExpenseReport'
import { HomePage } from './pages/Home'
import { LoginPage } from './pages/Login'
import { SettingsPage } from './pages/Settings'
import { GeneralExpensePage, ReceivableAmountPage } from './pages/SpecialAccount'
import { UsersPage } from './pages/Users'
import { SessionProvider, useMe, useSession } from './session'

type Item = [path: string, label: Key, icon: typeof House]

const adminItems: Item[] = [
  ['/', 'nav.dashboard', ChartColumn],
  ['/closing', 'nav.closing', CalendarCheck2],
  ['/general-expense', 'nav.general_expense', Receipt],
  ['/receivable-amount', 'nav.receivable', Scale],
  ['/entries', 'nav.entries', NotebookText],
  ['/reports', 'nav.report', FileSpreadsheet],
  ['/hisab', 'nav.hisab', ClipboardList],
  ['/accounts', 'nav.accounts', Wallet],
  ['/users', 'nav.users', Users],
  ['/settings', 'nav.settings', Settings],
]
const userItems: Item[] = [
  ['/', 'nav.home', House],
  ['/general-expense', 'nav.general_expense', Receipt],
  ['/receivable-amount', 'nav.receivable', Scale],
  ['/entries', 'nav.my_entries', NotebookText],
  ['/reports', 'nav.report', FileSpreadsheet],
  ['/settings', 'nav.settings', Settings],
]

function Layout() {
  const { t } = useI18n()
  const { logout } = useSession()
  const items = useMe().role === 'admin' ? adminItems : userItems
  const { pathname } = useLocation()
  const main = useRef<HTMLElement>(null)
  const first = useRef(true)
  const title = items.find(([path]) => path === pathname)?.[1] ?? 'app'

  useEffect(() => {
    document.title = `${t(title)} · ${t('app')}`
  }, [t, title])

  useEffect(() => {
    if (first.current) first.current = false
    else {
      main.current?.focus()
      window.scrollTo(0, 0)
    }
  }, [pathname])

  return (
    <div className="md:grid md:grid-cols-[15rem_minmax(0,1fr)] print:block">
      <a
        href="#main"
        className="btn btn-main fixed top-2 z-30 -translate-y-20 focus:translate-y-0 md:start-2 print:hidden"
      >
        {t('skip')}
      </a>
      <header className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-line bg-surface px-4 py-2 md:hidden print:hidden">
        <p className="flex min-w-0 items-center gap-2 text-lg font-semibold">
          <img src="/favicon.svg" alt="" className="size-8 shrink-0 rounded-lg" />
          <span className="truncate">{t('app')}</span>
        </p>
        <button type="button" className="btn btn-quiet shrink-0 px-3 text-sm" onClick={logout}>
          <LogOut size={18} aria-hidden />
          {t('logout')}
        </button>
      </header>
      <nav className="fixed inset-x-0 bottom-0 z-10 overflow-x-auto border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:overflow-y-auto md:border-e md:border-t-0 md:p-4 print:hidden">
        <p className="mb-5 hidden items-center gap-3 px-2 text-xl font-semibold md:flex">
          <img src="/favicon.svg" alt="" className="size-9 rounded-lg" />
          {t('app')}
        </p>
        <ul className="flex min-w-max md:min-w-0 md:flex-col md:gap-1">
          {items.map(([path, label, Icon]) => (
            <li key={path} className="min-w-[4.5rem] grow basis-0 md:min-w-0 md:basis-auto">
              <NavLink
                to={path}
                className={({ isActive }) =>
                  `flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-center text-[11px] leading-tight font-medium -outline-offset-2 sm:text-xs md:min-h-10 md:flex-row md:justify-start md:gap-3 md:rounded-lg md:px-3 md:text-start md:text-sm ${
                    isActive ? 'text-accent-text md:bg-accent-soft' : 'text-muted hover:text-ink'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={`grid h-7 w-10 shrink-0 place-items-center rounded-full sm:w-12 md:w-auto ${isActive ? 'bg-accent-soft' : ''}`}
                    >
                      <Icon size={19} aria-hidden />
                    </span>
                    <span className="max-w-full wrap-anywhere">{t(label)}</span>
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="mt-auto hidden min-h-11 items-center gap-3 rounded-lg px-3 text-start text-sm font-medium text-muted -outline-offset-2 hover:bg-sunken hover:text-ink md:flex"
          onClick={logout}
        >
          <LogOut size={19} aria-hidden />
          {t('logout')}
        </button>
      </nav>
      <main
        id="main"
        ref={main}
        tabIndex={-1}
        className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 pt-4 pb-28 md:px-8 md:py-8 print:max-w-none print:gap-4 print:p-0"
      >
        <Outlet />
      </main>
    </div>
  )
}

function Pages() {
  const { me, state, retry } = useSession()
  if (state !== 'ready') {
    return (
      <main className="p-4">
        <Waiting error={state === 'failed' ? new Error('failed') : null} retry={retry} />
      </main>
    )
  }
  if (!me) return <LoginPage />
  const admin = me.role === 'admin'
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={admin ? <DashboardPage /> : <HomePage />} />
        {admin && <Route path="closing" element={<DailyClosingPage />} />}
        <Route path="general-expense" element={<GeneralExpensePage />} />
        <Route path="receivable-amount" element={<ReceivableAmountPage />} />
        {admin && <Route path="hisab" element={<DailyHisabPage />} />}
        <Route path="entries" element={<EntriesPage />} />
        <Route path="reports" element={<ExpenseReportPage />} />
        {admin && <Route path="accounts" element={<AccountsPage />} />}
        {admin && <Route path="users" element={<UsersPage />} />}
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <ErrorBoundary>
      <I18nProvider>
        <ToastProvider>
          <BrowserRouter>
            <SessionProvider>
              <Pages />
            </SessionProvider>
          </BrowserRouter>
        </ToastProvider>
      </I18nProvider>
    </ErrorBoundary>
  )
}
