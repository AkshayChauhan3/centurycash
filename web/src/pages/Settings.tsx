import { LogOut } from 'lucide-react'
import { useI18n } from '../i18n'
import { useMe, useSession } from '../session'
import { ClearData } from './ClearData'

export function SettingsPage() {
  const { t } = useI18n()
  const me = useMe()
  const { logout } = useSession()

  return (
    <>
      <h1 className="text-2xl font-semibold">{t('nav.settings')}</h1>
      <section className="panel flex max-w-xl flex-col gap-1 p-4">
        <p className="text-lg font-semibold wrap-anywhere">{me.name}</p>
        <p className="text-sm text-muted capitalize">{me.role}</p>
      </section>
      {me.role === 'admin' && <ClearData />}
      <button type="button" className="btn btn-quiet self-start" onClick={logout}>
        <LogOut size={18} aria-hidden />
        {t('logout')}
      </button>
    </>
  )
}
