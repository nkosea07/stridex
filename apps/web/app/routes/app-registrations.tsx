import { RequireCapabilityRoute } from '@/components/auth/RequireCapabilityRoute'
import { MyRacesPage } from '@/pages/MyRacesPage'

export default function AppRegistrationsRoute() {
  return (
    <RequireCapabilityRoute capability="ATHLETE">
      <MyRacesPage />
    </RequireCapabilityRoute>
  )
}
