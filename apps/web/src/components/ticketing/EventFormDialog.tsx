import { useEffect, useState, type FormEvent } from 'react'
import useSWR from 'swr'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { racesApi, ticketingAdminApi } from '@/lib/api'
import { browserTimeZone, isValidTimeZone, isoToZonedInput, supportedTimeZones, zonedInputToIso } from '@/lib/zonedTime'
import type { TicketedEvent, TicketedEventVisibility } from '@/types'
import { ticketingErrorMessage } from './ticketingErrors'

const NO_RACE = 'none'
const TIME_ZONE_LIST_ID = 'ticketing-time-zones'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  event?: TicketedEvent | null
  onSaved: (event: TicketedEvent) => void
}

type FormState = {
  name: string
  categoryId: string
  raceId: string
  description: string
  venueName: string
  venueAddress: string
  city: string
  country: string
  timezone: string
  startsAt: string
  endsAt: string
  visibility: TicketedEventVisibility
  currency: string
  salesCloseMinutes: string
  complimentaryPassQuota: string
}

function initialState(event?: TicketedEvent | null): FormState {
  const timezone = event?.timezone ?? browserTimeZone()
  return {
    name: event?.name ?? '',
    categoryId: event?.category.id ?? '',
    raceId: event?.raceId ?? NO_RACE,
    description: event?.description ?? '',
    venueName: event?.venueName ?? '',
    venueAddress: event?.venueAddress ?? '',
    city: event?.city ?? '',
    country: event?.country ?? '',
    timezone,
    startsAt: isoToZonedInput(event?.startsAt, timezone),
    endsAt: isoToZonedInput(event?.endsAt, timezone),
    visibility: event?.visibility ?? 'PUBLIC',
    currency: event?.currency ?? 'USD',
    salesCloseMinutes: String(event?.salesCloseMinutesBeforeStart ?? 0),
    complimentaryPassQuota: event?.complimentaryPassQuota == null ? '' : String(event.complimentaryPassQuota),
  }
}

