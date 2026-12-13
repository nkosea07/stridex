import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Loader2, Minus, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/contexts/AuthContext'
import { ticketingPublicApi } from '@/lib/api'
import { formatCurrency } from '@/lib/format'
import { formatEventTime, isSafeCheckoutUrl, newIdempotencyKey, orderTotal, quantityBounds, stepQuantity } from '@/lib/ticketing'
import { ticketingErrorMessage } from '@/components/ticketing/ticketingErrors'
import type { PublicEvent, PublicTicketType } from '@/types'

function TicketTypeRow({ type, event, quantity, disabled, onChange }: {
  type: PublicTicketType
  event: PublicEvent
  quantity: number
  disabled: boolean
  onChange: (value: number) => void
}) {
  const { t } = useTranslation()
  const bounds = quantityBounds(type)
  const selectable = event.salesOpen && bounds.available && !disabled
  const notYetOpen = type.salesStart && new Date(type.salesStart) > new Date()
  const unavailable = type.soldOut ? t('tickets:checkout.soldOut')
    : notYetOpen && type.salesStart ? t('tickets:checkout.opensAt', { time: formatEventTime(type.salesStart, event.timezone) })
      : !type.onSale ? t('tickets:checkout.notOnSale') : null
  const details = [
    type.remaining != null && !type.soldOut && type.remaining <= 20 ? t('tickets:checkout.remaining', { count: type.remaining }) : null,
    type.minPerOrder > 1 ? t('tickets:checkout.minPerOrder', { min: type.minPerOrder }) : null,
    t('tickets:checkout.maxPerOrder', { max: bounds.max > 0 ? bounds.max : type.maxPerOrder }),
    type.zones.length ? t('tickets:checkout.zones', { zones: type.zones.join(', ') }) : null,
    type.onSale && type.salesEnd ? t('tickets:checkout.endsAt', { time: formatEventTime(type.salesEnd, event.timezone) }) : null,
  ].filter(Boolean)

  return (
    <li className="flex items-start justify-between gap-4 py-4">
      <div className="min-w-0 space-y-1">
        <p className="font-semibold text-slate-950 dark:text-white">{type.name}</p>
        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
          {type.price === 0 ? t('tickets:checkout.free') : formatCurrency(type.price, type.currency)}
        </p>
        {type.description && <p className="text-sm text-slate-600 dark:text-slate-300">{type.description}</p>}
        {details.map((detail) => <p key={detail} className="text-xs text-slate-500 dark:text-slate-400">{detail}</p>)}
      </div>
      {unavailable ? (
        <span className="shrink-0 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{unavailable}</span>
      ) : (
        <div className="flex shrink-0 items-center gap-2" role="group" aria-label={t('tickets:checkout.quantity', { name: type.name })}>
          <Button type="button" size="icon" variant="outline" className="h-9 w-9 rounded-full"
            aria-label={t('tickets:checkout.decrease', { name: type.name })}
            disabled={!selectable || quantity === 0} onClick={() => onChange(stepQuantity(quantity, -1, bounds))}>
            <Minus className="h-4 w-4" aria-hidden="true" />
          </Button>
          <output aria-live="polite" className="w-6 text-center text-base font-semibold tabular-nums">{quantity}</output>
          <Button type="button" size="icon" variant="outline" className="h-9 w-9 rounded-full"
            aria-label={t('tickets:checkout.increase', { name: type.name })}
            disabled={!selectable || quantity >= bounds.max} onClick={() => onChange(stepQuantity(quantity, 1, bounds))}>
            <Plus className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      )}
    </li>
  )
}

