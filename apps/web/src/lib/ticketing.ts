import type { GatePassKind } from '@/types'
import { formatDateTime } from '@/lib/format'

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
