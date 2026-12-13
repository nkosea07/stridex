import { useCallback, useState, useMemo } from 'react';
import { ActivityIndicator, RefreshControl, SectionList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { formatDateTime, formatEventTime } from '@/lib/format';
import { readWallet, splitTickets, syncWallet, ticketImage, type WalletCache } from '@/lib/ticketWallet';
import { useAuthStore } from '@/store/auth';
import type { MyTicket } from '@/types';
import { useTheme } from '@/contexts/theme';
import type { AppColors } from '@/constants/Colors';

const walletSources = {
  fetchTickets: () => api.getMyTickets(),
  fetchCode: (ticketId: string) => api.getMyTicketCode(ticketId),
};

export default function TicketsScreen() {
  const { colors, styles } = useStyles();
  const { t } = useTranslation();
  const { user, isAuthenticated } = useAuthStore();
  const [wallet, setWallet] = useState<WalletCache | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [offline, setOffline] = useState(false);

  useFocusEffect(useCallback(() => {
    const userId = user?.id;
    if (!userId) return;
    let active = true;
    void (async () => {
      const cached = await readWallet(userId);
      if (!active) return;
      if (cached) setWallet(cached);
      setLoading(!cached);
      try {
        const fresh = await syncWallet(userId, walletSources);
        if (active) { setWallet(fresh); setOffline(false); }
      } catch {
        if (active) setOffline(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [user?.id]));

  const refresh = async () => {
    if (!user?.id) return;
    setRefreshing(true);
    try {
      setWallet(await syncWallet(user.id, walletSources));
      setOffline(false);
    } catch {
      setOffline(true);
    } finally {
      setRefreshing(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>{t('mobile:tickets.signIn')}</Text>
        <TouchableOpacity style={styles.button} onPress={() => router.push('/(auth)/login')} accessibilityRole="button">
          <Text style={styles.buttonText}>{t('mobile:tickets.signInButton')}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (loading) {
    return <View style={styles.center}><ActivityIndicator size="large" color={colors.primary} /></View>;
  }

  const { upcoming, past } = splitTickets(wallet?.tickets ?? []);
  const sections = [
    { key: 'upcoming', title: t('mobile:tickets.upcoming'), data: upcoming },
    { key: 'past', title: t('mobile:tickets.past'), data: past },
  ].filter((section) => section.data.length > 0);

  const renderTicket = ({ item }: { item: MyTicket }) => {
    const saved = Boolean(ticketImage(wallet, item));
    return (
      <TouchableOpacity style={styles.card} onPress={() => router.push(`/ticket/${item.id}`)} accessibilityRole="button"
        accessibilityLabel={t('mobile:tickets.openTicket', { type: item.ticketTypeName, event: item.eventName })}>
        <View style={styles.cardBody}>
          <Text style={styles.eventName}>{item.eventName}</Text>
          <Text style={styles.muted}>{formatEventTime(item.eventStartsAt, item.timezone)}</Text>
          <Text style={styles.detail}>{t('mobile:tickets.typeAndHolder', { type: item.ticketTypeName, holder: item.holderName })}</Text>
          <View style={styles.badges}>
            <Text style={[styles.badge, item.status === 'VALID' ? styles.badgeValid : styles.badgeMuted]}>
              {t(`mobile:tickets.status.${item.status}`)}
            </Text>
            {saved ? (
              <View style={styles.savedRow}>
                <Ionicons name="cloud-done-outline" size={14} color={colors.primary} />
                <Text style={styles.savedText}>{t('mobile:tickets.savedOffline')}</Text>
              </View>
            ) : null}
          </View>
        </View>
        <Ionicons name="qr-code-outline" size={28} color={colors.text} />
      </TouchableOpacity>
    );
  };

  return (
    <SectionList
      style={styles.container}
      contentContainerStyle={styles.content}
      sections={sections}
      keyExtractor={(item) => item.id}
      renderItem={renderTicket}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.primary} />}
      renderSectionHeader={({ section }) => <Text style={styles.sectionTitle} accessibilityRole="header">{section.title}</Text>}
      stickySectionHeadersEnabled={false}
      ListHeaderComponent={
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">{t('mobile:tickets.title')}</Text>
          <Text style={styles.muted}>{t('mobile:tickets.subtitle')}</Text>
          <TouchableOpacity style={styles.eventsLink} onPress={() => router.push('/events')} accessibilityRole="button">
            <Ionicons name="calendar-outline" size={16} color={colors.primary} />
            <Text style={styles.eventsLinkText}>{t('mobile:tickets.browse')}</Text>
          </TouchableOpacity>
          {offline ? (
            <View style={styles.notice} accessibilityRole="alert">
              <Ionicons name="cloud-offline-outline" size={18} color={colors.warningText} />
              <Text style={styles.noticeText}>
                {wallet
                  ? t('mobile:tickets.offlineSaved', { time: formatDateTime(wallet.savedAt) })
                  : t('mobile:tickets.offlineEmpty')}
              </Text>
            </View>
          ) : null}
        </View>
      }
      ListEmptyComponent={offline && !wallet ? null : (
        <View style={styles.empty}>
          <Ionicons name="ticket-outline" size={48} color={colors.mutedText} />
          <Text style={styles.muted}>{t('mobile:tickets.empty')}</Text>
          <TouchableOpacity style={styles.button} onPress={() => router.push('/events')} accessibilityRole="button">
            <Text style={styles.buttonText}>{t('mobile:tickets.browse')}</Text>
          </TouchableOpacity>
        </View>
      )}
    />
  );
}

function createStyles(colors: AppColors) {
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 12 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.background },
  header: { gap: 6, marginBottom: 8 },
  title: { fontSize: 26, fontWeight: '800', color: colors.text },
  muted: { color: colors.subText },
  sectionTitle: { marginTop: 12, marginBottom: 4, fontSize: 13, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', color: colors.subText },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.cardBackground, borderRadius: 16, padding: 16, marginBottom: 10, borderWidth: 1, borderColor: colors.border },
  cardBody: { flex: 1, gap: 4 },
  eventName: { fontSize: 17, fontWeight: '700', color: colors.text },
  detail: { color: colors.text },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  badge: { overflow: 'hidden', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2, fontSize: 12, fontWeight: '700' },
  badgeValid: { backgroundColor: colors.successSurface, color: colors.successText },
  badgeMuted: { backgroundColor: colors.surfaceMuted, color: colors.text },
  savedRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  savedText: { color: colors.primary, fontSize: 12, fontWeight: '600' },
  notice: { flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: colors.warningSurface, borderRadius: 12, padding: 12, marginTop: 8 },
  noticeText: { flex: 1, color: colors.warningText },
  empty: { alignItems: 'center', gap: 12, paddingVertical: 48 },
  eventsLink: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 4 },
  eventsLinkText: { color: colors.primary, fontWeight: '700' },
  button: { backgroundColor: colors.primaryButton, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 20 },
  buttonText: { color: colors.onPrimary, fontWeight: '700' },
});
}

function useStyles() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
