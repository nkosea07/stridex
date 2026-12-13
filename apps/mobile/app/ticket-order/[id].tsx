import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { formatCurrency, formatDateTime } from '@/lib/format';
import { isSafeCheckoutUrl } from '@/lib/ticketCheckout';
import { syncWallet } from '@/lib/ticketWallet';
import { useTheme } from '@/contexts/theme';
import { useAuthStore } from '@/store/auth';
import type { AppColors } from '@/constants/Colors';
import type { TicketOrder, TicketOrderStatus } from '@/types';

const POLL_MS = 5000;

const ICONS: Record<TicketOrderStatus, 'time-outline' | 'checkmark-circle' | 'close-circle' | 'alert-circle'> = {
  PENDING_PAYMENT: 'time-outline',
  PAID: 'checkmark-circle',
  EXPIRED: 'close-circle',
  FAILED: 'close-circle',
  PAID_UNFULFILLED: 'alert-circle',
};

function tone(status: TicketOrderStatus, colors: AppColors) {
  if (status === 'PAID') return colors.successText;
  if (status === 'FAILED') return colors.dangerText;
  if (status === 'EXPIRED') return colors.subText;
  return colors.warningText;
}

export default function TicketOrderScreen() {
  const { colors, styles } = useStyles();
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuthStore();
  const [order, setOrder] = useState<TicketOrder | null>(null);
  const [loadError, setLoadError] = useState<'missing' | 'failed' | null>(null);
  const [checking, setChecking] = useState(false);
  const [savedToPhone, setSavedToPhone] = useState(false);
  const saving = useRef(false);

  const check = useCallback(async () => {
    if (!id) return;
    setChecking(true);
    try {
      setOrder(await api.getTicketOrder(id, true));
      setLoadError(null);
    } catch (failure) {
      const status = (failure as { status?: number } | null)?.status;
      setLoadError(status === 404 || status === 403 ? 'missing' : 'failed');
    } finally {
      setChecking(false);
    }
  }, [id]);

  useEffect(() => { void check(); }, [check]);

  useEffect(() => {
    if (order?.status !== 'PENDING_PAYMENT') return;
    const timer = setInterval(() => { void check(); }, POLL_MS);
    return () => clearInterval(timer);
  }, [order?.status, check]);

  useEffect(() => {
    if (order?.status !== 'PAID' || !user?.id || saving.current) return;
    saving.current = true;
    syncWallet(user.id, { fetchTickets: () => api.getMyTickets(), fetchCode: (ticketId) => api.getMyTicketCode(ticketId) })
      .then(() => setSavedToPhone(true))
      .catch(() => { saving.current = false; });
  }, [order?.status, user?.id]);

  if (!order) {
    return (
      <View style={styles.center}>
        {loadError ? (
          <>
            <Text style={styles.muted}>{loadError === 'missing' ? t('mobile:ticketOrder.notFound') : t('mobile:ticketOrder.loadFailed')}</Text>
            {loadError === 'failed' ? (
              <TouchableOpacity onPress={() => void check()} accessibilityRole="button">
                <Text style={styles.link}>{t('mobile:ticketOrder.retry')}</Text>
              </TouchableOpacity>
            ) : null}
          </>
        ) : <ActivityIndicator size="large" color={colors.primary} />}
      </View>
    );
  }

  const statusColor = tone(order.status, colors);
  const retry = order.status === 'EXPIRED' || order.status === 'FAILED';
  const body = order.status === 'PENDING_PAYMENT' ? t('mobile:ticketOrder.pendingBody')
    : order.status === 'PAID' ? t('mobile:ticketOrder.paidBody', { count: order.tickets.length })
      : order.status === 'EXPIRED' ? t('mobile:ticketOrder.expiredBody')
        : order.status === 'FAILED' ? t('mobile:ticketOrder.failedBody') : t('mobile:ticketOrder.unfulfilledBody');

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.card} accessibilityLiveRegion="polite">
        <Text style={styles.muted}>{t('mobile:ticketOrder.orderFor', { event: order.eventName })}</Text>
        <View style={styles.statusRow}>
          <Ionicons name={ICONS[order.status]} size={30} color={statusColor} />
          <Text style={[styles.status, { color: statusColor }]} accessibilityRole="header">{t(`mobile:ticketOrder.status.${order.status}`)}</Text>
        </View>
        <Text style={styles.body}>{body}</Text>
        {order.status === 'PENDING_PAYMENT' ? (
          <Text style={styles.small}>{t('mobile:ticketOrder.pendingExpires', { time: formatDateTime(order.expiresAt) })}</Text>
        ) : null}
        {order.status === 'PAID' && savedToPhone ? (
          <View style={styles.row}>
            <Ionicons name="cloud-done-outline" size={16} color={colors.primary} />
            <Text style={styles.small}>{t('mobile:ticketOrder.savedToPhone')}</Text>
          </View>
        ) : null}

        <View style={styles.actions}>
          {order.status === 'PAID' ? (
            <TouchableOpacity style={styles.primaryButton} onPress={() => router.replace('/tickets')} accessibilityRole="button">
              <Text style={styles.primaryText}>{t('mobile:ticketOrder.viewTickets')}</Text>
            </TouchableOpacity>
          ) : null}
          {order.status === 'PENDING_PAYMENT' && isSafeCheckoutUrl(order.checkoutUrl) ? (
            <TouchableOpacity style={styles.primaryButton} accessibilityRole="button"
              onPress={() => { void WebBrowser.openBrowserAsync(order.checkoutUrl as string).then(() => check()); }}>
              <Text style={styles.primaryText}>{t('mobile:ticketOrder.resumePayment')}</Text>
            </TouchableOpacity>
          ) : null}
          {order.status === 'PENDING_PAYMENT' ? (
            <TouchableOpacity style={styles.secondaryButton} onPress={() => void check()} disabled={checking} accessibilityRole="button">
              {checking ? <ActivityIndicator color={colors.primary} /> : <Text style={styles.secondaryText}>{t('mobile:ticketOrder.checkNow')}</Text>}
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity style={retry ? styles.primaryButton : styles.linkButton} accessibilityRole="button"
            onPress={() => router.replace(`/event/${order.eventId}`)}>
            <Text style={retry ? styles.primaryText : styles.link}>
              {retry ? t('mobile:ticketOrder.tryAgain') : t('mobile:ticketOrder.eventLink')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle} accessibilityRole="header">{t('mobile:ticketOrder.summary')}</Text>
        {order.lines.map((line) => (
          <View key={line.ticketTypeId} style={styles.lineRow}>
            <Text style={styles.body}>{t('mobile:ticketOrder.lineItem', { quantity: line.quantity, name: line.ticketTypeName })}</Text>
            <Text style={styles.body}>{formatCurrency(line.unitPrice * line.quantity, order.currency)}</Text>
          </View>
        ))}
        <View style={[styles.lineRow, styles.totalRow]}>
          <Text style={styles.totalText}>{t('mobile:ticketOrder.total')}</Text>
          <Text style={styles.totalText}>{formatCurrency(order.totalAmount, order.currency)}</Text>
        </View>
      </View>
    </ScrollView>
  );
}

function createStyles(colors: AppColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { padding: 20, gap: 16 },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, backgroundColor: colors.background },
    card: { gap: 10, backgroundColor: colors.cardBackground, borderRadius: 16, padding: 18, borderWidth: 1, borderColor: colors.border },
    cardTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
    statusRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    status: { fontSize: 22, fontWeight: '800', flexShrink: 1 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    muted: { color: colors.subText },
    small: { color: colors.mutedText, fontSize: 13 },
    body: { color: colors.text, fontSize: 15, lineHeight: 21, flexShrink: 1 },
    link: { color: colors.primary, fontWeight: '700' },
    actions: { gap: 10, marginTop: 6 },
    primaryButton: { minHeight: 50, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primaryButton, borderRadius: 12, padding: 14 },
    primaryText: { color: colors.onPrimary, fontWeight: '700', fontSize: 16 },
    secondaryButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.primary, borderRadius: 12, padding: 12 },
    secondaryText: { color: colors.primary, fontWeight: '700' },
    linkButton: { alignItems: 'center', padding: 8 },
    lineRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
    totalRow: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 },
    totalText: { color: colors.text, fontWeight: '800', fontSize: 16 },
  });
}

function useStyles() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
