import type { ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { Activity } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PRODUCT } from '@/config/product'
import { Button } from '@/components/ui/button'
import { LegalFooter } from '@/components/legal/LegalFooter'
import { useAuth } from '@/contexts/AuthContext'
import { cn } from '@/lib/utils'

function navClass({ isActive }: { isActive: boolean }) {
  return cn(
    'rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300',
    isActive ? 'bg-white/10 text-white' : 'text-slate-300 hover:text-white',
  )
}

export function PublicShell({ children, hero }: { children: ReactNode; hero?: ReactNode }) {
  const { t } = useTranslation()
  const { isAuthenticated } = useAuth()
  const location = useLocation()

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="bg-slate-950 text-white">
        <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <Link to="/" className="flex items-center gap-3 font-mono text-sm font-semibold tracking-[0.16em] text-white">
            <span className="grid h-9 w-9 place-items-center border border-orange-300/70 bg-orange-400 text-slate-950">
              <Activity className="h-5 w-5" aria-hidden="true" />
            </span>
            {PRODUCT.name.toUpperCase()}
          </Link>
          <nav aria-label={t('tickets:nav.label')} className="flex flex-wrap items-center gap-1">
            <NavLink to="/events" className={navClass}>{t('tickets:nav.events')}</NavLink>
            {isAuthenticated ? (
              <>
                <NavLink to="/tickets" className={navClass}>{t('tickets:nav.myTickets')}</NavLink>
                <NavLink to="/" end className={navClass}>{t('tickets:nav.dashboard')}</NavLink>
              </>
            ) : (
              <Button asChild variant="outline" size="sm" className="ml-1 border-white/25 bg-transparent text-white hover:bg-white hover:text-slate-950">
                <Link to="/login" state={{ from: location.pathname }}>{t('tickets:nav.signIn')}</Link>
              </Button>
            )}
          </nav>
        </header>
        {hero}
      </div>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">{children}</main>
      <LegalFooter />
    </div>
  )
}
