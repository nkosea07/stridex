import { View, Text, ScrollView, StyleSheet, TouchableOpacity, Image, RefreshControl, ActivityIndicator } from 'react-native';
import { Link } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useState, useCallback, useEffect, useMemo } from 'react';
import { useAuthStore } from '@/store/auth';
import { api } from '@/lib/api';
import { getPreferredCapability, hasAnyCapability, hasCapability, isOperationsRole } from '@/lib/capabilities';
import { UnsupportedMobileState } from '@/components/CapabilityGate';
import { useTranslation } from 'react-i18next';
import { formatDate, formatDistanceKm, formatNumber } from '@/lib/format';
import { useTheme } from '@/contexts/theme';
import type { AppColors } from '@/constants/Colors';

type UpcomingRace = {
  id: string;
  name: string;
  date: string;
  location: string;
  distance: number;
  daysUntil: number;
  bibNumber?: string;
  category: string;
  bannerImage?: string;
};

type RecentRaceResult = {
  id: string;
  name: string;
  date: string;
  position?: number;
  time: string;
};

function toDateLabel(value?: string) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return formatDate(date);
}

function toDaysUntil(value?: string) {
  if (!value) return 0;
  const now = new Date();
  const target = new Date(value);
  if (Number.isNaN(target.getTime())) return 0;

  const nowStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetStart = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  return Math.max(0, Math.ceil((targetStart - nowStart) / (1000 * 60 * 60 * 24)));
}

const DEFAULT_BANNER = 'https://images.unsplash.com/photo-1513593771513-7b58b6c4af38?w=800';

