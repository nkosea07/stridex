import { useState, type FormEvent } from 'react'
import useSWR from 'swr'
import { Pencil, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { ticketingAdminApi } from '@/lib/api'
import { formatCurrency, formatNumber } from '@/lib/format'
import { isoToZonedInput, zonedInputToIso } from '@/lib/zonedTime'
import type { TicketType, TicketTransferPolicy, TicketedEvent } from '@/types'
import { ZonePicker } from './ZonePicker'
import { ticketingErrorMessage } from './ticketingErrors'

type FormState = {
  name: string
  description: string
  price: string
  capacity: string
  salesStart: string
  salesEnd: string
  minPerOrder: string
  maxPerOrder: string
  maxPerAccount: string
  transferPolicy: TicketTransferPolicy
  hidden: boolean
  active: boolean
  sortOrder: string
  zoneIds: string[]
}

function formFor(type: TicketType | null, timezone: string): FormState {
  return {
    name: type?.name ?? '',
    description: type?.description ?? '',
    price: type ? String(type.price) : '0',
    capacity: type?.capacity == null ? '' : String(type.capacity),
    salesStart: isoToZonedInput(type?.salesStart, timezone),
    salesEnd: isoToZonedInput(type?.salesEnd, timezone),
    minPerOrder: String(type?.minPerOrder ?? 1),
    maxPerOrder: String(type?.maxPerOrder ?? 10),
    maxPerAccount: type?.maxPerAccount == null ? '' : String(type.maxPerAccount),
    transferPolicy: type?.transferPolicy ?? 'FACE_VALUE',
    hidden: type?.hidden ?? false,
    active: type?.active ?? true,
    sortOrder: String(type?.sortOrder ?? 0),
    zoneIds: type?.zones.map((zone) => zone.id) ?? [],
  }
}

export function TicketTypesPanel({ event }: { event: TicketedEvent }) {
  const { t } = useTranslation()
  const types = useSWR(['ticketing-ticket-types', event.id], () => ticketingAdminApi.ticketTypes(event.id))
  const zones = useSWR(['ticketing-zones', event.id], () => ticketingAdminApi.zones(event.id))
  const [editing, setEditing] = useState<TicketType | null>(null)
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<FormState>(() => formFor(null, event.timezone))
  const [saving, setSaving] = useState(false)
  const closed = event.status === 'COMPLETED' || event.status === 'CANCELLED'

  const openDialog = (type: TicketType | null) => {
    setEditing(type)
    setForm(formFor(type, event.timezone))
    setOpen(true)
  }

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((current) => ({ ...current, [key]: value }))

  const submit = async (submitEvent: FormEvent) => {
    submitEvent.preventDefault()
    const price = Number(form.price)
    if (!form.name.trim() || !Number.isFinite(price) || price < 0) {
      toast.error(t('admin:ticketing.types.invalid'))
      return
    }
    setSaving(true)
    try {
      const input = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        price: Math.round(price * 100) / 100,
        capacity: form.capacity === '' ? null : Number(form.capacity),
        salesStart: form.salesStart ? zonedInputToIso(form.salesStart, event.timezone) : null,
        salesEnd: form.salesEnd ? zonedInputToIso(form.salesEnd, event.timezone) : null,
        minPerOrder: Number(form.minPerOrder) || 1,
        maxPerOrder: Number(form.maxPerOrder) || 1,
        maxPerAccount: form.maxPerAccount === '' ? null : Number(form.maxPerAccount),
        transferPolicy: form.transferPolicy,
        hidden: form.hidden,
        active: form.active,
        sortOrder: Number(form.sortOrder) || 0,
        zoneIds: form.zoneIds,
      }
      if (editing) {
        await ticketingAdminApi.updateTicketType(event.id, editing.id, input)
      } else {
        await ticketingAdminApi.createTicketType(event.id, input)
      }
      toast.success(t(editing ? 'admin:ticketing.types.updated' : 'admin:ticketing.types.created'))
      setOpen(false)
      await types.mutate()
    } catch (error) {
      toast.error(ticketingErrorMessage(error, t, 'admin:ticketing.types.saveFailed'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <CardTitle>{t('admin:ticketing.types.title')}</CardTitle>
          <CardDescription>{t('admin:ticketing.types.description')}</CardDescription>
        </div>
        {!closed && (
          <Button onClick={() => openDialog(null)}>
            <Plus className="mr-2 h-4 w-4" />
            {t('admin:ticketing.types.add')}
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {types.error ? (
          <p className="text-sm text-destructive dark:text-red-400" role="alert">{t('admin:ticketing.loadFailed')}</p>
        ) : types.isLoading ? (
          <p className="text-sm text-muted-foreground">{t('admin:ticketing.loading')}</p>
        ) : !types.data?.length ? (
          <p className="text-sm text-muted-foreground">{t('admin:ticketing.types.empty')}</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('admin:ticketing.types.name')}</TableHead>
                  <TableHead>{t('admin:ticketing.types.price')}</TableHead>
                  <TableHead>{t('admin:ticketing.types.sold')}</TableHead>
                  <TableHead>{t('admin:ticketing.zones.title')}</TableHead>
                  <TableHead>{t('admin:ticketing.types.status')}</TableHead>
                  {!closed && <TableHead><span className="sr-only">{t('common:actions.edit')}</span></TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {types.data.map((type) => (
                  <TableRow key={type.id}>
                    <TableCell className="font-medium">{type.name}</TableCell>
                    <TableCell>{type.price > 0 ? formatCurrency(type.price, type.currency) : t('admin:ticketing.types.free')}</TableCell>
                    <TableCell>
                      {type.capacity == null
                        ? t('admin:ticketing.types.soldUnlimited', { sold: formatNumber(type.soldCount) })
                        : t('admin:ticketing.types.soldOf', { sold: formatNumber(type.soldCount), capacity: formatNumber(type.capacity) })}
                      {type.heldCount > 0 && (
                        <span className="block text-xs text-muted-foreground">{t('admin:ticketing.types.held', { count: type.heldCount })}</span>
                      )}
                    </TableCell>
                    <TableCell>{type.zones.length ? type.zones.map((zone) => zone.name).join(', ') : t('admin:ticketing.zones.anyGate')}</TableCell>
                    <TableCell className="space-x-1">
                      <Badge variant={type.active ? 'default' : 'secondary'}>
                        {t(type.active ? 'admin:ticketing.types.active' : 'admin:ticketing.types.inactive')}
                      </Badge>
                      {type.hidden && <Badge variant="outline">{t('admin:ticketing.types.hiddenBadge')}</Badge>}
                    </TableCell>
                    {!closed && (
                      <TableCell className="text-right">
                        <Button size="sm" variant="ghost" onClick={() => openDialog(type)}
                          aria-label={t('admin:ticketing.types.editNamed', { name: type.name })}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>

      <Dialog open={open} onOpenChange={(next) => !saving && setOpen(next)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t(editing ? 'admin:ticketing.types.editTitle' : 'admin:ticketing.types.addTitle')}</DialogTitle>
          </DialogHeader>
          <form id="ticket-type-form" onSubmit={(submitEvent) => void submit(submitEvent)} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="type-name">{t('admin:ticketing.types.name')}</Label>
              <Input id="type-name" value={form.name} maxLength={120} onChange={(e) => update('name', e.target.value)} required />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="type-description">{t('admin:ticketing.types.typeDescription')}</Label>
              <Textarea id="type-description" rows={2} value={form.description} onChange={(e) => update('description', e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="type-price">{t('admin:ticketing.types.priceIn', { currency: event.currency })}</Label>
              <Input id="type-price" type="number" min={0} step="0.01" value={form.price} onChange={(e) => update('price', e.target.value)} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="type-capacity">{t('admin:ticketing.types.capacity')}</Label>
              <Input id="type-capacity" type="number" min={1} value={form.capacity} placeholder={t('admin:ticketing.form.noLimit')}
                onChange={(e) => update('capacity', e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="type-sales-start">{t('admin:ticketing.types.salesStart')}</Label>
              <Input id="type-sales-start" type="datetime-local" value={form.salesStart} onChange={(e) => update('salesStart', e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="type-sales-end">{t('admin:ticketing.types.salesEnd')}</Label>
              <Input id="type-sales-end" type="datetime-local" value={form.salesEnd} onChange={(e) => update('salesEnd', e.target.value)} />
            </div>
            <p className="text-xs text-muted-foreground sm:col-span-2">{t('admin:ticketing.types.timesIn', { timezone: event.timezone })}</p>
            <div className="space-y-2">
              <Label htmlFor="type-min">{t('admin:ticketing.types.minPerOrder')}</Label>
              <Input id="type-min" type="number" min={1} max={50} value={form.minPerOrder} onChange={(e) => update('minPerOrder', e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="type-max">{t('admin:ticketing.types.maxPerOrder')}</Label>
              <Input id="type-max" type="number" min={1} max={50} value={form.maxPerOrder} onChange={(e) => update('maxPerOrder', e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="type-account">{t('admin:ticketing.types.maxPerAccount')}</Label>
              <Input id="type-account" type="number" min={1} value={form.maxPerAccount} placeholder={t('admin:ticketing.form.noLimit')}
                onChange={(e) => update('maxPerAccount', e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="type-transfer">{t('admin:ticketing.types.transfer')}</Label>
              <Select value={form.transferPolicy} onValueChange={(value) => update('transferPolicy', value as TicketTransferPolicy)}>
                <SelectTrigger id="type-transfer"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="FACE_VALUE">{t('admin:ticketing.types.transferFaceValue')}</SelectItem>
                  <SelectItem value="NONE">{t('admin:ticketing.types.transferNone')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="type-order">{t('admin:ticketing.types.sortOrder')}</Label>
              <Input id="type-order" type="number" value={form.sortOrder} onChange={(e) => update('sortOrder', e.target.value)} />
            </div>
            <div className="flex flex-col gap-3 sm:col-span-2 sm:flex-row sm:gap-6">
              <label className="flex items-center gap-2 text-sm">
                <Switch checked={form.active} onCheckedChange={(value) => update('active', value)} />
                {t('admin:ticketing.types.activeLabel')}
              </label>
              <label className="flex items-center gap-2 text-sm">
                <Switch checked={form.hidden} onCheckedChange={(value) => update('hidden', value)} />
                {t('admin:ticketing.types.hiddenLabel')}
              </label>
            </div>
            <div className="sm:col-span-2">
              <ZonePicker idPrefix="type-zone" zones={zones.data ?? []} selected={form.zoneIds} onChange={(zoneIds) => update('zoneIds', zoneIds)}
                hint={t('admin:ticketing.types.zonesHint')} />
            </div>
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>{t('common:actions.cancel')}</Button>
            <Button type="submit" form="ticket-type-form" disabled={saving}>{t('common:actions.save')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
