import { StaffPage } from '@/pages/StaffPage'
import { RequireRoleRoute } from '@/components/auth/RequireRoleRoute'
import { RACE_ADMIN_ROLES } from '@/config/adminNavigation'

export default function AdminRaceStaffRoute() {
  return (
    <RequireRoleRoute allowedRoles={RACE_ADMIN_ROLES}>
      <StaffPage />
    </RequireRoleRoute>
  )
}
