import { useState, type FormEvent } from 'react'
import useSWR from 'swr'
import { Trash2, UserPlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ticketingAdminApi } from '@/lib/api'
import type { EventStaffRole, TicketedEvent } from '@/types'
import { ticketingErrorMessage } from './ticketingErrors'

export function EventStaffPanel({ event }: { event: TicketedEvent }) {
  const { t } = useTranslation()
  const staff = useSWR(['ticketing-staff', event.id], () => ticketingAdminApi.staff(event.id))
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<EventStaffRole>('SCANNER')
  const [busy, setBusy] = useState(false)

  const run = async (action: () => Promise<unknown>, success: string, failure: string) => {
    setBusy(true)
    try {
      await action()
      toast.success(success)
      await staff.mutate()
      return true
    } catch (error) {
      toast.error(ticketingErrorMessage(error, t, failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  const add = async (submitEvent: FormEvent) => {
    submitEvent.preventDefault()
    if (!email.trim()) return
    if (await run(() => ticketingAdminApi.assignStaff(event.id, email, role), t('admin:ticketing.staff.added'),
      'admin:ticketing.staff.addFailed')) {
      setEmail('')
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('admin:ticketing.staff.title')}</CardTitle>
        <CardDescription>{t('admin:ticketing.staff.description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={(submitEvent) => void add(submitEvent)} className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-2">
            <Label htmlFor="event-staff-email">{t('admin:ticketing.staff.email')}</Label>
            <Input id="event-staff-email" type="email" autoComplete="off" value={email} placeholder={t('admin:staff.emailPlaceholder')}
              onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="space-y-2 sm:w-44">
            <Label htmlFor="event-staff-role">{t('admin:ticketing.staff.role')}</Label>
            <Select value={role} onValueChange={(value) => setRole(value as EventStaffRole)}>
              <SelectTrigger id="event-staff-role"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="SCANNER">{t('admin:ticketing.staffRoles.SCANNER')}</SelectItem>
                <SelectItem value="MANAGER">{t('admin:ticketing.staffRoles.MANAGER')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button type="submit" disabled={busy || !email.trim()}>
            <UserPlus className="mr-2 h-4 w-4" />
            {t('common:actions.add')}
          </Button>
        </form>
        <p className="text-xs text-muted-foreground">{t('admin:ticketing.staff.hint')}</p>
        {!staff.data?.length ? (
          <p className="text-sm text-muted-foreground">{t('admin:ticketing.staff.empty')}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('common:labels.name')}</TableHead>
                <TableHead>{t('admin:ticketing.staff.email')}</TableHead>
                <TableHead>{t('admin:ticketing.staff.role')}</TableHead>
                <TableHead><span className="sr-only">{t('common:actions.remove')}</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {staff.data.map((member) => {
                const name = `${member.firstName} ${member.lastName}`.trim()
                return (
                  <TableRow key={member.userId}>
                    <TableCell className="font-medium">{name}</TableCell>
                    <TableCell className="text-muted-foreground">{member.email}</TableCell>
                    <TableCell><Badge variant="secondary">{t(`admin:ticketing.staffRoles.${member.role}`)}</Badge></TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="ghost" className="text-destructive dark:text-red-400" disabled={busy}
                        aria-label={t('admin:staff.removePerson', { name })}
                        onClick={() => void run(() => ticketingAdminApi.removeStaff(event.id, member.userId),
                          t('admin:staff.removed', { name }), 'admin:ticketing.staff.removeFailed')}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}
