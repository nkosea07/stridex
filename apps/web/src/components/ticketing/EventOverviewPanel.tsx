import useSWR from 'swr'
import { useTranslation } from 'react-i18next'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { ticketingAdminApi } from '@/lib/api'
import { formatCurrency, formatNumber } from '@/lib/format'
import type { GatePassKind, TicketedEvent } from '@/types'
import { PASS_KINDS } from '@/lib/ticketing'

export function EventOverviewPanel({ event }: { event: TicketedEvent }) {
  const { t } = useTranslation()
  const summary = useSWR(['ticketing-summary', event.id], () => ticketingAdminApi.summary(event.id))

  if (summary.error) return <p className="text-sm text-destructive dark:text-red-400" role="alert">{t('admin:ticketing.loadFailed')}</p>
  if (!summary.data) return <p className="text-sm text-muted-foreground">{t('admin:ticketing.loading')}</p>

  const data = summary.data
  const tiles = [
    { label: t('admin:ticketing.overview.sold'), value: formatNumber(data.ticketsSold) },
    { label: t('admin:ticketing.overview.checkedIn'), value: formatNumber(data.ticketsCheckedIn) },
    { label: t('admin:ticketing.overview.held'), value: formatNumber(data.ticketsHeld) },
    { label: t('admin:ticketing.overview.revenue'), value: formatCurrency(Number(data.grossRevenue), data.currency) },
  ]
  const passKinds = PASS_KINDS.filter((kind: GatePassKind) => (data.activePassesByKind[kind] ?? 0) > 0)

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((tile) => (
          <Card key={tile.label}>
            <CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">{tile.label}</CardTitle></CardHeader>
            <CardContent className="text-2xl font-semibold tabular-nums">{tile.value}</CardContent>
          </Card>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>{t('admin:ticketing.overview.byType')}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {data.ticketTypes.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('admin:ticketing.types.empty')}</p>
            ) : data.ticketTypes.map((type) => (
              <div key={type.id} className="space-y-1">
                <div className="flex justify-between text-sm">
                  <span className="font-medium">{type.name}</span>
                  <span className="tabular-nums text-muted-foreground">
                    {type.capacity == null
                      ? t('admin:ticketing.types.soldUnlimited', { sold: formatNumber(type.soldCount) })
                      : t('admin:ticketing.types.soldOf', { sold: formatNumber(type.soldCount), capacity: formatNumber(type.capacity) })}
                  </span>
                </div>
                {type.capacity != null && (
                  <Progress value={Math.min(100, (type.soldCount / type.capacity) * 100)}
                    aria-label={t('admin:ticketing.overview.soldShare', { name: type.name })} />
                )}
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t('admin:ticketing.overview.activePasses')}</CardTitle></CardHeader>
          <CardContent>
            {passKinds.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('admin:ticketing.passes.empty')}</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {passKinds.map((kind) => (
                  <li key={kind} className="flex justify-between">
                    <span>{t(`admin:ticketing.passKinds.${kind}`)}</span>
                    <span className="tabular-nums">{formatNumber(data.activePassesByKind[kind] ?? 0)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
