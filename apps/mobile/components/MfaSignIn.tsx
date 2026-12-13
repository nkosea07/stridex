import { useEffect, useState, useMemo } from 'react';
import { ActivityIndicator, Alert, Image, Linking, Platform, ScrollView, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { mfaErrorKey, normaliseMfaCode } from '@/lib/mfa';
import { useAuthStore } from '@/store/auth';
import type { AuthResponse, MfaChallenge, MfaEnrollment, User } from '@/types';
import { useTheme } from '@/contexts/theme';
import type { AppColors } from '@/constants/Colors';

interface MfaSignInProps {
  challenge: MfaChallenge;
  onSignedIn: (user: User) => void;
  onCancel: () => void;
}

export function MfaSignIn({ challenge, onSignedIn, onCancel }: MfaSignInProps) {
  const { colors, styles } = useStyles();
  const { t } = useTranslation();
  const { verifyMfa, completeMfaSession } = useAuthStore();
  const [enrollment, setEnrollment] = useState<MfaEnrollment | null>(null);
  const [enrollmentFailed, setEnrollmentFailed] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<AuthResponse | null>(null);

  useEffect(() => {
    if (!challenge.enrollmentRequired) return;
    let active = true;
    api.beginMfaEnrollment(challenge.challengeToken)
      .then((value) => { if (active) setEnrollment(value); })
      .catch(() => { if (active) setEnrollmentFailed(true); });
    return () => { active = false; };
  }, [challenge]);

  const finish = async (response: AuthResponse) => {
    setBusy(true);
    try {
      onSignedIn(await completeMfaSession(response));
    } catch {
      setError(t('mobile:mfa.errors.generic'));
      setBusy(false);
    }
  };

  const submit = async () => {
    const value = normaliseMfaCode(code);
    if (!value || busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await verifyMfa(challenge, value);
      if (response.recoveryCodes?.length) {
        setPending(response);
        setBusy(false);
      } else {
        await finish(response);
      }
    } catch (verifyError) {
      setError(t(mfaErrorKey(verifyError)));
      setBusy(false);
    }
  };

  const openAuthenticator = async () => {
    if (!enrollment) return;
    try {
      await Linking.openURL(enrollment.provisioningUri);
    } catch {
      Alert.alert(t('mobile:mfa.enrollTitle'), t('mobile:mfa.noAuthenticator'));
    }
  };

  if (pending) {
    const codes = pending.recoveryCodes ?? [];
    return (
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Ionicons name="key-outline" size={44} color={colors.primary} />
        <Text style={styles.title} accessibilityRole="header">{t('mobile:mfa.recoveryTitle')}</Text>
        <Text style={styles.body}>{t('mobile:mfa.recoveryDescription')}</Text>
        <View style={styles.codesBox}>
          {codes.map((recoveryCode) => <Text key={recoveryCode} selectable style={styles.mono}>{recoveryCode}</Text>)}
        </View>
        <TouchableOpacity style={styles.secondaryButton} accessibilityRole="button"
          onPress={() => void Share.share({ message: codes.join('\n') }).catch(() => undefined)}>
          <Ionicons name="share-outline" size={18} color={colors.primary} />
          <Text style={styles.secondaryText}>{t('mobile:mfa.shareCodes')}</Text>
        </TouchableOpacity>
        {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
        <TouchableOpacity style={[styles.primaryButton, busy && styles.disabled]} disabled={busy}
          onPress={() => void finish(pending)} accessibilityRole="button">
          {busy ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.primaryText}>{t('mobile:mfa.recoverySaved')}</Text>}
        </TouchableOpacity>
      </ScrollView>
    );
  }

  const waitingForSetup = challenge.enrollmentRequired && !enrollment;

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Ionicons name="shield-checkmark-outline" size={44} color={colors.primary} />
      <Text style={styles.title} accessibilityRole="header">
        {challenge.enrollmentRequired ? t('mobile:mfa.enrollTitle') : t('mobile:mfa.title')}
      </Text>
      <Text style={styles.body}>
        {challenge.enrollmentRequired ? t('mobile:mfa.enrollDescription') : t('mobile:mfa.verifyDescription')}
      </Text>

      {challenge.enrollmentRequired ? (
        <View style={styles.setupBox} accessibilityLiveRegion="polite">
          {enrollment ? (
            <>
              <TouchableOpacity style={styles.primaryButton} onPress={() => void openAuthenticator()} accessibilityRole="button">
                <Ionicons name="open-outline" size={18} color={colors.onPrimary} />
                <Text style={styles.primaryText}>{t('mobile:mfa.openAuthenticator')}</Text>
              </TouchableOpacity>
              <Text style={styles.muted}>{t('mobile:mfa.manualKey')}</Text>
              <Text selectable style={[styles.mono, styles.secret]}>{enrollment.secret}</Text>
              {enrollment.qrCodeDataUri ? (
                <>
                  <Text style={styles.muted}>{t('mobile:mfa.otherDevice')}</Text>
                  <Image source={{ uri: enrollment.qrCodeDataUri }} style={styles.qr} resizeMode="contain"
                    accessibilityLabel={t('mobile:mfa.qrAlt')} />
                </>
              ) : null}
            </>
          ) : enrollmentFailed ? (
            <Text style={styles.error} accessibilityRole="alert">{t('mobile:mfa.enrollFailed')}</Text>
          ) : (
            <View style={styles.row}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.muted}>{t('mobile:mfa.loadingEnrollment')}</Text>
            </View>
          )}
        </View>
      ) : null}

      <Text style={styles.label}>{t('mobile:mfa.code')}</Text>
      <TextInput
        style={styles.input}
        value={code}
        onChangeText={setCode}
        editable={!busy && !waitingForSetup}
        accessibilityLabel={t('mobile:mfa.code')}
        autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
        textContentType="oneTimeCode"
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus={!challenge.enrollmentRequired}
        maxLength={64}
        onSubmitEditing={() => void submit()}
        returnKeyType="done"
      />
      {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}

      <TouchableOpacity style={[styles.primaryButton, (busy || waitingForSetup || !code.trim()) && styles.disabled]}
        disabled={busy || waitingForSetup || !code.trim()} onPress={() => void submit()} accessibilityRole="button">
        {busy ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.primaryText}>{t('mobile:mfa.verify')}</Text>}
      </TouchableOpacity>
      <TouchableOpacity style={styles.linkButton} onPress={onCancel} disabled={busy} accessibilityRole="button">
        <Text style={styles.linkText}>{t('mobile:mfa.back')}</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const mono = Platform.OS === 'ios' ? 'Menlo' : 'monospace';

