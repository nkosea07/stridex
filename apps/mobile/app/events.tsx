import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { formatCurrency, formatEventTime } from '@/lib/format';
import { useTheme } from '@/contexts/theme';
import type { AppColors } from '@/constants/Colors';
import type { EventCategory, PublicEventSummary } from '@/types';

export default function EventsScreen() {
  const { colors, styles } = useStyles();
  const { t } = useTranslation();
  const [categories, setCategories] = useState<EventCategory[]>([]);
  const [category, setCategory] = useState<string | null>(null);
  const [events, setEvents] = useState<PublicEventSummary[]>([]);
  const [page, setPage] = useState(0);
  const [last, setLast] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);
  const request = useRef(0);

  useEffect(() => {
    api.getEventCategories().then(setCategories).catch(() => setCategories([]));
  }, []);

  const load = useCallback(async (selected: string | null, nextPage: number) => {
    const sequence = ++request.current;
    setError(false);
    try {
      const result = await api.getPublicEvents(selected, nextPage);
      if (sequence !== request.current) return;
      setEvents((current) => (nextPage === 0 ? result.content : [...current, ...result.content]));
      setPage(result.number);
      setLast(result.last);
    } catch {
      if (sequence === request.current) setError(true);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    void load(category, 0).finally(() => setLoading(false));
  }, [category, load]);

  const refresh = async () => {
    setRefreshing(true);
    await load(category, 0);
    setRefreshing(false);
  };

  const loadMore = async () => {
    if (last || loadingMore) return;
    setLoadingMore(true);
    await load(category, page + 1);
    setLoadingMore(false);
  };

  const renderEvent = ({ item }: { item: PublicEventSummary }) => {
    const place = [item.venueName, item.city].filter(Boolean).join(', ');
    const statusKey = item.salesOpen ? 'onSale' : item.status === 'CANCELLED' ? 'cancelled' : item.status === 'COMPLETED' ? 'ended' : 'salesClosed';
    return (
      <TouchableOpacity style={styles.card} onPress={() => router.push(`/event/${item.id}`)} accessibilityRole="button"
        accessibilityLabel={t('mobile:events.open', { name: item.name, date: formatEventTime(item.startsAt, item.timezone) })}>
        <View style={styles.cardHeader}>
          <Text style={styles.category}>{item.category.name}</Text>
          <Text style={[styles.badge, item.salesOpen ? styles.badgeOpen : styles.badgeMuted]}>{t(`mobile:events.${statusKey}`)}</Text>
        </View>
        <Text style={styles.name}>{item.name}</Text>
        <View style={styles.row}>
          <Ionicons name="calendar-outline" size={16} color={colors.subText} />
          <Text style={styles.muted}>{formatEventTime(item.startsAt, item.timezone)}</Text>
        </View>
        {place ? (
          <View style={styles.row}>
            <Ionicons name="location-outline" size={16} color={colors.subText} />
            <Text style={styles.muted} numberOfLines={1}>{place}</Text>
          </View>
        ) : null}
        {item.fromPrice != null ? (
          <Text style={styles.price}>
            {item.fromPrice === 0 ? t('mobile:events.free') : t('mobile:events.from', { price: formatCurrency(item.fromPrice, item.currency) })}
          </Text>
        ) : null}
      </TouchableOpacity>
    );
  };

  const header = (
    <View style={styles.header}>
      <Text style={styles.title} accessibilityRole="header">{t('mobile:events.title')}</Text>
      <Text style={styles.muted}>{t('mobile:events.subtitle')}</Text>
      {categories.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}
          accessibilityLabel={t('mobile:events.categoriesLabel')}>
          {[null, ...categories.map((item) => item.code)].map((code) => {
            const active = code === category;
            const label = code ? categories.find((item) => item.code === code)?.name : t('mobile:events.allCategories');
            return (
              <TouchableOpacity key={code ?? 'all'} onPress={() => setCategory(code)} accessibilityRole="button"
                accessibilityState={{ selected: active }} style={[styles.chip, active && styles.chipActive]}>
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}
      {error && events.length === 0 ? (
        <View style={styles.notice} accessibilityRole="alert">
          <Text style={styles.noticeText}>{t('mobile:events.loadFailed')}</Text>
          <TouchableOpacity onPress={() => void refresh()} accessibilityRole="button">
            <Text style={styles.link}>{t('mobile:events.retry')}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );

  if (loading && events.length === 0) {
    return <View style={styles.center}><ActivityIndicator size="large" color={colors.primary} /></View>;
  }

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.content}
      data={events}
      keyExtractor={(item) => item.id}
      renderItem={renderEvent}
      ListHeaderComponent={header}
      ListEmptyComponent={error ? null : (
        <Text style={[styles.muted, styles.empty]}>{category ? t('mobile:events.emptyCategory') : t('mobile:events.empty')}</Text>
      )}
      ListFooterComponent={!last ? (
        <TouchableOpacity style={styles.moreButton} onPress={() => void loadMore()} disabled={loadingMore} accessibilityRole="button">
          {loadingMore ? <ActivityIndicator color={colors.primary} /> : <Text style={styles.link}>{t('mobile:events.loadMore')}</Text>}
        </TouchableOpacity>
      ) : null}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.primary} />}
    />
  );
}

function createStyles(colors: AppColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { padding: 20, gap: 12 },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
    header: { gap: 8, marginBottom: 4 },
    title: { fontSize: 26, fontWeight: '800', color: colors.text },
    muted: { color: colors.subText, flexShrink: 1 },
    empty: { textAlign: 'center', paddingVertical: 32 },
    chips: { gap: 8, paddingVertical: 8 },
    chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: colors.surfaceMuted },
    chipActive: { backgroundColor: colors.primaryButton },
    chipText: { color: colors.text, fontSize: 13 },
    chipTextActive: { color: colors.onPrimary, fontWeight: '700' },
    card: { gap: 6, backgroundColor: colors.cardBackground, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: colors.border },
    cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    category: { color: colors.primary, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
    badge: { overflow: 'hidden', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2, fontSize: 12, fontWeight: '700' },
    badgeOpen: { backgroundColor: colors.successSurface, color: colors.successText },
    badgeMuted: { backgroundColor: colors.surfaceMuted, color: colors.subText },
    name: { fontSize: 18, fontWeight: '700', color: colors.text },
    row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    price: { color: colors.text, fontWeight: '700', marginTop: 2 },
    notice: { gap: 6, backgroundColor: colors.warningSurface, borderRadius: 12, padding: 12 },
    noticeText: { color: colors.warningText },
    link: { color: colors.primary, fontWeight: '700' },
    moreButton: { alignItems: 'center', padding: 16 },
  });
}

function useStyles() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
