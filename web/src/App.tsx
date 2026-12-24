import { ChartColumn, House, NotebookText, Settings, Users, Wallet } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { BrowserRouter, Navigate, NavLink, Outlet, Route, Routes, useLocation } from 'react-router'
import { ToastProvider, Waiting } from './components/ui'
import { I18nProvider, type Key, useI18n } from './i18n'
import { AccountsPage } from './pages/Accounts'
import { DashboardPage } from './pages/Dashboard'
import { EntriesPage } from './pages/Entries'
import { HomePage } from './pages/Home'
import { LoginPage } from './pages/Login'
import { SettingsPage } from './pages/Settings'
import { UsersPage } from './pages/Users'
import { VoiceTestPage } from './pages/VoiceTest'
import { SessionProvider, useMe, useSession } from './session'

type Item = [path: string, label: Key, icon: typeof House]

const adminItems: Item[] = [
  ['/', 'nav.dashboard', ChartColumn],
  ['/entries', 'nav.entries', NotebookText],
  ['/accounts', 'nav.accounts', Wallet],
  ['/users', 'nav.users', Users],
  ['/settings', 'nav.settings', Settings],
]
const userItems: Item[] = [
  ['/', 'nav.home', House],
  ['/entries', 'nav.my_entries', NotebookText],
  ['/settings', 'nav.settings', Settings],
]

function Layout() {
  const { t } = useI18n()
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
    <div className="md:grid md:grid-cols-[14rem_minmax(0,1fr)]">
      <a
        href="#main"
        className="btn btn-main fixed top-2 z-30 -translate-y-20 focus:translate-y-0 md:start-2"
      >
        {t('skip')}
      </a>
      <nav className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:sticky md:top-0 md:h-dvh md:border-t-0 md:bg-brand md:p-4">
        <p className="mb-6 hidden items-center gap-3 px-2 text-xl font-semibold text-on-brand md:flex">
          <img src="/favicon.svg" alt="" className="size-9 rounded-lg" />
          {t('app')}
        </p>
        <ul className="flex md:flex-col md:gap-1">
          {items.map(([path, label, Icon]) => (
            <li key={path} className="min-w-0 grow basis-0 md:basis-auto">
              <NavLink
                to={path}
                className={({ isActive }) =>
                  `flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-center text-xs font-medium -outline-offset-2 md:min-h-11 md:flex-row md:justify-start md:gap-3 md:rounded-lg md:px-3 md:text-start md:text-base md:focus-visible:outline-on-brand ${
                    isActive
                      ? 'text-accent-text md:bg-brand-active md:text-on-brand'
                      : 'text-muted md:text-brand-text md:hover:text-on-brand'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={`grid h-7 w-12 shrink-0 place-items-center rounded-full md:w-auto ${isActive ? 'bg-accent-soft md:bg-transparent' : ''}`}
                    >
                      <Icon size={20} aria-hidden />
                    </span>
                    <span className="max-w-full wrap-anywhere">{t(label)}</span>
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <main
        id="main"
        ref={main}
        tabIndex={-1}
        className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 pt-5 pb-28 md:px-8 md:py-8"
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
        <Route path="entries" element={<EntriesPage />} />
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
    <I18nProvider>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/voice-test" element={<VoiceTestPage />} />
            <Route
              path="*"
              element={
                <SessionProvider>
                  <Pages />
                </SessionProvider>
              }
            />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </I18nProvider>
  )
}
