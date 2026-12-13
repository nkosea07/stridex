import AsyncStorage from '@react-native-async-storage/async-storage';
import type { MyTicket, TicketCode } from '@/types';

const WALLET_PREFIX = 'ticket_wallet:';
const KEEP_AFTER_END_MS = 12 * 60 * 60 * 1000;

export interface WalletCache {
  savedAt: string;
  tickets: MyTicket[];
  images: Record<string, string>;
}

export interface WalletSources {
  fetchTickets: () => Promise<MyTicket[]>;
  fetchCode: (ticketId: string) => Promise<TicketCode>;
}

export function walletKey(userId: string) {
  return `${WALLET_PREFIX}${userId}`;
}

function isWallet(value: unknown): value is WalletCache {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<WalletCache>;
  return typeof candidate.savedAt === 'string' && Array.isArray(candidate.tickets)
    && !!candidate.images && typeof candidate.images === 'object';
}

export function isUpcoming(ticket: MyTicket, now = Date.now()) {
  return Date.parse(ticket.eventEndsAt) + KEEP_AFTER_END_MS > now;
}

export async function readWallet(userId: string): Promise<WalletCache | null> {
  const raw = await AsyncStorage.getItem(walletKey(userId)).catch(() => null);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isWallet(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function syncWallet(userId: string, sources: WalletSources, now = Date.now()): Promise<WalletCache> {
  const previous = await readWallet(userId);
  const tickets = await sources.fetchTickets();
  const wanted = tickets.filter((ticket) => ticket.code && ticket.status !== 'VOID' && isUpcoming(ticket, now));
  const entries = await Promise.all(wanted.map(async (ticket) => {
    const code = ticket.code as string;
    const cached = previous?.images[code];
    if (cached) return [code, cached] as const;
    const fetched = await sources.fetchCode(ticket.id).catch(() => null);
    return fetched && fetched.code === code ? [code, fetched.imagePngBase64] as const : null;
  }));
  const wallet: WalletCache = {
    savedAt: new Date(now).toISOString(),
    tickets,
    images: Object.fromEntries(entries.filter((entry): entry is readonly [string, string] => entry !== null)),
  };
  await AsyncStorage.setItem(walletKey(userId), JSON.stringify(wallet));
  return wallet;
}

export function ticketImage(wallet: WalletCache | null, ticket: MyTicket) {
  return ticket.code ? wallet?.images[ticket.code] ?? null : null;
}

export function splitTickets(tickets: MyTicket[], now = Date.now()) {
  const byStart = (a: MyTicket, b: MyTicket) => Date.parse(a.eventStartsAt) - Date.parse(b.eventStartsAt);
  return {
    upcoming: tickets.filter((ticket) => isUpcoming(ticket, now)).sort(byStart),
    past: tickets.filter((ticket) => !isUpcoming(ticket, now)).sort((a, b) => byStart(b, a)),
  };
}

export async function clearTicketWallets() {
  const keys = await AsyncStorage.getAllKeys();
  const wallets = keys.filter((key) => key.startsWith(WALLET_PREFIX));
  if (wallets.length) await AsyncStorage.multiRemove(wallets);
}
