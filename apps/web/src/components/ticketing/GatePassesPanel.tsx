import { useState, type FormEvent } from 'react'
import useSWR from 'swr'
import { Ban, Copy, Plus, QrCode, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { ticketingAdminApi } from '@/lib/api'
import { zonedInputToIso } from '@/lib/zonedTime'
import type { GatePass, GatePassCode, GatePassInput, GatePassKind, TicketedEvent } from '@/types'
import { ZonePicker } from './ZonePicker'
import { ticketingErrorMessage } from './ticketingErrors'
import { PASS_KINDS, formatEventTime, parseBulkPasses } from '@/lib/ticketing'

const MAX_BULK = 500

type PassForm = {
  kind: GatePassKind
  holderName: string
  organisation: string
  holderEmail: string
  vehicleRegistration: string
  validFrom: string
  validUntil: string
  zoneIds: string[]
  bulkLines: string
}

const emptyForm: PassForm = {
  kind: 'STAFF', holderName: '', organisation: '', holderEmail: '', vehicleRegistration: '',
  validFrom: '', validUntil: '', zoneIds: [], bulkLines: '',
}

export function GatePassesPanel({ event }: { event: TicketedEvent }) {
  const { t } = useTranslation()
  const passes = useSWR(['ticketing-passes', event.id], () => ticketingAdminApi.passes(event.id))
  const zones = useSWR(['ticketing-zones', event.id], () => ticketingAdminApi.zones(event.id))
  const [mode, setMode] = useState<'single' | 'bulk' | null>(null)
  const [form, setForm] = useState<PassForm>(emptyForm)
  const [busy, setBusy] = useState(false)
  const [revoking, setRevoking] = useState<GatePass | null>(null)
  const [reason, setReason] = useState('')
  const [shown, setShown] = useState<{ pass: GatePass; code: GatePassCode | null } | null>(null)
  const closed = event.status === 'COMPLETED' || event.status === 'CANCELLED'

  const update = <K extends keyof PassForm>(key: K, value: PassForm[K]) => setForm((current) => ({ ...current, [key]: value }))
  const validity = () => ({
    validFrom: form.validFrom ? zonedInputToIso(form.validFrom, event.timezone) : null,
    validUntil: form.validUntil ? zonedInputToIso(form.validUntil, event.timezone) : null,
  })
  const bulkEntries = parseBulkPasses(form.bulkLines)

  const openDialog = (next: 'single' | 'bulk') => {
    setForm(emptyForm)
    setMode(next)
  }

  const issue = async (submitEvent: FormEvent) => {
    submitEvent.preventDefault()
    const base = { kind: form.kind, zoneIds: form.zoneIds, ...validity() }
    let requests: GatePassInput[]
    if (mode === 'bulk') {
      if (bulkEntries.length === 0 || bulkEntries.length > MAX_BULK || bulkEntries.some((entry) => !entry.holderName)) {
        toast.error(t('admin:ticketing.passes.bulkInvalid', { max: MAX_BULK }))
        return
      }
      requests = bulkEntries.map((entry) => ({ ...base, holderName: entry.holderName,
        organisation: entry.organisation || null, holderEmail: entry.holderEmail || null }))
    } else {
      if (!form.holderName.trim()) return
      requests = [{ ...base, holderName: form.holderName.trim(), organisation: form.organisation.trim() || null,
        holderEmail: form.holderEmail.trim() || null, vehicleRegistration: form.vehicleRegistration.trim() || null }]
    }
    setBusy(true)
    try {
      if (requests.length === 1) {
        await ticketingAdminApi.issuePass(event.id, requests[0])
      } else {
        await ticketingAdminApi.issuePasses(event.id, requests)
      }
      toast.success(t('admin:ticketing.passes.issued', { count: requests.length }))
      setMode(null)
      await passes.mutate()
    } catch (error) {
      toast.error(ticketingErrorMessage(error, t, 'admin:ticketing.passes.issueFailed'))
    } finally {
      setBusy(false)
    }
  }

  const revoke = async () => {
    if (!revoking || reason.trim().length < 3) return
    setBusy(true)
    try {
      await ticketingAdminApi.revokePass(event.id, revoking.id, reason.trim())
      toast.success(t('admin:ticketing.passes.revoked', { name: revoking.holderName }))
      setRevoking(null)
      setReason('')
      await passes.mutate()
    } catch (error) {
      toast.error(ticketingErrorMessage(error, t, 'admin:ticketing.passes.revokeFailed'))
    } finally {
      setBusy(false)
    }
  }

  const showCode = async (pass: GatePass) => {
    setShown({ pass, code: null })
    try {
      const code = await ticketingAdminApi.passCode(event.id, pass.id)
      setShown((current) => current?.pass.id === pass.id ? { pass, code } : current)
    } catch (error) {
      setShown(null)
      toast.error(ticketingErrorMessage(error, t, 'admin:ticketing.passes.codeFailed'))
    }
  }

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code)
      toast.success(t('admin:ticketing.passes.copied'))
    } catch {
      toast.error(t('admin:ticketing.passes.copyFailed'))
    }
  }

  const when = (iso: string) => formatEventTime(iso, event.timezone)

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <CardTitle>{t('admin:ticketing.passes.title')}</CardTitle>
          <CardDescription>
            {event.complimentaryPassQuota == null
              ? t('admin:ticketing.passes.description')
              : t('admin:ticketing.passes.descriptionQuota', { quota: event.complimentaryPassQuota })}
          </CardDescription>
        </div>
        {!closed && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => openDialog('bulk')}>
              <Users className="mr-2 h-4 w-4" />
              {t('admin:ticketing.passes.bulk')}
            </Button>
            <Button onClick={() => openDialog('single')}>
              <Plus className="mr-2 h-4 w-4" />
              {t('admin:ticketing.passes.issue')}
            </Button>
          </div>
        )}
      </CardHeader>
      <CardContent>
        {passes.error ? (
          <p className="text-sm text-destructive dark:text-red-400" role="alert">{t('admin:ticketing.loadFailed')}</p>
        ) : passes.isLoading ? (
          <p className="text-sm text-muted-foreground">{t('admin:ticketing.loading')}</p>
        ) : !passes.data?.length ? (
          <p className="text-sm text-muted-foreground">{t('admin:ticketing.passes.empty')}</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('admin:ticketing.passes.holder')}</TableHead>
                  <TableHead>{t('admin:ticketing.passes.kind')}</TableHead>
                  <TableHead>{t('admin:ticketing.zones.title')}</TableHead>
                  <TableHead>{t('admin:ticketing.passes.valid')}</TableHead>
                  <TableHead>{t('admin:ticketing.types.status')}</TableHead>
                  <TableHead><span className="sr-only">{t('admin:ticketing.passes.actions')}</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {passes.data.map((pass) => (
                  <TableRow key={pass.id}>
                    <TableCell>
                      <p className="font-medium">{pass.holderName}</p>
                      {pass.organisation && <p className="text-xs text-muted-foreground">{pass.organisation}</p>}
                    </TableCell>
                    <TableCell>{t(`admin:ticketing.passKinds.${pass.kind}`)}</TableCell>
                    <TableCell>{pass.zones.length ? pass.zones.map((zone) => zone.name).join(', ') : t('admin:ticketing.zones.anyGate')}</TableCell>
                    <TableCell className="whitespace-nowrap text-xs">{when(pass.validFrom)} – {when(pass.validUntil)}</TableCell>
                    <TableCell>
                      <Badge variant={pass.status === 'ACTIVE' ? 'default' : 'secondary'}>{t(`admin:ticketing.passStatus.${pass.status}`)}</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      {pass.status === 'ACTIVE' && (
                        <div className="flex justify-end gap-1">
                          <Button size="sm" variant="ghost" onClick={() => void showCode(pass)}
                            aria-label={t('admin:ticketing.passes.showCodeNamed', { name: pass.holderName })}>
                            <QrCode className="h-4 w-4" />
                          </Button>
                          <Button size="sm" variant="ghost" className="text-destructive dark:text-red-400" onClick={() => setRevoking(pass)}
                            aria-label={t('admin:ticketing.passes.revokeNamed', { name: pass.holderName })}>
                            <Ban className="h-4 w-4" />
                          </Button>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>

      <Dialog open={mode !== null} onOpenChange={(open) => !open && !busy && setMode(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{t(mode === 'bulk' ? 'admin:ticketing.passes.bulkTitle' : 'admin:ticketing.passes.issueTitle')}</DialogTitle>
            {mode === 'bulk' && <DialogDescription>{t('admin:ticketing.passes.bulkHint', { max: MAX_BULK })}</DialogDescription>}
          </DialogHeader>
          <form id="pass-form" onSubmit={(submitEvent) => void issue(submitEvent)} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="pass-kind">{t('admin:ticketing.passes.kind')}</Label>
              <Select value={form.kind} onValueChange={(value) => update('kind', value as GatePassKind)}>
                <SelectTrigger id="pass-kind"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {PASS_KINDS.map((kind) => <SelectItem key={kind} value={kind}>{t(`admin:ticketing.passKinds.${kind}`)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {mode === 'bulk' ? (
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="pass-bulk">{t('admin:ticketing.passes.bulkLines')}</Label>
                <Textarea id="pass-bulk" rows={8} value={form.bulkLines} placeholder={t('admin:ticketing.passes.bulkPlaceholder')}
                  onChange={(e) => update('bulkLines', e.target.value)} />
                <p className="text-xs text-muted-foreground" aria-live="polite">
                  {t('admin:ticketing.passes.bulkCount', { count: bulkEntries.length })}
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="pass-holder">{t('admin:ticketing.passes.holder')}</Label>
                  <Input id="pass-holder" value={form.holderName} maxLength={200} onChange={(e) => update('holderName', e.target.value)} required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="pass-org">{t('admin:ticketing.passes.organisation')}</Label>
                  <Input id="pass-org" value={form.organisation} onChange={(e) => update('organisation', e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="pass-email">{t('admin:ticketing.passes.email')}</Label>
                  <Input id="pass-email" type="email" value={form.holderEmail} onChange={(e) => update('holderEmail', e.target.value)} />
                </div>
                {form.kind === 'VEHICLE' && (
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="pass-vehicle">{t('admin:ticketing.passes.vehicle')}</Label>
                    <Input id="pass-vehicle" value={form.vehicleRegistration} maxLength={30}
                      onChange={(e) => update('vehicleRegistration', e.target.value.toUpperCase())} />
                  </div>
                )}
              </>
            )}
            <div className="space-y-2">
              <Label htmlFor="pass-from">{t('admin:ticketing.passes.validFrom')}</Label>
              <Input id="pass-from" type="datetime-local" value={form.validFrom} onChange={(e) => update('validFrom', e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pass-until">{t('admin:ticketing.passes.validUntil')}</Label>
              <Input id="pass-until" type="datetime-local" value={form.validUntil} onChange={(e) => update('validUntil', e.target.value)} />
            </div>
            <p className="text-xs text-muted-foreground sm:col-span-2">{t('admin:ticketing.passes.validHint', { timezone: event.timezone })}</p>
            <div className="sm:col-span-2">
              <ZonePicker idPrefix="pass-zone" zones={zones.data ?? []} selected={form.zoneIds}
                onChange={(zoneIds) => update('zoneIds', zoneIds)} hint={t('admin:ticketing.passes.zonesHint')} />
            </div>
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMode(null)} disabled={busy}>{t('common:actions.cancel')}</Button>
            <Button type="submit" form="pass-form" disabled={busy}>
              {mode === 'bulk' ? t('admin:ticketing.passes.issueCount', { count: bulkEntries.length }) : t('admin:ticketing.passes.issue')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={revoking !== null} onOpenChange={(open) => !open && !busy && setRevoking(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('admin:ticketing.passes.revokeTitle')}</DialogTitle>
            <DialogDescription>{revoking && t('admin:ticketing.passes.revokeWarning', { name: revoking.holderName })}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="revoke-reason">{t('admin:ticketing.passes.reason')}</Label>
            <Input id="revoke-reason" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRevoking(null)} disabled={busy}>{t('common:actions.cancel')}</Button>
            <Button variant="destructive" onClick={() => void revoke()} disabled={busy || reason.trim().length < 3}>
              {t('admin:ticketing.passes.revoke')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={shown !== null} onOpenChange={(open) => !open && setShown(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{shown?.pass.holderName}</DialogTitle>
            <DialogDescription>{t('admin:ticketing.passes.codeHint')}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col items-center gap-3" aria-live="polite">
            {shown?.code ? (
              <>
                <img src={`data:image/png;base64,${shown.code.imagePngBase64}`} alt={t('admin:ticketing.passes.codeAlt', { name: shown.pass.holderName })}
                  className="h-64 w-64 rounded-lg bg-white p-2" />
                <code className="max-w-full break-all rounded bg-muted px-2 py-1 text-xs">{shown.code.code}</code>
                <Button variant="outline" size="sm" onClick={() => shown.code && void copyCode(shown.code.code)}>
                  <Copy className="mr-2 h-4 w-4" />
                  {t('admin:ticketing.passes.copy')}
                </Button>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{t('admin:ticketing.loading')}</p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
