import { View, Text, TextInput, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform, Alert } from 'react-native';
import { Link, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useState, useMemo } from 'react';
import { useAuthStore } from '@/store/auth';
import { MfaSignIn } from '@/components/MfaSignIn';
import type { MfaChallenge } from '@/types';
import { safeReturnPath } from '@/lib/ticketCheckout';
import { api, ApiRequestError } from '@/lib/api';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/contexts/theme';
import type { AppColors } from '@/constants/Colors';

export default function LoginScreen() {
  const { colors, styles } = useStyles();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const { login } = useAuthStore();
  const { t } = useTranslation();
  const [isRecovering, setIsRecovering] = useState(false);
  const [challenge, setChallenge] = useState<MfaChallenge | null>(null);
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>();
  const destination = safeReturnPath(returnTo) ?? '/(tabs)';

  const handleRecovery = async () => {
    if (!email || !password) {
      Alert.alert(t('mobile:login.recoveryTitle'), t('mobile:login.recoveryCredentialsRequired'));
      return;
    }
    setIsRecovering(true);
    try {
      await api.cancelDeletionWithPassword(email.trim(), password);
      Alert.alert(t('mobile:login.recoveryTitle'), t('mobile:login.recoveryResult'));
    } catch {
      Alert.alert(t('mobile:login.recoveryTitle'), t('mobile:login.recoveryError'));
    } finally {
      setIsRecovering(false);
    }
  };

  const resendVerification = async () => {
    try {
      await api.resendVerification(email.trim());
      Alert.alert(t('mobile:login.verifyTitle'), t('mobile:login.verificationSent'));
    } catch (error: any) {
      Alert.alert(t('mobile:login.verifyTitle'), error?.status === 429
        ? t('mobile:login.failure.tooManyAttempts')
        : t('mobile:login.verificationFailed'));
    }
  };

  const handleLogin = async () => {
    if (!email || !password) {
      Alert.alert(t('mobile:ui.login.error'), t('mobile:ui.login.pleaseFillInAllFields'));
      return;
    }

    setIsLoading(true);
    try {
      const result = await login(email.trim(), password);
      if (result.kind === 'mfa') {
        setPassword('');
        setChallenge(result.challenge);
      } else {
        router.replace(destination);
      }
    } catch (error: any) {
      if (error?.code === 'EMAIL_VERIFICATION_REQUIRED') {
        Alert.alert(t('mobile:login.verifyTitle'), t('mobile:login.verifyBody'), [
          { text: t('mobile:login.verifyLater'), style: 'cancel' },
          { text: t('mobile:login.resendVerification'), onPress: () => void resendVerification() },
        ]);
        return;
      }
      const reason = error instanceof ApiRequestError && error.isNetworkError
        ? 'network'
        : error?.status === 429 ? 'tooManyAttempts' : 'invalidCredentials';
      Alert.alert(t('mobile:ui.login.loginFailed'), t(`mobile:login.failure.${reason}`));
    } finally {
      setIsLoading(false);
    }
  };

  if (challenge) {
    return (
      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        enabled={Platform.OS !== 'web'}>
        <MfaSignIn challenge={challenge} onSignedIn={() => router.replace(destination)} onCancel={() => setChallenge(null)} />
      </KeyboardAvoidingView>
    );
  }

  return (
    <KeyboardAvoidingView 
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      enabled={Platform.OS !== 'web'} // Disable KeyboardAvoidingView on web
    >
      <View style={styles.content}>
        {/* Header */}
        <View style={styles.header}>
          <Ionicons name="walk" size={60} color={colors.primary} />
          <Text style={styles.title}>{t('mobile:ui.login.raceTracker')}</Text>
          <Text style={styles.subtitle}>{t('mobile:ui.login.signInToContinue')}</Text>
        </View>

        {/* Form */}
        <View style={styles.form}>
          <View style={styles.inputContainer}>
            <Ionicons name="mail-outline" size={20} color={colors.subText} style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder={t('mobile:ui.login.emailAddress')}
              placeholderTextColor={colors.mutedText}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
            />
          </View>

          <View style={styles.inputContainer}>
            <Ionicons name="lock-closed-outline" size={20} color={colors.subText} style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder={t('mobile:ui.login.passwordLabel')}
              placeholderTextColor={colors.mutedText}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoComplete="password"
            />
            <TouchableOpacity onPress={() => setShowPassword(!showPassword)}>
              <Ionicons 
                name={showPassword ? 'eye-off-outline' : 'eye-outline'} 
                size={20} 
                color={colors.subText} 
              />
            </TouchableOpacity>
          </View>

          <Link href={{ pathname: '/(auth)/forgot-password', params: email.trim() ? { email: email.trim() } : {} }} asChild>
            <TouchableOpacity style={styles.forgotPassword} accessibilityRole="link">
              <Text style={styles.forgotPasswordText}>{t('mobile:ui.login.forgotPassword')}</Text>
            </TouchableOpacity>
          </Link>

          <TouchableOpacity 
            style={[
              styles.signInButton, 
              isLoading && styles.signInButtonDisabled
            ]}
            onPress={handleLogin}
            disabled={isLoading}
            activeOpacity={0.8}
          >
            <Text style={styles.signInButtonText}>
              {isLoading ? t('mobile:login.signingIn') : t('mobile:login.signIn')}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={handleRecovery} disabled={isLoading || isRecovering}
            accessibilityRole="button" accessibilityLabel={t('mobile:login.cancelDeletion')}>
            <Text style={styles.forgotPasswordText}>
              {isRecovering ? t('mobile:login.recovering') : t('mobile:login.cancelDeletion')}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Sign Up Link */}
        <View style={styles.signUpContainer}>
          <Text style={styles.signUpText}>{t('mobile:login.noAccount')} </Text>
          <Link href="/(auth)/register" asChild>
            <TouchableOpacity>
              <Text style={styles.signUpLink}>{t('mobile:ui.login.signUp')}</Text>
            </TouchableOpacity>
          </Link>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

function createStyles(colors: AppColors) {
  return StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.cardBackground,
  },
  content: {
    flex: 1,
    padding: 24,
    justifyContent: 'center',
  },
  header: {
    alignItems: 'center',
    marginBottom: 40,
  },
  title: {
    fontSize: 32,
    fontWeight: 'bold',
    color: colors.primary,
    marginTop: 12,
  },
  subtitle: {
    fontSize: 16,
    color: colors.subText,
    marginTop: 8,
  },
  form: {
    gap: 16,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceMuted,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  inputIcon: {
    marginRight: 12,
  },
  input: {
    flex: 1,
    fontSize: 16,
    color: colors.text,
  },
  forgotPassword: {
    alignSelf: 'flex-end',
  },
  forgotPasswordText: {
    fontSize: 14,
    color: colors.primary,
    fontWeight: '500',
  },
  signInButton: {
    backgroundColor: colors.primaryButton,
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 8,
  },
  signInButtonDisabled: {
    opacity: 0.7,
  },
  signInButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.onPrimary,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 32,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.surfaceMuted,
  },
  dividerText: {
    marginHorizontal: 16,
    fontSize: 14,
    color: colors.mutedText,
  },
  socialButtons: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 16,
  },
  socialButton: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.surfaceMuted,
    justifyContent: 'center',
    alignItems: 'center',
  },
  signUpContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 32,
  },
  signUpText: {
    fontSize: 14,
    color: colors.subText,
  },
  signUpLink: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.primary,
  },
});
}

function useStyles() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
