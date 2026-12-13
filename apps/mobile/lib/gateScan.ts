import type { ScannableEvent, TicketScanResultCode } from '@/types';

const SCANNABLE_STATUSES = new Set(['ON_SALE', 'SALES_CLOSED']);
const SCAN_AFTER_END_MS = 12 * 60 * 60 * 1000;

export type ScanTone = 'admitted' | 'repeat' | 'refused';

export function scannableEvents(events: ScannableEvent[], now = Date.now()) {
  return events
    .filter((event) => SCANNABLE_STATUSES.has(event.status) && Date.parse(event.endsAt) + SCAN_AFTER_END_MS > now)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
}

export function scanTone(result: TicketScanResultCode): ScanTone {
  if (result === 'ADMITTED') return 'admitted';
  return result === 'ALREADY_ADMITTED' ? 'repeat' : 'refused';
}

export function createRepeatFilter(windowMs = 3000) {
  let last: { code: string; at: number } | null = null;
  return (code: string, now = Date.now()) => {
    const repeated = last !== null && last.code === code && now - last.at < windowMs;
    last = { code, at: now };
    return !repeated;
  };
}

export function normaliseManualCode(text: string) {
  return text.replace(/\s+/g, '');
}
