/* eslint-disable import/no-unresolved -- executed through the web workspace's Vitest install */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const store = new Map()
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async (key) => store.get(key) ?? null),
    setItem: vi.fn(async (key, value) => { store.set(key, value) }),
    getAllKeys: vi.fn(async () => [...store.keys()]),
    multiRemove: vi.fn(async (keys) => { keys.forEach((key) => store.delete(key)) }),
  },
}))

const NOW = Date.parse('2027-01-20T10:00:00Z')

function ticket(overrides = {}) {
  return {
    id: 'ticket-1', eventId: 'event-1', eventName: 'Harare Jazz Night', eventStartsAt: '2027-01-20T16:00:00Z', eventEndsAt: '2027-01-20T22:00:00Z',
    venueName: 'Harare Gardens', city: 'Harare', timezone: 'Africa/Harare', ticketTypeName: 'General', zones: [], holderName: 'Ada Fan',
    status: 'VALID', pricePaid: 15, currency: 'USD', checkedInAt: null, code: 'RT1.one.sig', ...overrides,
  }
}

describe('ticket wallet', () => {
  beforeEach(() => store.clear())

  it('saves codes for upcoming tickets, reuses saved images and skips void and past tickets', async () => {
    const { readWallet, syncWallet, ticketImage } = await import('../lib/ticketWallet.ts')
    const tickets = [
      ticket(),
      ticket({ id: 'ticket-void', status: 'VOID', code: 'RT1.void.sig' }),
      ticket({ id: 'ticket-old', eventEndsAt: '2026-01-01T00:00:00Z', code: 'RT1.old.sig' }),
    ]
    const fetchCode = vi.fn(async (id) => ({ ticketId: id, code: 'RT1.one.sig', imagePngBase64: 'PNG-1' }))

    const first = await syncWallet('user-1', { fetchTickets: async () => tickets, fetchCode }, NOW)
    expect(fetchCode).toHaveBeenCalledTimes(1)
    expect(ticketImage(first, tickets[0])).toBe('PNG-1')
    expect(ticketImage(first, tickets[1])).toBeNull()

    await syncWallet('user-1', { fetchTickets: async () => tickets, fetchCode }, NOW)
    expect(fetchCode).toHaveBeenCalledTimes(1)
    expect((await readWallet('user-1'))?.tickets).toHaveLength(3)
  })

  it('replaces the saved image when a ticket is reissued with a new code', async () => {
    const { syncWallet, ticketImage } = await import('../lib/ticketWallet.ts')
    const fetchCode = vi.fn(async (id) => ({ ticketId: id, code: 'RT1.one.sig', imagePngBase64: 'PNG-1' }))
    await syncWallet('user-1', { fetchTickets: async () => [ticket()], fetchCode }, NOW)

    const reissued = ticket({ code: 'RT1.two.sig' })
    fetchCode.mockResolvedValueOnce({ ticketId: 'ticket-1', code: 'RT1.two.sig', imagePngBase64: 'PNG-2' })
    const wallet = await syncWallet('user-1', { fetchTickets: async () => [reissued], fetchCode }, NOW)

    expect(ticketImage(wallet, reissued)).toBe('PNG-2')
    expect(Object.keys(wallet.images)).toEqual(['RT1.two.sig'])
  })

  it('keeps the saved wallet when the phone is offline and clears every wallet on sign-out', async () => {
    const { clearTicketWallets, readWallet, syncWallet } = await import('../lib/ticketWallet.ts')
    const fetchCode = async (id) => ({ ticketId: id, code: 'RT1.one.sig', imagePngBase64: 'PNG-1' })
    await syncWallet('user-1', { fetchTickets: async () => [ticket()], fetchCode }, NOW)

    await expect(syncWallet('user-1', { fetchTickets: async () => { throw new TypeError('Network request failed') }, fetchCode }, NOW))
      .rejects.toThrow('Network request failed')
    expect((await readWallet('user-1'))?.images['RT1.one.sig']).toBe('PNG-1')

    store.set('unrelated', 'keep')
    await clearTicketWallets()
    expect(await readWallet('user-1')).toBeNull()
    expect(store.get('unrelated')).toBe('keep')
  })

  it('ignores corrupt saved data and splits tickets into upcoming and past', async () => {
    const { readWallet, splitTickets, walletKey } = await import('../lib/ticketWallet.ts')
    store.set(walletKey('user-1'), '{not json')
    expect(await readWallet('user-1')).toBeNull()

    const later = ticket({ id: 'later', eventStartsAt: '2027-02-01T10:00:00Z', eventEndsAt: '2027-02-01T12:00:00Z' })
    const old = ticket({ id: 'old', eventStartsAt: '2026-01-01T10:00:00Z', eventEndsAt: '2026-01-01T12:00:00Z' })
    const { upcoming, past } = splitTickets([later, old, ticket()], NOW)
    expect(upcoming.map((item) => item.id)).toEqual(['ticket-1', 'later'])
    expect(past.map((item) => item.id)).toEqual(['old'])
  })
})

describe('gate scanning helpers', () => {
  it('offers only events that are selling or running, soonest first', async () => {
    const { scannableEvents } = await import('../lib/gateScan.ts')
    const event = (id, status, startsAt, endsAt) => ({ id, name: id, status, startsAt, endsAt, timezone: 'Africa/Harare' })
    const rows = [
      event('later', 'ON_SALE', '2027-02-01T10:00:00Z', '2027-02-01T12:00:00Z'),
      event('tonight', 'SALES_CLOSED', '2027-01-20T16:00:00Z', '2027-01-20T22:00:00Z'),
      event('draft', 'DRAFT', '2027-01-20T16:00:00Z', '2027-01-20T22:00:00Z'),
      event('cancelled', 'CANCELLED', '2027-01-20T16:00:00Z', '2027-01-20T22:00:00Z'),
      event('finished', 'ON_SALE', '2027-01-10T16:00:00Z', '2027-01-10T22:00:00Z'),
    ]
    expect(scannableEvents(rows, NOW).map((item) => item.id)).toEqual(['tonight', 'later'])
  })

  it('colours results and ignores a code while it stays in front of the camera', async () => {
    const { createRepeatFilter, normaliseManualCode, scanTone } = await import('../lib/gateScan.ts')
    expect([scanTone('ADMITTED'), scanTone('ALREADY_ADMITTED'), scanTone('REVOKED')]).toEqual(['admitted', 'repeat', 'refused'])

    const accept = createRepeatFilter(3000)
    expect(accept('A', 0)).toBe(true)
    expect(accept('A', 2000)).toBe(false)
    expect(accept('A', 4500)).toBe(false)
    expect(accept('B', 4600)).toBe(true)
    expect(accept('A', 4700)).toBe(true)
    expect(accept('A', 9000)).toBe(true)
    expect(normaliseManualCode(' RT1.ab\n cd ')).toBe('RT1.abcd')
  })
})
