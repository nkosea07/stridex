import { Link, useSearchParams } from 'react-router-dom'
import useSWR from 'swr'
import useSWRInfinite from 'swr/infinite'
import { CalendarDays, MapPin } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PublicShell } from '@/components/tickets/PublicShell'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ticketingPublicApi } from '@/lib/api'
import { formatCurrency } from '@/lib/format'
import { formatEventDay, formatEventTime } from '@/lib/ticketing'
import { cn } from '@/lib/utils'
import type { PublicEventPage, PublicEventSummary } from '@/types'

function EventStatusBadge({ event }: { event: PublicEventSummary }) {
  const { t } = useTranslation()
  if (event.salesOpen) return <Badge className="bg-emerald-600 text-white hover:bg-emerald-600">{t('tickets:events.onSale')}</Badge>
  const key = event.status === 'CANCELLED' ? 'cancelled' : event.status === 'COMPLETED' ? 'ended' : 'salesClosed'
  return <Badge variant="secondary">{t(`tickets:events.${key}`)}</Badge>
}

function EventCard({ event }: { event: PublicEventSummary }) {
  const { t } = useTranslation()
  const { day, month } = formatEventDay(event.startsAt, event.timezone)
  const place = [event.venueName, event.city].filter(Boolean).join(', ')

  return (
    <li>
      <Link
        to={`/events/${event.id}`}
        className="group flex h-full gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-orange-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-orange-400/60"
      >
        <div className="flex h-16 w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-slate-950 text-white dark:bg-slate-800" aria-hidden="true">
          <span className="text-2xl font-bold leading-none">{day}</span>
          <span className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-orange-300">{month}</span>
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{event.category.name}</Badge>
            <EventStatusBadge event={event} />
          </div>
          <h2 className="text-lg font-semibold leading-snug text-slate-950 group-hover:text-orange-700 dark:text-white dark:group-hover:text-orange-300">
            {event.name}
          </h2>
          <p className="flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-300">
            <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
            {formatEventTime(event.startsAt, event.timezone)}
          </p>
          {place && (
            <p className="flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-300">
              <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{place}</span>
            </p>
          )}
          {event.fromPrice != null && (
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {event.fromPrice === 0 ? t('tickets:events.free') : t('tickets:events.from', { price: formatCurrency(event.fromPrice, event.currency) })}
            </p>
          )}
        </div>
      </Link>
    </li>
  )
}

export function PublicEventsPage() {
  const { t } = useTranslation()
  const [searchParams, setSearchParams] = useSearchParams()
  const category = searchParams.get('category')
  const categories = useSWR('public-event-categories', () => ticketingPublicApi.categories())
  const events = useSWRInfinite(
    (index, previous: PublicEventPage | null) => (previous?.last ? null : ['public-events', category, index] as const),
    ([, selected, index]) => ticketingPublicApi.events(selected, index),
  )
  const items = events.data?.flatMap((page) => page.content) ?? []
  const hasMore = events.data ? !events.data[events.data.length - 1]?.last : false

  const selectCategory = (code: string | null) => {
    setSearchParams(code ? { category: code } : {}, { replace: true })
  }

  const hero = (
    <section className="mx-auto max-w-6xl px-4 pb-10 pt-6 sm:px-6">
      <p className="font-mono text-xs font-semibold tracking-[0.22em] text-orange-300">{t('tickets:events.eyebrow')}</p>
      <h1 className="mt-3 text-4xl font-semibold tracking-tight text-white sm:text-5xl">{t('tickets:events.title')}</h1>
      <p className="mt-3 max-w-2xl text-slate-300">{t('tickets:events.subtitle')}</p>
    </section>
  )

  return (
    <PublicShell hero={hero}>
      {!!categories.data?.length && (
        <div role="group" aria-label={t('tickets:events.categoriesLabel')} className="mb-6 flex flex-wrap gap-2">
          {[null, ...categories.data.map((item) => item.code)].map((code) => {
            const active = code === category
            const label = code ? categories.data?.find((item) => item.code === code)?.name : t('tickets:events.allCategories')
            return (
              <Button
                key={code ?? 'all'}
                type="button"
                size="sm"
                variant={active ? 'default' : 'outline'}
                aria-pressed={active}
                onClick={() => selectCategory(code)}
                className={cn('rounded-full', active && 'bg-slate-950 text-white hover:bg-slate-800 dark:bg-orange-400 dark:text-slate-950 dark:hover:bg-orange-300')}
              >
                {label}
              </Button>
            )
          })}
        </div>
      )}

      {events.error && !items.length ? (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          <p>{t('tickets:events.loadFailed')}</p>
          <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => void events.mutate()}>{t('tickets:events.retry')}</Button>
        </div>
      ) : !events.data ? (
        <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3" aria-busy="true">
          {[0, 1, 2].map((index) => <li key={index} className="h-40 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />)}
        </ul>
      ) : !items.length ? (
        <p className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-slate-600 dark:border-slate-700 dark:text-slate-300">
          {category ? t('tickets:events.emptyCategory') : t('tickets:events.empty')}
        </p>
      ) : (
        <>
          <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {items.map((event) => <EventCard key={event.id} event={event} />)}
          </ul>
          {hasMore && (
            <div className="mt-8 flex justify-center">
              <Button type="button" variant="outline" disabled={events.isValidating} onClick={() => void events.setSize(events.size + 1)}>
                {t('tickets:events.loadMore')}
              </Button>
            </div>
          )}
        </>
      )}
    </PublicShell>
  )
}
