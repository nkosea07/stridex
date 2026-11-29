import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'

const api = vi.hoisted(() => ({
  list: vi.fn(),
  listAdmins: vi.fn(),
  lookup: vi.fn(),
  assign: vi.fn(),
  revoke: vi.fn(),
  promote: vi.fn(),
  assignAdmin: vi.fn(),
  revokeAdmin: vi.fn(),
}))
const auth = vi.hoisted(() => ({ role: 'RACE_ADMIN' }))

vi.mock('@/lib/api', () => ({
  ApiError: class ApiError extends Error {
    constructor(public status: number, message: string, public code?: string) {
      super(message)
    }
  },
  raceStaffApi: api,
}))

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { role: auth.role } }),
}))

const { ApiError } = await import('@/lib/api')
const { StaffPage } = await import('@/pages/StaffPage')

const official = { userId: 'u-official', firstName: 'Olu', lastName: 'Official', email: 'olu@example.com', role: 'OFFICIAL' }

function renderPage() {
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <MemoryRouter initialEntries={['/admin/races/race-1/staff']}>
        <Routes>
          <Route path="/admin/races/:raceId/staff" element={<StaffPage />} />
        </Routes>
      </MemoryRouter>
    </SWRConfig>,
  )
}

async function search(email: string) {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } })
  fireEvent.click(screen.getByRole('button', { name: 'Find' }))
}

describe('StaffPage', () => {
  afterEach(() => {
    cleanup()
  })

  beforeEach(() => {
    vi.clearAllMocks()
    auth.role = 'RACE_ADMIN'
    api.list.mockResolvedValue([{ ...official, userId: 'u-vol', firstName: 'Vee', lastName: 'Volunteer', email: 'vee@example.com', role: 'VOLUNTEER', assignedAt: '2026-11-20T08:00:00Z' }])
    api.listAdmins.mockResolvedValue([])
    api.assign.mockResolvedValue({})
    api.revoke.mockResolvedValue(undefined)
    api.promote.mockResolvedValue(undefined)
  })

  it('finds an official by email and assigns them to the race', async () => {
    api.lookup.mockResolvedValue({ ...official, assignedToRace: false })
    renderPage()

    await search('olu@example.com')
    fireEvent.click(await screen.findByRole('button', { name: 'Assign as Official' }))

    await waitFor(() => expect(api.assign).toHaveBeenCalledWith('race-1', 'u-official', 'OFFICIAL'))
    expect(api.lookup).toHaveBeenCalledWith('race-1', 'olu@example.com')
  })

  it('explains when no eligible account uses the email', async () => {
    api.lookup.mockRejectedValue(new ApiError(404, 'not found'))
    renderPage()

    await search('nobody@example.com')

    expect(await screen.findByText(/No verified official or volunteer uses that email/)).toBeTruthy()
    expect(api.assign).not.toHaveBeenCalled()
  })

  it('lets a super admin promote an athlete after confirming the role change', async () => {
    auth.role = 'SUPER_ADMIN'
    api.lookup.mockResolvedValue({ userId: 'u-athlete', firstName: 'Ada', lastName: 'Runner', email: 'ada@example.com', role: 'ATHLETE', assignedToRace: false })
    renderPage()

    await search('ada@example.com')
    fireEvent.click(await screen.findByRole('button', { name: 'Make staff and assign' }))
    expect(api.promote).not.toHaveBeenCalled()

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/changes from Athlete to Volunteer/)).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Make staff and assign' }))

    await waitFor(() => expect(api.assign).toHaveBeenCalledWith('race-1', 'u-athlete', 'VOLUNTEER'))
    expect(api.promote).toHaveBeenCalledWith('u-athlete', 'VOLUNTEER')
    expect(api.promote.mock.invocationCallOrder[0]).toBeLessThan(api.assign.mock.invocationCallOrder[0])
  })

  it('removes a volunteer only after confirmation', async () => {
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'Remove Vee Volunteer' }))
    expect(api.revoke).not.toHaveBeenCalled()

    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove' }))

    await waitFor(() => expect(api.revoke).toHaveBeenCalledWith('race-1', 'u-vol'))
  })

  it('does not let a race admin remove other race admins', async () => {
    api.listAdmins.mockResolvedValue([{ ...official, userId: 'u-admin', firstName: 'Co', lastName: 'Admin', email: 'co@example.com', role: 'RACE_ADMIN', assignedAt: null }])
    renderPage()

    expect(await screen.findByText('Co Admin')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Remove Co Admin' })).toBeNull()
  })
})
