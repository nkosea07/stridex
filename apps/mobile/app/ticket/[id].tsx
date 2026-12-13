import { useCallback, useState, useMemo } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { formatEventTime } from '@/lib/format';
import { readWallet, syncWallet, ticketImage, type WalletCache } from '@/lib/ticketWallet';
import { useAuthStore } from '@/store/auth';
import { useTheme } from '@/contexts/theme';
import type { AppColors } from '@/constants/Colors';

export default function TicketScreen() {
  const { colors, styles } = useStyles();
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuthStore();
  const [wallet, setWallet] = useState<WalletCache | null>(null);
  const [loading, setLoading] = useState(true);

  useFocusEffect(useCallback(() => {
    const userId = user?.id;
    if (!userId) return;
    let active = true;
    void (async () => {
      const cached = await readWallet(userId);
      if (!active) return;
      setWallet(cached);
      const ticket = cached?.tickets.find((item) => item.id === id);
      if (!ticket || !ticketImage(cached, ticket)) {
        const fresh = await syncWallet(userId, {
          fetchTickets: () => api.getMyTickets(),
          fetchCode: (ticketId) => api.getMyTicketCode(ticketId),
        }).catch(() => null);
        if (active && fresh) setWallet(fresh);
      }
      if (active) setLoading(false);
    })();
    return () => { active = false; };
  }, [id, user?.id]));

  const ticket = wallet?.tickets.find((item) => item.id === id);
  const image = ticket ? ticketImage(wallet, ticket) : null;

  if (loading && !ticket) {
    return <View style={styles.center}><ActivityIndicator size="large" color={colors.primary} /></View>;
  }

  if (!ticket) {
    return <View style={styles.center}><Text style={styles.muted}>{t('mobile:tickets.notFound')}</Text></View>;
  }

  const place = [ticket.venueName, ticket.city].filter(Boolean).join(', ');
  const rows = [
    { label: t('mobile:tickets.holder'), value: ticket.holderName },
    { label: t('mobile:tickets.type'), value: ticket.ticketTypeName },
    { label: t('mobile:tickets.access'), value: ticket.zones.length ? ticket.zones.join(', ') : t('mobile:tickets.generalAccess') },
    { label: t('mobile:tickets.status.label'), value: t(`mobile:tickets.status.${ticket.status}`) },
  ];

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title} accessibilityRole="header">{ticket.eventName}</Text>
      <Text style={styles.muted}>{formatEventTime(ticket.eventStartsAt, ticket.timezone)}</Text>
      {place ? <Text style={styles.muted}>{place}</Text> : null}

      <View style={styles.codeCard}>
        {image ? (
          <Image source={{ uri: `data:image/png;base64,${image}` }} style={styles.code} resizeMode="contain"
            accessibilityLabel={t('mobile:tickets.codeAlt', { holder: ticket.holderName })} />
        ) : (
          <View style={styles.codeMissing} accessibilityRole="alert">
            <Ionicons name="cloud-offline-outline" size={36} color={colors.warningText} />
            <Text style={styles.codeMissingText}>{t('mobile:tickets.codeMissing')}</Text>
          </View>
        )}
        {ticket.checkedInAt ? (
          <Text style={styles.checkedIn}>{t('mobile:tickets.checkedInAt', { time: formatEventTime(ticket.checkedInAt, ticket.timezone) })}</Text>
        ) : (
          <Text style={styles.hint}>{t('mobile:tickets.codeHint')}</Text>
        )}
      </View>

      <View style={styles.details}>
        {rows.map((row) => (
          <View key={row.label} style={styles.row}>
            <Text style={styles.rowLabel}>{row.label}</Text>
            <Text style={styles.rowValue}>{row.value}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function createStyles(colors: AppColors) {
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 8 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: colors.background },
  title: { fontSize: 24, fontWeight: '800', color: colors.text },
  muted: { color: colors.subText },
  codeCard: { alignItems: 'center', gap: 12, backgroundColor: colors.cardBackground, borderRadius: 20, padding: 20, marginTop: 12, borderWidth: 1, borderColor: colors.border },
  code: { width: 280, height: 280, backgroundColor: '#FFFFFF', borderRadius: 12 },
  codeMissing: { width: 280, height: 200, alignItems: 'center', justifyContent: 'center', gap: 12, borderRadius: 16, backgroundColor: colors.warningSurface, padding: 16 },
  codeMissingText: { color: colors.warningText, textAlign: 'center' },
  hint: { color: colors.subText, textAlign: 'center' },
  checkedIn: { color: colors.successText, fontWeight: '700', textAlign: 'center' },
  details: { backgroundColor: colors.cardBackground, borderRadius: 16, padding: 16, marginTop: 12, gap: 12, borderWidth: 1, borderColor: colors.border },
  row: { gap: 2 },
  rowLabel: { color: colors.subText, fontSize: 13 },
  rowValue: { color: colors.text, fontSize: 16, fontWeight: '600' },
});
}

function useStyles() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
