import { Link, useParams } from 'react-router-dom'
import useSWR from 'swr'
import { AlertTriangle, CheckCircle2, Clock, Loader2, XCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PublicShell } from '@/components/tickets/PublicShell'
import { Button } from '@/components/ui/button'
import { ApiError, ticketingPublicApi } from '@/lib/api'
import { formatCurrency, formatDateTime } from '@/lib/format'
import { isSafeCheckoutUrl } from '@/lib/ticketing'
import { cn } from '@/lib/utils'
import type { TicketOrder, TicketOrderStatus } from '@/types'

const STATUS_STYLE: Record<TicketOrderStatus, { icon: typeof CheckCircle2; tone: string }> = {
  PENDING_PAYMENT: { icon: Clock, tone: 'text-amber-600 dark:text-amber-300' },
  PAID: { icon: CheckCircle2, tone: 'text-emerald-600 dark:text-emerald-400' },
  EXPIRED: { icon: XCircle, tone: 'text-slate-500 dark:text-slate-400' },
  FAILED: { icon: XCircle, tone: 'text-red-600 dark:text-red-400' },
  PAID_UNFULFILLED: { icon: AlertTriangle, tone: 'text-amber-600 dark:text-amber-300' },
}

function OrderBody({ order }: { order: TicketOrder }) {
  const { t } = useTranslation()
  switch (order.status) {
    case 'PENDING_PAYMENT':
      return (
        <div className="space-y-3">
          <p>{t('tickets:order.pendingBody')}</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">{t('tickets:order.pendingExpires', { time: formatDateTime(order.expiresAt) })}</p>
        </div>
      )
    case 'PAID':
      return <p>{t('tickets:order.paidBody', { count: order.tickets.length })}</p>
    case 'EXPIRED':
      return <p>{t('tickets:order.expiredBody')}</p>
    case 'FAILED':
      return <p>{t('tickets:order.failedBody')}</p>
    case 'PAID_UNFULFILLED':
      return <p>{t('tickets:order.unfulfilledBody')}</p>
  }
}

export function TicketOrderPage() {
  const { t } = useTranslation()
  const { orderId = '' } = useParams()
  const { data: order, error, mutate, isValidating } = useSWR(
    orderId ? ['ticket-order', orderId] : null,
    () => ticketingPublicApi.order(orderId, true),
    { refreshInterval: (latest) => (latest?.status === 'PENDING_PAYMENT' ? 5000 : 0) },
  )

  if (error && !order) {
    const missing = error instanceof ApiError && (error.status === 404 || error.status === 403)
    return (
      <PublicShell>
        <div role="alert" className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
          <p>{missing ? t('tickets:order.notFound') : t('tickets:order.loadFailed')}</p>
          {!missing && <Button type="button" variant="outline" className="mt-4" onClick={() => void mutate()}>{t('tickets:order.retry')}</Button>}
        </div>
      </PublicShell>
    )
  }

  if (!order) {
    return (
      <PublicShell>
        <div className="mx-auto h-72 max-w-xl animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" aria-busy="true" />
      </PublicShell>
    )
  }

  const style = STATUS_STYLE[order.status]
  const Icon = style.icon
  const canRetry = order.status === 'EXPIRED' || order.status === 'FAILED'

  return (
    <PublicShell>
      <div className="mx-auto max-w-xl space-y-6">
        <section aria-labelledby="order-status" className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm text-slate-500 dark:text-slate-400">{t('tickets:order.orderFor', { event: order.eventName })}</p>
          <div aria-live="polite" className="mt-3 space-y-4">
            <h1 id="order-status" className={cn('flex items-center gap-2 text-2xl font-semibold', style.tone)}>
              <Icon className="h-7 w-7 shrink-0" aria-hidden="true" />
              {t(`tickets:order.status.${order.status}`)}
            </h1>
            <div className="text-slate-700 dark:text-slate-200"><OrderBody order={order} /></div>
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            {order.status === 'PAID' && (
              <Button asChild className="bg-orange-500 font-semibold text-slate-950 hover:bg-orange-400">
                <Link to="/tickets">{t('tickets:order.viewTickets')}</Link>
              </Button>
            )}
            {order.status === 'PENDING_PAYMENT' && (
              <>
                {isSafeCheckoutUrl(order.checkoutUrl) && (
                  <Button asChild className="bg-orange-500 font-semibold text-slate-950 hover:bg-orange-400">
                    <a href={order.checkoutUrl as string}>{t('tickets:order.resumePayment')}</a>
                  </Button>
                )}
                <Button type="button" variant="outline" disabled={isValidating} onClick={() => void mutate()}>
                  {isValidating && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                  {t('tickets:order.checkNow')}
                </Button>
              </>
            )}
            {canRetry && (
              <Button asChild className="bg-orange-500 font-semibold text-slate-950 hover:bg-orange-400">
                <Link to={`/events/${order.eventId}`}>{t('tickets:order.tryAgain')}</Link>
              </Button>
            )}
            {!canRetry && (
              <Button asChild variant="ghost">
                <Link to={`/events/${order.eventId}`}>{t('tickets:order.eventLink')}</Link>
              </Button>
            )}
          </div>
        </section>

        <section aria-labelledby="order-summary" className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 id="order-summary" className="font-semibold text-slate-950 dark:text-white">{t('tickets:order.summary')}</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {order.lines.map((line) => (
              <li key={line.ticketTypeId} className="flex justify-between gap-4">
                <span>{t('tickets:order.lineItem', { quantity: line.quantity, name: line.ticketTypeName })}</span>
                <span className="tabular-nums">{formatCurrency(line.unitPrice * line.quantity, order.currency)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex justify-between border-t border-slate-200 pt-3 font-semibold dark:border-slate-800">
            <span>{t('tickets:order.total')}</span>
            <span className="tabular-nums">{formatCurrency(order.totalAmount, order.currency)}</span>
          </div>
        </section>
      </div>
    </PublicShell>
  )
}