export default function HomeScreen() {
  const { colors, styles } = useStyles();
  const { user, isAuthenticated } = useAuthStore();
  const { t } = useTranslation();
  const isAthlete = hasCapability(user, 'ATHLETE');
  const isSpectator = hasCapability(user, 'SPECTATOR');
  const isOperationsUser = isOperationsRole(user?.role);
  const activeCapability = getPreferredCapability(user);
  const [refreshing, setRefreshing] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [upcomingRace, setUpcomingRace] = useState<UpcomingRace | null>(null);
  const [recentRaces, setRecentRaces] = useState<RecentRaceResult[]>([]);

  const loadHomeData = useCallback(async () => {
    if (!isAthlete || activeCapability !== 'ATHLETE') {
      setUpcomingRace(null);
      setRecentRaces([]);
      return;
    }

    const [registrations, races, myResults] = await Promise.all([
      api.getMyRaces(),
      api.getRaces(),
      api.getMyResults(),
    ]);

    const raceMap = new Map((races as any[]).map((race) => [String(race.id), race]));

    const upcomingRegistration = (registrations as any[])
      .filter((reg) => {
        const status = String(reg.status || '').toLowerCase();
        return status === 'pending' || status === 'confirmed';
      })
      .map((reg) => ({
        reg,
        race: raceMap.get(String(reg.raceId)),
      }))
      .filter((entry) => entry.race)
      .sort((a, b) => {
        const left = new Date(a.race.raceDate || 0).getTime();
        const right = new Date(b.race.raceDate || 0).getTime();
        return left - right;
      })[0];

    if (upcomingRegistration?.race) {
      const race = upcomingRegistration.race;
      setUpcomingRace({
        id: String(race.id),
        name: race.name,
        date: toDateLabel(race.raceDate),
        location: [race.city, race.country].filter(Boolean).join(', '),
        distance: Number(race.distanceKm || 0),
        daysUntil: toDaysUntil(race.raceDate),
        bibNumber: upcomingRegistration.reg.bibNumber,
        category: race.raceType || '-',
        bannerImage: race.bannerImageUrl || DEFAULT_BANNER,
      });
    } else {
      setUpcomingRace(null);
    }

    const mappedResults = (myResults as any[])
      .map((result) => {
        const race = raceMap.get(String(result.raceId));
        return {
          id: String(result.id || `${result.raceId}-${result.participantId}`),
          name: race?.name || t('mobile:results.unknownRace'),
          date: toDateLabel(race?.raceDate),
          position: result.overallPosition,
          time: result.totalTime || result.chipTime || result.gunTime || '-',
          raceDateTs: race?.raceDate ? new Date(race.raceDate).getTime() : 0,
        };
      })
      .sort((a, b) => b.raceDateTs - a.raceDateTs)
      .slice(0, 4)
      .map(({ raceDateTs, ...rest }) => rest);

    setRecentRaces(mappedResults);
  }, [activeCapability, isAthlete, t]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadHomeData().finally(() => setRefreshing(false));
  }, [loadHomeData]);

  useEffect(() => {
    if (!isAuthenticated || isOperationsUser || !hasAnyCapability(user, ['ATHLETE', 'SPECTATOR'])) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    loadHomeData().finally(() => setIsLoading(false));
  }, [isAuthenticated, isOperationsUser, loadHomeData, user]);

  if (!isAuthenticated) {
    return (
      <View style={styles.authContainer}>
        <Ionicons name="walk" size={80} color={colors.primary} />
        <Text style={styles.authTitle}>{t('mobile:ui.login.raceTracker')}</Text>
        <Text style={styles.authSubtitle}>{t('mobile:homeScreen.tagline')}</Text>
        <Link href="/(auth)/login" asChild>
          <TouchableOpacity style={styles.primaryButton}>
            <Text style={styles.primaryButtonText}>{t('mobile:login.signIn')}</Text>
          </TouchableOpacity>
        </Link>
        <Link href="/(auth)/register" asChild>
          <TouchableOpacity style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>{t('mobile:register.createAccount')}</Text>
          </TouchableOpacity>
        </Link>
        <Link href="/events" asChild>
          <TouchableOpacity style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>{t('mobile:events.entry')}</Text>
          </TouchableOpacity>
        </Link>
      </View>
    );
  }

  if (isOperationsUser) {
    return (
      <View style={styles.authContainer}>
        <Ionicons name="shield-checkmark-outline" size={80} color={colors.primary} />
        <Text style={styles.authTitle}>{t('mobile:operations.title')}</Text>
        <Text style={styles.authSubtitle}>{t('mobile:operations.description')}</Text>
        <Link href="/operations" asChild>
          <TouchableOpacity style={styles.primaryButton}>
            <Text style={styles.primaryButtonText}>{t('mobile:operations.record')}</Text>
          </TouchableOpacity>
        </Link>
        <Link href="/gate-scanner" asChild>
          <TouchableOpacity style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>{t('mobile:gateScan.open')}</Text>
          </TouchableOpacity>
        </Link>
        <Link href="/(tabs)/races" asChild>
          <TouchableOpacity style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>{t('mobile:home.browseRaces')}</Text>
          </TouchableOpacity>
        </Link>
      </View>
    );
  }

  if (!hasAnyCapability(user, ['ATHLETE', 'SPECTATOR'])) {
    return <UnsupportedMobileState />;
  }

  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (isSpectator && activeCapability === 'SPECTATOR') {
    return (
      <View style={styles.authContainer}>
        <Ionicons name="eye-outline" size={80} color={colors.primary} />
        <Text style={styles.authTitle}>{t('mobile:home.spectatorTitle')}</Text>
        <Text style={styles.authSubtitle}>{t('mobile:home.spectatorDescription')}</Text>
        <Link href="/(tabs)/races" asChild>
          <TouchableOpacity style={styles.primaryButton}>
            <Text style={styles.primaryButtonText}>{t('mobile:home.browseRaces')}</Text>
          </TouchableOpacity>
        </Link>
        <Link href="/(tabs)/followed" asChild>
          <TouchableOpacity style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>{t('mobile:home.viewFollowed')}</Text>
          </TouchableOpacity>
        </Link>
        <Link href="/events" asChild>
          <TouchableOpacity style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>{t('mobile:events.entry')}</Text>
          </TouchableOpacity>
        </Link>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      <View style={styles.welcomeSection}>
        <Text style={styles.welcomeText}>
          {user?.firstName ? t('mobile:homeScreen.welcomeBack', { name: user.firstName }) : t('mobile:homeScreen.welcome')}
        </Text>
        <Text style={styles.subtitle}>{t('mobile:homeScreen.nextChallenge')}</Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('mobile:homeScreen.nextRace')}</Text>
        {upcomingRace ? (
          <Link href={`/race/${upcomingRace.id}`} asChild>
            <TouchableOpacity style={styles.upcomingCard}>
              <Image
                source={{ uri: upcomingRace.bannerImage || DEFAULT_BANNER }}
                style={styles.raceBanner}
              />
              <View style={styles.raceOverlay}>
                <View style={styles.daysCountdown}>
                  <Text style={styles.daysNumber}>{formatNumber(upcomingRace.daysUntil)}</Text>
                  <Text style={styles.daysLabel}>{t('mobile:homeScreen.daysToGo', { count: upcomingRace.daysUntil })}</Text>
                </View>
              </View>
              <View style={styles.raceInfo}>
                <Text style={styles.raceName}>{upcomingRace.name}</Text>
                <View style={styles.raceDetails}>
                  <View style={styles.detailRow}>
                    <Ionicons name="calendar-outline" size={16} color={colors.subText} />
                    <Text style={styles.detailText}>{upcomingRace.date}</Text>
                  </View>
                  <View style={styles.detailRow}>
                    <Ionicons name="location-outline" size={16} color={colors.subText} />
                    <Text style={styles.detailText}>{upcomingRace.location || '-'}</Text>
                  </View>
                  <View style={styles.detailRow}>
                    <Ionicons name="walk-outline" size={16} color={colors.subText} />
                    <Text style={styles.detailText}>{formatDistanceKm(upcomingRace.distance)} - {upcomingRace.category}</Text>
                  </View>
                </View>
                <View style={styles.bibContainer}>
                  <Text style={styles.bibLabel}>{t('mobile:homeScreen.yourBib')}</Text>
                  <Text style={styles.bibNumber}>{upcomingRace.bibNumber || '-'}</Text>
                </View>
              </View>
            </TouchableOpacity>
          </Link>
        ) : (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>{t('mobile:homeScreen.noUpcoming')}</Text>
            <Link href="/races" asChild>
              <TouchableOpacity style={styles.emptyAction}>
                <Text style={styles.emptyActionText}>{t('mobile:homeScreen.browseRaces')}</Text>
              </TouchableOpacity>
            </Link>
          </View>
        )}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('mobile:homeScreen.quickActions')}</Text>
        <View style={styles.actionsGrid}>
          <Link href="/races" asChild>
            <TouchableOpacity style={styles.actionCard}>
              <Ionicons name="search" size={28} color={colors.primary} />
              <Text style={styles.actionText}>{t('mobile:homeScreen.findRaces')}</Text>
            </TouchableOpacity>
          </Link>
          <Link href="/tracking" asChild>
            <TouchableOpacity style={styles.actionCard}>
              <Ionicons name="navigate" size={28} color={colors.primary} />
              <Text style={styles.actionText}>{t('mobile:homeScreen.startTracking')}</Text>
            </TouchableOpacity>
          </Link>
          <Link href="/scanner" asChild>
            <TouchableOpacity style={styles.actionCard}>
              <Ionicons name="qr-code" size={28} color={colors.primary} />
              <Text style={styles.actionText}>{t('mobile:homeScreen.scanQr')}</Text>
            </TouchableOpacity>
          </Link>
          <Link href="/results" asChild>
            <TouchableOpacity style={styles.actionCard}>
              <Ionicons name="stats-chart" size={28} color={colors.primary} />
              <Text style={styles.actionText}>{t('mobile:homeScreen.myStats')}</Text>
            </TouchableOpacity>
          </Link>
          <Link href="/events" asChild>
            <TouchableOpacity style={styles.actionCard}>
              <Ionicons name="calendar" size={28} color={colors.primary} />
              <Text style={styles.actionText}>{t('mobile:events.entry')}</Text>
            </TouchableOpacity>
          </Link>
          <Link href="/tickets" asChild>
            <TouchableOpacity style={styles.actionCard}>
              <Ionicons name="ticket" size={28} color={colors.primary} />
              <Text style={styles.actionText}>{t('mobile:tickets.title')}</Text>
            </TouchableOpacity>
          </Link>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('mobile:results.recentResults')}</Text>
        {recentRaces.length > 0 ? (
          recentRaces.map((race) => (
            <View key={race.id} style={styles.resultCard}>
              <View style={styles.resultInfo}>
                <Text style={styles.resultName}>{race.name}</Text>
                <Text style={styles.resultDate}>{race.date}</Text>
              </View>
              <View style={styles.resultStats}>
                <View style={styles.statItem}>
                  <Text style={styles.statValue}>{race.position ? `#${race.position}` : '-'}</Text>
                  <Text style={styles.statLabel}>{t('mobile:results.position')}</Text>
                </View>
                <View style={styles.statItem}>
                  <Text style={styles.statValue}>{race.time}</Text>
                  <Text style={styles.statLabel}>{t('mobile:results.time')}</Text>
                </View>
              </View>
            </View>
          ))
        ) : (
          <View style={styles.emptyInline}>
            <Text style={styles.emptyInlineText}>{t('mobile:results.empty')}</Text>
          </View>
        )}
      </View>

      <View style={styles.bottomSpacing} />
    </ScrollView>
  );
}

