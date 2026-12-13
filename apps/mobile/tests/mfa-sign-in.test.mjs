/* eslint-disable import/no-unresolved -- executed through the web workspace's Vitest install */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: vi.fn(async () => null), setItem: vi.fn(), removeItem: vi.fn() },
}))
const secureStore = vi.hoisted(() => ({ getItemAsync: vi.fn(async () => null), setItemAsync: vi.fn(), deleteItemAsync: vi.fn() }))
vi.mock('expo-secure-store', () => secureStore)

const respond = (...bodies) => {
  const fetchMock = vi.fn()
  for (const [body, status = 200] of bodies) {
    fetchMock.mockImplementationOnce(async () => new Response(JSON.stringify(body), { status }))
  }
  return fetchMock
}

const admin = { id: 'admin-1', email: 'admin@example.com', firstName: 'Ada', lastName: 'Admin', role: 'RACE_ADMIN' }

describe('mobile two-factor sign-in', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('turns an admin password sign-in into a challenge without saving a session', async () => {
    const { api, isMfaChallenge } = await import('../lib/api.ts')
    vi.stubGlobal('fetch', respond([{ mfaRequired: true, mfaEnrollmentRequired: true, mfaChallengeToken: 'challenge-1' }]))

    const result = await api.login('admin@example.com', 'secret')

    expect(isMfaChallenge(result)).toBe(true)
    expect(result).toEqual({ challengeToken: 'challenge-1', enrollmentRequired: true })
    expect(secureStore.setItemAsync).not.toHaveBeenCalled()
  })

  it('rejects a challenge with no token and still signs in ordinary accounts', async () => {
    const { api, isMfaChallenge, parseMfaChallenge } = await import('../lib/api.ts')
    expect(() => parseMfaChallenge({ mfaRequired: true })).toThrow('Two-factor challenge was malformed.')
    expect(parseMfaChallenge({ token: 'a' })).toBeNull()

    vi.stubGlobal('fetch', respond([{ token: 'access', refreshToken: 'refresh', user: { ...admin, role: 'ATHLETE' } }]))
    const result = await api.login('runner@example.com', 'secret')
    expect(isMfaChallenge(result)).toBe(false)
    expect(secureStore.setItemAsync).toHaveBeenCalledWith('auth_token', 'access')
  })

  it('starts setup and confirms the first code through the contract endpoints', async () => {
    const { api } = await import('../lib/api.ts')
    const fetchMock = respond(
      [{ secret: 'JBSWY3DPEHPK3PXP', provisioningUri: 'otpauth://totp/Race%20Tracker:admin?secret=JBSWY3DPEHPK3PXP', qrCodeDataUri: 'data:image/png;base64,AAAA' }],
      [{ token: 'access', refreshToken: 'refresh', recoveryCodes: ['AAAA-1111', 'BBBB-2222'], user: admin }],
    )
    vi.stubGlobal('fetch', fetchMock)
    const challenge = { challengeToken: 'challenge-1', enrollmentRequired: true }

    const enrollment = await api.beginMfaEnrollment('challenge-1')
    const response = await api.verifyMfa(challenge, '123456')

    expect(enrollment.provisioningUri).toMatch(/^otpauth:\/\/totp\//)
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/auth\/mfa\/totp\/enroll$/)
    expect(fetchMock.mock.calls[1][0]).toMatch(/\/auth\/mfa\/totp\/confirm$/)
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ challengeToken: 'challenge-1', code: '123456' })
    expect(response.recoveryCodes).toEqual(['AAAA-1111', 'BBBB-2222'])
    expect(secureStore.setItemAsync).not.toHaveBeenCalled()
  })

  it('verifies a returning admin and refuses a response without a session', async () => {
    const { api } = await import('../lib/api.ts')
    const fetchMock = respond([{ token: 'access', refreshToken: 'refresh', user: admin }], [{ user: admin }])
    vi.stubGlobal('fetch', fetchMock)
    const challenge = { challengeToken: 'challenge-2', enrollmentRequired: false }

    await api.verifyMfa(challenge, '654321')
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/auth\/mfa\/verify-login$/)
    await expect(api.verifyMfa(challenge, '654321')).rejects.toThrow('Two-factor verification did not return a valid session')
  })

  it('ignores a setup image that is not a PNG data URI', async () => {
    const { api } = await import('../lib/api.ts')
    vi.stubGlobal('fetch', respond([{ secret: 'KEY', provisioningUri: 'otpauth://totp/x', qrCodeDataUri: 'https://evil.example/qr.png' }]))
    expect((await api.beginMfaEnrollment('challenge-1')).qrCodeDataUri).toBeNull()
  })

  it('maps failures to clear messages and tidies typed codes', async () => {
    const { mfaErrorKey, normaliseMfaCode } = await import('../lib/mfa.ts')
    expect(mfaErrorKey({ status: 401 })).toBe('mobile:mfa.errors.invalidCode')
    expect(mfaErrorKey({ status: 429 })).toBe('mobile:mfa.errors.tooManyAttempts')
    expect(mfaErrorKey({ isNetworkError: true })).toBe('mobile:mfa.errors.network')
    expect(mfaErrorKey(new Error('boom'))).toBe('mobile:mfa.errors.generic')
    expect(normaliseMfaCode(' 123 456 ')).toBe('123456')
    expect(normaliseMfaCode('ABCD-1234\n')).toBe('ABCD-1234')
  })
})
