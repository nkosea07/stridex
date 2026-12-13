import { Link, useParams } from 'react-router-dom'
import useSWR from 'swr'
import { ArrowLeft, CalendarDays, MapPin, Radio } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PublicShell } from '@/components/tickets/PublicShell'
import { TicketCheckout } from '@/components/tickets/TicketCheckout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ApiError, ticketingPublicApi } from '@/lib/api'
import { formatEventTime } from '@/lib/ticketing'
import type { PublicEvent } from '@/types'

function closedMessageKey(event: PublicEvent) {
  if (event.salesOpen) return null
  if (event.status === 'CANCELLED') return 'tickets:event.cancelled'
  if (event.status === 'COMPLETED') return 'tickets:event.ended'
  return 'tickets:event.salesClosed'
}

export function PublicEventPage() {
  const { t } = useTranslation()
  const { eventId = '' } = useParams()
  const { data: event, error, mutate } = useSWR(eventId ? ['public-event', eventId] : null, () => ticketingPublicApi.event(eventId))

  const backLink = (
    <Link to="/events" className="inline-flex items-center gap-2 text-sm font-medium text-slate-300 hover:text-white">
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      {t('tickets:event.back')}
    </Link>
  )

  if (error && !event) {
    const missing = error instanceof ApiError && error.status === 404
    return (
      <PublicShell hero={<div className="mx-auto max-w-6xl px-4 pb-8 sm:px-6">{backLink}</div>}>
        <div role="alert" className="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-slate-700 dark:text-slate-200">{missing ? t('tickets:event.notFound') : t('tickets:event.loadFailed')}</p>
          {!missing && <Button type="button" variant="outline" className="mt-4" onClick={() => void mutate()}>{t('tickets:event.retry')}</Button>}
        </div>
      </PublicShell>
    )
  }

  if (!event) {
    return (
      <PublicShell hero={<div className="mx-auto max-w-6xl px-4 pb-10 sm:px-6"><div className="h-24 animate-pulse rounded-2xl bg-white/10" /></div>}>
        <div className="grid gap-6 lg:grid-cols-[1fr_400px]" aria-busy="true">
          <div className="h-64 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
          <div className="h-80 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
        </div>
      </PublicShell>
    )
  }

  const closedKey = closedMessageKey(event)
  const address = [event.venueName, event.venueAddress, event.city, event.country].filter(Boolean).join(', ')
  const hero = (
    <section className="mx-auto max-w-6xl space-y-4 px-4 pb-10 sm:px-6">
      {backLink}
      <div className="flex flex-wrap gap-2">
        <Badge className="bg-orange-400 text-slate-950 hover:bg-orange-400">{event.category.name}</Badge>
      </div>
      <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-5xl">{event.name}</h1>
      <div className="grid gap-3 text-sm text-slate-200 sm:grid-cols-2">
        <p className="flex items-start gap-2">
          <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-orange-300" aria-hidden="true" />
          <span>
            <span className="sr-only">{t('tickets:event.when')}</span>
            {formatEventTime(event.startsAt, event.timezone)}
            <span className="block text-slate-400">{t('tickets:event.timezoneNote', { timezone: event.timezone })}</span>
          </span>
        </p>
        {address && (
          <p className="flex items-start gap-2">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-orange-300" aria-hidden="true" />
            <span>
              <span className="sr-only">{t('tickets:event.where')}</span>
              {address}
            </span>
          </p>
        )}
      </div>
    </section>
  )

  return (
    <PublicShell hero={hero}>
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_400px]">
        <div className="space-y-6">
          {closedKey && (
            <p role="status" className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              {t(closedKey)}
            </p>
          )}
          {event.description && (
            <section aria-labelledby="event-about" className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <h2 id="event-about" className="text-lg font-semibold text-slate-950 dark:text-white">{t('tickets:event.about')}</h2>
              <p className="mt-3 whitespace-pre-line text-slate-700 dark:text-slate-300">{event.description}</p>
            </section>
          )}
          {event.raceId && (
            <Button asChild variant="outline">
              <Link to={`/race/${event.raceId}`}>
                <Radio className="mr-2 h-4 w-4" aria-hidden="true" />
                {t('tickets:event.raceLink')}
              </Link>
            </Button>
          )}
        </div>
        <div className="lg:sticky lg:top-6">
          <TicketCheckout event={event} returnTo={`/events/${event.id}`} onStale={() => void mutate()} />
        </div>
      </div>
    </PublicShell>
  )
}
