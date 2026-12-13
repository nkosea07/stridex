import { describe, expect, it } from 'vitest'
import { isoToZonedInput, isValidTimeZone, supportedTimeZones, zonedInputToIso } from '@/lib/zonedTime'

describe('event time zone conversion', () => {
  it('reads a wall-clock time in the event zone rather than the browser zone', () => {
    expect(zonedInputToIso('2026-12-13T07:00', 'Africa/Johannesburg')).toBe('2026-12-13T05:00:00.000Z')
    expect(zonedInputToIso('2026-12-13T07:00', 'Africa/Nairobi')).toBe('2026-12-13T04:00:00.000Z')
    expect(zonedInputToIso('2026-12-13T07:00', 'UTC')).toBe('2026-12-13T07:00:00.000Z')
  })

  it('handles daylight saving on both sides of the change', () => {
    expect(zonedInputToIso('2026-07-01T09:30', 'Europe/London')).toBe('2026-07-01T08:30:00.000Z')
    expect(zonedInputToIso('2026-01-15T09:30', 'Europe/London')).toBe('2026-01-15T09:30:00.000Z')
  })

  it('round-trips an instant back into the event zone for editing', () => {
    const iso = zonedInputToIso('2027-03-04T18:45', 'Africa/Harare')
    expect(isoToZonedInput(iso, 'Africa/Harare')).toBe('2027-03-04T18:45')
    expect(isoToZonedInput('2026-12-13T05:00:00Z', 'Africa/Johannesburg')).toBe('2026-12-13T07:00')
  })

  it('rejects malformed input and unknown zones', () => {
    expect(zonedInputToIso('13/12/2026 07:00', 'UTC')).toBeNull()
    expect(zonedInputToIso('2026-12-13T07:00', 'Mars/Olympus')).toBeNull()
    expect(isoToZonedInput(null, 'UTC')).toBe('')
    expect(isValidTimeZone('Africa/Harare')).toBe(true)
    expect(supportedTimeZones()).toContain('UTC')
  })
})
