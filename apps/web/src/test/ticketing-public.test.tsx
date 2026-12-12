import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { SWRConfig } from 'swr'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MyTicket, PublicEvent, TicketOrder } from '@/types'

const api = vi.hoisted(() => ({
  categories: vi.fn(), events: vi.fn(), event: vi.fn(), createOrder: vi.fn(), order: vi.fn(), myTickets: vi.fn(), ticketCode: vi.fn(),
}))
const auth = vi.hoisted(() => ({ authenticated: true }))

vi.mock('@/lib/api', () => ({
  ApiError: class ApiError extends Error {
    constructor(public status: number, message: string, public code?: string) {
      super(message)
    }
  },
  ticketingPublicApi: api,
}))
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: auth.authenticated, isLoading: false, user: auth.authenticated ? { id: 'user-1', role: 'SPECTATOR' } : null }),
}))

const { ApiError } = await import('@/lib/api')
const { PublicEventPage } = await import('@/pages/PublicEventPage')
const { PublicEventsPage } = await import('@/pages/PublicEventsPage')
const { TicketOrderPage } = await import('@/pages/TicketOrderPage')
const { MyTicketsPage } = await import('@/pages/MyTicketsPage')
const { isSafeCheckoutUrl, orderTotal, quantityBounds, stepQuantity } = await import('@/lib/ticketing')
const { getSafePublicReturnPath } = await import('@/lib/returnPath')

const general = {
  id: 'type-general', name: 'General', description: null, price: 15, currency: 'USD', remaining: 4, soldOut: false, onSale: true,
  salesStart: null, salesEnd: null, minPerOrder: 1, maxPerOrder: 6, zones: [],
}
const vip = { ...general, id: 'type-vip', name: 'VIP', price: 40, remaining: 0, soldOut: true, zones: ['VIP'] }
const event: PublicEvent = {
  id: 'event-1', name: 'Harare Jazz Night', description: 'Live music under the stars.', category: { id: 'cat-1', code: 'MUSIC', name: 'Music', active: true, sortOrder: 1 },
  raceId: null, venueName: 'Harare Gardens', venueAddress: null, city: 'Harare', country: 'Zimbabwe', timezone: 'Africa/Harare',
  startsAt: '2027-01-20T16:00:00Z', endsAt: '2027-01-20T22:00:00Z', status: 'ON_SALE', currency: 'USD', salesOpen: true, ticketTypes: [general, vip],
}
const pendingOrder: TicketOrder = {
  id: 'order-1', eventId: 'event-1', eventName: 'Harare Jazz Night', status: 'PENDING_PAYMENT', totalAmount: 30, currency: 'USD',
  expiresAt: '2027-01-01T10:15:00Z', checkoutUrl: 'https://pay.example.com/checkout/1', paidAt: null,
  lines: [{ ticketTypeId: 'type-general', ticketTypeName: 'General', quantity: 2, unitPrice: 15 }], tickets: [],
}
const ticket: MyTicket = {
  id: 'ticket-1', eventId: 'event-1', eventName: 'Harare Jazz Night', eventStartsAt: '2099-01-20T16:00:00Z', eventEndsAt: '2099-01-20T22:00:00Z',
  venueName: 'Harare Gardens', city: 'Harare', timezone: 'Africa/Harare', ticketTypeName: 'General', zones: [], holderName: 'Ada Fan',
  status: 'VALID', pricePaid: 15, currency: 'USD', checkedInAt: null, code: 'RT1.a.b',
}

function LocationProbe() {
  const location = useLocation()
  return <p data-testid="location">{location.pathname}{JSON.stringify(location.state ?? null)}</p>
}

function renderAt(path: string, element: ReactNode, pattern: string) {
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={pattern} element={element} />
          <Route path="*" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    </SWRConfig>,
  )
}

