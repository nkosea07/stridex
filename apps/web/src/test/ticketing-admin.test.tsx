import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { SWRConfig } from 'swr'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import type { TicketedEvent, UserRole } from '@/types'

const api = vi.hoisted(() => ({
  events: vi.fn(), event: vi.fn(), changeStatus: vi.fn(), summary: vi.fn(), zones: vi.fn(), gates: vi.fn(),
  ticketTypes: vi.fn(), createTicketType: vi.fn(), passes: vi.fn(), issuePass: vi.fn(), issuePasses: vi.fn(),
  revokePass: vi.fn(), passCode: vi.fn(), staff: vi.fn(), scans: vi.fn(), publicCategories: vi.fn(),
}))
const auth = vi.hoisted(() => ({ role: 'RACE_ADMIN' as string }))

if (!('ResizeObserver' in globalThis)) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
}

vi.mock('@/lib/api', () => ({
  ApiError: class ApiError extends Error {
    constructor(public status: number, message: string, public code?: string) {
      super(message)
    }
  },
  ticketingAdminApi: api,
  racesApi: { list: vi.fn().mockResolvedValue([]) },
}))
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1', role: auth.role } }),
  isAdminRole: (role?: UserRole) => role === 'SUPER_ADMIN' || role === 'RACE_ADMIN',
}))

const { ApiError } = await import('@/lib/api')
const { TicketedEventsPage } = await import('@/pages/TicketedEventsPage')
const { TicketedEventPage } = await import('@/pages/TicketedEventPage')
const { GatePassesPanel } = await import('@/components/ticketing/GatePassesPanel')
const { TicketTypesPanel } = await import('@/components/ticketing/TicketTypesPanel')
const { ticketingErrorMessage } = await import('@/components/ticketing/ticketingErrors')
const { categoryCodeFrom, parseBulkPasses } = await import('@/lib/ticketing')

const event: TicketedEvent = {
  id: 'event-1', category: { id: 'cat-1', code: 'MUSIC', name: 'Music', active: true, sortOrder: 30 }, raceId: null, raceName: null,
  name: 'Harare Jazz Night', description: null, venueName: 'Harare Gardens', venueAddress: null, city: 'Harare', country: 'Zimbabwe',
  timezone: 'Africa/Harare', startsAt: '2026-12-20T16:00:00Z', endsAt: '2026-12-20T22:00:00Z', status: 'DRAFT', visibility: 'PUBLIC',
  currency: 'USD', salesCloseMinutesBeforeStart: 0, complimentaryPassQuota: 5, canManage: true, createdAt: '2026-12-01T08:00:00Z',
}

function withProviders(node: ReactNode, path = '/admin/events/event-1') {
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/admin/events" element={node} />
          <Route path="/admin/events/:eventId" element={node} />
        </Routes>
      </MemoryRouter>
    </SWRConfig>,
  )
}