function createStyles(colors: AppColors) {
  return StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surfaceMuted,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceMuted,
  },
  authContainer: {
    flex: 1,
    backgroundColor: colors.cardBackground,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  authTitle: {
    fontSize: 32,
    fontWeight: 'bold',
    color: colors.primary,
    marginTop: 16,
  },
  authSubtitle: {
    fontSize: 16,
    color: colors.subText,
    marginTop: 8,
    marginBottom: 32,
  },
  primaryButton: {
    backgroundColor: colors.primaryButton,
    paddingHorizontal: 48,
    paddingVertical: 14,
    borderRadius: 8,
    width: '100%',
    alignItems: 'center',
    marginBottom: 12,
  },
  primaryButtonText: {
    color: colors.onPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
  secondaryButton: {
    backgroundColor: colors.cardBackground,
    paddingHorizontal: 48,
    paddingVertical: 14,
    borderRadius: 8,
    width: '100%',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: colors.primary,
  },
  secondaryButtonText: {
    color: colors.primary,
    fontSize: 16,
    fontWeight: '600',
  },
  welcomeSection: {
    backgroundColor: colors.primaryButton,
    padding: 24,
    paddingTop: 16,
  },
  welcomeText: {
    fontSize: 24,
    fontWeight: 'bold',
    color: colors.onPrimary,
  },
  subtitle: {
    fontSize: 16,
    color: '#A7F3D0',
    marginTop: 4,
  },
  section: {
    padding: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text,
    marginBottom: 12,
  },
  upcomingCard: {
    backgroundColor: colors.cardBackground,
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  raceBanner: {
    width: '100%',
    height: 150,
  },
  raceOverlay: {
    position: 'absolute',
    top: 12,
    right: 12,
  },
  daysCountdown: {
    backgroundColor: colors.primaryButton,
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
  },
  daysNumber: {
    fontSize: 24,
    fontWeight: 'bold',
    color: colors.onPrimary,
  },
  daysLabel: {
    fontSize: 12,
    color: '#A7F3D0',
  },
  raceInfo: {
    padding: 16,
  },
  raceName: {
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.text,
    marginBottom: 12,
  },
  raceDetails: {
    gap: 8,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  detailText: {
    fontSize: 14,
    color: colors.subText,
  },
  bibContainer: {
    marginTop: 16,
    padding: 12,
    backgroundColor: colors.successSurface,
    borderRadius: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  bibLabel: {
    fontSize: 14,
    color: colors.subText,
  },
  bibNumber: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.primary,
  },
  emptyCard: {
    backgroundColor: colors.cardBackground,
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    gap: 12,
  },
  emptyTitle: {
    color: colors.subText,
    fontSize: 15,
  },
  emptyAction: {
    backgroundColor: colors.primaryButton,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  emptyActionText: {
    color: colors.onPrimary,
    fontWeight: '600',
  },
  actionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  actionCard: {
    backgroundColor: colors.cardBackground,
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    width: '47%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  actionText: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.text,
    marginTop: 8,
  },
  resultCard: {
    backgroundColor: colors.cardBackground,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  resultInfo: {
    flex: 1,
  },
  resultName: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  resultDate: {
    fontSize: 14,
    color: colors.subText,
    marginTop: 4,
  },
  resultStats: {
    flexDirection: 'row',
    gap: 16,
  },
  statItem: {
    alignItems: 'center',
  },
  statValue: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.primary,
  },
  statLabel: {
    fontSize: 12,
    color: colors.subText,
  },
  emptyInline: {
    backgroundColor: colors.cardBackground,
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
  },
  emptyInlineText: {
    fontSize: 14,
    color: colors.subText,
  },
  bottomSpacing: {
    height: 24,
  },
});
}

function useStyles() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