describe('public ticketing', () => {
  const assign = vi.fn()
  const originalLocation = window.location

  beforeEach(() => {
    vi.clearAllMocks()
    auth.authenticated = true
    api.event.mockResolvedValue(event)
    Object.defineProperty(window, 'location', { configurable: true, value: { ...originalLocation, assign } })
  })

  afterEach(() => {
    cleanup()
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation })
  })

  it('works out quantity limits, totals, safe payment links and sign-in return paths', () => {
    expect(quantityBounds(general)).toEqual({ min: 1, max: 4, available: true })
    expect(quantityBounds(vip).available).toBe(false)
    const group = { min: 2, max: 5 }
    expect([stepQuantity(0, 1, group), stepQuantity(2, -1, group), stepQuantity(5, 1, group), stepQuantity(3, -1, group)]).toEqual([2, 0, 5, 2])
    expect(orderTotal([general, vip], { 'type-general': 2, 'type-vip': 1 })).toBe(70)
    expect(isSafeCheckoutUrl('https://pay.example.com/x')).toBe(true)
    expect(isSafeCheckoutUrl('http://localhost:5173/x')).toBe(true)
    expect(isSafeCheckoutUrl('http://pay.example.com/x')).toBe(false)
    expect(isSafeCheckoutUrl('javascript:alert(1)')).toBe(false)
    expect(getSafePublicReturnPath('/events/event-1')).toBe('/events/event-1')
    expect(getSafePublicReturnPath('/tickets/orders/order-1')).toBe('/tickets/orders/order-1')
    expect(getSafePublicReturnPath('/race/r1')).toBe('/race/r1')
    expect(getSafePublicReturnPath('//evil.example.com/events/1')).toBeUndefined()
    expect(getSafePublicReturnPath('/admin/events')).toBeUndefined()
  })

  it('asks signed-out visitors to sign in and brings them back to the event', async () => {
    auth.authenticated = false
    renderAt('/events/event-1', <PublicEventPage />, '/events/:eventId')

    expect(await screen.findByRole('heading', { name: 'Harare Jazz Night' })).toBeInTheDocument()
    expect(screen.getByText('Sold out')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Continue to payment' })).toBeNull()
    fireEvent.click(within(screen.getByRole('region', { name: 'Tickets' })).getByRole('link', { name: 'Sign in' }))
    expect(screen.getByTestId('location')).toHaveTextContent('/login{"from":"/events/event-1"}')
  })

  it('reserves the chosen tickets, reuses the key on retry, and hands off to the payment page', async () => {
    api.createOrder
      .mockRejectedValueOnce(new ApiError(409, 'x', 'TICKET_TYPE_SOLD_OUT'))
      .mockResolvedValueOnce(pendingOrder)
    renderAt('/events/event-1', <PublicEventPage />, '/events/:eventId')

    const add = await screen.findByRole('button', { name: 'Add one General ticket' })
    fireEvent.click(add)
    fireEvent.click(add)
    expect(screen.getByText('$30.00')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Continue to payment' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Not enough tickets are left. Choose fewer and try again.')

    fireEvent.click(screen.getByRole('button', { name: 'Continue to payment' }))
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://pay.example.com/checkout/1'))

    const [first, second] = api.createOrder.mock.calls
    expect(first[1]).toEqual({ idempotencyKey: expect.stringMatching(/^web-[0-9a-f-]{36}$/), lines: [{ ticketTypeId: 'type-general', quantity: 2 }] })
    expect(second[1].idempotencyKey).toBe(first[1].idempotencyKey)
  })

  it('sends free orders straight to the order page', async () => {
    api.event.mockResolvedValue({ ...event, ticketTypes: [{ ...general, price: 0 }] })
    api.createOrder.mockResolvedValue({ ...pendingOrder, status: 'PAID', totalAmount: 0, checkoutUrl: null })
    renderAt('/events/event-1', <PublicEventPage />, '/events/:eventId')

    fireEvent.click(await screen.findByRole('button', { name: 'Add one General ticket' }))
    fireEvent.click(screen.getByRole('button', { name: 'Get tickets' }))

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/tickets/orders/order-1'))
    expect(assign).not.toHaveBeenCalled()
  })

  it('lists events and filters them by category', async () => {
    api.categories.mockResolvedValue([event.category])
    api.events.mockResolvedValue({ content: [{ ...event, fromPrice: 15, timezone: 'Africa/Harare' }], number: 0, last: true })
    renderAt('/events', <PublicEventsPage />, '/events')

    expect(await screen.findByRole('link', { name: /Harare Jazz Night/ })).toHaveAttribute('href', '/events/event-1')
    expect(screen.getByText('From $15.00')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Music' }))
    await waitFor(() => expect(api.events).toHaveBeenLastCalledWith('MUSIC', 0))
    expect(screen.getByRole('button', { name: 'Music' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('shows the payment status and asks the provider while payment is pending', async () => {
    api.order.mockResolvedValueOnce(pendingOrder).mockResolvedValue({ ...pendingOrder, status: 'PAID', checkoutUrl: null, tickets: [ticket] })
    renderAt('/tickets/orders/order-1', <TicketOrderPage />, '/tickets/orders/:orderId')

    expect(await screen.findByRole('heading', { name: 'Waiting for payment' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Return to payment' })).toHaveAttribute('href', 'https://pay.example.com/checkout/1')
    expect(api.order).toHaveBeenCalledWith('order-1', true)

    fireEvent.click(screen.getByRole('button', { name: 'Check again' }))
    expect(await screen.findByRole('heading', { name: 'Confirmed' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open my tickets' })).toHaveAttribute('href', '/tickets')
  })

  it('groups tickets by event and opens the gate code', async () => {
    api.myTickets.mockResolvedValue([ticket, { ...ticket, id: 'ticket-2', eventId: 'event-0', eventName: 'Last Year Expo',
      eventStartsAt: '2020-01-01T08:00:00Z', eventEndsAt: '2020-01-01T18:00:00Z', status: 'CHECKED_IN', checkedInAt: '2020-01-01T09:00:00Z' }])
    api.ticketCode.mockResolvedValue({ ticketId: 'ticket-1', code: 'RT1.a.b', imagePngBase64: 'iVBORw0KGgo=' })
    renderAt('/tickets', <MyTicketsPage />, '/tickets')

    const upcoming = await screen.findByRole('region', { name: 'Upcoming' })
    expect(within(upcoming).getByRole('link', { name: 'Harare Jazz Night' })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Past' })).getByText('Checked in')).toBeInTheDocument()

    fireEvent.click(within(upcoming).getByRole('button', { name: 'Show the General ticket for Ada Fan' }))
    expect(await screen.findByRole('img', { name: 'Ticket code for Ada Fan' })).toHaveAttribute('src', 'data:image/png;base64,iVBORw0KGgo=')
    expect(api.ticketCode).toHaveBeenCalledWith('ticket-1')
  })
})
