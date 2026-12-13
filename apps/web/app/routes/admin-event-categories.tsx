import { EventCategoriesPage } from '@/pages/EventCategoriesPage'
import { RequireRoleRoute } from '@/components/auth/RequireRoleRoute'

export default function AdminEventCategoriesRoute() {
  return (
    <RequireRoleRoute allowedRoles={['SUPER_ADMIN']}>
      <EventCategoriesPage />
    </RequireRoleRoute>
  )
}