export function EventFormDialog({ open, onOpenChange, event, onSaved }: Props) {
  const { t } = useTranslation()
  const editing = Boolean(event)
  const [form, setForm] = useState<FormState>(() => initialState(event))
  const [saving, setSaving] = useState(false)
  const categories = useSWR(open ? ['ticketing-public-categories'] : null, () => ticketingAdminApi.publicCategories())
  const races = useSWR(open && !editing ? ['ticketing-linkable-races'] : null, () => racesApi.list())

  useEffect(() => {
    if (open) setForm(initialState(event))
  }, [open, event])

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((current) => ({ ...current, [key]: value }))

  const submit = async (submitEvent: FormEvent) => {
    submitEvent.preventDefault()
    const startsAt = zonedInputToIso(form.startsAt, form.timezone)
    const endsAt = zonedInputToIso(form.endsAt, form.timezone)
    if (!form.name.trim() || !form.categoryId) {
      toast.error(t('admin:ticketing.form.required'))
      return
    }
    if (!isValidTimeZone(form.timezone)) {
      toast.error(t('admin:ticketing.form.invalidTimeZone'))
      return
    }
    if (!startsAt || !endsAt || endsAt <= startsAt) {
      toast.error(t('admin:ticketing.form.invalidWindow'))
      return
    }
    setSaving(true)
    try {
      const input = {
        categoryId: form.categoryId,
        raceId: form.raceId === NO_RACE ? null : form.raceId,
        name: form.name.trim(),
        description: form.description.trim() || null,
        venueName: form.venueName.trim() || null,
        venueAddress: form.venueAddress.trim() || null,
        city: form.city.trim() || null,
        country: form.country.trim() || null,
        timezone: form.timezone,
        startsAt,
        endsAt,
        visibility: form.visibility,
        currency: form.currency.trim().toUpperCase(),
        salesCloseMinutesBeforeStart: Number(form.salesCloseMinutes) || 0,
        complimentaryPassQuota: form.complimentaryPassQuota === '' ? null : Number(form.complimentaryPassQuota),
      }
      const saved = event
        ? await ticketingAdminApi.updateEvent(event.id, input)
        : await ticketingAdminApi.createEvent(input)
      toast.success(t(editing ? 'admin:ticketing.form.updated' : 'admin:ticketing.form.created'))
      onSaved(saved)
      onOpenChange(false)
    } catch (error) {
      toast.error(ticketingErrorMessage(error, t, 'admin:ticketing.form.saveFailed'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t(editing ? 'admin:ticketing.form.editTitle' : 'admin:ticketing.form.createTitle')}</DialogTitle>
          <DialogDescription>{t('admin:ticketing.form.description')}</DialogDescription>
        </DialogHeader>
        <form id="ticketed-event-form" onSubmit={(submitEvent) => void submit(submitEvent)} className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="event-name">{t('admin:ticketing.form.name')}</Label>
            <Input id="event-name" value={form.name} maxLength={200} onChange={(e) => update('name', e.target.value)} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="event-category">{t('admin:ticketing.form.category')}</Label>
            <Select value={form.categoryId} onValueChange={(value) => update('categoryId', value)}>
              <SelectTrigger id="event-category"><SelectValue placeholder={t('admin:ticketing.form.chooseCategory')} /></SelectTrigger>
              <SelectContent>
                {(categories.data ?? []).map((category) => (
                  <SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="event-race">{t('admin:ticketing.form.race')}</Label>
            {editing ? (
              <Input id="event-race" value={event?.raceName ?? t('admin:ticketing.form.noRace')} disabled />
            ) : (
              <Select value={form.raceId} onValueChange={(value) => {
                update('raceId', value)
                const race = races.data?.find((item) => item.id === value)
                if (race?.timezone) update('timezone', race.timezone)
                if (race?.currency) update('currency', race.currency)
              }}>
                <SelectTrigger id="event-race"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_RACE}>{t('admin:ticketing.form.noRace')}</SelectItem>
                  {(races.data ?? []).map((race) => (
                    <SelectItem key={race.id} value={race.id}>{race.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="event-description">{t('admin:ticketing.form.eventDescription')}</Label>
            <Textarea id="event-description" rows={3} value={form.description} onChange={(e) => update('description', e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="event-venue">{t('admin:ticketing.form.venue')}</Label>
            <Input id="event-venue" value={form.venueName} onChange={(e) => update('venueName', e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="event-address">{t('admin:ticketing.form.address')}</Label>
            <Input id="event-address" value={form.venueAddress} onChange={(e) => update('venueAddress', e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="event-city">{t('admin:ticketing.form.city')}</Label>
            <Input id="event-city" value={form.city} onChange={(e) => update('city', e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="event-country">{t('admin:ticketing.form.country')}</Label>
            <Input id="event-country" value={form.country} onChange={(e) => update('country', e.target.value)} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="event-timezone">{t('admin:ticketing.form.timezone')}</Label>
            <Input id="event-timezone" list={TIME_ZONE_LIST_ID} value={form.timezone} onChange={(e) => update('timezone', e.target.value)}
              aria-describedby="event-timezone-hint" />
            <datalist id={TIME_ZONE_LIST_ID}>
              {supportedTimeZones().map((zone) => <option key={zone} value={zone} />)}
            </datalist>
            <p id="event-timezone-hint" className="text-xs text-muted-foreground">{t('admin:ticketing.form.timezoneHint')}</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="event-starts">{t('admin:ticketing.form.startsAt')}</Label>
            <Input id="event-starts" type="datetime-local" value={form.startsAt} onChange={(e) => update('startsAt', e.target.value)} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="event-ends">{t('admin:ticketing.form.endsAt')}</Label>
            <Input id="event-ends" type="datetime-local" value={form.endsAt} onChange={(e) => update('endsAt', e.target.value)} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="event-visibility">{t('admin:ticketing.form.visibility')}</Label>
            <Select value={form.visibility} onValueChange={(value) => update('visibility', value as TicketedEventVisibility)}>
              <SelectTrigger id="event-visibility"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="PUBLIC">{t('admin:ticketing.visibility.PUBLIC')}</SelectItem>
                <SelectItem value="UNLISTED">{t('admin:ticketing.visibility.UNLISTED')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="event-currency">{t('admin:ticketing.form.currency')}</Label>
            <Input id="event-currency" value={form.currency} maxLength={3} pattern="[A-Za-z]{3}"
              onChange={(e) => update('currency', e.target.value.toUpperCase())} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="event-sales-close">{t('admin:ticketing.form.salesClose')}</Label>
            <Input id="event-sales-close" type="number" min={0} max={10080} value={form.salesCloseMinutes}
              onChange={(e) => update('salesCloseMinutes', e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="event-comp-quota">{t('admin:ticketing.form.compQuota')}</Label>
            <Input id="event-comp-quota" type="number" min={0} value={form.complimentaryPassQuota}
              placeholder={t('admin:ticketing.form.noLimit')} onChange={(e) => update('complimentaryPassQuota', e.target.value)} />
          </div>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>{t('common:actions.cancel')}</Button>
          <Button type="submit" form="ticketed-event-form" disabled={saving}>
            {t(editing ? 'common:actions.save' : 'admin:ticketing.form.create')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
