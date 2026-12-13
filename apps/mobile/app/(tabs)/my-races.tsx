import { View, Text, FlatList, StyleSheet, TouchableOpacity, RefreshControl } from 'react-native'
import { Link, router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, getApiErrorKind, type ApiErrorKind } from '@/lib/api'
import { useTranslation } from 'react-i18next'
import { RequestErrorState } from '@/components/RequestErrorState'
import { CapabilityGate } from '@/components/CapabilityGate'
import { formatDate, formatDistanceKm } from '@/lib/format'
import { useTheme } from '@/contexts/theme';
import type { AppColors } from '@/constants/Colors';

type MyRace = {
  id: string
  raceId: string
  name: string
  date: string
  location: string
  distance: number
  status: string
  bibNumber?: string
  category: string
  position?: number
  time?: string
  amountDue?: number | null
}

type MyRacesTab = 'upcoming' | 'completed' | 'all'
const tabs: MyRacesTab[] = ['upcoming', 'completed', 'all']
const UPCOMING_STATES = new Set(['pending', 'confirmed', 'pending_review', 'waitlisted'])

export default function MyRacesScreen() {
  return (
    <CapabilityGate capability="ATHLETE">
      <MyRacesScreenContent />
    </CapabilityGate>
  )
}

function MyRacesScreenContent() {
  const { colors, styles } = useStyles();
  const { t } = useTranslation()
  const [activeTab, setActiveTab] = useState<MyRacesTab>('upcoming')
  const [refreshing, setRefreshing] = useState(false)
  const [races, setRaces] = useState<MyRace[]>([])
  const [errorKind, setErrorKind] = useState<ApiErrorKind | null>(null)

  const loadRaces = useCallback(async () => {
    const [registrations, allRaces] = await Promise.all([api.getMyRaces(), api.getRaces()])
    const raceMap = new Map((allRaces as any[]).map((race) => [String(race.id), race]))

    const mapped: MyRace[] = (registrations as any[]).map((reg) => {
      const race = raceMap.get(String(reg.raceId))
      return {
        id: String(reg.id),
        raceId: String(reg.raceId),
        name: race?.name || t('mobile:results.unknownRace'),
        date: race?.raceDate && !Number.isNaN(new Date(race.raceDate).getTime()) ? formatDate(race.raceDate) : '-',
        location: [race?.city, race?.country].filter(Boolean).join(', '),
        distance: Number(race?.distanceKm || 0),
        status: String(reg.status || 'pending').toLowerCase(),
        bibNumber: reg.bibNumber,
        category: race?.raceType || '-',
        amountDue: reg.amountDue ?? null,
      }
    })

    setRaces(mapped)
  }, [t])

  const load = useCallback(async () => {
    try {
      setErrorKind(null)
      await loadRaces()
    } catch (error) {
      setErrorKind(getApiErrorKind(error))
    }
  }, [loadRaces])

  useEffect(() => {
    void load()
  }, [load])

  const onRefresh = useCallback(() => {
    setRefreshing(true)
    load().finally(() => setRefreshing(false))
  }, [load])

  const filteredRaces = useMemo(
    () =>
      races.filter((race) => {
        if (activeTab === 'all') return true
        if (activeTab === 'upcoming') return UPCOMING_STATES.has(race.status)
        if (activeTab === 'completed') return race.status === 'finished'
        return true
      }),
    [activeTab, races],
  )

  const renderRaceCard = ({ item }: { item: MyRace }) => (
    <Link href={`/race/${item.raceId}`} asChild>
      <TouchableOpacity style={styles.raceCard}>
        <View style={styles.raceHeader}>
          <View style={[styles.statusIndicator, { backgroundColor: item.status === 'finished' ? colors.subText : colors.success }]} />
          <Text style={styles.raceName}>{item.name}</Text>
        </View>
        <Text style={styles.statusText}>
          {t(`mobile:race.registrationStatus.${item.status}`, { defaultValue: t('mobile:race.registrationStatus.pending') })}
          {Number(item.amountDue ?? 0) > 0 && UPCOMING_STATES.has(item.status) ? ` · ${t('mobile:myRacesScreen.paymentDue')}` : ''}
        </Text>

        <View style={styles.raceInfo}>
          <View style={styles.infoRow}><Ionicons name="calendar-outline" size={16} color={colors.subText} /><Text style={styles.infoText}>{item.date}</Text></View>
          <View style={styles.infoRow}><Ionicons name="location-outline" size={16} color={colors.subText} /><Text style={styles.infoText}>{item.location}</Text></View>
          <View style={styles.infoRow}><Ionicons name="walk-outline" size={16} color={colors.subText} /><Text style={styles.infoText}>{formatDistanceKm(item.distance)} - {item.category}</Text></View>
        </View>

        <View style={styles.bibSection}>
          <View><Text style={styles.bibLabel}>{t('mobile:myRacesScreen.bib')}</Text><Text style={styles.bibNumber}>{item.bibNumber || '-'}</Text></View>
          {item.status === 'finished' && item.position && (
            <View style={styles.resultInfo}><Text style={styles.resultLabel}>{t('mobile:myRacesScreen.result')}</Text><Text style={styles.resultText}>#{item.position} - {item.time}</Text></View>
          )}
        </View>

        {(item.status === 'pending' || item.status === 'confirmed') && (
          <TouchableOpacity
            style={styles.trackButton}
            onPress={(e) => {
              e.preventDefault();
              router.push({ pathname: '/tracking', params: { raceId: item.raceId } });
            }}
          >
            <Ionicons name="navigate" size={18} color={colors.onPrimary} />
            <Text style={styles.trackButtonText}>{t('mobile:homeScreen.startTracking')}</Text>
          </TouchableOpacity>
        )}
      </TouchableOpacity>
    </Link>
  )

  return (
    <View style={styles.container}>
      <View style={styles.tabsContainer}>
        {tabs.map((tab) => (
          <TouchableOpacity key={tab} style={[styles.tab, activeTab === tab && styles.tabActive]} onPress={() => setActiveTab(tab)}
            accessibilityRole="tab" accessibilityState={{ selected: activeTab === tab }}>
            <Text style={[styles.tabText, activeTab === tab && styles.tabTextActive]}>{t(`mobile:myRacesScreen.tabs.${tab}`)}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {errorKind && <RequestErrorState resource="race" kind={errorKind} onRetry={() => void load()} compact />}

      <FlatList
        data={filteredRaces}
        keyExtractor={(item) => item.id}
        renderItem={renderRaceCard}
        contentContainerStyle={styles.racesList}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListEmptyComponent={<View style={styles.emptyState}><Text style={styles.emptyText}>{t(`mobile:myRacesScreen.empty.${activeTab}`)}</Text></View>}
      />
    </View>
  )
}

function createStyles(colors: AppColors) {
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surfaceMuted },
  tabsContainer: { flexDirection: 'row', backgroundColor: colors.cardBackground, padding: 8, gap: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  tab: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 8 },
  tabActive: { backgroundColor: colors.primaryButton },
  tabText: { fontSize: 14, fontWeight: '500', color: colors.subText },
  tabTextActive: { color: colors.onPrimary },
  racesList: { padding: 16 },
  raceCard: { backgroundColor: colors.cardBackground, borderRadius: 16, padding: 16, marginBottom: 16, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 8, elevation: 3 },
  raceHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  statusIndicator: { width: 10, height: 10, borderRadius: 5 },
  raceName: { fontSize: 18, fontWeight: 'bold', color: colors.text, flex: 1 },
  raceInfo: { gap: 8, marginBottom: 16 },
  statusText: { fontSize: 13, fontWeight: '600', color: colors.primary, marginBottom: 10 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  infoText: { fontSize: 14, color: colors.subText },
  bibSection: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: colors.successSurface, padding: 12, borderRadius: 12, marginBottom: 12 },
  bibLabel: { fontSize: 12, color: colors.subText, marginBottom: 2 },
  bibNumber: { fontSize: 16, fontWeight: 'bold', color: colors.primary },
  resultInfo: { alignItems: 'flex-end' },
  resultLabel: { fontSize: 12, color: colors.subText, marginBottom: 2 },
  resultText: { fontSize: 16, fontWeight: 'bold', color: colors.primary },
  trackButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.primaryButton, paddingVertical: 12, borderRadius: 10 },
  trackButtonText: { color: colors.onPrimary, fontSize: 14, fontWeight: '600' },
  emptyState: { padding: 32, alignItems: 'center' },
  emptyText: { fontSize: 16, color: colors.subText },
});
}

function useStyles() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
