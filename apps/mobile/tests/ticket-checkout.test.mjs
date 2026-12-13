/* eslint-disable import/no-unresolved -- executed through the web workspace's Vitest install */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: vi.fn(async () => null), setItem: vi.fn(), removeItem: vi.fn() },
}))
vi.mock('expo-secure-store', () => ({ getItemAsync: vi.fn(async () => null), setItemAsync: vi.fn(), deleteItemAsync: vi.fn() }))

const type = (overrides = {}) => ({
  id: 'general', name: 'General', description: null, price: 15, currency: 'USD', remaining: 4, soldOut: false, onSale: true,
  salesStart: null, salesEnd: null, minPerOrder: 1, maxPerOrder: 6, zones: [], ...overrides,
})

const respond = (body, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status }))

describe('in-app ticket checkout helpers', () => {
  it('limits quantities to stock and per-order rules', async () => {
    const { quantityBounds, stepQuantity } = await import('../lib/ticketCheckout.ts')
    expect(quantityBounds(type())).toEqual({ min: 1, max: 4, available: true })
    expect(quantityBounds(type({ soldOut: true, remaining: 0 })).available).toBe(false)
    expect(quantityBounds(type({ onSale: false })).available).toBe(false)
    const bounds = { min: 2, max: 5 }
    expect([stepQuantity(0, 1, bounds), stepQuantity(2, -1, bounds), stepQuantity(5, 1, bounds), stepQuantity(3, -1, bounds)])
      .toEqual([2, 0, 5, 2])
  })

  it('builds order lines and totals from the chosen quantities', async () => {
    const { orderLines, orderTotal } = await import('../lib/ticketCheckout.ts')
    const types = [type(), type({ id: 'vip', price: 40 })]
    const quantities = { general: 2, vip: 0 }
    expect(orderLines(types, quantities)).toEqual([{ ticketTypeId: 'general', quantity: 2 }])
    expect(orderTotal(types, { general: 2, vip: 1 })).toBe(70)
  })

  it('makes checkout keys the backend accepts and only follows safe payment links', async () => {
    const { isSafeCheckoutUrl, newCheckoutKey } = await import('../lib/ticketCheckout.ts')
    const key = newCheckoutKey()
    expect(key).toMatch(/^mobile-[0-9a-f-]{36}$/)
    expect(key.length).toBeLessThanOrEqual(80)
    expect(newCheckoutKey()).not.toBe(key)
    expect(isSafeCheckoutUrl('https://pay.example.com/checkout/1')).toBe(true)
    expect(isSafeCheckoutUrl('http://10.0.2.2:8081/pay')).toBe(true)
    expect(isSafeCheckoutUrl('http://pay.example.com/checkout')).toBe(false)
    expect(isSafeCheckoutUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeCheckoutUrl(null)).toBe(false)
  })

  it('maps checkout failures to translated messages and only returns to event screens after sign-in', async () => {
    const { checkoutErrorKey, safeReturnPath } = await import('../lib/ticketCheckout.ts')
    expect(checkoutErrorKey({ code: 'TICKET_TYPE_SOLD_OUT', status: 409 })).toBe('mobile:checkout.errors.TICKET_TYPE_SOLD_OUT')
    expect(checkoutErrorKey({ isNetworkError: true })).toBe('mobile:checkout.errors.network')
    expect(checkoutErrorKey({ code: 'SOMETHING_NEW' })).toBe('mobile:checkout.failed')
    expect(safeReturnPath('/event/3f2a-1b')).toBe('/event/3f2a-1b')
    expect(safeReturnPath('/admin')).toBeNull()
    expect(safeReturnPath('https://evil.example.com/event/1')).toBeNull()
    expect(safeReturnPath(['/event/1'])).toBeNull()
  })
})

describe('in-app ticket checkout API', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('creates an order with the checkout key and checks it with the provider', async () => {
    const { api } = await import('../lib/api.ts')
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'order-1', status: 'PENDING_PAYMENT' }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'order-1', status: 'PAID' }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await api.createTicketOrder('event-1', 'mobile-key', [{ ticketTypeId: 'general', quantity: 2 }])
    const order = await api.getTicketOrder('order-1', true)

    expect(fetchMock.mock.calls[0][0]).toMatch(/\/ticketing\/events\/event-1\/orders$/)
    expect(fetchMock.mock.calls[0][1].method).toBe('POST')
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ idempotencyKey: 'mobile-key', lines: [{ ticketTypeId: 'general', quantity: 2 }] })
    expect(fetchMock.mock.calls[1][0]).toMatch(/\/ticketing\/orders\/order-1\?refresh=true$/)
    expect(order.status).toBe('PAID')
  })

  it('loads public events with the category filter and paging', async () => {
    const { api } = await import('../lib/api.ts')
    const fetchMock = respond({ content: [], number: 1, last: true })
    vi.stubGlobal('fetch', fetchMock)

    await api.getPublicEvents('MUSIC', 1)

    expect(fetchMock.mock.calls[0][0]).toMatch(/\/public\/events\?category=MUSIC&page=1&size=24$/)
  })
})
