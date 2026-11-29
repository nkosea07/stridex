import { StrictMode } from 'react'
import { act, cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'

const logout = vi.fn()
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ logout }) }))

const { UnauthorizedPage } = await import('@/pages/UnauthorizedPage')

describe('unauthorized page', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    logout.mockClear()
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('signs out once and redirects to sign in, even when effects run twice in strict mode', () => {
    render(
      <StrictMode>
        <MemoryRouter initialEntries={['/unauthorized']}>
          <Routes>
            <Route path="/unauthorized" element={<UnauthorizedPage />} />
            <Route path="/login" element={<p>Sign-in page</p>} />
          </Routes>
        </MemoryRouter>
      </StrictMode>,
    )

    act(() => {
      vi.advanceTimersByTime(1500)
    })

    expect(screen.getByText('Sign-in page')).toBeInTheDocument()
    expect(logout).toHaveBeenCalledTimes(1)
  })
})
