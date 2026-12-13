import { View, Text, ScrollView, StyleSheet, TouchableOpacity, Image, Alert, ActivityIndicator, Modal, TextInput, Switch } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState, useMemo } from 'react';
import { api, getApiErrorKind, getNonEmptyRouteId, type ApiErrorKind } from '@/lib/api';
import {
  createPublicResultsPaginationState,
  loadNextPublicResultsPage,
} from '@/lib/public-results-pagination';
import { useAuthStore } from '@/store/auth';
import { getPreferredCapability, isOperationsRole } from '@/lib/capabilities';
import { useTranslation } from 'react-i18next';
import { CapabilityGate } from '@/components/CapabilityGate';
import { RequestErrorState } from '@/components/RequestErrorState';
import { RaceGalleryPreview } from '@/components/RaceGalleryPreview';
import { formatCurrency, formatDate, formatDistanceKm, formatNumber, statusTranslationKey } from '@/lib/format';
import type { PublicRaceResult, Registration, RegistrationField, RegistrationGender } from '@/types';
import { isPastIsoDate } from '@/lib/registrationForm';
import { useTheme } from '@/contexts/theme';
import type { AppColors } from '@/constants/Colors';

const DEFAULT_BANNER = 'https://images.unsplash.com/photo-1513593771513-7b58b6c4af38?w=800';

const GENDER_OPTIONS: { value: RegistrationGender; labelKey: string }[] = [
  { value: 'FEMALE', labelKey: 'mobile:race.register.genderFemale' },
  { value: 'MALE', labelKey: 'mobile:race.register.genderMale' },
  { value: 'OTHER', labelKey: 'mobile:race.register.genderOther' },
  { value: 'PREFER_NOT_TO_SAY', labelKey: 'mobile:race.register.genderPreferNotToSay' },
];

const REGISTRATION_ERROR_CODES = new Set([
  'REGISTRATION_NOT_OPEN',
  'CATEGORY_FULL',
  'CATEGORY_AGE_INELIGIBLE',
  'CATEGORY_GENDER_INELIGIBLE',
]);

function formatTime(value?: string) {
  if (!value) return '-';
  return String(value).slice(0, 5);
}

function formatRegistrationFee(value: unknown, currency?: string) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return '-';
  return formatCurrency(amount, currency || 'USD');
}

function statusColors(status: string | undefined, colors: AppColors) {
  const normalized = String(status || '').toLowerCase();
  if (normalized === 'registration_open') return { bg: colors.successSurface, text: colors.successText };
  if (normalized === 'registration_closed') return { bg: colors.dangerSurface, text: colors.dangerText };
  if (normalized === 'in_progress') return { bg: colors.primarySurface, text: colors.primary };
  if (normalized === 'completed') return { bg: colors.surfaceMuted, text: colors.subText };
  return { bg: colors.warningSurface, text: colors.warningText };
}

export default function RaceDetailScreen() {
  return (
    <CapabilityGate anyOf={['ATHLETE', 'SPECTATOR']}>
      <RaceDetailScreenContent />
    </CapabilityGate>
  );
}

