import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { formatCurrency, formatEventTime } from '@/lib/format';
import {
  checkoutErrorKey, isSafeCheckoutUrl, newCheckoutKey, orderLines, orderTotal, quantityBounds, stepQuantity,
} from '@/lib/ticketCheckout';
import { useTheme } from '@/contexts/theme';
import { useAuthStore } from '@/store/auth';
import type { AppColors } from '@/constants/Colors';
import type { PublicEvent, PublicTicketType } from '@/types';

function closedKey(event: PublicEvent) {
  if (event.salesOpen) return null;
  if (event.status === 'CANCELLED') return 'mobile:events.detail.cancelled';
  if (event.status === 'COMPLETED') return 'mobile:events.detail.ended';
  return 'mobile:events.detail.salesClosed';
}

function TicketRow({ type, event, quantity, disabled, onChange }: {
  type: PublicTicketType;
  event: PublicEvent;
  quantity: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  const { colors, styles } = useStyles();
  const { t } = useTranslation();
  const bounds = quantityBounds(type);
  const selectable = event.salesOpen && bounds.available && !disabled;
  const notYetOpen = type.salesStart && new Date(type.salesStart) > new Date();
  const unavailable = type.soldOut ? t('mobile:checkout.soldOut')
    : notYetOpen && type.salesStart ? t('mobile:checkout.opensAt', { time: formatEventTime(type.salesStart, event.timezone) })
      : !type.onSale ? t('mobile:checkout.notOnSale') : null;
  const details = [
    type.remaining != null && !type.soldOut && type.remaining <= 20 ? t('mobile:checkout.remaining', { count: type.remaining }) : null,
    type.minPerOrder > 1 ? t('mobile:checkout.minPerOrder', { min: type.minPerOrder }) : null,
    type.zones.length ? t('mobile:checkout.zones', { zones: type.zones.join(', ') }) : null,
  ].filter((value): value is string => Boolean(value));

  return (
    <View style={styles.ticketRow}>
      <View style={styles.ticketInfo}>
        <Text style={styles.ticketName}>{type.name}</Text>
        <Text style={styles.ticketPrice}>{type.price === 0 ? t('mobile:checkout.free') : formatCurrency(type.price, type.currency)}</Text>
        {type.description ? <Text style={styles.muted}>{type.description}</Text> : null}
        {details.map((detail) => <Text key={detail} style={styles.small}>{detail}</Text>)}
      </View>
      {unavailable ? (
        <Text style={styles.unavailable}>{unavailable}</Text>
      ) : (
        <View style={styles.stepper} accessibilityLabel={t('mobile:checkout.quantity', { name: type.name })}>
          <TouchableOpacity style={[styles.stepButton, (!selectable || quantity === 0) && styles.disabled]}
            disabled={!selectable || quantity === 0} onPress={() => onChange(stepQuantity(quantity, -1, bounds))}
            accessibilityRole="button" accessibilityLabel={t('mobile:checkout.decrease', { name: type.name })}>
            <Ionicons name="remove" size={18} color={colors.primary} />
          </TouchableOpacity>
          <Text style={styles.quantity} accessibilityLiveRegion="polite">{quantity}</Text>
          <TouchableOpacity style={[styles.stepButton, (!selectable || quantity >= bounds.max) && styles.disabled]}
            disabled={!selectable || quantity >= bounds.max} onPress={() => onChange(stepQuantity(quantity, 1, bounds))}
            accessibilityRole="button" accessibilityLabel={t('mobile:checkout.increase', { name: type.name })}>
            <Ionicons name="add" size={18} color={colors.primary} />
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

export default function EventScreen() {
  const { colors, styles } = useStyles();
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { isAuthenticated } = useAuthStore();
  const [event, setEvent] = useState<PublicEvent | null>(null);
  const [loadError, setLoadError] = useState<'missing' | 'failed' | null>(null);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const attempt = useRef<{ signature: string; key: string } | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setLoadError(null);
    try {
      setEvent(await api.getPublicEvent(id));
    } catch (loadFailure) {
      const status = (loadFailure as { status?: number } | null)?.status;
      setLoadError(status === 404 ? 'missing' : 'failed');
    }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  if (!event) {
    return (
      <View style={styles.center}>
        {loadError ? (
          <>
            <Text style={styles.muted}>{loadError === 'missing' ? t('mobile:events.detail.notFound') : t('mobile:events.detail.loadFailed')}</Text>
            {loadError === 'failed' ? (
              <TouchableOpacity onPress={() => void load()} accessibilityRole="button">
                <Text style={styles.link}>{t('mobile:events.retry')}</Text>
              </TouchableOpacity>
            ) : null}
          </>
        ) : <ActivityIndicator size="large" color={colors.primary} />}
      </View>
    );
  }

  const lines = orderLines(event.ticketTypes, quantities);
  const count = lines.reduce((sum, line) => sum + line.quantity, 0);
  const total = orderTotal(event.ticketTypes, quantities);
  const closed = closedKey(event);
  const address = [event.venueName, event.venueAddress, event.city, event.country].filter(Boolean).join(', ');

  const checkout = async () => {
    if (!lines.length || busy) return;
    const signature = JSON.stringify(lines);
    if (attempt.current?.signature !== signature) attempt.current = { signature, key: newCheckoutKey() };
    setBusy(true);
    setError(null);
    try {
      const order = await api.createTicketOrder(event.id, attempt.current.key, lines);
      if (order.status === 'PENDING_PAYMENT') {
        if (isSafeCheckoutUrl(order.checkoutUrl)) {
          await WebBrowser.openBrowserAsync(order.checkoutUrl as string);
        } else {
          Alert.alert(t('mobile:checkout.title'), t('mobile:checkout.badCheckout'));
        }
      }
      router.replace(`/ticket-order/${order.id}`);
    } catch (checkoutError) {
      setError(t(checkoutErrorKey(checkoutError)));
      void load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.category}>{event.category.name}</Text>
      <Text style={styles.title} accessibilityRole="header">{event.name}</Text>
      <View style={styles.row}>
        <Ionicons name="calendar-outline" size={16} color={colors.subText} />
        <Text style={styles.muted}>{formatEventTime(event.startsAt, event.timezone)}</Text>
      </View>
      <Text style={styles.small}>{t('mobile:events.detail.timezoneNote', { timezone: event.timezone })}</Text>
      {address ? (
        <View style={styles.row}>
          <Ionicons name="location-outline" size={16} color={colors.subText} />
          <Text style={styles.muted}>{address}</Text>
        </View>
      ) : null}

      {closed ? <Text style={styles.notice} accessibilityRole="alert">{t(closed)}</Text> : null}
      {event.description ? <Text style={styles.body}>{event.description}</Text> : null}
      {event.raceId ? (
        <TouchableOpacity style={styles.secondaryButton} onPress={() => router.push(`/race-live/${event.raceId}`)} accessibilityRole="button">
          <Ionicons name="radio-outline" size={18} color={colors.primary} />
          <Text style={styles.secondaryText}>{t('mobile:events.detail.raceLink')}</Text>
        </TouchableOpacity>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.cardTitle} accessibilityRole="header">{t('mobile:checkout.title')}</Text>
        {event.ticketTypes.length === 0 ? (
          <Text style={styles.muted}>{t('mobile:checkout.noTypes')}</Text>
        ) : event.ticketTypes.map((type) => (
          <TicketRow key={type.id} type={type} event={event} quantity={quantities[type.id] ?? 0} disabled={busy}
            onChange={(value) => setQuantities((current) => ({ ...current, [type.id]: value }))} />
        ))}

        {event.salesOpen && event.ticketTypes.length > 0 ? (
          <View style={styles.footer}>
            <View style={styles.totalRow}>
              <Text style={styles.muted}>
                {count > 0 ? t('mobile:checkout.totalWithCount', { count }) : t('mobile:checkout.total')}
              </Text>
              <Text style={styles.total}>{formatCurrency(total, event.currency)}</Text>
            </View>
            {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
            {isAuthenticated ? (
              <>
                <TouchableOpacity style={[styles.primaryButton, (!count || busy) && styles.disabled]} disabled={!count || busy}
                  onPress={() => void checkout()} accessibilityRole="button">
                  {busy ? <ActivityIndicator color={colors.onPrimary} /> : (
                    <Text style={styles.primaryText}>{total > 0 ? t('mobile:checkout.pay') : t('mobile:checkout.getFree')}</Text>
                  )}
                </TouchableOpacity>
                {total > 0 ? <Text style={styles.small}>{t('mobile:checkout.holdNote')}</Text> : null}
              </>
            ) : (
              <>
                <Text style={styles.muted}>{t('mobile:checkout.signInPrompt')}</Text>
                <TouchableOpacity style={styles.primaryButton} accessibilityRole="button"
                  onPress={() => router.push({ pathname: '/(auth)/login', params: { returnTo: `/event/${event.id}` } })}>
                  <Text style={styles.primaryText}>{t('mobile:checkout.signIn')}</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        ) : null}
      </View>
    </ScrollView>
  );
}

function createStyles(colors: AppColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { padding: 20, gap: 8, paddingBottom: 40 },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, backgroundColor: colors.background },
    category: { color: colors.primary, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
    title: { fontSize: 26, fontWeight: '800', color: colors.text },
    row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    muted: { color: colors.subText, flexShrink: 1 },
    small: { color: colors.mutedText, fontSize: 12 },
    body: { color: colors.text, fontSize: 15, lineHeight: 22, marginTop: 8 },
    link: { color: colors.primary, fontWeight: '700' },
    notice: { marginTop: 8, borderRadius: 12, padding: 12, backgroundColor: colors.warningSurface, color: colors.warningText, fontWeight: '600' },
    card: { marginTop: 12, gap: 4, backgroundColor: colors.cardBackground, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: colors.border },
    cardTitle: { fontSize: 18, fontWeight: '700', color: colors.text, marginBottom: 4 },
    ticketRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
    ticketInfo: { flex: 1, gap: 2 },
    ticketName: { fontSize: 16, fontWeight: '700', color: colors.text },
    ticketPrice: { color: colors.text, fontWeight: '600' },
    unavailable: { overflow: 'hidden', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: colors.surfaceMuted, color: colors.subText, fontSize: 12, fontWeight: '700', maxWidth: 140, textAlign: 'center' },
    stepper: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    stepButton: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
    quantity: { minWidth: 20, textAlign: 'center', fontSize: 16, fontWeight: '700', color: colors.text },
    footer: { gap: 10, paddingTop: 12 },
    totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
    total: { fontSize: 20, fontWeight: '800', color: colors.text },
    error: { color: colors.dangerText },
    primaryButton: { minHeight: 52, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primaryButton, borderRadius: 12, padding: 14 },
    primaryText: { color: colors.onPrimary, fontWeight: '700', fontSize: 16 },
    secondaryButton: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.primary, borderRadius: 12, padding: 12, marginTop: 8 },
    secondaryText: { color: colors.primary, fontWeight: '700' },
    disabled: { opacity: 0.45 },
  });
}

function useStyles() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
