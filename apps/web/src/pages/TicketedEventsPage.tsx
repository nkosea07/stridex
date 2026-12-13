import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import useSWR from 'swr'
import { CalendarDays, MapPin, Plus, Settings2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { EventFormDialog } from '@/components/ticketing/EventFormDialog'
import { isAdminRole, useAuth } from '@/contexts/AuthContext'
import { ticketingAdminApi } from '@/lib/api'
import { formatEventTime } from '@/lib/ticketing'

export function TicketedEventsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { user } = useAuth()
  const canCreate = isAdminRole(user?.role)
  const isSuperAdmin = user?.role === 'SUPER_ADMIN'
  const events = useSWR(['ticketing-events', user?.id], () => ticketingAdminApi.events())
  const [creating, setCreating] = useState(false)

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t('admin:ticketing.title')}</h1>
          <p className="text-muted-foreground">{t('admin:ticketing.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isSuperAdmin && (
            <Button asChild variant="outline">
              <Link to="/admin/event-categories">
                <Settings2 className="mr-2 h-4 w-4" />
                {t('admin:ticketing.categories.manage')}
              </Link>
            </Button>
          )}
          {canCreate && (
            <Button onClick={() => setCreating(true)}>
              <Plus className="mr-2 h-4 w-4" />
              {t('admin:ticketing.create')}
            </Button>
          )}
        </div>
      </div>

      {events.error ? (
        <p className="text-sm text-destructive dark:text-red-400" role="alert">{t('admin:ticketing.loadFailed')}</p>
      ) : events.isLoading ? (
        <p className="text-sm text-muted-foreground">{t('admin:ticketing.loading')}</p>
      ) : !events.data?.length ? (
        <Card>
          <CardHeader><CardTitle className="text-base">{t('admin:ticketing.empty')}</CardTitle></CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            {canCreate ? t('admin:ticketing.emptyCreate') : t('admin:ticketing.emptyStaff')}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {events.data.map((event) => (
            <Link key={event.id} to={`/admin/events/${event.id}`}
              className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Card className="h-full transition-colors hover:border-primary/50">
                <CardHeader className="space-y-2">
                  <div className="flex flex-wrap gap-2">
                    <Badge variant={event.status === 'ON_SALE' ? 'default' : 'secondary'}>{t(`admin:ticketing.status.${event.status}`)}</Badge>
                    <Badge variant="outline">{event.category.name}</Badge>
                  </div>
                  <CardTitle className="text-lg">{event.name}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-1 text-sm text-muted-foreground">
                  <p className="flex items-center gap-2">
                    <CalendarDays className="h-4 w-4" aria-hidden="true" />
                    {formatEventTime(event.startsAt, event.timezone)}
                  </p>
                  {(event.venueName || event.city) && (
                    <p className="flex items-center gap-2">
                      <MapPin className="h-4 w-4" aria-hidden="true" />
                      {[event.venueName, event.city].filter(Boolean).join(', ')}
                    </p>
                  )}
                  {event.raceName && <p>{t('admin:ticketing.linkedRace', { name: event.raceName })}</p>}
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <EventFormDialog open={creating} onOpenChange={setCreating} onSaved={(event) => {
        void events.mutate()
        navigate(`/admin/events/${event.id}`)
      }} />
    </div>
  )
}
