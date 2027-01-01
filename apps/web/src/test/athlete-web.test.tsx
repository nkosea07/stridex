import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { SWRConfig } from 'swr'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '@/types'
import '@/i18n'

const mocks = vi.hoisted(() => ({
  user: null as unknown,
  racesApi: { upcoming: vi.fn() },
  participantsApi: { myRegistrations: vi.fn() },
}))

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: mocks.user }),
  getPreferredCapability: (user: User | null | undefined) => user?.preferredCapability ?? null,
}))
vi.mock('@/lib/api', () => ({ racesApi: mocks.racesApi, participantsApi: mocks.participantsApi }))

const { FindRacesPage } = await import('@/pages/FindRacesPage')
const { UserDashboardPage } = await import('@/pages/UserDashboardPage')
const { nextRace } = await import('@/lib/registrations')

const athlete: User = {
  id: 'athlete-1', email: 'athlete@example.com', firstName: 'Ada', lastName: 'Runner', role: 'ATHLETE',
  capabilities: ['ATHLETE'], preferredCapability: 'ATHLETE', isActive: true, emailVerified: true, createdAt: '2026-01-01T00:00:00Z',
}
const spectator: User = { ...athlete, id: 'spectator-1', role: 'SPECTATOR', capabilities: ['SPECTATOR'], preferredCapability: 'SPECTATOR' }

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)

const races = [
  { id: 'race-1', name: 'Demo City 10K', raceType: '10K', status: 'REGISTRATION_OPEN', city: 'Johannesburg', country: 'South Africa', raceDate: inDays(14), distanceKm: 10, currency: 'USD' },
  { id: 'race-2', name: 'Harare Half', raceType: 'HALF_MARATHON', status: 'REGISTRATION_OPEN', city: 'Harare', country: 'Zimbabwe', raceDate: inDays(42), distanceKm: 21.1, registrationFee: 25, currency: 'USD' },
]

function renderWithSwr(node: ReactNode) {
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <MemoryRouter>{node}</MemoryRouter>
    </SWRConfig>,
  )
}

describe('athlete web pages', () => {
  beforeEach(() => {
    mocks.user = athlete
    mocks.racesApi.upcoming.mockResolvedValue(races)
    mocks.participantsApi.myRegistrations.mockResolvedValue([
      { id: 'entry-1', raceId: 'race-1', raceName: 'Demo City 10K', raceDate: inDays(14), raceCity: 'Johannesburg', status: 'confirmed' },
    ])
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('lists upcoming races, marks the ones already entered and filters by name or city', async () => {
    renderWithSwr(<FindRacesPage />)

    expect(await screen.findByRole('heading', { name: 'Demo City 10K' })).toBeInTheDocument()
    expect(await screen.findAllByText('Entered')).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'View race' })).toHaveAttribute('href', '/race/race-1')
    expect(screen.getByRole('link', { name: 'View and enter' })).toHaveAttribute('href', '/race/race-2')

    fireEvent.change(screen.getByLabelText('Search races'), { target: { value: 'harare' } })
    expect(screen.queryByRole('heading', { name: 'Demo City 10K' })).toBeNull()
    expect(screen.getByRole('heading', { name: 'Harare Half' })).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Search races'), { target: { value: 'nairobi' } })
    expect(screen.getByText('No upcoming races match your search.')).toBeInTheDocument()
  })

  it('does not load athlete entries for spectators', async () => {
    mocks.user = spectator
    renderWithSwr(<FindRacesPage />)

    expect(await screen.findByRole('heading', { name: 'Harare Half' })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'View race' })).toHaveLength(2)
    expect(mocks.participantsApi.myRegistrations).not.toHaveBeenCalled()
  })

  it('shows the next race on the athlete dashboard and links each card to its own page', async () => {
    renderWithSwr(<UserDashboardPage />)

    expect(await screen.findByText('Demo City 10K')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open my races' })).toHaveAttribute('href', '/app/registrations')
    const targets = screen.getAllByRole('link', { name: 'Open' }).map((link) => link.getAttribute('href'))
    expect(targets).toEqual(['/app/races', '/app/registrations', '/app/stats'])
  })

  it('points spectators at race discovery instead of a demo race', async () => {
    mocks.user = spectator
    renderWithSwr(<UserDashboardPage />)

    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'))
    expect(hrefs).toContain('/app/races')
    expect(hrefs).not.toContain('/race/demo')
    expect(mocks.participantsApi.myRegistrations).not.toHaveBeenCalled()
  })

  it('picks the soonest upcoming active entry as the next race', () => {
    const entries = [
      { id: 'a', raceId: 'r1', raceDate: '2026-12-20', status: 'confirmed' },
      { id: 'b', raceId: 'r2', raceDate: '2026-12-05', status: 'cancelled' },
      { id: 'c', raceId: 'r3', raceDate: '2026-11-01', status: 'confirmed' },
      { id: 'd', raceId: 'r4', raceDate: '2026-12-10', status: 'waitlisted' },
    ]

    expect(nextRace(entries, '2026-11-29')?.id).toBe('d')
    expect(nextRace(entries.filter((entry) => entry.id !== 'd' && entry.id !== 'a'), '2026-11-29')).toBeNull()
  })
})