export function TicketCheckout({ event, returnTo, onStale }: { event: PublicEvent; returnTo: string; onStale: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { isAuthenticated } = useAuth()
  const [quantities, setQuantities] = useState<Record<string, number>>({})
  const [busy, setBusy] = useState(false)
  const [redirecting, setRedirecting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const attempt = useRef<{ signature: string; key: string } | null>(null)

  const lines = useMemo(() => event.ticketTypes
    .filter((type) => (quantities[type.id] ?? 0) > 0)
    .map((type) => ({ ticketTypeId: type.id, quantity: quantities[type.id] })), [event.ticketTypes, quantities])
  const count = lines.reduce((sum, line) => sum + line.quantity, 0)
  const total = orderTotal(event.ticketTypes, quantities)

  const checkout = async () => {
    if (!lines.length || busy) return
    const signature = JSON.stringify(lines)
    if (attempt.current?.signature !== signature) attempt.current = { signature, key: newIdempotencyKey() }
    setBusy(true)
    setError(null)
    try {
      const order = await ticketingPublicApi.createOrder(event.id, { idempotencyKey: attempt.current.key, lines })
      if (order.status === 'PENDING_PAYMENT') {
        if (isSafeCheckoutUrl(order.checkoutUrl)) {
          setRedirecting(true)
          window.location.assign(order.checkoutUrl as string)
          return
        }
        toast.error(t('tickets:checkout.badCheckout'))
      }
      navigate(`/tickets/orders/${order.id}`)
    } catch (checkoutError) {
      setError(ticketingErrorMessage(checkoutError, t, 'tickets:checkout.failed', 'tickets:errors'))
      onStale()
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="ticket-checkout-title" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <h2 id="ticket-checkout-title" className="text-lg font-semibold text-slate-950 dark:text-white">{t('tickets:checkout.title')}</h2>
      {!event.ticketTypes.length ? (
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">{t('tickets:checkout.noTypes')}</p>
      ) : (
        <ul className="divide-y divide-slate-200 dark:divide-slate-800">
          {event.ticketTypes.map((type) => (
            <TicketTypeRow key={type.id} type={type} event={event} quantity={quantities[type.id] ?? 0} disabled={busy || redirecting}
              onChange={(value) => setQuantities((current) => ({ ...current, [type.id]: value }))} />
          ))}
        </ul>
      )}

      {event.salesOpen && !!event.ticketTypes.length && (
        <div className="mt-2 space-y-4 border-t border-slate-200 pt-4 dark:border-slate-800">
          <div className="flex items-baseline justify-between">
            <span className="text-sm text-slate-600 dark:text-slate-300">
              {t('tickets:checkout.total')}{count > 0 && <span className="ml-2 text-xs">({t('tickets:checkout.itemCount', { count })})</span>}
            </span>
            <span className="text-xl font-bold tabular-nums text-slate-950 dark:text-white">{formatCurrency(total, event.currency)}</span>
          </div>

          {error && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">{error}</p>
          )}

          {isAuthenticated ? (
            <>
              <Button type="button" size="lg" className="w-full bg-orange-500 font-semibold text-slate-950 hover:bg-orange-400"
                disabled={!count || busy || redirecting} onClick={() => void checkout()}>
                {(busy || redirecting) && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                {redirecting ? t('tickets:checkout.redirecting') : busy ? t('tickets:checkout.processing')
                  : total > 0 ? t('tickets:checkout.pay') : t('tickets:checkout.getFree')}
              </Button>
              {total > 0 && <p className="text-xs text-slate-500 dark:text-slate-400">{t('tickets:checkout.holdNote')}</p>}
            </>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-slate-600 dark:text-slate-300">{t('tickets:checkout.signInPrompt')}</p>
              <div className="flex gap-2">
                <Button asChild className="flex-1 bg-slate-950 text-white hover:bg-slate-800 dark:bg-orange-400 dark:text-slate-950 dark:hover:bg-orange-300">
                  <Link to="/login" state={{ from: returnTo }}>{t('tickets:checkout.signIn')}</Link>
                </Button>
                <Button asChild variant="outline" className="flex-1">
                  <Link to="/register" state={{ from: returnTo }}>{t('tickets:checkout.createAccount')}</Link>
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
