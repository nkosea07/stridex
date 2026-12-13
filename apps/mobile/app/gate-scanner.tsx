import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { formatTime } from '@/lib/format';
import { createRepeatFilter, normaliseManualCode, scannableEvents, scanTone, type ScanTone } from '@/lib/gateScan';
import { getInstallId } from '@/lib/installId';
import { isOperationsRole } from '@/lib/capabilities';
import { staffErrorKey, validSelection } from '@/lib/operations';
import { useAuthStore } from '@/store/auth';
import type { EventGate, ScannableEvent, TicketScanResult } from '@/types';
import { useTheme } from '@/contexts/theme';
import type { AppColors } from '@/constants/Colors';

const AUTO_RESUME_MS = 2500;
const RECENT_LIMIT = 5;

const TONES: Record<ScanTone, { background: string; icon: 'checkmark-circle' | 'alert-circle' | 'close-circle' }> = {
  admitted: { background: '#15803D', icon: 'checkmark-circle' },
  repeat: { background: '#B45309', icon: 'alert-circle' },
  refused: { background: '#B91C1C', icon: 'close-circle' },
};

function pick(current: string, options: { id: string }[]) {
  return validSelection(current, options.map((option) => ({ id: option.id, name: '' })))
    || (options.length === 1 ? options[0].id : '');
}

