import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertCircle, CalendarDays, MapPin, RefreshCcw, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { participantsApi } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { useAuth } from '@/contexts/AuthContext'
import type { Registration } from '@/types'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'

const ENTRY_STATUSES = new Set(['pending', 'pending_review', 'confirmed', 'waitlisted', 'cancelled', 'rejected',
  'dns', 'dnf', 'finished', 'disqualified'])

type SessionSnapshot = { userId: string | null; generation: number }

export function MyRacesPage() {
  const { t } = useTranslation()
  const { user, getSessionGeneration } = useAuth()
  const userId = user?.id ?? null
  const sessionGeneration = getSessionGeneration()
  const sessionRef = useRef<SessionSnapshot>({ userId, generation: sessionGeneration })
  sessionRef.current = { userId, generation: sessionGeneration }

  const [registrations, setRegistrations] = useState<Registration[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [hasLoadError, setHasLoadError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [withdrawTarget, setWithdrawTarget] = useState<Registration | null>(null)
  const [isWithdrawing, setIsWithdrawing] = useState(false)
  const [checkInQr, setCheckInQr] = useState<{ registration: Registration; image: string | null } | null>(null)

  const sessionGuard = () => {
    const requestSession = sessionRef.current
    return () => sessionRef.current.userId === requestSession.userId
      && getSessionGeneration() === requestSession.generation
  }

  useEffect(() => {
    let mounted = true
    const isCurrentSession = sessionGuard()
    setRegistrations([])
    setHasLoadError(false)
    setIsLoading(true)
    participantsApi.myRegistrations()
      .then((items) => {
        if (mounted && isCurrentSession()) setRegistrations(items)
      })
      .catch(() => {
        if (mounted && isCurrentSession()) setHasLoadError(true)
      })
      .finally(() => {
        if (mounted && isCurrentSession()) setIsLoading(false)
      })
    return () => {
      mounted = false
    }
  }, [reloadKey, sessionGeneration, userId])

  const updateEntry = (id: string, patch: Partial<Registration>) =>
    setRegistrations((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)))

  const handleMediaConsent = async (registration: Registration, consented: boolean) => {
    const isCurrentSession = sessionGuard()
    setSavingId(registration.id)
    try {
      await participantsApi.updateMediaConsent(registration.id, consented)
      if (!isCurrentSession()) return
      updateEntry(registration.id, { mediaPublicationConsent: consented })
      toast.success(t('common:mediaPublicationSaved'))
    } catch {
      if (isCurrentSession()) toast.error(t('common:mediaPublicationFailed'))
    } finally {
      if (isCurrentSession()) setSavingId(null)
    }
  }

  const handleLocationSharing = async (registration: Registration, enabled: boolean) => {
    const isCurrentSession = sessionGuard()
    setSavingId(registration.id)
    try {
      await participantsApi.updateLocationSharing(registration.id, enabled)
      if (!isCurrentSession()) return
      updateEntry(registration.id, { publicLocationSharing: enabled, publicLocationSharingDecided: true })
      toast.success(t('common:locationSharingSaved'))
    } catch {
      if (isCurrentSession()) toast.error(t('common:locationSharingFailed'))
    } finally {
      if (isCurrentSession()) setSavingId(null)
    }
  }

  const showCheckInQr = async (registration: Registration) => {
    setCheckInQr({ registration, image: null })
    try {
      const qr = await participantsApi.checkInQr(registration.id)
      setCheckInQr((current) => current?.registration.id === registration.id
        ? { registration, image: `data:image/png;base64,${qr.imagePngBase64}` } : current)
    } catch {
      setCheckInQr(null)
      toast.error(t('nav:checkInQrFailed'))
    }
  }

  const handleWithdraw = async () => {
    const registration = withdrawTarget
    if (!registration) return
    const isCurrentSession = sessionGuard()
    setIsWithdrawing(true)
    try {
      await participantsApi.withdraw(registration.id)
      if (!isCurrentSession()) return
      updateEntry(registration.id, { status: 'cancelled', canWithdraw: false })
      toast.success(t('nav:withdrawEntryDone'))
      setWithdrawTarget(null)
    } catch {
      if (isCurrentSession()) toast.error(t('nav:withdrawEntryFailed'))
    } finally {
      if (isCurrentSession()) setIsWithdrawing(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t('nav:myRaces')}</h1>
        <p className="text-muted-foreground">{t('nav:raceEntriesDescription')}</p>
      </div>

      {hasLoadError && (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertTitle>{t('nav:personalDataUnavailable')}</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center gap-3">
            <span>{t('nav:personalDataUnavailableDescription')}</span>
            <Button variant="outline" size="sm" onClick={() => setReloadKey((value) => value + 1)}>
              <RefreshCcw className="mr-2 h-4 w-4" />
              {t('nav:retry')}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {isLoading ? (
        <p className="text-sm text-muted-foreground" aria-live="polite">{t('nav:loadingRaces')}</p>
      ) : !hasLoadError && registrations.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('nav:noRegistrations')}</CardTitle>
            <CardDescription>{t('nav:noRegistrationsDescription')}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link to="/app/races">
                <Search className="mr-2 h-4 w-4" />
                {t('nav:findRaces')}
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {registrations.map((registration) => (
            <Card key={registration.id}>
              <CardHeader className="gap-2">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <CardTitle className="text-lg">
                      <Link className="underline-offset-2 hover:underline" to={`/race/${registration.raceId}`}>
                        {registration.raceName || t('nav:race')}
                      </Link>
                    </CardTitle>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                      {registration.raceDate && (
                        <span className="inline-flex items-center gap-1">
                          <CalendarDays className="h-4 w-4" aria-hidden="true" />
                          {formatDate(registration.raceDate)}
                        </span>
                      )}
                      {registration.raceCity && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-4 w-4" aria-hidden="true" />
                          {registration.raceCity}
                        </span>
                      )}
                      {registration.bibNumber && <span>{t('nav:bibNumber', { bib: registration.bibNumber })}</span>}
                    </div>
                  </div>
                  {ENTRY_STATUSES.has(registration.status) && (
                    <Badge variant="secondary">{t(`nav:entryStatus.${registration.status}`)}</Badge>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {registration.checkInQrAvailable && (
                    <Button variant="secondary" size="sm" onClick={() => void showCheckInQr(registration)}>
                      {t('nav:checkInQr')}
                    </Button>
                  )}
                  <Button asChild variant="outline" size="sm">
                    <Link to={`/race/${registration.raceId}`}>{t('nav:viewRace')}</Link>
                  </Button>
                  {registration.canWithdraw && (
                    <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setWithdrawTarget(registration)}>
                      {t('nav:withdrawEntry')}
                    </Button>
                  )}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="flex items-center justify-between gap-4 rounded-lg border border-border p-3 text-sm">
                    <span>{t('common:mediaPublicationManage')}</span>
                    <Switch
                      checked={Boolean(registration.mediaPublicationConsent)}
                      disabled={savingId === registration.id}
                      onCheckedChange={(value) => void handleMediaConsent(registration, value)}
                    />
                  </label>
                  <label className="flex items-center justify-between gap-4 rounded-lg border border-border p-3 text-sm">
                    <span>
                      {t('common:locationSharingManage')}
                      <span className="block text-xs text-muted-foreground">{t('common:locationSharingHint')}</span>
                    </span>
                    <Switch
                      checked={registration.publicLocationSharing === true}
                      disabled={savingId === registration.id}
                      onCheckedChange={(value) => void handleLocationSharing(registration, value)}
                    />
                  </label>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={checkInQr !== null} onOpenChange={(open) => { if (!open) setCheckInQr(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('nav:checkInQrTitle')}</DialogTitle>
            <DialogDescription>{t('nav:checkInQrBody')}</DialogDescription>
          </DialogHeader>
          <div className="flex min-h-64 items-center justify-center" aria-live="polite">
            {checkInQr?.image
              ? <img src={checkInQr.image} alt={t('nav:checkInQrAlt')} className="h-64 w-64 rounded-lg bg-white p-2" />
              : <p className="text-sm text-muted-foreground">{t('nav:checkInQrLoading')}</p>}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={withdrawTarget !== null} onOpenChange={(open) => { if (!open && !isWithdrawing) setWithdrawTarget(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('nav:withdrawEntryTitle')}</DialogTitle>
            <DialogDescription>{t('nav:withdrawEntryBody')}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWithdrawTarget(null)} disabled={isWithdrawing}>
              {t('nav:withdrawEntryCancel')}
            </Button>
            <Button variant="destructive" onClick={() => void handleWithdraw()} disabled={isWithdrawing} aria-busy={isWithdrawing}>
              {t('nav:withdrawEntryConfirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
