import type { GatePassKind, PublicTicketType } from '@/types'
import { formatDate, formatDateTime } from '@/lib/format'

export const PASS_KINDS: GatePassKind[] = ['STAFF', 'VENDOR', 'MEDIA', 'CONTRACTOR', 'VEHICLE', 'GUEST']

export function parseBulkPasses(text: string) {
  return text.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
    const [holderName = '', organisation = '', holderEmail = ''] = line.split(',').map((part) => part.trim())
    return { holderName, organisation, holderEmail }
  })
}

export function categoryCodeFrom(name: string) {
  if (!name.trim()) return ''
  const code = name.trim().toUpperCase().normalize('NFKD').replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40)
  if (!code) return `CATEGORY_${Date.now().toString(36).toUpperCase()}`
  return /^\d/.test(code) ? `C_${code}`.slice(0, 40) : code
}

const EVENT_TIME: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' }
const SCAN_TIME: Intl.DateTimeFormatOptions = { dateStyle: 'short', timeStyle: 'medium' }

export function formatEventTime(iso: string, timeZone: string) {
  return formatDateTime(iso, { ...EVENT_TIME, timeZone })
}

export function formatScanTime(iso: string, timeZone: string) {
  return formatDateTime(iso, { ...SCAN_TIME, timeZone })
}

const EVENT_DAY: Intl.DateTimeFormatOptions = { day: 'numeric' }
const EVENT_MONTH: Intl.DateTimeFormatOptions = { month: 'short' }

export function formatEventDay(iso: string, timeZone: string) {
  return { day: formatDate(iso, { ...EVENT_DAY, timeZone }), month: formatDate(iso, { ...EVENT_MONTH, timeZone }) }
}

export function quantityBounds(type: PublicTicketType) {
  const max = type.remaining == null ? type.maxPerOrder : Math.min(type.maxPerOrder, type.remaining)
  const min = Math.max(1, type.minPerOrder)
  return { min, max, available: type.onSale && !type.soldOut && max >= min }
}

export function stepQuantity(current: number, delta: 1 | -1, bounds: { min: number; max: number }) {
  if (delta > 0) return current === 0 ? bounds.min : Math.min(current + 1, bounds.max)
  return current <= bounds.min ? 0 : current - 1
}

export function orderTotal(types: PublicTicketType[], quantities: Record<string, number>) {
  return types.reduce((sum, type) => sum + type.price * (quantities[type.id] ?? 0), 0)
}

export function newIdempotencyKey() {
  return `web-${crypto.randomUUID()}`
}

export function isSafeCheckoutUrl(value: string | null | undefined) {
  if (!value) return false
  try {
    const url = new URL(value)
    if (url.protocol === 'https:') return true
    return url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1')
  } catch {
    return false
  }
}
