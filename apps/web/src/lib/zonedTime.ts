const INPUT_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/

function partsIn(timeZone: string, instant: number) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instant))
  const value = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value ?? 0)
  return { year: value('year'), month: value('month'), day: value('day'), hour: value('hour'), minute: value('minute'), second: value('second') }
}

function offsetMs(timeZone: string, instant: number) {
  const wall = partsIn(timeZone, instant)
  const wallAsUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second)
  return wallAsUtc - Math.floor(instant / 1000) * 1000
}

export function isValidTimeZone(timeZone: string) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone })
    return true
  } catch {
    return false
  }
}

export function zonedInputToIso(value: string, timeZone: string): string | null {
  const match = INPUT_PATTERN.exec(value)
  if (!match || !isValidTimeZone(timeZone)) return null
  const [year, month, day, hour, minute] = match.slice(1).map(Number)
  const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute)
  const firstOffset = offsetMs(timeZone, wallAsUtc)
  let instant = wallAsUtc - firstOffset
  const secondOffset = offsetMs(timeZone, instant)
  if (secondOffset !== firstOffset) instant = wallAsUtc - secondOffset
  return new Date(instant).toISOString()
}

export function isoToZonedInput(iso: string | null | undefined, timeZone: string): string {
  if (!iso || !isValidTimeZone(timeZone)) return ''
  const instant = new Date(iso).getTime()
  if (Number.isNaN(instant)) return ''
  const wall = partsIn(timeZone, instant)
  const pad = (number: number) => String(number).padStart(2, '0')
  return `${wall.year}-${pad(wall.month)}-${pad(wall.day)}T${pad(wall.hour)}:${pad(wall.minute)}`
}

export function browserTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
}

export function supportedTimeZones(): string[] {
  const intl = Intl as typeof Intl & { supportedValuesOf?: (key: string) => string[] }
  const zones = intl.supportedValuesOf?.('timeZone') ?? []
  return zones.includes('UTC') ? zones : ['UTC', ...zones]
}
