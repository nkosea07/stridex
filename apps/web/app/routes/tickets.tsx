import { RequireAuthenticatedRoute } from '@/components/auth/RequireAuthenticatedRoute'
import { MyTicketsPage } from '@/pages/MyTicketsPage'

export default function TicketsRoute() {
  return (
    <RequireAuthenticatedRoute>
      <MyTicketsPage />
    </RequireAuthenticatedRoute>
  )
}