export default function GateScannerScreen() {
  const { colors, styles } = useStyles();
  const { t } = useTranslation();
  const { user } = useAuthStore();
  const canOperate = isOperationsRole(user?.role);
  const [events, setEvents] = useState<ScannableEvent[]>([]);
  const [eventId, setEventId] = useState('');
  const [gates, setGates] = useState<EventGate[]>([]);
  const [gateId, setGateId] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [locked, setLocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<TicketScanResult | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [recent, setRecent] = useState<TicketScanResult[]>([]);
  const [manualCode, setManualCode] = useState('');
  const [permission, requestPermission] = useCameraPermissions();
  const repeatFilter = useMemo(() => createRepeatFilter(), []);
  const resumeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useFocusEffect(useCallback(() => {
    if (!canOperate) return;
    let active = true;
    setLoading(true);
    setLoadError(null);
    api.getScannableEvents()
      .then((rows) => {
        if (!active) return;
        const options = scannableEvents(rows);
        setEvents(options);
        setEventId((current) => pick(current, options));
      })
      .catch((error) => { if (active) setLoadError(t(staffErrorKey(error))); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [canOperate, t]));

  useEffect(() => {
    setGates([]);
    setGateId('');
    if (!eventId) return;
    let active = true;
    api.getEventGates(eventId)
      .then((rows) => {
        if (!active) return;
        const open = rows.filter((gate) => gate.active);
        setGates(open);
        setGateId((current) => pick(current, open));
      })
      .catch((error) => { if (active) setLoadError(t(staffErrorKey(error))); });
    return () => { active = false; };
  }, [eventId, t]);

  useEffect(() => () => { if (resumeTimer.current) clearTimeout(resumeTimer.current); }, []);

  const next = () => {
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
    setResult(null);
    setScanError(null);
    setLocked(false);
  };

  const submit = async (rawCode: string) => {
    const code = normaliseManualCode(rawCode);
    if (!code || !eventId || !gateId || busy) return;
    setLocked(true);
    setBusy(true);
    setScanError(null);
    try {
      const scanned = await api.scanTicket(eventId, gateId, code, await getInstallId());
      setResult(scanned);
      setRecent((current) => [scanned, ...current].slice(0, RECENT_LIMIT));
      setManualCode('');
      if (scanned.admitted) {
        resumeTimer.current = setTimeout(next, AUTO_RESUME_MS);
      }
    } catch (error) {
      setScanError(t(staffErrorKey(error)));
    } finally {
      setBusy(false);
    }
  };

  const openCamera = async () => {
    if (!permission?.granted) {
      const granted = await requestPermission();
      if (!granted.granted) {
        Alert.alert(t('mobile:gateScan.cameraTitle'), t('mobile:gateScan.cameraDenied'));
        return;
      }
    }
    next();
    setScanning(true);
  };

  if (!canOperate) {
    return <View style={styles.center}><Text style={styles.muted}>{t('mobile:operations.unavailable')}</Text></View>;
  }

  const tone = result ? TONES[scanTone(result.result)] : null;
  const ready = Boolean(eventId && gateId);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.title} accessibilityRole="header">{t('mobile:gateScan.title')}</Text>
      <Text style={styles.muted}>{t('mobile:gateScan.description')}</Text>
      {loading ? <ActivityIndicator color={colors.primary} /> : null}
      {loadError ? <Text style={styles.error} accessibilityRole="alert">{loadError}</Text> : null}

      <Text style={styles.label}>{t('mobile:gateScan.event')}</Text>
      <View style={styles.row}>
        {events.map((event) => (
          <TouchableOpacity key={event.id} accessibilityRole="button" accessibilityState={{ selected: eventId === event.id }}
            onPress={() => setEventId(event.id)} style={[styles.chip, eventId === event.id && styles.chipActive]}>
            <Text style={[styles.chipText, eventId === event.id && styles.chipTextActive]}>{event.name}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {!loading && !loadError && events.length === 0 ? <Text style={styles.muted}>{t('mobile:gateScan.noEvents')}</Text> : null}

      {eventId ? (
        <>
          <Text style={styles.label}>{t('mobile:gateScan.gate')}</Text>
          <View style={styles.row}>
            {gates.map((gate) => (
              <TouchableOpacity key={gate.id} accessibilityRole="button" accessibilityState={{ selected: gateId === gate.id }}
                onPress={() => setGateId(gate.id)} style={[styles.chip, gateId === gate.id && styles.chipActive]}>
                <Text style={[styles.chipText, gateId === gate.id && styles.chipTextActive]}>{gate.name}</Text>
              </TouchableOpacity>
            ))}
          </View>
          {gates.length === 0 && !loadError ? <Text style={styles.muted}>{t('mobile:gateScan.noGates')}</Text> : null}
        </>
      ) : null}

      {result && tone ? (
        <View style={[styles.result, { backgroundColor: tone.background }]} accessibilityRole="alert" accessibilityLiveRegion="assertive">
          <Ionicons name={tone.icon} size={56} color={colors.onPrimary} />
          <Text style={styles.resultTitle}>{t(`mobile:gateScan.results.${result.result}`)}</Text>
          {result.holderName ? <Text style={styles.resultName}>{result.holderName}</Text> : null}
          {result.credentialLabel || result.organisation ? (
            <Text style={styles.resultDetail}>{[result.credentialLabel, result.organisation].filter(Boolean).join(', ')}</Text>
          ) : null}
          {result.result === 'ALREADY_ADMITTED' && result.previousAdmissionAt ? (
            <Text style={styles.resultDetail}>
              {result.previousGateName
                ? t('mobile:gateScan.previousAt', { time: formatTime(result.previousAdmissionAt), gate: result.previousGateName })
                : t('mobile:gateScan.previousTime', { time: formatTime(result.previousAdmissionAt) })}
            </Text>
          ) : null}
          <TouchableOpacity style={styles.nextButton} onPress={next} accessibilityRole="button">
            <Text style={styles.nextText}>{t('mobile:gateScan.next')}</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {scanError ? (
        <View style={[styles.result, { backgroundColor: '#475569' }]} accessibilityRole="alert">
          <Ionicons name="cloud-offline-outline" size={44} color={colors.onPrimary} />
          <Text style={styles.resultDetail}>{scanError}</Text>
          <TouchableOpacity style={styles.nextButton} onPress={next} accessibilityRole="button">
            <Text style={styles.nextText}>{t('mobile:gateScan.tryAgain')}</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {scanning && ready ? (
        <View style={styles.cameraBox}>
          <CameraView style={styles.camera} facing="back"
            onBarcodeScanned={locked ? undefined : ({ data }) => { if (repeatFilter(data)) void submit(data); }}
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }} />
          {busy ? <ActivityIndicator color={colors.primary} /> : null}
          <TouchableOpacity style={styles.secondaryButton} onPress={() => setScanning(false)} accessibilityRole="button">
            <Text style={styles.secondaryText}>{t('mobile:gateScan.stopCamera')}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <TouchableOpacity style={[styles.primaryButton, !ready && styles.disabled]} disabled={!ready}
          onPress={() => void openCamera()} accessibilityRole="button">
          <Ionicons name="scan-outline" size={20} color={colors.onPrimary} />
          <Text style={styles.primaryText}>{t('mobile:gateScan.startCamera')}</Text>
        </TouchableOpacity>
      )}

      <Text style={styles.label}>{t('mobile:gateScan.manualLabel')}</Text>
      <View style={styles.manualRow}>
        <TextInput style={[styles.input, styles.manualInput]} value={manualCode} onChangeText={setManualCode} editable={ready && !busy}
          placeholder={t('mobile:gateScan.manualPlaceholder')} accessibilityLabel={t('mobile:gateScan.manualLabel')}
          autoCapitalize="none" autoCorrect={false} maxLength={1000} />
        <TouchableOpacity style={[styles.checkButton, (!ready || busy || !manualCode.trim()) && styles.disabled]}
          disabled={!ready || busy || !manualCode.trim()} onPress={() => { next(); void submit(manualCode); }} accessibilityRole="button">
          <Text style={styles.primaryText}>{t('mobile:gateScan.check')}</Text>
        </TouchableOpacity>
      </View>

      {recent.length ? (
        <View style={styles.recent}>
          <Text style={styles.label}>{t('mobile:gateScan.recent')}</Text>
          {recent.map((entry) => (
            <View key={`${entry.scannedAt}-${entry.result}`} style={styles.recentRow}>
              <View style={[styles.dot, { backgroundColor: TONES[scanTone(entry.result)].background }]} />
              <Text style={styles.recentText} numberOfLines={1}>
                {t('mobile:gateScan.recentEntry', {
                  time: formatTime(entry.scannedAt),
                  result: t(`mobile:gateScan.results.${entry.result}`),
                  name: entry.holderName ?? t('mobile:gateScan.unknownHolder'),
                })}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

function createStyles(colors: AppColors) {
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 12 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  title: { fontSize: 26, fontWeight: '800', color: colors.text },
  muted: { color: colors.subText },
  error: { color: colors.dangerText },
  label: { fontWeight: '700', color: colors.text, marginTop: 4 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, backgroundColor: colors.surfaceMuted },
  chipActive: { backgroundColor: colors.primaryButton },
  chipText: { color: colors.text, fontSize: 13 },
  chipTextActive: { color: colors.onPrimary },
  result: { alignItems: 'center', gap: 8, borderRadius: 20, padding: 20 },
  resultTitle: { color: colors.onPrimary, fontSize: 28, fontWeight: '800', textAlign: 'center' },
  resultName: { color: colors.onPrimary, fontSize: 20, fontWeight: '700', textAlign: 'center' },
  resultDetail: { color: '#F8FAFC', fontSize: 15, textAlign: 'center' },
  nextButton: { marginTop: 8, backgroundColor: '#FFFFFF', borderRadius: 12, paddingVertical: 10, paddingHorizontal: 24 },
  nextText: { color: '#0F172A', fontWeight: '800' },
  cameraBox: { gap: 12 },
  camera: { height: 340, borderRadius: 16, overflow: 'hidden' },
  primaryButton: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primaryButton, borderRadius: 12, padding: 16 },
  primaryText: { color: colors.onPrimary, fontWeight: '700' },
  secondaryButton: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.primary, borderRadius: 12, padding: 14 },
  secondaryText: { color: colors.primary, fontWeight: '700' },
  manualRow: { flexDirection: 'row', gap: 8 },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 14, backgroundColor: colors.cardBackground },
  manualInput: { flex: 1 },
  checkButton: { justifyContent: 'center', backgroundColor: colors.primaryButton, borderRadius: 12, paddingHorizontal: 18 },
  disabled: { opacity: 0.5 },
  recent: { gap: 8, marginTop: 4 },
  recentRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  recentText: { flex: 1, color: colors.text },
});
}

function useStyles() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
