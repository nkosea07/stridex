import { useState } from 'react'
import { Link } from 'react-router-dom'
import useSWR from 'swr'
import { CalendarDays, MapPin, QrCode } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PublicShell } from '@/components/tickets/PublicShell'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ticketingPublicApi } from '@/lib/api'
import { formatEventTime } from '@/lib/ticketing'
import { cn } from '@/lib/utils'
import type { MyTicket } from '@/types'

interface EventGroup {
  eventId: string
  eventName: string
  startsAt: string
  endsAt: string
  timezone: string
  place: string
  tickets: MyTicket[]
}

function groupByEvent(tickets: MyTicket[]) {
  const groups = new Map<string, EventGroup>()
  for (const ticket of tickets) {
    const group = groups.get(ticket.eventId) ?? {
      eventId: ticket.eventId,
      eventName: ticket.eventName,
      startsAt: ticket.eventStartsAt,
      endsAt: ticket.eventEndsAt,
      timezone: ticket.timezone,
      place: [ticket.venueName, ticket.city].filter(Boolean).join(', '),
      tickets: [],
    }
    group.tickets.push(ticket)
    groups.set(ticket.eventId, group)
  }
  return [...groups.values()]
}

function TicketCodeDialog({ ticket, onClose }: { ticket: MyTicket | null; onClose: () => void }) {
  const { t } = useTranslation()
  const { data, error } = useSWR(ticket ? ['ticket-code', ticket.id] : null, () => ticketingPublicApi.ticketCode(ticket?.id ?? ''))

  return (
    <Dialog open={!!ticket} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-md">
        {ticket && (
          <>
            <DialogHeader>
              <DialogTitle>{ticket.eventName}</DialogTitle>
              <DialogDescription>{t('tickets:wallet.codeHint')}</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col items-center gap-4">
              {error ? (
                <p role="alert" className="text-sm text-red-700 dark:text-red-400">{t('tickets:wallet.codeFailed')}</p>
              ) : data ? (
                <img src={`data:image/png;base64,${data.imagePngBase64}`} alt={t('tickets:wallet.codeAlt', { holder: ticket.holderName })}
                  className="h-64 w-64 rounded-xl bg-white p-2" />
              ) : (
                <div className="h-64 w-64 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" aria-busy="true" />
              )}
              <dl className="grid w-full grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">{t('tickets:wallet.holder')}</dt>
                  <dd className="font-medium">{ticket.holderName}</dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">{t('tickets:wallet.type')}</dt>
                  <dd className="font-medium">{ticket.ticketTypeName}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-slate-500 dark:text-slate-400">{t('tickets:wallet.access')}</dt>
                  <dd className="font-medium">{ticket.zones.length ? ticket.zones.join(', ') : t('tickets:wallet.generalAccess')}</dd>
                </div>
              </dl>
              {data && (
                <details className="w-full text-xs text-slate-500 dark:text-slate-400">
                  <summary className="cursor-pointer">{t('tickets:wallet.codeText')}</summary>
                  <p className="mt-2 break-all rounded-md bg-slate-100 p-2 font-mono text-slate-700 dark:bg-slate-800 dark:text-slate-200">{data.code}</p>
                </details>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

function EventTickets({ group, past, onShow }: { group: EventGroup; past: boolean; onShow: (ticket: MyTicket) => void }) {
  const { t } = useTranslation()
  return (
    <li className={cn('rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900', past && 'opacity-80')}>
      <Link to={`/events/${group.eventId}`} className="text-lg font-semibold text-slate-950 hover:text-orange-700 dark:text-white dark:hover:text-orange-300">
        {group.eventName}
      </Link>
      <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-300">
        <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
        {formatEventTime(group.startsAt, group.timezone)}
      </p>
      {group.place && (
        <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-300">
          <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
          {group.place}
        </p>
      )}
      <ul className="mt-4 divide-y divide-slate-200 border-t border-slate-200 dark:divide-slate-800 dark:border-slate-800">
        {group.tickets.map((ticket) => (
          <li key={ticket.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="font-medium">{ticket.ticketTypeName}</p>
              <p className="text-sm text-slate-600 dark:text-slate-300">{ticket.holderName}</p>
              {ticket.checkedInAt && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t('tickets:wallet.checkedInAt', { time: formatEventTime(ticket.checkedInAt, ticket.timezone) })}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={ticket.status === 'VALID' ? 'default' : 'secondary'}
                className={cn(ticket.status === 'VALID' && 'bg-emerald-600 text-white hover:bg-emerald-600')}>
                {t(`tickets:wallet.status.${ticket.status}`)}
              </Badge>
              <Button type="button" size="sm" variant="outline" onClick={() => onShow(ticket)}
                aria-label={t('tickets:wallet.showNamed', { type: ticket.ticketTypeName, holder: ticket.holderName })}>
                <QrCode className="mr-2 h-4 w-4" aria-hidden="true" />
                {t('tickets:wallet.show')}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </li>
  )
}

export function MyTicketsPage() {
  const { t } = useTranslation()
  const { data, error, mutate } = useSWR('my-tickets', () => ticketingPublicApi.myTickets())
  const [shown, setShown] = useState<MyTicket | null>(null)
  const now = Date.now()
  const groups = groupByEvent(data ?? [])
  const upcoming = groups.filter((group) => new Date(group.endsAt).getTime() >= now)
  const past = groups.filter((group) => new Date(group.endsAt).getTime() < now).reverse()
  const sections = [{ key: 'upcoming' as const, groups: upcoming }, { key: 'past' as const, groups: past }]

  const hero = (
    <section className="mx-auto max-w-6xl px-4 pb-8 pt-4 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">{t('tickets:wallet.title')}</h1>
      <p className="mt-2 text-slate-300">{t('tickets:wallet.subtitle')}</p>
    </section>
  )

  return (
    <PublicShell hero={hero}>
      {error && !data ? (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          <p>{t('tickets:wallet.loadFailed')}</p>
          <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => void mutate()}>{t('tickets:wallet.retry')}</Button>
        </div>
      ) : !data ? (
        <div className="h-48 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" aria-busy="true" />
      ) : !groups.length ? (
        <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center dark:border-slate-700">
          <p className="text-slate-600 dark:text-slate-300">{t('tickets:wallet.empty')}</p>
          <Button asChild className="mt-4 bg-orange-500 font-semibold text-slate-950 hover:bg-orange-400">
            <Link to="/events">{t('tickets:wallet.browse')}</Link>
          </Button>
        </div>
      ) : (
        <div className="space-y-8">
          {sections.filter((section) => section.groups.length).map((section) => (
            <section key={section.key} aria-labelledby={`tickets-${section.key}`}>
              <h2 id={`tickets-${section.key}`} className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {t(`tickets:wallet.${section.key}`)}
              </h2>
              <ul className="grid gap-4 lg:grid-cols-2">
                {section.groups.map((group) => (
                  <EventTickets key={group.eventId} group={group} past={section.key === 'past'} onShow={setShown} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      <TicketCodeDialog ticket={shown} onClose={() => setShown(null)} />
    </PublicShell>
  )
}
