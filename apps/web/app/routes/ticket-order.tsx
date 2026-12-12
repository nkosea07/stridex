import { RequireAuthenticatedRoute } from '@/components/auth/RequireAuthenticatedRoute'
import { TicketOrderPage } from '@/pages/TicketOrderPage'

export default function TicketOrderRoute() {
  return (
    <RequireAuthenticatedRoute>
      <TicketOrderPage />
    </RequireAuthenticatedRoute>
  )
}
