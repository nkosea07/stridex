import { describe, expect, it } from 'vitest'
import { getRaceNavigationForRole } from '@/config/adminNavigation'

describe('race navigation capabilities', () => {
  it('shows administrator-only setup and diagnostic capabilities to administrators', () => {
    const paths = getRaceNavigationForRole('SUPER_ADMIN').map((item) => item.to)

    expect(paths).toContain('registration')
    expect(paths).toContain('rfid')
    expect(paths).toContain('insights')
    expect(paths).toContain('staff')
    expect(getRaceNavigationForRole('RACE_ADMIN').map((item) => item.to)).toContain('staff')
  })

  it('keeps staff management away from officials and volunteers', () => {
    expect(getRaceNavigationForRole('OFFICIAL').map((item) => item.to)).not.toContain('staff')
    expect(getRaceNavigationForRole('VOLUNTEER').map((item) => item.to)).not.toContain('staff')
  })

  it('keeps volunteer navigation operational without privileged setup controls', () => {
    const paths = getRaceNavigationForRole('VOLUNTEER').map((item) => item.to)

    expect(paths).toContain('participants')
    expect(paths).toContain('checkpoints')
    expect(paths).not.toContain('registration')
    expect(paths).not.toContain('rfid')
    expect(paths).not.toContain('insights')
  })

  it('does not expose race operations to non-operations roles', () => {
    expect(getRaceNavigationForRole('ATHLETE')).toHaveLength(0)
    expect(getRaceNavigationForRole('SPECTATOR')).toHaveLength(0)
  })
})