function RaceDetailScreenContent() {
  const { colors, styles } = useStyles();
  const { id: routeParam } = useLocalSearchParams<{ id?: string }>();
  const routeId = getNonEmptyRouteId(routeParam);
  const { user } = useAuthStore();
  const { t } = useTranslation();
  const activeCapability = getPreferredCapability(user);
  const canRegister = !isOperationsRole(user?.role) && activeCapability === 'ATHLETE';
  const canFollow = !isOperationsRole(user?.role) && activeCapability === 'SPECTATOR';
  const [race, setRace] = useState<any>(null);
  const [checkpoints, setCheckpoints] = useState<any[]>([]);
  const [publicResults, setPublicResults] = useState<PublicRaceResult[]>([]);
  const [followedParticipantIds, setFollowedParticipantIds] = useState<string[]>([]);
  const [busyFollowKeys, setBusyFollowKeys] = useState<Record<string, boolean>>({});
  const busyFollowKeysRef = useRef<Record<string, boolean>>({});
  const [raceErrorKind, setRaceErrorKind] = useState<ApiErrorKind | null>(null);
  const [publicResultsErrorKind, setPublicResultsErrorKind] = useState<ApiErrorKind | null>(null);
  const [favoritesErrorKind, setFavoritesErrorKind] = useState<ApiErrorKind | null>(null);
  const [isFollowBootstrapLoading, setIsFollowBootstrapLoading] = useState(false);
  const [participantPage, setParticipantPage] = useState(0);
  const [publicResultsRevision, setPublicResultsRevision] = useState<number | null>(null);
  const [failedParticipantPage, setFailedParticipantPage] = useState<number | null>(null);
  const [hasMoreParticipants, setHasMoreParticipants] = useState(false);
  const [isLoadingMoreParticipants, setIsLoadingMoreParticipants] = useState(false);
  const participantRequestGenerationRef = useRef(0);
  const participantPageInFlightRef = useRef(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isRegistering, setIsRegistering] = useState(false);
  const [isRegisterOpen, setIsRegisterOpen] = useState(false);
  const [registrationFields, setRegistrationFields] = useState<RegistrationField[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [contact, setContact] = useState({ name: '', phone: '', relationship: '' });
  const [medical, setMedical] = useState({ bloodType: '', medicalConditions: '', allergies: '' });
  const [shirtSize, setShirtSize] = useState('');
  const [teamName, setTeamName] = useState('');
  const [clubName, setClubName] = useState('');
  const [waiverAccepted, setWaiverAccepted] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [mediaPublicationConsent, setMediaPublicationConsent] = useState(false);
  const [gender, setGender] = useState<RegistrationGender | ''>('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);
  const [checkInQrOpen, setCheckInQrOpen] = useState(false);
  const [checkInQrImage, setCheckInQrImage] = useState<string | null>(null);
  const [myRegistration, setMyRegistration] = useState<Registration | null>(null);
  const [savingMediaConsent, setSavingMediaConsent] = useState(false);
  const [savingLocationSharing, setSavingLocationSharing] = useState(false);

  const [paying, setPaying] = useState(false);
  const [promoCode, setPromoCode] = useState('');

  const loadMyRegistration = useCallback(async () => {
    if (!routeId || !canRegister) return null;
    const registrations = await api.getMyRaces();
    return registrations.find((item) => item.raceId === routeId) ?? null;
  }, [routeId, canRegister]);

  useEffect(() => {
    if (!routeId || !canRegister) {
      setMyRegistration(null);
      return;
    }
    let active = true;
    void loadMyRegistration().then((registration) => {
      if (active) setMyRegistration(registration);
    }).catch(() => {
      if (active) setMyRegistration(null);
    });
    return () => { active = false; };
  }, [routeId, canRegister, loadMyRegistration]);

  const registrationState = String(myRegistration?.status ?? '').toLowerCase();
  const registrationOpen = String(race?.status ?? '').toLowerCase() === 'registration_open';
  const paymentDue = Boolean(myRegistration
    && Number(myRegistration.amountDue ?? 0) > 0
    && (!myRegistration.paymentStatus || myRegistration.paymentStatus === 'UNPAID' || myRegistration.paymentStatus === 'PENDING')
    && !['rejected', 'waitlisted', 'cancelled', 'disqualified'].includes(registrationState));

  const startPayment = async () => {
    if (!myRegistration || !routeId || paying) return;
    setPaying(true);
    try {
      const checkout = await api.startPaymentCheckout(routeId, myRegistration.id, promoCode);
      if (checkout.status === 'WAIVED') {
        const refreshed = await loadMyRegistration().catch(() => null);
        if (refreshed) setMyRegistration(refreshed);
        Alert.alert(t('mobile:payment.title'), t('mobile:payment.coveredByPromo'));
        return;
      }
      if (!checkout.checkoutUrl) {
        Alert.alert(t('mobile:payment.title'), t('mobile:payment.unavailable'));
        return;
      }
      await WebBrowser.openBrowserAsync(checkout.checkoutUrl);
      const refreshed = await loadMyRegistration().catch(() => null);
      if (refreshed) setMyRegistration(refreshed);
      Alert.alert(t('mobile:payment.title'), refreshed?.paymentStatus === 'PAID'
        ? t('mobile:payment.confirmed')
        : t('mobile:payment.awaitingConfirmation'));
    } catch (error: any) {
      const known = ['PAYMENT_ALREADY_COMPLETED', 'PAYMENT_WAIVED', 'PAYMENT_NOT_AVAILABLE_FOR_STATUS', 'REFUND_STATE_CONFLICT'];
      Alert.alert(t('mobile:payment.title'), known.includes(error?.code)
        ? t(`mobile:payment.errors.${error.code}`)
        : error?.isNetworkError ? t('mobile:payment.network') : t('mobile:payment.unavailable'));
    } finally {
      setPaying(false);
    }
  };

  const updateMediaConsent = async (consented: boolean) => {
    if (!myRegistration || savingMediaConsent) return;
    setSavingMediaConsent(true);
    try {
      await api.updateMediaConsent(myRegistration.id, consented);
      setMyRegistration({ ...myRegistration, mediaPublicationConsent: consented });
      Alert.alert(t('common:mediaPublicationManage'), t('common:mediaPublicationSaved'));
    } catch {
      Alert.alert(t('common:mediaPublicationManage'), t('common:mediaPublicationFailed'));
    } finally {
      setSavingMediaConsent(false);
    }
  };

  const updateLocationSharing = async (enabled: boolean) => {
    if (!myRegistration || savingLocationSharing) return;
    setSavingLocationSharing(true);
    try {
      await api.updateLocationSharing(myRegistration.id, enabled);
      setMyRegistration({ ...myRegistration, publicLocationSharing: enabled, publicLocationSharingDecided: true });
      Alert.alert(t('common:locationSharingManage'), t('common:locationSharingSaved'));
    } catch {
      Alert.alert(t('common:locationSharingManage'), t('common:locationSharingFailed'));
    } finally {
      setSavingLocationSharing(false);
    }
  };

  const load = useCallback(async () => {
    if (!routeId) {
      setRace(null);
      setCheckpoints([]);
      setRaceErrorKind('not_found');
      return;
    }
    setRaceErrorKind(null);
    try {
      const [raceResponse, checkpointsResponse] = await Promise.all([
        api.getRace(routeId),
        api.getRaceCheckpoints(routeId),
      ]);
      setRace(raceResponse);
      setCheckpoints((checkpointsResponse as any[]).sort((a, b) => Number(a.orderIndex || 0) - Number(b.orderIndex || 0)));
    } catch (error) {
      setRace(null);
      setCheckpoints([]);
      setRaceErrorKind(getApiErrorKind(error));
    }
  }, [routeId]);

  const reloadRace = useCallback(async () => {
    setIsLoading(true);
    try {
      await load();
    } finally {
      setIsLoading(false);
    }
  }, [load]);

  useEffect(() => {
    void reloadRace();
  }, [reloadRace]);

  const loadFollowData = useCallback(async () => {
    const requestGeneration = ++participantRequestGenerationRef.current;
    if (!routeId || !canFollow) {
      setPublicResults([]);
      setFollowedParticipantIds([]);
      setPublicResultsErrorKind(null);
      setFavoritesErrorKind(null);
      setParticipantPage(0);
      setPublicResultsRevision(null);
      setFailedParticipantPage(null);
      setHasMoreParticipants(false);
      setIsLoadingMoreParticipants(false);
      setIsFollowBootstrapLoading(false);
      return;
    }

    setIsFollowBootstrapLoading(true);
    setPublicResultsErrorKind(null);
    setFavoritesErrorKind(null);
    setFailedParticipantPage(null);
    const [resultsResponse, favoritesResponse] = await Promise.allSettled([
      api.getPublicRaceResults(routeId, 0, 50),
      api.listFavorites(),
    ]);

    if (requestGeneration !== participantRequestGenerationRef.current) return;

    if (resultsResponse.status === 'fulfilled') {
      setPublicResults(resultsResponse.value.items);
      setParticipantPage(resultsResponse.value.page);
      setPublicResultsRevision(resultsResponse.value.revision);
      setFailedParticipantPage(null);
      setHasMoreParticipants(resultsResponse.value.page + 1 < resultsResponse.value.totalPages);
    } else {
      setPublicResults([]);
      setParticipantPage(0);
      setPublicResultsRevision(null);
      setFailedParticipantPage(0);
      setHasMoreParticipants(false);
      setPublicResultsErrorKind(getApiErrorKind(resultsResponse.reason));
    }

    if (favoritesResponse.status === 'fulfilled') {
      setFollowedParticipantIds(
        favoritesResponse.value
          .filter((favorite) => favorite.raceId === routeId)
          .map((favorite) => favorite.participantId),
      );
    } else {
      setFollowedParticipantIds([]);
      setFavoritesErrorKind(getApiErrorKind(favoritesResponse.reason));
    }
    setIsFollowBootstrapLoading(false);
  }, [canFollow, routeId]);

  useEffect(() => {
    void loadFollowData();
  }, [loadFollowData]);

  const loadMoreParticipants = useCallback(async (page = participantPage + 1) => {
    if (
      !routeId
      || !canFollow
      || !hasMoreParticipants
      || isLoadingMoreParticipants
      || participantPageInFlightRef.current
      || publicResultsRevision === null
    ) return;

    participantPageInFlightRef.current = true;
    const requestGeneration = ++participantRequestGenerationRef.current;
    setIsLoadingMoreParticipants(true);
    setPublicResultsErrorKind(null);
    setFailedParticipantPage(null);
    try {
      const current = createPublicResultsPaginationState({
        items: publicResults,
        page: participantPage,
        size: 50,
        totalElements: publicResults.length,
        totalPages: hasMoreParticipants ? participantPage + 2 : participantPage + 1,
        revision: publicResultsRevision,
      });
      const response = await loadNextPublicResultsPage(current, (requestedPage, requestedSize, revision) => (
        api.getPublicRaceResults(routeId, requestedPage, requestedSize, revision)
      ));

      if (requestGeneration !== participantRequestGenerationRef.current) return;

      setPublicResults(response.items);
      setParticipantPage(response.page);
      setPublicResultsRevision(response.revision);
      setHasMoreParticipants(response.page + 1 < response.totalPages);
    } catch (error) {
      if (requestGeneration !== participantRequestGenerationRef.current) return;
      setFailedParticipantPage(page);
      setPublicResultsErrorKind(getApiErrorKind(error));
    } finally {
      participantPageInFlightRef.current = false;
      setIsLoadingMoreParticipants(false);
    }
  }, [canFollow, hasMoreParticipants, isLoadingMoreParticipants, participantPage, publicResults, publicResultsRevision, routeId]);

  const openRegistration = async () => {
    if (!race || !canRegister) return;

    const firstCategory = (race.categories || [])[0];
    if (!firstCategory?.id) {
      Alert.alert(t('mobile:race.register.unavailableTitle'), t('mobile:race.register.noCategories'));
      return;
    }

    setSelectedCategoryId(String(firstCategory.id));
    setMediaPublicationConsent(false);
    setGender('');
    setDateOfBirth('');
    setContact({
      name: user ? `${user.firstName} ${user.lastName}`.trim() : '',
      phone: user?.phone || '',
      relationship: t('mobile:race.register.self'),
    });
    setIsRegisterOpen(true);

    try {
      if (!routeId) return;
      const fields = await api.getRegistrationFields(routeId);
      setRegistrationFields(fields);
    } catch {
      setRegistrationFields([]);
    }
  };

  const submitRegistration = async () => {
    if (!selectedCategoryId) {
      Alert.alert(t('mobile:race.register.failedTitle'), t('mobile:race.register.selectCategory'));
      return;
    }
    if (!gender) {
      Alert.alert(t('mobile:race.register.failedTitle'), t('mobile:race.register.genderRequired'));
      return;
    }
    if (!isPastIsoDate(dateOfBirth)) {
      Alert.alert(t('mobile:race.register.failedTitle'), t('mobile:race.register.dateOfBirthInvalid'));
      return;
    }
    if (race?.requireWaiver && !waiverAccepted) {
      Alert.alert(t('mobile:race.register.failedTitle'), t('mobile:race.register.acceptWaiver'));
      return;
    }

    try {
      setIsRegistering(true);
    if (!routeId) return;
    const registration = await api.registerForRace(routeId, {
        categoryId: selectedCategoryId,
        gender,
        dateOfBirth: dateOfBirth.trim(),
        emergencyContact: {
          name: contact.name,
          phone: contact.phone,
          relationship: contact.relationship,
        },
        waiverAccepted,
        mediaPublicationConsent,
        bloodType: medical.bloodType || undefined,
        medicalConditions: medical.medicalConditions || undefined,
        allergies: medical.allergies || undefined,
        shirtSize: shirtSize || undefined,
        teamName: teamName || undefined,
        clubName: clubName || undefined,
        answers: registrationFields.map((field) => ({ fieldId: field.id, value: answers[field.id] })),
      });
      setIsRegisterOpen(false);
      setMyRegistration(registration);
      const status = registration.status;
      Alert.alert(
        t('mobile:race.register.submittedTitle'),
        status === 'waitlisted'
          ? t('mobile:race.register.waitlisted')
          : status === 'pending_review'
            ? t('mobile:race.register.pendingReview')
            : Number(registration.amountDue ?? 0) > 0
              ? t('mobile:race.register.completedPay')
              : t('mobile:race.register.completed'),
      );
    } catch (error: any) {
      Alert.alert(t('mobile:race.register.failedTitle'), error?.isNetworkError
        ? t('mobile:payment.network')
        : REGISTRATION_ERROR_CODES.has(error?.code)
          ? t(`mobile:race.register.errors.${error.code}`)
          : t('mobile:race.register.failed'));
    } finally {
      setIsRegistering(false);
    }
  };

  const openCheckInQr = async () => {
    if (!myRegistration) return;
    setCheckInQrImage(null);
    setCheckInQrOpen(true);
    try {
      const qr = await api.getCheckInQr(myRegistration.id);
      setCheckInQrImage(`data:image/png;base64,${qr.imagePngBase64}`);
    } catch {
      setCheckInQrOpen(false);
      Alert.alert(t('mobile:race.checkInQr.title'), t('mobile:race.checkInQr.failed'));
    }
  };

  const withdrawFromRace = () => {
    if (!myRegistration || withdrawing) return;
    Alert.alert(t('mobile:race.withdraw.title'), t('mobile:race.withdraw.body'), [
      { text: t('mobile:race.withdraw.cancel'), style: 'cancel' },
      {
        text: t('mobile:race.withdraw.confirm'),
        style: 'destructive',
        onPress: async () => {
          setWithdrawing(true);
          try {
            await api.cancelRegistration(myRegistration.id);
            const refreshed = await loadMyRegistration().catch(() => null);
            setMyRegistration(refreshed);
            Alert.alert(t('mobile:race.withdraw.title'), t('mobile:race.withdraw.done'));
          } catch {
            Alert.alert(t('mobile:race.withdraw.title'), t('mobile:race.withdraw.failed'));
          } finally {
            setWithdrawing(false);
          }
        },
      },
    ]);
  };

  const toggleFollow = async (participantId: string) => {
    if (!routeId || favoritesErrorKind || isFollowBootstrapLoading || busyFollowKeysRef.current[participantId]) return;

    busyFollowKeysRef.current[participantId] = true;
    setBusyFollowKeys((current) => ({ ...current, [participantId]: true }));
    const isFollowing = followedParticipantIds.includes(participantId);
    try {
      if (isFollowing) {
        await api.unfollowAthlete(routeId, participantId);
        setFollowedParticipantIds((current) => current.filter((value) => value !== participantId));
      } else {
        await api.followAthlete(routeId, participantId);
        setFollowedParticipantIds((current) => [...current, participantId]);
      }
    } catch {
      Alert.alert(t(isFollowing ? 'mobile:race.unfollowFailed' : 'mobile:race.followFailed'));
    } finally {
      busyFollowKeysRef.current[participantId] = false;
      setBusyFollowKeys((current) => ({ ...current, [participantId]: false }));
    }
  };

  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (raceErrorKind) {
    return <RequestErrorState resource="race" kind={raceErrorKind} onRetry={() => void reloadRace()} />;
  }

  if (!race) {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyText}>{t('mobile:race.notFound')}</Text>
      </View>
    );
  }

  const statusStyle = statusColors(race.status, colors);
  const filled = Number(race.participantCount || 0);
  const max = Number(race.maxParticipants || 0);
  const percent = max > 0 ? Math.min(100, (filled / max) * 100) : 0;

  return (
    <View style={styles.container}>
      <ScrollView showsVerticalScrollIndicator={false}>
        <Image source={{ uri: race.bannerImageUrl || DEFAULT_BANNER }} style={styles.bannerImage} />

        <View style={styles.content}>
          <View style={[styles.statusBadge, { backgroundColor: statusStyle.bg }]}>
            <Text style={[styles.statusText, { color: statusStyle.text }]}>{t(statusTranslationKey(race.status))}</Text>
          </View>

          <Text style={styles.title}>{race.name}</Text>

          <TouchableOpacity style={styles.liveButton} accessibilityRole="button"
            accessibilityLabel={t('mobile:raceLive.open')}
            onPress={() => router.push({ pathname: '/race-live/[id]', params: { id: String(race.id) } })}>
            <Ionicons name="podium-outline" size={20} color={colors.primary} />
            <View style={styles.liveButtonText}>
              <Text style={styles.liveButtonTitle}>{t('mobile:raceLive.open')}</Text>
              <Text style={styles.liveButtonHint}>{t('mobile:raceLive.openHint')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.subText} />
          </TouchableOpacity>

          <View style={styles.infoGrid}>
            <View style={styles.infoItem}>
              <Ionicons name="calendar-outline" size={20} color={colors.primary} />
              <Text style={styles.infoText}>{race.raceDate && !Number.isNaN(new Date(race.raceDate).getTime()) ? formatDate(race.raceDate) : '-'}</Text>
            </View>
            <View style={styles.infoItem}>
              <Ionicons name="time-outline" size={20} color={colors.primary} />
              <Text style={styles.infoText}>{formatTime(race.startTime)}</Text>
            </View>
            <View style={styles.infoItem}>
              <Ionicons name="location-outline" size={20} color={colors.primary} />
              <Text style={styles.infoText}>{[race.city, race.country].filter(Boolean).join(', ') || '-'}</Text>
            </View>
            <View style={styles.infoItem}>
              <Ionicons name="walk-outline" size={20} color={colors.primary} />
              <Text style={styles.infoText}>{formatDistanceKm(Number(race.distanceKm || 0))}</Text>
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{t('mobile:race.about')}</Text>
            <Text style={styles.description}>{race.description || t('mobile:race.noDescription')}</Text>
          </View>

          <RaceGalleryPreview raceId={String(race.id)} />

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{t('mobile:race.categories')}</Text>
            {(race.categories || []).length ? (
              (race.categories || []).map((category: any) => (
                <View key={String(category.id)} style={styles.categoryCard}>
                  <View>
                    <Text style={styles.categoryName}>{category.name}</Text>
                    <Text style={styles.categoryDistance}>{formatDistanceKm(Number(category.distanceKm || race.distanceKm || 0))}</Text>
                  </View>
                  <Text style={styles.categoryFee}>
                    {category.registrationFee !== undefined && category.registrationFee !== null
                      ? formatRegistrationFee(category.registrationFee, race.currency)
                      : '-'}
                  </Text>
                </View>
              ))
            ) : (
              <Text style={styles.placeholderText}>{t('mobile:race.noCategories')}</Text>
            )}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{t('mobile:race.checkpoints')}</Text>
            <View style={styles.checkpointsList}>
              {checkpoints.length ? (
                checkpoints.map((checkpoint, index) => (
                  <View key={String(checkpoint.id)} style={styles.checkpointItem}>
                    <View style={styles.checkpointMarker}>
                      <View
                        style={[
                          styles.checkpointDot,
                          index === 0 && styles.checkpointDotStart,
                          index === checkpoints.length - 1 && styles.checkpointDotFinish,
                        ]}
                      />
                      {index < checkpoints.length - 1 && <View style={styles.checkpointLine} />}
                    </View>
                    <View style={styles.checkpointInfo}>
                      <Text style={styles.checkpointName}>{checkpoint.name}</Text>
                      <Text style={styles.checkpointDetails}>
                        {formatDistanceKm(Number(checkpoint.distanceFromStartKm || 0))}
                        {checkpoint.cutoffTime ? ` • ${t('mobile:race.cutoff', { time: checkpoint.cutoffTime })}` : ''}
                      </Text>
                    </View>
                  </View>
                ))
              ) : (
                <Text style={styles.placeholderText}>{t('mobile:race.noCheckpoints')}</Text>
              )}
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{t('mobile:race.participants')}</Text>
            <View style={styles.participantsCard}>
              <Text style={styles.participantsCount}>
                {formatNumber(filled)} {max > 0 ? `/ ${formatNumber(max)}` : ''}
              </Text>
              <Text style={styles.participantsLabel}>{t('mobile:race.registered')}</Text>
              <View style={styles.progressBar}>
                <View style={[styles.progressFill, { width: `${percent}%` }]} />
              </View>
            </View>
          </View>

          {canFollow && (publicResults.length > 0 || publicResultsErrorKind || favoritesErrorKind) && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>{t('mobile:race.followAthletesTitle')}</Text>
              <Text style={styles.followDescription}>{t('mobile:race.followAthletesDescription')}</Text>
              {publicResultsErrorKind && (
                <RequestErrorState
                  resource="results"
                  kind={publicResultsErrorKind}
                  onRetry={() => void (failedParticipantPage && failedParticipantPage > 0 ? loadMoreParticipants(failedParticipantPage) : loadFollowData())}
                  compact
                />
              )}
              {publicResults.length ? (
                <>
                  <View style={styles.followList}>
                    {publicResults.map((result) => {
                      const isFollowing = followedParticipantIds.includes(result.participantId);
                      const isBusy = Boolean(busyFollowKeys[result.participantId]);
                      const followDisabled = isBusy || Boolean(favoritesErrorKind) || isFollowBootstrapLoading;
                      return (
                        <View key={result.participantId} style={styles.followRow}>
                          <View style={styles.followDetails}>
                            <Text style={styles.followName}>
                              {result.participantName || t('mobile:following.athlete')}
                              {result.bibNumber ? ` #${result.bibNumber}` : ''}
                            </Text>
                            {result.status && <Text style={styles.followStatus}>{t(statusTranslationKey(result.status), { defaultValue: result.status })}</Text>}
                          </View>
                          <TouchableOpacity
                            style={[styles.followButton, isFollowing && styles.followButtonActive]}
                            onPress={() => void toggleFollow(result.participantId)}
                            disabled={followDisabled}
                            accessibilityRole="button"
                            accessibilityLabel={`${t(isFollowing ? 'mobile:race.unfollow' : 'mobile:race.follow')} ${result.participantName || t('mobile:following.athlete')}`}
                            accessibilityHint={t('mobile:race.followControlHint')}
                            accessibilityState={{ selected: isFollowing, busy: isBusy, disabled: followDisabled }}
                          >
                            {isBusy ? (
                              <ActivityIndicator size="small" color={isFollowing ? colors.onPrimary : colors.primary} />
                            ) : (
                              <Text style={[styles.followButtonText, isFollowing && styles.followButtonTextActive]}>
                                {isFollowing ? t('mobile:race.unfollow') : t('mobile:race.follow')}
                              </Text>
                            )}
                          </TouchableOpacity>
                        </View>
                      );
                    })}
                  </View>
                  {hasMoreParticipants && (
                    <TouchableOpacity
                      style={styles.loadMoreButton}
                      onPress={() => void loadMoreParticipants()}
                      disabled={isLoadingMoreParticipants}
                      accessibilityRole="button"
                      accessibilityLabel={t('mobile:race.loadMoreAthletes')}
                      accessibilityState={{ busy: isLoadingMoreParticipants, disabled: isLoadingMoreParticipants }}
                    >
                      {isLoadingMoreParticipants ? <ActivityIndicator size="small" color={colors.primary} /> : <Text style={styles.loadMoreText}>{t('mobile:race.loadMoreAthletes')}</Text>}
                    </TouchableOpacity>
                  )}
                </>
              ) : !publicResultsErrorKind ? (
                <Text style={styles.placeholderText}>{t('mobile:race.noPublicAthletes')}</Text>
              ) : null}
              {favoritesErrorKind && (
                <RequestErrorState resource="favorites" kind={favoritesErrorKind} onRetry={() => void loadFollowData()} compact />
              )}
            </View>
          )}

          <View style={styles.bottomSpacing} />
        </View>
      </ScrollView>

      <View style={styles.registerContainer}>
        {canRegister && myRegistration && (
          <View style={styles.registrationSummary} accessibilityLiveRegion="polite">
            <Text style={styles.registrationStatusText}>
              {t(`mobile:race.registrationStatus.${registrationState || 'pending'}`, { defaultValue: t('mobile:race.registrationStatus.pending') })}
              {myRegistration.bibNumber ? ` · ${t('mobile:race.bib', { bib: myRegistration.bibNumber })}` : ''}
            </Text>
            {myRegistration.paymentStatus === 'PAID' && (
              <Text style={styles.registrationNotice}>{t('mobile:payment.paid')}</Text>
            )}
            {paymentDue && (
              <>
                <Text style={styles.registrationNotice}>
                  {t('mobile:payment.due', { amount: formatCurrency(Number(myRegistration.amountDue), myRegistration.currency || race?.currency || 'USD') })}
                </Text>
                <TextInput
                  style={styles.input}
                  value={promoCode}
                  onChangeText={setPromoCode}
                  autoCapitalize="characters"
                  maxLength={50}
                  placeholder={t('mobile:payment.promoCode')}
                  placeholderTextColor={colors.mutedText}
                  accessibilityLabel={t('mobile:payment.promoCode')}
                />
                <TouchableOpacity style={styles.registerButton} onPress={() => void startPayment()} disabled={paying}
                  accessibilityRole="button" accessibilityLabel={t('mobile:payment.payNow')}
                  accessibilityState={{ busy: paying, disabled: paying }}>
                  <Text style={styles.registerButtonText}>{paying ? t('mobile:payment.opening') : t('mobile:payment.payNow')}</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        )}
        {canRegister && myRegistration?.checkInQrAvailable && (
          <TouchableOpacity style={styles.checkInQrButton} onPress={() => void openCheckInQr()}
            accessibilityRole="button" accessibilityLabel={t('mobile:race.checkInQr.action')}>
            <Text style={styles.checkInQrButtonText}>{t('mobile:race.checkInQr.action')}</Text>
          </TouchableOpacity>
        )}
        {canRegister && myRegistration?.canWithdraw && (
          <TouchableOpacity style={styles.withdrawButton} onPress={withdrawFromRace} disabled={withdrawing}
            accessibilityRole="button" accessibilityState={{ busy: withdrawing, disabled: withdrawing }}>
            <Text style={styles.withdrawButtonText}>{t('mobile:race.withdraw.action')}</Text>
          </TouchableOpacity>
        )}
        {canRegister && myRegistration && registrationState !== 'cancelled' && (
          <View style={styles.switchRow}>
            <Switch
              value={myRegistration.mediaPublicationConsent === true}
              onValueChange={(value) => void updateMediaConsent(value)}
              disabled={savingMediaConsent}
              accessibilityLabel={t('common:mediaPublicationManage')}
            />
            <Text style={styles.registrationNotice}>{t('common:mediaPublicationManage')}</Text>
          </View>
        )}
        {canRegister && myRegistration && registrationState !== 'cancelled' && (
          <View style={styles.switchRow}>
            <Switch
              value={myRegistration.publicLocationSharing === true}
              onValueChange={(value) => void updateLocationSharing(value)}
              disabled={savingLocationSharing}
              accessibilityLabel={t('common:locationSharingManage')}
              accessibilityHint={t('common:locationSharingHint')}
            />
            <View style={styles.switchText}>
              <Text style={[styles.registrationNotice, styles.switchLabel]}>{t('common:locationSharingManage')}</Text>
              <Text style={styles.switchHint}>{t('common:locationSharingHint')}</Text>
            </View>
          </View>
        )}
        {canRegister && myRegistration && registrationState !== 'cancelled' ? null : canRegister ? (
          registrationOpen ? (
            <TouchableOpacity style={styles.registerButton} onPress={openRegistration} disabled={isRegistering} accessibilityRole="button" accessibilityLabel={t('mobile:race.registerNow')} accessibilityState={{ busy: isRegistering, disabled: isRegistering }}>
              <Text style={styles.registerButtonText}>{isRegistering ? t('mobile:race.registering') : t('mobile:race.registerNow')}</Text>
            </TouchableOpacity>
          ) : (
            <Text style={styles.registrationNotice}>{t('mobile:race.register.notOpen')}</Text>
          )
        ) : (
          <Text style={styles.registrationNotice}>
            {user ? t('mobile:race.spectatorOnly') : t('mobile:race.athleteSignIn')}
          </Text>
        )}
      </View>

      <Modal visible={checkInQrOpen} animationType="slide" transparent onRequestClose={() => setCheckInQrOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, styles.checkInQrCard]}>
            <Text style={styles.modalTitle}>{t('mobile:race.checkInQr.title')}</Text>
            <Text style={styles.registrationNotice}>{t('mobile:race.checkInQr.body')}</Text>
            <View style={styles.checkInQrFrame} accessibilityLiveRegion="polite">
              {checkInQrImage ? (
                <Image source={{ uri: checkInQrImage }} style={styles.checkInQrImage}
                  accessible accessibilityLabel={t('mobile:race.checkInQr.alt')} />
              ) : (
                <ActivityIndicator color={colors.primary} />
              )}
            </View>
            <TouchableOpacity style={styles.registerButton} onPress={() => setCheckInQrOpen(false)} accessibilityRole="button">
              <Text style={styles.registerButtonText}>{t('mobile:race.checkInQr.close')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal visible={isRegisterOpen} animationType="slide" transparent onRequestClose={() => setIsRegisterOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.modalTitle}>{t('mobile:race.register.title', { name: race?.name ?? '' })}</Text>

              <Text style={styles.fieldLabel}>{t('mobile:race.register.category')}</Text>
              <View style={styles.optionRow}>
                {(race?.categories || []).map((category: any) => (
                  <TouchableOpacity
                    key={String(category.id)}
                    style={[styles.optionChip, selectedCategoryId === String(category.id) && styles.optionChipActive]}
                    onPress={() => setSelectedCategoryId(String(category.id))}
                  >
                    <Text style={[styles.optionChipText, selectedCategoryId === String(category.id) && styles.optionChipTextActive]}>
                      {category.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.fieldLabel}>{t('mobile:race.register.gender')}</Text>
              <View style={styles.optionRow} accessibilityRole="radiogroup">
                {GENDER_OPTIONS.map((option) => (
                  <TouchableOpacity
                    key={option.value}
                    style={[styles.optionChip, gender === option.value && styles.optionChipActive]}
                    onPress={() => setGender(option.value)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: gender === option.value }}
                  >
                    <Text style={[styles.optionChipText, gender === option.value && styles.optionChipTextActive]}>
                      {t(option.labelKey)}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.fieldLabel}>{t('mobile:race.register.dateOfBirth')}</Text>
              <TextInput
                style={styles.input}
                value={dateOfBirth}
                onChangeText={setDateOfBirth}
                placeholder={t('mobile:race.register.dateOfBirthHint')}
                placeholderTextColor={colors.mutedText}
                keyboardType="numbers-and-punctuation"
                maxLength={10}
                autoCorrect={false}
                accessibilityLabel={t('mobile:race.register.dateOfBirth')}
                accessibilityHint={t('mobile:race.register.dateOfBirthHint')}
              />

              <Text style={styles.fieldLabel}>{t('mobile:race.register.contactName')}</Text>
              <TextInput
                style={styles.input}
                value={contact.name}
                onChangeText={(value) => setContact((prev) => ({ ...prev, name: value }))}
                placeholder={t('mobile:race.register.contactNamePlaceholder')}
                placeholderTextColor={colors.mutedText}
              />

              <Text style={styles.fieldLabel}>{t('mobile:race.register.contactPhone')}</Text>
              <TextInput
                style={styles.input}
                value={contact.phone}
                onChangeText={(value) => setContact((prev) => ({ ...prev, phone: value }))}
                placeholder={t('mobile:race.register.contactPhonePlaceholder')}
                keyboardType="phone-pad"
                placeholderTextColor={colors.mutedText}
              />

              <Text style={styles.fieldLabel}>{t('mobile:race.register.relationship')}</Text>
              <TextInput
                style={styles.input}
                value={contact.relationship}
                onChangeText={(value) => setContact((prev) => ({ ...prev, relationship: value }))}
                placeholder={t('mobile:race.register.relationshipPlaceholder')}
                placeholderTextColor={colors.mutedText}
              />

              <Text style={styles.fieldLabel}>{t('mobile:race.register.bloodType')}</Text>
              <TextInput style={styles.input} value={medical.bloodType}
                onChangeText={(value) => setMedical((current) => ({ ...current, bloodType: value }))}
                placeholder={t('mobile:race.register.bloodTypePlaceholder')} placeholderTextColor={colors.mutedText} />
              <Text style={styles.fieldLabel}>{t('mobile:race.register.medicalConditions')}</Text>
              <TextInput style={styles.input} value={medical.medicalConditions}
                onChangeText={(value) => setMedical((current) => ({ ...current, medicalConditions: value }))}
                placeholder={t('mobile:race.register.medicalConditionsPlaceholder')} placeholderTextColor={colors.mutedText} />
              <Text style={styles.fieldLabel}>{t('mobile:race.register.allergies')}</Text>
              <TextInput style={styles.input} value={medical.allergies}
                onChangeText={(value) => setMedical((current) => ({ ...current, allergies: value }))}
                placeholder={t('mobile:race.register.allergiesPlaceholder')} placeholderTextColor={colors.mutedText} />

              <Text style={styles.fieldLabel}>{t('mobile:race.register.shirtSize')}</Text>
              <TextInput
                style={styles.input}
                value={shirtSize}
                onChangeText={setShirtSize}
                placeholder={t('mobile:race.register.shirtSizePlaceholder')}
                placeholderTextColor={colors.mutedText}
              />

              <Text style={styles.fieldLabel}>{t('mobile:race.register.teamName')}</Text>
              <TextInput
                style={styles.input}
                value={teamName}
                onChangeText={setTeamName}
                placeholder={t('mobile:race.register.teamNamePlaceholder')}
                placeholderTextColor={colors.mutedText}
              />

              <Text style={styles.fieldLabel}>{t('mobile:race.register.clubName')}</Text>
              <TextInput
                style={styles.input}
                value={clubName}
                onChangeText={setClubName}
                placeholder={t('mobile:race.register.clubNamePlaceholder')}
                placeholderTextColor={colors.mutedText}
              />

              {registrationFields.map((field) => (
                <View key={field.id}>
                  <Text style={styles.fieldLabel}>{field.label}{field.required ? ' *' : ''}</Text>
                  {field.fieldType === 'CHECKBOX' ? (
                    <View style={styles.switchRow}>
                      <Switch
                        value={answers[field.id] === 'true'}
                        onValueChange={(value) => setAnswers((prev) => ({ ...prev, [field.id]: value ? 'true' : 'false' }))}
                      />
                    </View>
                  ) : field.fieldType === 'SELECT' ? (
                    <View style={styles.optionRow}>
                      {(field.options || []).map((option) => (
                        <TouchableOpacity
                          key={option}
                          style={[styles.optionChip, answers[field.id] === option && styles.optionChipActive]}
                          onPress={() => setAnswers((prev) => ({ ...prev, [field.id]: option }))}
                        >
                          <Text style={[styles.optionChipText, answers[field.id] === option && styles.optionChipTextActive]}>
                            {option}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  ) : (
                    <TextInput
                      style={styles.input}
                      value={answers[field.id] || ''}
                      onChangeText={(value) => setAnswers((prev) => ({ ...prev, [field.id]: value }))}
                      keyboardType={field.fieldType === 'NUMBER' ? 'numeric' : 'default'}
                      placeholderTextColor={colors.mutedText}
                    />
                  )}
                </View>
              ))}

              <View style={styles.switchRow}>
                <Switch value={mediaPublicationConsent} onValueChange={setMediaPublicationConsent}
                  accessibilityLabel={t('common:mediaPublicationConsent')} />
                <Text style={styles.waiverLabel}>{t('common:mediaPublicationConsent')}</Text>
              </View>

              {race?.requireWaiver && (
                <View style={styles.waiverBox}>
                  {race?.waiverText ? <Text style={styles.waiverText}>{race.waiverText}</Text> : null}
                  <View style={styles.switchRow}>
                    <Switch value={waiverAccepted} onValueChange={setWaiverAccepted} />
                    <Text style={styles.waiverLabel}>
                      {race?.waiverVersion
                        ? t('mobile:race.register.acceptWaiverVersion', { version: race.waiverVersion })
                        : t('mobile:race.register.acceptWaiverLabel')}
                    </Text>
                  </View>
                </View>
              )}

              <View style={styles.modalActions}>
                <TouchableOpacity style={styles.modalCancel} onPress={() => setIsRegisterOpen(false)} disabled={isRegistering}>
                  <Text style={styles.modalCancelText}>{t('mobile:race.register.cancel')}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.modalConfirm} onPress={submitRegistration} disabled={isRegistering}>
                  <Text style={styles.modalConfirmText}>{isRegistering ? t('mobile:race.register.submitting') : t('mobile:race.register.submit')}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function createStyles(colors: AppColors) {
  return StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.cardBackground,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.cardBackground,
  },
  emptyText: {
    color: colors.subText,
    fontSize: 16,
  },
  bannerImage: {
    width: '100%',
    height: 250,
  },
  content: {
    padding: 20,
    marginTop: -24,
    backgroundColor: colors.cardBackground,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  statusBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    marginBottom: 12,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: colors.text,
    marginBottom: 16,
  },
  infoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
    marginBottom: 24,
  },
  infoItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    width: '45%',
  },
  infoText: {
    fontSize: 14,
    color: colors.subText,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text,
    marginBottom: 12,
  },
  description: {
    fontSize: 15,
    color: colors.subText,
    lineHeight: 24,
  },
  categoryCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.background,
    padding: 16,
    borderRadius: 12,
    marginBottom: 8,
  },
  categoryName: {
    fontSize: 16,
    fontWeight: '500',
    color: colors.text,
  },
  categoryDistance: {
    fontSize: 14,
    color: colors.subText,
    marginTop: 2,
  },
  categoryFee: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.primary,
  },
  placeholderText: {
    color: colors.subText,
    fontSize: 14,
  },
  checkpointsList: {},
  checkpointItem: {
    flexDirection: 'row',
    minHeight: 60,
  },
  checkpointMarker: {
    width: 24,
    alignItems: 'center',
  },
  checkpointDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.border,
    borderWidth: 2,
    borderColor: colors.cardBackground,
  },
  checkpointDotStart: {
    backgroundColor: colors.success,
  },
  checkpointDotFinish: {
    backgroundColor: colors.primaryButton,
  },
  checkpointLine: {
    flex: 1,
    width: 2,
    backgroundColor: colors.surfaceMuted,
  },
  checkpointInfo: {
    flex: 1,
    paddingLeft: 12,
    paddingBottom: 16,
  },
  checkpointName: {
    fontSize: 15,
    fontWeight: '500',
    color: colors.text,
  },
  checkpointDetails: {
    fontSize: 13,
    color: colors.subText,
    marginTop: 2,
  },
  participantsCard: {
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 16,
  },
  participantsCount: {
    fontSize: 24,
    fontWeight: 'bold',
    color: colors.text,
  },
  participantsLabel: {
    fontSize: 14,
    color: colors.subText,
    marginTop: 2,
  },
  followDescription: {
    color: colors.subText,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 12,
  },
  followList: {
    gap: 8,
  },
  followRow: {
    alignItems: 'center',
    backgroundColor: colors.background,
    borderRadius: 12,
    flexDirection: 'row',
    gap: 12,
    padding: 12,
  },
  followDetails: {
    flex: 1,
    gap: 2,
  },
  followName: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  followStatus: {
    color: colors.subText,
    fontSize: 12,
    textTransform: 'capitalize',
  },
  followButton: {
    alignItems: 'center',
    borderColor: colors.primary,
    borderRadius: 10,
    borderWidth: 1,
    minWidth: 82,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  followButtonActive: {
    backgroundColor: colors.primaryButton,
  },
  followButtonText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  followButtonTextActive: {
    color: colors.onPrimary,
  },
  loadMoreButton: {
    alignItems: 'center',
    borderColor: colors.secondary,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 12,
    minHeight: 42,
    paddingHorizontal: 12,
  },
  loadMoreText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  progressBar: {
    height: 8,
    borderRadius: 999,
    backgroundColor: colors.surfaceMuted,
    marginTop: 12,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.primaryButton,
  },
  registerContainer: {
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.cardBackground,
  },
  checkInQrButton: {
    backgroundColor: colors.successSurface,
    borderWidth: 1,
    borderColor: colors.primary,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 8,
  },
  checkInQrButtonText: {
    color: colors.primary,
    fontSize: 15,
    fontWeight: '600',
  },
  checkInQrCard: {
    alignItems: 'stretch',
    gap: 12,
  },
  checkInQrFrame: {
    alignSelf: 'center',
    width: 264,
    height: 264,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.cardBackground,
    borderRadius: 12,
  },
  checkInQrImage: {
    width: 256,
    height: 256,
  },
  withdrawButton: {
    borderWidth: 1,
    borderColor: colors.danger,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 8,
  },
  withdrawButtonText: {
    color: colors.dangerText,
    fontSize: 15,
    fontWeight: '600',
  },
  registerButton: {
    backgroundColor: colors.primaryButton,
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  registerButtonText: {
    color: colors.onPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
  liveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: colors.secondary,
    backgroundColor: colors.primarySurface,
    borderRadius: 14,
    padding: 14,
    marginBottom: 16,
  },
  liveButtonText: {
    flex: 1,
  },
  liveButtonTitle: {
    color: colors.primary,
    fontSize: 15,
    fontWeight: '700',
  },
  liveButtonHint: {
    color: colors.subText,
    fontSize: 13,
    marginTop: 2,
  },
  registrationSummary: {
    gap: 10,
    marginBottom: 8,
  },
  registrationStatusText: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
  registrationNotice: {
    color: colors.subText,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  bottomSpacing: {
    height: 24,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: colors.cardBackground,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 32,
    maxHeight: '90%',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.text,
    marginBottom: 16,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
    marginTop: 12,
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.background,
  },
  optionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  optionChip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: colors.background,
  },
  optionChipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.secondary,
  },
  optionChipText: {
    fontSize: 14,
    color: colors.subText,
  },
  optionChipTextActive: {
    color: colors.primary,
    fontWeight: '600',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  switchText: {
    flex: 1,
  },
  switchLabel: {
    textAlign: 'left',
  },
  switchHint: {
    color: colors.subText,
    fontSize: 12,
    lineHeight: 16,
  },
  waiverBox: {
    marginTop: 16,
    borderWidth: 1,
    borderColor: colors.warning,
    backgroundColor: colors.warningSurface,
    borderRadius: 12,
    padding: 12,
  },
  waiverText: {
    fontSize: 13,
    color: colors.warningText,
    marginBottom: 8,
  },
  waiverLabel: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: colors.warningText,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 24,
  },
  modalCancel: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  modalCancelText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.subText,
  },
  modalConfirm: {
    flex: 1,
    backgroundColor: colors.primaryButton,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  modalConfirmText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.onPrimary,
  },
});
}

function useStyles() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
