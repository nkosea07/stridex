import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import useSWR from 'swr'
import { ArrowLeft, CalendarDays, MapPin, Pencil } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { EventFormDialog } from '@/components/ticketing/EventFormDialog'
import { EventOverviewPanel } from '@/components/ticketing/EventOverviewPanel'
import { EventStaffPanel } from '@/components/ticketing/EventStaffPanel'
import { GatePassesPanel } from '@/components/ticketing/GatePassesPanel'
import { ScanLogPanel } from '@/components/ticketing/ScanLogPanel'
import { TicketTypesPanel } from '@/components/ticketing/TicketTypesPanel'
import { ZonesGatesPanel } from '@/components/ticketing/ZonesGatesPanel'
import { ticketingErrorMessage } from '@/components/ticketing/ticketingErrors'
import { ticketingAdminApi } from '@/lib/api'
import { formatEventTime } from '@/lib/ticketing'
import type { TicketedEventStatus } from '@/types'

type Transition = Exclude<TicketedEventStatus, 'DRAFT'>

const TRANSITIONS: Record<TicketedEventStatus, Transition[]> = {
  DRAFT: ['ON_SALE', 'CANCELLED'],
  ON_SALE: ['SALES_CLOSED', 'COMPLETED', 'CANCELLED'],
  SALES_CLOSED: ['ON_SALE', 'COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
}
const NEEDS_CONFIRMATION: Transition[] = ['COMPLETED', 'CANCELLED']

export function TicketedEventPage() {
  const { t } = useTranslation()
  const { eventId = '' } = useParams()
  const event = useSWR(eventId ? ['ticketing-event', eventId] : null, () => ticketingAdminApi.event(eventId))
  const [editing, setEditing] = useState(false)
  const [confirming, setConfirming] = useState<Transition | null>(null)
  const [busy, setBusy] = useState(false)

  if (event.error) {
    return (
      <div className="space-y-4 p-6">
        <p className="text-sm text-destructive dark:text-red-400" role="alert">{t('admin:ticketing.loadFailed')}</p>
        <Button asChild variant="outline"><Link to="/admin/events">{t('admin:ticketing.back')}</Link></Button>
      </div>
    )
  }
  if (!event.data) return <p className="p-6 text-sm text-muted-foreground">{t('admin:ticketing.loading')}</p>

  const current = event.data
  const changeStatus = async (status: Transition) => {
    setBusy(true)
    try {
      await event.mutate(await ticketingAdminApi.changeStatus(current.id, status), { revalidate: false })
      toast.success(t(`admin:ticketing.statusChanged.${status}`))
      setConfirming(null)
    } catch (error) {
      toast.error(ticketingErrorMessage(error, t, 'admin:ticketing.statusFailed'))
    } finally {
      setBusy(false)
    }
  }
  const requestStatus = (status: Transition) => {
    if (NEEDS_CONFIRMATION.includes(status)) setConfirming(status)
    else void changeStatus(status)
  }
  const when = (iso: string) => formatEventTime(iso, current.timezone)

  return (
    <div className="space-y-6 p-6">
      <Button asChild variant="ghost" size="sm" className="-ml-2">
        <Link to="/admin/events">
          <ArrowLeft className="mr-2 h-4 w-4" />
          {t('admin:ticketing.back')}
        </Link>
      </Button>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap gap-2">
            <Badge variant={current.status === 'ON_SALE' ? 'default' : 'secondary'}>{t(`admin:ticketing.status.${current.status}`)}</Badge>
            <Badge variant="outline">{current.category.name}</Badge>
            <Badge variant="outline">{t(`admin:ticketing.visibility.${current.visibility}`)}</Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">{current.name}</h1>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
              {when(current.startsAt)} – {when(current.endsAt)} ({current.timezone})
            </span>
            {(current.venueName || current.city) && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-4 w-4" aria-hidden="true" />
                {[current.venueName, current.city, current.country].filter(Boolean).join(', ')}
              </span>
            )}
            {current.raceName && <span>{t('admin:ticketing.linkedRace', { name: current.raceName })}</span>}
          </div>
        </div>
        {current.canManage && (
          <div className="flex flex-wrap gap-2">
            {TRANSITIONS[current.status].map((status) => (
              <Button key={status} variant={status === 'CANCELLED' ? 'outline' : status === 'ON_SALE' ? 'default' : 'secondary'}
                className={status === 'CANCELLED' ? 'text-destructive dark:text-red-400' : undefined}
                disabled={busy} onClick={() => requestStatus(status)}>
                {t(`admin:ticketing.actions.${current.status === 'SALES_CLOSED' && status === 'ON_SALE' ? 'REOPEN' : status}`)}
              </Button>
            ))}
            {current.status !== 'COMPLETED' && current.status !== 'CANCELLED' && (
              <Button variant="outline" onClick={() => setEditing(true)}>
                <Pencil className="mr-2 h-4 w-4" />
                {t('admin:ticketing.edit')}
              </Button>
            )}
          </div>
        )}
      </div>

      <Tabs defaultValue={current.canManage ? 'overview' : 'gates'}>
        <TabsList className="flex h-auto flex-wrap justify-start">
          {current.canManage && <TabsTrigger value="overview">{t('admin:ticketing.tabs.overview')}</TabsTrigger>}
          {current.canManage && <TabsTrigger value="tickets">{t('admin:ticketing.tabs.tickets')}</TabsTrigger>}
          <TabsTrigger value="gates">{t('admin:ticketing.tabs.gates')}</TabsTrigger>
          {current.canManage && <TabsTrigger value="passes">{t('admin:ticketing.tabs.passes')}</TabsTrigger>}
          {current.canManage && <TabsTrigger value="staff">{t('admin:ticketing.tabs.staff')}</TabsTrigger>}
          <TabsTrigger value="scans">{t('admin:ticketing.tabs.scans')}</TabsTrigger>
        </TabsList>
        {current.canManage && <TabsContent value="overview" className="mt-6"><EventOverviewPanel event={current} /></TabsContent>}
        {current.canManage && <TabsContent value="tickets" className="mt-6"><TicketTypesPanel event={current} /></TabsContent>}
        <TabsContent value="gates" className="mt-6"><ZonesGatesPanel event={current} /></TabsContent>
        {current.canManage && <TabsContent value="passes" className="mt-6"><GatePassesPanel event={current} /></TabsContent>}
        {current.canManage && <TabsContent value="staff" className="mt-6"><EventStaffPanel event={current} /></TabsContent>}
        <TabsContent value="scans" className="mt-6"><ScanLogPanel event={current} /></TabsContent>
      </Tabs>

      <EventFormDialog open={editing} onOpenChange={setEditing} event={current}
        onSaved={(saved) => void event.mutate(saved, { revalidate: false })} />

      <Dialog open={confirming !== null} onOpenChange={(open) => !open && !busy && setConfirming(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{confirming && t(`admin:ticketing.confirm.${confirming}.title`)}</DialogTitle>
            <DialogDescription>{confirming && t(`admin:ticketing.confirm.${confirming}.body`)}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(null)} disabled={busy}>{t('common:actions.cancel')}</Button>
            <Button variant={confirming === 'CANCELLED' ? 'destructive' : 'default'} disabled={busy}
              onClick={() => confirming && void changeStatus(confirming)}>
              {confirming && t(`admin:ticketing.actions.${confirming}`)}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