describe('ticketing admin', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    auth.role = 'RACE_ADMIN'
    api.events.mockResolvedValue([event])
    api.event.mockResolvedValue(event)
    api.summary.mockResolvedValue({ currency: 'USD', ticketsSold: 0, ticketsHeld: 0, ticketsCheckedIn: 0, grossRevenue: 0, ticketTypes: [], activePassesByKind: {} })
    api.zones.mockResolvedValue([{ id: 'zone-vip', name: 'VIP' }])
    api.gates.mockResolvedValue([])
    api.ticketTypes.mockResolvedValue([])
    api.passes.mockResolvedValue([])
    api.staff.mockResolvedValue([])
    api.scans.mockResolvedValue([])
    api.publicCategories.mockResolvedValue([event.category])
  })

  afterEach(() => cleanup())

  it('lists events and only lets admins create them', async () => {
    withProviders(<TicketedEventsPage />, '/admin/events')
    expect(await screen.findByRole('link', { name: /Harare Jazz Night/ })).toHaveAttribute('href', '/admin/events/event-1')
    expect(screen.getByRole('button', { name: 'Create event' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Categories' })).toBeNull()
    cleanup()

    auth.role = 'VOLUNTEER'
    withProviders(<TicketedEventsPage />, '/admin/events')
    await screen.findByRole('link', { name: /Harare Jazz Night/ })
    expect(screen.queryByRole('button', { name: 'Create event' })).toBeNull()
  })

  it('shows every tab to managers but only gates and scans to scanners', async () => {
    withProviders(<TicketedEventPage />)
    const tabs = await screen.findByRole('tablist')
    expect(within(tabs).getAllByRole('tab').map((tab) => tab.textContent)).toEqual(
      ['Overview', 'Ticket types', 'Zones and gates', 'Gate passes', 'Staff', 'Scan log'])
    cleanup()

    api.event.mockResolvedValue({ ...event, canManage: false })
    withProviders(<TicketedEventPage />)
    const scannerTabs = await screen.findByRole('tablist')
    expect(within(scannerTabs).getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Zones and gates', 'Scan log'])
    expect(screen.queryByRole('button', { name: 'Open sales' })).toBeNull()
  })

  it('opens sales straight away but asks before cancelling', async () => {
    api.changeStatus.mockImplementation(async (_id: string, status: string) => ({ ...event, status }))
    withProviders(<TicketedEventPage />)

    fireEvent.click(await screen.findByRole('button', { name: 'Open sales' }))
    await waitFor(() => expect(api.changeStatus).toHaveBeenCalledWith('event-1', 'ON_SALE'))

    fireEvent.click(await screen.findByRole('button', { name: 'Cancel event' }))
    const dialog = await screen.findByRole('dialog')
    expect(api.changeStatus).toHaveBeenCalledTimes(1)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel event' }))
    await waitFor(() => expect(api.changeStatus).toHaveBeenCalledWith('event-1', 'CANCELLED'))
  })

  it('issues passes in bulk, needs a reason to revoke, and shows a pass code', async () => {
    api.passes.mockResolvedValue([{ id: 'pass-1', kind: 'STAFF', holderName: 'Sound Crew', organisation: 'AV Hire', holderEmail: null,
      vehicleRegistration: null, validFrom: '2026-12-19T16:00:00Z', validUntil: '2026-12-21T22:00:00Z', status: 'ACTIVE',
      zones: [], createdAt: '2026-12-01T08:00:00Z', revokedAt: null, revocationReason: null }])
    api.issuePasses.mockResolvedValue([])
    api.passCode.mockResolvedValue({ passId: 'pass-1', code: 'RT1.payload.signature', imagePngBase64: 'iVBORw0KGgo=' })
    api.revokePass.mockResolvedValue({})
    withProviders(<GatePassesPanel event={event} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Issue many' }))
    fireEvent.change(screen.getByLabelText('People'), { target: { value: 'Ann One, Acme, ann@example.com\nBen Two\n' } })
    fireEvent.click(screen.getByRole('button', { name: 'Issue 2 passes' }))
    await waitFor(() => expect(api.issuePasses).toHaveBeenCalledWith('event-1', [
      expect.objectContaining({ kind: 'STAFF', holderName: 'Ann One', organisation: 'Acme', holderEmail: 'ann@example.com' }),
      expect.objectContaining({ holderName: 'Ben Two', organisation: null, holderEmail: null }),
    ]))

    fireEvent.click(screen.getByRole('button', { name: 'Show the code for Sound Crew' }))
    expect(await screen.findByRole('img', { name: 'Gate pass code for Sound Crew' })).toHaveAttribute('src', 'data:image/png;base64,iVBORw0KGgo=')
    expect(screen.getByText('RT1.payload.signature')).toBeInTheDocument()
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('img', { name: 'Gate pass code for Sound Crew' })).toBeNull())

    fireEvent.click(screen.getByRole('button', { name: 'Revoke the pass for Sound Crew' }))
    const dialog = await screen.findByRole('dialog')
    const confirm = within(dialog).getByRole('button', { name: 'Revoke pass' })
    expect(confirm).toBeDisabled()
    fireEvent.change(within(dialog).getByLabelText('Reason'), { target: { value: 'Crew changed' } })
    fireEvent.click(confirm)
    await waitFor(() => expect(api.revokePass).toHaveBeenCalledWith('event-1', 'pass-1', 'Crew changed'))
  })

  it('creates a ticket type with the price, limits, zones and times in the event zone', async () => {
    api.createTicketType.mockResolvedValue({})
    withProviders(<TicketTypesPanel event={event} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Add ticket type' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'VIP' } })
    fireEvent.change(within(dialog).getByLabelText('Price (USD)'), { target: { value: '25.5' } })
    fireEvent.change(within(dialog).getByLabelText('Tickets available'), { target: { value: '40' } })
    fireEvent.change(within(dialog).getByLabelText('Sales close'), { target: { value: '2026-12-20T12:00' } })
    fireEvent.click(await within(dialog).findByLabelText('VIP'))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(api.createTicketType).toHaveBeenCalledWith('event-1', expect.objectContaining({
      name: 'VIP', price: 25.5, capacity: 40, salesStart: null, salesEnd: '2026-12-20T10:00:00.000Z',
      transferPolicy: 'FACE_VALUE', zoneIds: ['zone-vip'],
    })))
  })

  it('translates backend error codes and falls back for unknown ones', () => {
    const t = i18n.t.bind(i18n)
    expect(ticketingErrorMessage(new ApiError(409, 'x', 'GATE_PASS_GUEST_QUOTA'), t, 'admin:ticketing.passes.issueFailed'))
      .toBe("This would go over the event's limit for complimentary guest passes.")
    expect(ticketingErrorMessage(new ApiError(500, 'x', 'SOMETHING_NEW'), t, 'admin:ticketing.passes.issueFailed'))
      .toBe('The passes could not be issued.')
    expect(ticketingErrorMessage(new Error('boom'), t, 'admin:ticketing.passes.issueFailed')).toBe('The passes could not be issued.')
  })

  it('makes category codes and reads pasted pass lists', () => {
    expect(categoryCodeFrom('Fun runs & walks')).toBe('FUN_RUNS_WALKS')
    expect(categoryCodeFrom('Café culture')).toBe('CAFE_CULTURE')
    expect(categoryCodeFrom('5K series')).toBe('C_5K_SERIES')
    expect(categoryCodeFrom('Музыка')).toMatch(/^CATEGORY_[A-Z0-9]+$/)
    expect(categoryCodeFrom('   ')).toBe('')
    expect(parseBulkPasses('  A, Org , a@example.com\n\nB')).toEqual([
      { holderName: 'A', organisation: 'Org', holderEmail: 'a@example.com' },
      { holderName: 'B', organisation: '', holderEmail: '' },
    ])
  })
})
