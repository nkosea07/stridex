import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import useSWR from 'swr'
import { AlertCircle, CalendarDays, MapPin, RefreshCcw, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { participantsApi, racesApi } from '@/lib/api'
import { formatCurrency, formatDate, formatNumber } from '@/lib/format'
import { getPreferredCapability, useAuth } from '@/contexts/AuthContext'
import type { Race } from '@/types'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const INACTIVE_ENTRY_STATUSES = new Set(['cancelled', 'rejected'])

function matches(race: Race, query: string) {
  if (!query) return true
  return [race.name, race.city, race.country]
    .some((value) => value?.toLocaleLowerCase().includes(query))
}

export function FindRacesPage() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const isAthlete = getPreferredCapability(user) === 'ATHLETE'
  const [search, setSearch] = useState('')

  const races = useSWR(['upcoming-races', user?.id], () => racesApi.upcoming())
  const entries = useSWR(isAthlete ? ['my-registrations', user?.id] : null, () => participantsApi.myRegistrations())

  const enteredRaceIds = useMemo(() => new Set((entries.data ?? [])
    .filter((entry) => !INACTIVE_ENTRY_STATUSES.has(entry.status))
    .map((entry) => entry.raceId)), [entries.data])

  const query = search.trim().toLocaleLowerCase()
  const visible = (races.data ?? []).filter((race) => matches(race, query))

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t('nav:findRaces')}</h1>
        <p className="text-muted-foreground">{t(isAthlete ? 'nav:findRacesDescription' : 'nav:findRacesToFollowDescription')}</p>
      </div>

      <div className="max-w-md space-y-2">
        <Label htmlFor="race-search">{t('nav:searchRaces')}</Label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            id="race-search"
            className="pl-9"
            placeholder={t('nav:searchRacesPlaceholder')}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
      </div>

      {races.error ? (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertTitle>{t('nav:racesUnavailable')}</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center gap-3">
            <Button variant="outline" size="sm" onClick={() => void races.mutate()}>
              <RefreshCcw className="mr-2 h-4 w-4" />
              {t('nav:retry')}
            </Button>
          </AlertDescription>
        </Alert>
      ) : races.isLoading ? (
        <p className="text-sm text-muted-foreground" aria-live="polite">{t('nav:loadingRaces')}</p>
      ) : visible.length === 0 ? (
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {query ? t('nav:noRacesMatch') : t('nav:noUpcomingRaces')}
        </p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((race) => {
            const entered = enteredRaceIds.has(race.id)
            const place = [race.city, race.country].filter(Boolean).join(', ')
            return (
              <Card key={race.id} className="flex flex-col">
                <CardHeader className="space-y-2">
                  <div className="flex flex-wrap gap-2">
                    <Badge variant={race.status === 'REGISTRATION_OPEN' ? 'default' : 'secondary'}>
                      {t(`admin:races.status.${race.status}`)}
                    </Badge>
                    {entered && <Badge variant="outline">{t('nav:entered')}</Badge>}
                  </div>
                  <CardTitle className="text-lg">{race.name}</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col justify-between gap-4 text-sm">
                  <div className="space-y-1 text-muted-foreground">
                    <p className="inline-flex items-center gap-2">
                      <CalendarDays className="h-4 w-4" aria-hidden="true" />
                      {formatDate(race.raceDate)}
                    </p>
                    {place && (
                      <p className="flex items-center gap-2">
                        <MapPin className="h-4 w-4" aria-hidden="true" />
                        {place}
                      </p>
                    )}
                    <p>
                      {t(`admin:races.types.${race.raceType}`)}
                      {race.distanceKm ? ` · ${t('raceDetails:distanceKm', { value: formatNumber(race.distanceKm, { maximumFractionDigits: 1 }) })}` : ''}
                      {' · '}
                      {race.registrationFee ? formatCurrency(race.registrationFee, race.currency) : t('nav:freeEntry')}
                    </p>
                  </div>
                  <Button asChild variant={entered ? 'outline' : 'default'} className="w-full">
                    <Link to={`/race/${race.id}`}>
                      {!entered && isAthlete && race.status === 'REGISTRATION_OPEN' ? t('nav:viewAndEnter') : t('nav:viewRace')}
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
