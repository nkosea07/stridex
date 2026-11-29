import { Link } from 'react-router-dom'
import useSWR from 'swr'
import { Activity, BarChart3, Bell, CalendarDays, Heart, MapPin, Search, Settings } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { getPreferredCapability, useAuth } from '@/contexts/AuthContext'
import { participantsApi } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { nextRace } from '@/lib/registrations'

const ENTRY_STATUSES = new Set(['pending', 'pending_review', 'confirmed', 'waitlisted'])

export function UserDashboardPage() {
  const { user } = useAuth()
  const { t } = useTranslation()
  const isSpectator = getPreferredCapability(user) === 'SPECTATOR'
  const entries = useSWR(!isSpectator && user ? ['my-registrations', user.id] : null, () => participantsApi.myRegistrations())
  const upcoming = nextRace(entries.data ?? [])

  const cards = isSpectator
    ? [
        { title: t('nav:following'), description: t('nav:followedAthletesDescription'), icon: Heart, to: '/app/stats' },
        { title: t('nav:findRaces'), description: t('nav:findRacesToFollowDescription'), icon: Search, to: '/app/races' },
        { title: t('nav:notifications'), description: t('nav:spectatorNotificationsDescription'), icon: Bell, to: '/notifications' },
      ]
    : [
        { title: t('nav:findRaces'), description: t('nav:findRacesDescription'), icon: Search, to: '/app/races' },
        { title: t('nav:myRaces'), description: t('nav:myRegistrationsDescription'), icon: Activity, to: '/app/registrations' },
        { title: t('nav:myPerformance'), description: t('nav:myPerformanceDescription'), icon: BarChart3, to: '/app/stats' },
      ]

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t(isSpectator ? 'nav:spectatorDashboard' : 'nav:myDashboard')}</h1>
        <p className="text-muted-foreground">
          {t(isSpectator ? 'nav:spectatorDashboardDescription' : 'nav:athleteDashboardDescription', { name: user?.firstName })}
        </p>
      </div>

      {!isSpectator && (
        <Card>
          <CardHeader>
            <CardDescription>{t('nav:nextRace')}</CardDescription>
            {entries.isLoading ? (
              <CardTitle className="text-base text-muted-foreground">{t('nav:loadingRaces')}</CardTitle>
            ) : upcoming ? (
              <CardTitle className="text-xl">{upcoming.raceName || t('nav:race')}</CardTitle>
            ) : (
              <CardTitle className="text-base">{t('nav:noUpcomingEntries')}</CardTitle>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            {upcoming && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
                {upcoming.raceDate && (
                  <span className="inline-flex items-center gap-1">
                    <CalendarDays className="h-4 w-4" aria-hidden="true" />
                    {formatDate(upcoming.raceDate)}
                  </span>
                )}
                {upcoming.raceCity && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-4 w-4" aria-hidden="true" />
                    {upcoming.raceCity}
                  </span>
                )}
                {upcoming.bibNumber && <span>{t('nav:bibNumber', { bib: upcoming.bibNumber })}</span>}
                {ENTRY_STATUSES.has(upcoming.status) && (
                  <Badge variant="secondary">{t(`nav:entryStatus.${upcoming.status}`)}</Badge>
                )}
              </div>
            )}
            <div className="flex flex-wrap gap-3">
              {upcoming ? (
                <Button asChild>
                  <Link to="/app/registrations">{t('nav:openMyRaces')}</Link>
                </Button>
              ) : (
                <Button asChild>
                  <Link to="/app/races">
                    <Search className="mr-2 h-4 w-4" />
                    {t('nav:findRaces')}
                  </Link>
                </Button>
              )}
              <Button asChild variant="outline">
                <Link to="/app/settings">
                  <Settings className="mr-2 h-4 w-4" />
                  {t('nav:accountSettings')}
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        {cards.map((card) => (
          <Card key={card.to}>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm">
                <card.icon className="h-4 w-4" aria-hidden="true" />
                {card.title}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-muted-foreground">
              <p>{card.description}</p>
              <Button asChild variant="link" className="h-auto p-0">
                <Link to={card.to}>{t('nav:open')}</Link>
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      {isSpectator && (
        <Card>
          <CardHeader>
            <CardTitle>{t('nav:spectatorNextStepTitle')}</CardTitle>
            <CardDescription>{t('nav:spectatorNextStepDescription')}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Button asChild>
              <Link to="/app/races">{t('nav:findRaces')}</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/app/settings">
                <Settings className="mr-2 h-4 w-4" />
                {t('nav:accountSettings')}
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
