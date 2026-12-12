import { useState } from 'react'
import useSWR from 'swr'
import { RefreshCcw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ticketingAdminApi } from '@/lib/api'
import { formatScanTime } from '@/lib/ticketing'
import type { TicketedEvent } from '@/types'

const ALL_GATES = 'all'

export function ScanLogPanel({ event }: { event: TicketedEvent }) {
  const { t } = useTranslation()
  const [gateId, setGateId] = useState(ALL_GATES)
  const gates = useSWR(['ticketing-gates', event.id], () => ticketingAdminApi.gates(event.id))
  const scans = useSWR(['ticketing-scans', event.id, gateId],
    () => ticketingAdminApi.scans(event.id, gateId === ALL_GATES ? undefined : gateId))

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <CardTitle>{t('admin:ticketing.scans.title')}</CardTitle>
          <CardDescription>{t('admin:ticketing.scans.description')}</CardDescription>
        </div>
        <div className="flex items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor="scan-gate">{t('admin:ticketing.scans.gate')}</Label>
            <Select value={gateId} onValueChange={setGateId}>
              <SelectTrigger id="scan-gate" className="w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_GATES}>{t('admin:ticketing.scans.allGates')}</SelectItem>
                {(gates.data ?? []).map((gate) => <SelectItem key={gate.id} value={gate.id}>{gate.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <Button variant="outline" onClick={() => void scans.mutate()} aria-label={t('common:actions.refresh')}>
            <RefreshCcw className="h-4 w-4" />
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {scans.error ? (
          <p className="text-sm text-destructive dark:text-red-400" role="alert">{t('admin:ticketing.loadFailed')}</p>
        ) : scans.isLoading ? (
          <p className="text-sm text-muted-foreground">{t('admin:ticketing.loading')}</p>
        ) : !scans.data?.length ? (
          <p className="text-sm text-muted-foreground">{t('admin:ticketing.scans.empty')}</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('admin:ticketing.scans.time')}</TableHead>
                  <TableHead>{t('admin:ticketing.scans.gate')}</TableHead>
                  <TableHead>{t('admin:ticketing.scans.credential')}</TableHead>
                  <TableHead>{t('admin:ticketing.scans.result')}</TableHead>
                  <TableHead>{t('admin:ticketing.scans.scannedBy')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {scans.data.map((scan) => (
                  <TableRow key={scan.id}>
                    <TableCell className="whitespace-nowrap">
                      {formatScanTime(scan.scannedAt, event.timezone)}
                    </TableCell>
                    <TableCell>{scan.gateName ?? '—'}</TableCell>
                    <TableCell>{scan.credentialKind ? t(`admin:ticketing.scans.kinds.${scan.credentialKind}`) : '—'}</TableCell>
                    <TableCell>
                      <Badge variant={scan.result === 'ADMITTED' ? 'default' : 'destructive'}>
                        {t(`admin:ticketing.scanResults.${scan.result}`, { defaultValue: scan.result })}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{scan.scannedByName ?? '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
