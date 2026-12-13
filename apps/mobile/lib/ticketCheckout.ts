import type { PublicTicketType, TicketOrderLineInput } from '@/types';
import { createInstallId } from './installId';

const KNOWN_ERROR_CODES = new Set([
  'TICKET_BUYER_NOT_VERIFIED',
  'TICKET_ORDER_DUPLICATE_TYPE',
  'TICKET_ORDER_KEY_REUSED',
  'TICKET_ORDER_TOO_LARGE',
  'TICKET_PAYMENTS_UNAVAILABLE',
  'TICKET_SALES_CLOSED',
  'TICKET_TOO_MANY_PENDING_ORDERS',
  'TICKET_TYPE_ACCOUNT_LIMIT',
  'TICKET_TYPE_NOT_ON_SALE',
  'TICKET_TYPE_ORDER_LIMIT',
  'TICKET_TYPE_SALES_WINDOW',
  'TICKET_TYPE_SOLD_OUT',
]);

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '10.0.2.2']);

export function quantityBounds(type: PublicTicketType) {
  const max = type.remaining == null ? type.maxPerOrder : Math.min(type.maxPerOrder, type.remaining);
  const min = Math.max(1, type.minPerOrder);
  return { min, max, available: type.onSale && !type.soldOut && max >= min };
}

export function stepQuantity(current: number, delta: 1 | -1, bounds: { min: number; max: number }) {
  if (delta > 0) return current === 0 ? bounds.min : Math.min(current + 1, bounds.max);
  return current <= bounds.min ? 0 : current - 1;
}

export function orderLines(types: PublicTicketType[], quantities: Record<string, number>): TicketOrderLineInput[] {
  return types
    .filter((type) => (quantities[type.id] ?? 0) > 0)
    .map((type) => ({ ticketTypeId: type.id, quantity: quantities[type.id] }));
}

export function orderTotal(types: PublicTicketType[], quantities: Record<string, number>) {
  return types.reduce((sum, type) => sum + type.price * (quantities[type.id] ?? 0), 0);
}

export function newCheckoutKey(random: () => number = Math.random) {
  return `mobile-${createInstallId(random)}`;
}

export function isSafeCheckoutUrl(value: string | null | undefined) {
  if (!value) return false;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:') return true;
    return url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

export function checkoutErrorKey(error: unknown) {
  const candidate = error as { code?: unknown; isNetworkError?: unknown } | null;
  if (candidate?.isNetworkError) return 'mobile:checkout.errors.network';
  if (typeof candidate?.code === 'string' && KNOWN_ERROR_CODES.has(candidate.code)) {
    return `mobile:checkout.errors.${candidate.code}`;
  }
  return 'mobile:checkout.failed';
}

export function safeReturnPath(value: unknown) {
  return typeof value === 'string' && /^\/event\/[A-Za-z0-9-]+$/.test(value) ? value : null;
}