function createStyles(colors: AppColors) {
  return StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'center', padding: 24, gap: 12 },
  title: { fontSize: 24, fontWeight: '800', color: colors.text },
  body: { fontSize: 15, color: colors.subText, lineHeight: 21 },
  muted: { color: colors.subText, fontSize: 13 },
  label: { fontWeight: '700', color: colors.text, marginTop: 4 },
  setupBox: { gap: 10, padding: 14, borderWidth: 1, borderColor: colors.border, borderRadius: 12, backgroundColor: colors.background },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  mono: { fontFamily: mono, color: colors.text, fontSize: 15 },
  secret: { fontWeight: '700' },
  qr: { width: 180, height: 180, alignSelf: 'center', backgroundColor: '#FFFFFF', borderRadius: 8 },
  codesBox: { padding: 16, borderRadius: 12, backgroundColor: colors.surfaceMuted, gap: 6 },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 14, fontSize: 18, letterSpacing: 2, color: colors.text },
  error: { color: colors.dangerText },
  primaryButton: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primaryButton, borderRadius: 12, padding: 16 },
  primaryText: { color: colors.onPrimary, fontWeight: '700', fontSize: 16 },
  secondaryButton: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.primary, borderRadius: 12, padding: 14 },
  secondaryText: { color: colors.primary, fontWeight: '700' },
  disabled: { opacity: 0.5 },
  linkButton: { alignItems: 'center', padding: 8 },
  linkText: { color: colors.primary, fontWeight: '600' },
});
}

function useStyles() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
