import { useCallback, useState } from 'react';
import { ActivityIndicator, RefreshControl, SectionList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { formatDateTime, formatEventTime } from '@/lib/format';
import { readWallet, splitTickets, syncWallet, ticketImage, type WalletCache } from '@/lib/ticketWallet';
import { useAuthStore } from '@/store/auth';
import type { MyTicket } from '@/types';

const walletSources = {
  fetchTickets: () => api.getMyTickets(),
  fetchCode: (ticketId: string) => api.getMyTicketCode(ticketId),
};

export default function TicketsScreen() {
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
    return <View style={styles.center}><ActivityIndicator size="large" color="#0F766E" /></View>;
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
                <Ionicons name="cloud-done-outline" size={14} color="#0F766E" />
                <Text style={styles.savedText}>{t('mobile:tickets.savedOffline')}</Text>
              </View>
            ) : null}
          </View>
        </View>
        <Ionicons name="qr-code-outline" size={28} color="#0F172A" />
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
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor="#0F766E" />}
      renderSectionHeader={({ section }) => <Text style={styles.sectionTitle} accessibilityRole="header">{section.title}</Text>}
      stickySectionHeadersEnabled={false}
      ListHeaderComponent={
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">{t('mobile:tickets.title')}</Text>
          <Text style={styles.muted}>{t('mobile:tickets.subtitle')}</Text>
          {offline ? (
            <View style={styles.notice} accessibilityRole="alert">
              <Ionicons name="cloud-offline-outline" size={18} color="#92400E" />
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
          <Ionicons name="ticket-outline" size={48} color="#94A3B8" />
          <Text style={styles.muted}>{t('mobile:tickets.empty')}</Text>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  content: { padding: 20, gap: 12 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16, backgroundColor: '#F8FAFC' },
  header: { gap: 6, marginBottom: 8 },
  title: { fontSize: 26, fontWeight: '800', color: '#0F172A' },
  muted: { color: '#64748B' },
  sectionTitle: { marginTop: 12, marginBottom: 4, fontSize: 13, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', color: '#64748B' },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, marginBottom: 10, borderWidth: 1, borderColor: '#E2E8F0' },
  cardBody: { flex: 1, gap: 4 },
  eventName: { fontSize: 17, fontWeight: '700', color: '#0F172A' },
  detail: { color: '#334155' },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  badge: { overflow: 'hidden', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2, fontSize: 12, fontWeight: '700' },
  badgeValid: { backgroundColor: '#DCFCE7', color: '#166534' },
  badgeMuted: { backgroundColor: '#E2E8F0', color: '#334155' },
  savedRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  savedText: { color: '#0F766E', fontSize: 12, fontWeight: '600' },
  notice: { flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: '#FEF3C7', borderRadius: 12, padding: 12, marginTop: 8 },
  noticeText: { flex: 1, color: '#92400E' },
  empty: { alignItems: 'center', gap: 12, paddingVertical: 48 },
  button: { backgroundColor: '#0F766E', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 20 },
  buttonText: { color: '#FFFFFF', fontWeight: '700' },
});
