import { useTranslation } from 'react-i18next'
import type { EventZone } from '@/types'

type Props = {
  idPrefix: string
  zones: EventZone[]
  selected: string[]
  onChange: (zoneIds: string[]) => void
  hint?: string
}

export function ZonePicker({ idPrefix, zones, selected, onChange, hint }: Props) {
  const { t } = useTranslation()
  if (zones.length === 0) {
    return <p className="text-sm text-muted-foreground">{t('admin:ticketing.zones.noneYet')}</p>
  }
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{t('admin:ticketing.zones.access')}</legend>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      <div className="flex flex-wrap gap-3">
        {zones.map((zone) => {
          const id = `${idPrefix}-${zone.id}`
          const checked = selected.includes(zone.id)
          return (
            <label key={zone.id} htmlFor={id} className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm">
              <input
                id={id}
                type="checkbox"
                className="h-4 w-4"
                checked={checked}
                onChange={() => onChange(checked ? selected.filter((zoneId) => zoneId !== zone.id) : [...selected, zone.id])}
              />
              {zone.name}
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
