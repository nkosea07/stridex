import { useState, type FormEvent } from 'react'
import useSWR from 'swr'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { ticketingAdminApi } from '@/lib/api'
import type { EventGate, TicketedEvent } from '@/types'
import { ZonePicker } from './ZonePicker'
import { ticketingErrorMessage } from './ticketingErrors'

export function ZonesGatesPanel({ event }: { event: TicketedEvent }) {
  const { t } = useTranslation()
  const zones = useSWR(['ticketing-zones', event.id], () => ticketingAdminApi.zones(event.id))
  const gates = useSWR(['ticketing-gates', event.id], () => ticketingAdminApi.gates(event.id))
  const [zoneName, setZoneName] = useState('')
  const [busy, setBusy] = useState(false)
  const [gateDialog, setGateDialog] = useState<{ gate: EventGate | null } | null>(null)
  const [gateName, setGateName] = useState('')
  const [gateActive, setGateActive] = useState(true)
  const [gateZones, setGateZones] = useState<string[]>([])
  const editable = event.canManage && event.status !== 'COMPLETED' && event.status !== 'CANCELLED'

  const run = async (action: () => Promise<unknown>, success: string, failure: string) => {
    setBusy(true)
    try {
      await action()
      toast.success(t(success))
      await Promise.all([zones.mutate(), gates.mutate()])
      return true
    } catch (error) {
      toast.error(ticketingErrorMessage(error, t, failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  const addZone = async (submitEvent: FormEvent) => {
    submitEvent.preventDefault()
    if (!zoneName.trim()) return
    if (await run(() => ticketingAdminApi.addZone(event.id, zoneName.trim()), 'admin:ticketing.zones.added', 'admin:ticketing.zones.saveFailed')) {
      setZoneName('')
    }
  }

  const openGate = (gate: EventGate | null) => {
    setGateName(gate?.name ?? '')
    setGateActive(gate?.active ?? true)
    setGateZones(gate?.zones.map((zone) => zone.id) ?? [])
    setGateDialog({ gate })
  }

  const saveGate = async (submitEvent: FormEvent) => {
    submitEvent.preventDefault()
    if (!gateDialog || !gateName.trim()) return
    const input = { name: gateName.trim(), active: gateActive, zoneIds: gateZones }
    const gate = gateDialog.gate
    if (await run(() => gate ? ticketingAdminApi.updateGate(event.id, gate.id, input) : ticketingAdminApi.addGate(event.id, input),
      'admin:ticketing.gates.saved', 'admin:ticketing.gates.saveFailed')) {
      setGateDialog(null)
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>{t('admin:ticketing.zones.title')}</CardTitle>
          <CardDescription>{t('admin:ticketing.zones.description')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {editable && (
            <form onSubmit={(submitEvent) => void addZone(submitEvent)} className="flex gap-2">
              <Label htmlFor="zone-name" className="sr-only">{t('admin:ticketing.zones.name')}</Label>
              <Input id="zone-name" value={zoneName} maxLength={80} placeholder={t('admin:ticketing.zones.placeholder')}
                onChange={(e) => setZoneName(e.target.value)} />
              <Button type="submit" disabled={busy || !zoneName.trim()}>
                <Plus className="mr-2 h-4 w-4" />
                {t('common:actions.add')}
              </Button>
            </form>
          )}
          {!zones.data?.length ? (
            <p className="text-sm text-muted-foreground">{t('admin:ticketing.zones.empty')}</p>
          ) : (
            <ul className="divide-y rounded-md border">
              {zones.data.map((zone) => (
                <li key={zone.id} className="flex items-center justify-between px-3 py-2 text-sm">
                  <span>{zone.name}</span>
                  {editable && (
                    <Button size="sm" variant="ghost" className="text-destructive dark:text-red-400" disabled={busy}
                      aria-label={t('admin:ticketing.zones.removeNamed', { name: zone.name })}
                      onClick={() => void run(() => ticketingAdminApi.deleteZone(event.id, zone.id), 'admin:ticketing.zones.removed',
                        'admin:ticketing.zones.removeFailed')}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle>{t('admin:ticketing.gates.title')}</CardTitle>
            <CardDescription>{t('admin:ticketing.gates.description')}</CardDescription>
          </div>
          {editable && (
            <Button variant="outline" onClick={() => openGate(null)}>
              <Plus className="mr-2 h-4 w-4" />
              {t('admin:ticketing.gates.add')}
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {!gates.data?.length ? (
            <p className="text-sm text-muted-foreground">{t('admin:ticketing.gates.empty')}</p>
          ) : (
            <ul className="divide-y rounded-md border">
              {gates.data.map((gate) => (
                <li key={gate.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium">{gate.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {gate.zones.length ? gate.zones.map((zone) => zone.name).join(', ') : t('admin:ticketing.gates.allZones')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {!gate.active && <Badge variant="secondary">{t('admin:ticketing.gates.closed')}</Badge>}
                    {editable && (
                      <Button size="sm" variant="ghost" onClick={() => openGate(gate)}
                        aria-label={t('admin:ticketing.gates.editNamed', { name: gate.name })}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Dialog open={gateDialog !== null} onOpenChange={(open) => !open && !busy && setGateDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t(gateDialog?.gate ? 'admin:ticketing.gates.editTitle' : 'admin:ticketing.gates.addTitle')}</DialogTitle>
          </DialogHeader>
          <form id="gate-form" onSubmit={(submitEvent) => void saveGate(submitEvent)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="gate-name">{t('admin:ticketing.gates.name')}</Label>
              <Input id="gate-name" value={gateName} maxLength={80} onChange={(e) => setGateName(e.target.value)} required />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={gateActive} onCheckedChange={setGateActive} />
              {t('admin:ticketing.gates.open')}
            </label>
            <ZonePicker idPrefix="gate-zone" zones={zones.data ?? []} selected={gateZones} onChange={setGateZones}
              hint={t('admin:ticketing.gates.zonesHint')} />
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setGateDialog(null)} disabled={busy}>{t('common:actions.cancel')}</Button>
            <Button type="submit" form="gate-form" disabled={busy || !gateName.trim()}>{t('common:actions.save')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
