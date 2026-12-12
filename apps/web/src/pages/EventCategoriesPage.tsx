import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import useSWR from 'swr'
import { ArrowLeft, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ticketingErrorMessage } from '@/components/ticketing/ticketingErrors'
import { ticketingAdminApi } from '@/lib/api'
import { categoryCodeFrom } from '@/lib/ticketing'
import type { EventCategory } from '@/types'

export function EventCategoriesPage() {
  const { t } = useTranslation()
  const categories = useSWR(['ticketing-admin-categories'], () => ticketingAdminApi.categories())
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  const save = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true)
    try {
      await action()
      toast.success(t(success))
      await categories.mutate()
      return true
    } catch (error) {
      toast.error(ticketingErrorMessage(error, t, 'admin:ticketing.categories.saveFailed'))
      return false
    } finally {
      setBusy(false)
    }
  }

  const add = async (submitEvent: FormEvent) => {
    submitEvent.preventDefault()
    const code = categoryCodeFrom(name)
    if (!name.trim() || !code) return
    const nextOrder = Math.max(0, ...(categories.data ?? []).map((category) => category.sortOrder)) + 10
    if (await save(() => ticketingAdminApi.createCategory({ code, name: name.trim(), active: true, sortOrder: nextOrder }),
      'admin:ticketing.categories.added')) {
      setName('')
    }
  }

  const toggle = (category: EventCategory, active: boolean) => save(() => ticketingAdminApi.updateCategory(category.id,
    { code: category.code, name: category.name, active, sortOrder: category.sortOrder }), 'admin:ticketing.categories.updated')

  return (
    <div className="space-y-6 p-6">
      <Button asChild variant="ghost" size="sm" className="-ml-2">
        <Link to="/admin/events">
          <ArrowLeft className="mr-2 h-4 w-4" />
          {t('admin:ticketing.back')}
        </Link>
      </Button>
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t('admin:ticketing.categories.title')}</h1>
        <p className="text-muted-foreground">{t('admin:ticketing.categories.description')}</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{t('admin:ticketing.categories.addTitle')}</CardTitle>
          <CardDescription>{t('admin:ticketing.categories.addHint')}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(submitEvent) => void add(submitEvent)} className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-2">
              <Label htmlFor="category-name">{t('admin:ticketing.categories.name')}</Label>
              <Input id="category-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
            </div>
            <Button type="submit" disabled={busy || !categoryCodeFrom(name)}>
              <Plus className="mr-2 h-4 w-4" />
              {t('common:actions.add')}
            </Button>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-6">
          {categories.error ? (
            <p className="text-sm text-destructive dark:text-red-400" role="alert">{t('admin:ticketing.loadFailed')}</p>
          ) : !categories.data ? (
            <p className="text-sm text-muted-foreground">{t('admin:ticketing.loading')}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('admin:ticketing.categories.name')}</TableHead>
                  <TableHead>{t('admin:ticketing.categories.code')}</TableHead>
                  <TableHead>{t('admin:ticketing.categories.active')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {categories.data.map((category) => (
                  <TableRow key={category.id}>
                    <TableCell className="font-medium">{category.name}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{category.code}</TableCell>
                    <TableCell>
                      <Switch checked={category.active} disabled={busy}
                        aria-label={t('admin:ticketing.categories.activeNamed', { name: category.name })}
                        onCheckedChange={(value) => void toggle(category, value)} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
