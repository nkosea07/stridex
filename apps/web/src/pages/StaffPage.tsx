import { useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import useSWR from 'swr'
import { Search, Trash2, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAuth } from '@/contexts/AuthContext'
import { ApiError, raceStaffApi } from '@/lib/api'
import { formatDate } from '@/lib/format'
import type { RaceStaffMember, StaffCandidate, StaffRole, UserRole } from '@/types'

const KIND = { admin: 'admin', staff: 'staff' } as const

type Removal = { member: RaceStaffMember; kind: (typeof KIND)[keyof typeof KIND] }

const PROMOTABLE_ROLES: readonly UserRole[] = ['ATHLETE', 'SPECTATOR']

function fullName(person: { firstName: string; lastName: string }) {
  return [person.firstName, person.lastName].filter(Boolean).join(' ')
}

export function StaffPage() {
  const { t } = useTranslation()
  const { raceId = '' } = useParams()
  const { user } = useAuth()
  const isSuperAdmin = user?.role === 'SUPER_ADMIN'

  const staff = useSWR(raceId ? ['race-staff', raceId] : null, () => raceStaffApi.list(raceId))
  const admins = useSWR(raceId ? ['race-admins', raceId] : null, () => raceStaffApi.listAdmins(raceId))

  const [email, setEmail] = useState('')
  const [searching, setSearching] = useState(false)
  const [candidate, setCandidate] = useState<StaffCandidate | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [promotionRole, setPromotionRole] = useState<StaffRole>('VOLUNTEER')
  const [confirmingPromotion, setConfirmingPromotion] = useState(false)
  const [removal, setRemoval] = useState<Removal | null>(null)
  const [busy, setBusy] = useState(false)

  const officials = (staff.data ?? []).filter((member) => member.role === 'OFFICIAL')
  const volunteers = (staff.data ?? []).filter((member) => member.role === 'VOLUNTEER')

  const resetSearch = () => {
    setCandidate(null)
    setNotFound(false)
    setEmail('')
  }

  const handleSearch = async (event: FormEvent) => {
    event.preventDefault()
    if (!email.trim()) return
    setSearching(true)
    setCandidate(null)
    setNotFound(false)
    try {
      setCandidate(await raceStaffApi.lookup(raceId, email))
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        setNotFound(true)
      } else {
        toast.error(t('admin:staff.lookupFailed'))
      }
    } finally {
      setSearching(false)
    }
  }

  const run = async (action: () => Promise<unknown>, success: string, failure: string) => {
    setBusy(true)
    try {
      await action()
      toast.success(success)
      await Promise.all([staff.mutate(), admins.mutate()])
      return true
    } catch {
      toast.error(failure)
      return false
    } finally {
      setBusy(false)
    }
  }

  const assignCandidate = async (person: StaffCandidate) => {
    const name = fullName(person)
    const done = person.role === 'RACE_ADMIN'
      ? await run(() => raceStaffApi.assignAdmin(raceId, person.userId),
        t('admin:staff.adminAdded', { name }), t('admin:staff.assignFailed'))
      : await run(() => raceStaffApi.assign(raceId, person.userId, person.role as StaffRole),
        t('admin:staff.assigned', { name }), t('admin:staff.assignFailed'))
    if (done) resetSearch()
  }

  const promoteCandidate = async (person: StaffCandidate) => {
    const done = await run(async () => {
      await raceStaffApi.promote(person.userId, promotionRole)
      await raceStaffApi.assign(raceId, person.userId, promotionRole)
    }, t('admin:staff.promoted', { name: fullName(person) }), t('admin:staff.promoteFailed'))
    setConfirmingPromotion(false)
    if (done) resetSearch()
  }

  const confirmRemoval = async () => {
    if (!removal) return
    const { member, kind } = removal
    await run(
      () => kind === 'admin'
        ? raceStaffApi.revokeAdmin(raceId, member.userId)
        : raceStaffApi.revoke(raceId, member.userId),
      t('admin:staff.removed', { name: fullName(member) }),
      t('admin:staff.removeFailed'),
    )
    setRemoval(null)
  }

  const roleLabel = (role: UserRole) => t(`admin:staff.roles.${role}`)

  const renderCandidate = (person: StaffCandidate) => {
    const promotable = PROMOTABLE_ROLES.includes(person.role)
    return (
      <div className="flex flex-col gap-4 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="font-medium">{fullName(person)}</p>
          <p className="truncate text-sm text-muted-foreground">{person.email}</p>
          <Badge variant="secondary" className="mt-2">{roleLabel(person.role)}</Badge>
        </div>
        {person.assignedToRace ? (
          <p className="text-sm text-muted-foreground">{t('admin:staff.alreadyAssigned')}</p>
        ) : promotable ? (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Select value={promotionRole} onValueChange={(value) => setPromotionRole(value as StaffRole)}>
              <SelectTrigger className="sm:w-40" aria-label={t('admin:staff.promoteAs')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="VOLUNTEER">{roleLabel('VOLUNTEER')}</SelectItem>
                <SelectItem value="OFFICIAL">{roleLabel('OFFICIAL')}</SelectItem>
              </SelectContent>
            </Select>
            <Button onClick={() => setConfirmingPromotion(true)} disabled={busy}>
              <UserPlus className="mr-2 h-4 w-4" />
              {t('admin:staff.promoteAndAssign')}
            </Button>
          </div>
        ) : (
          <Button onClick={() => void assignCandidate(person)} disabled={busy}>
            <UserPlus className="mr-2 h-4 w-4" />
            {person.role === 'RACE_ADMIN'
              ? t('admin:staff.addAsAdmin')
              : t('admin:staff.assignAs', { role: roleLabel(person.role) })}
          </Button>
        )}
      </div>
    )
  }

  const renderSection = (
    title: string,
    description: string,
    members: RaceStaffMember[] | undefined,
    loading: boolean,
    failed: boolean,
    kind: Removal['kind'],
    canRemove: boolean,
  ) => (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        {failed ? (
          <p className="text-sm text-destructive" role="alert">{t('admin:staff.loadFailed')}</p>
        ) : loading ? (
          <p className="text-sm text-muted-foreground">{t('admin:staff.loading')}</p>
        ) : !members?.length ? (
          <p className="text-sm text-muted-foreground">{t('admin:staff.empty')}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('common:labels.name')}</TableHead>
                <TableHead>{t('admin:staff.email')}</TableHead>
                {kind === 'staff' && <TableHead>{t('admin:staff.assignedOn')}</TableHead>}
                {canRemove && <TableHead><span className="sr-only">{t('common:actions.remove')}</span></TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map((member) => (
                <TableRow key={member.userId}>
                  <TableCell className="font-medium">{fullName(member)}</TableCell>
                  <TableCell className="text-muted-foreground">{member.email}</TableCell>
                  {kind === 'staff' && (
                    <TableCell>{member.assignedAt ? formatDate(member.assignedAt) : ''}</TableCell>
                  )}
                  {canRemove && (
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive"
                        onClick={() => setRemoval({ member, kind })}
                        aria-label={t('admin:staff.removePerson', { name: fullName(member) })}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t('admin:staff.title')}</h1>
        <p className="text-muted-foreground">{t('admin:staff.description')}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('admin:staff.addTitle')}</CardTitle>
          <CardDescription>
            {isSuperAdmin ? t('admin:staff.addHintSuperAdmin') : t('admin:staff.addHint')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={(event) => void handleSearch(event)} className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-2">
              <Label htmlFor="staff-email">{t('admin:staff.email')}</Label>
              <Input
                id="staff-email"
                type="email"
                autoComplete="off"
                placeholder={t('admin:staff.emailPlaceholder')}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            <Button type="submit" disabled={searching || !email.trim()}>
              <Search className="mr-2 h-4 w-4" />
              {searching ? t('admin:staff.searching') : t('admin:staff.find')}
            </Button>
          </form>
          <div aria-live="polite">
            {notFound && (
              <p className="text-sm text-muted-foreground">
                {isSuperAdmin ? t('admin:staff.notFoundSuperAdmin') : t('admin:staff.notFound')}
              </p>
            )}
            {candidate && renderCandidate(candidate)}
          </div>
        </CardContent>
      </Card>

      {renderSection(t('admin:staff.raceAdmins'), t('admin:staff.raceAdminsDescription'),
        admins.data, admins.isLoading, Boolean(admins.error), KIND.admin, isSuperAdmin)}
      {renderSection(t('admin:staff.officials'), t('admin:staff.officialsDescription'),
        officials, staff.isLoading, Boolean(staff.error), KIND.staff, true)}
      {renderSection(t('admin:staff.volunteers'), t('admin:staff.volunteersDescription'),
        volunteers, staff.isLoading, Boolean(staff.error), KIND.staff, true)}

      <Dialog open={confirmingPromotion} onOpenChange={(open) => !busy && setConfirmingPromotion(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('admin:staff.promoteTitle')}</DialogTitle>
            <DialogDescription>
              {candidate && t('admin:staff.promoteWarning', {
                name: fullName(candidate),
                from: roleLabel(candidate.role),
                to: roleLabel(promotionRole),
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmingPromotion(false)} disabled={busy}>
              {t('common:actions.cancel')}
            </Button>
            <Button onClick={() => candidate && void promoteCandidate(candidate)} disabled={busy}>
              {t('admin:staff.promoteAndAssign')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={removal !== null} onOpenChange={(open) => !open && !busy && setRemoval(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('admin:staff.removeTitle')}</DialogTitle>
            <DialogDescription>
              {removal && t(removal.kind === 'admin' ? 'admin:staff.removeAdminWarning' : 'admin:staff.removeStaffWarning',
                { name: fullName(removal.member) })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoval(null)} disabled={busy}>
              {t('common:actions.cancel')}
            </Button>
            <Button variant="destructive" onClick={() => void confirmRemoval()} disabled={busy}>
              {t('common:actions.remove')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
