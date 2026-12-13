import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, KeyboardAvoidingView, Platform, Alert } from 'react-native';
import { Link, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { API_CONTRACT } from '@race-tracker/contracts';
import { useAuthStore } from '@/store/auth';
import type { UserCapability } from '@/types';
import { useTheme } from '@/contexts/theme';
import type { AppColors } from '@/constants/Colors';

const experienceOptions: {
  key: 'athlete' | 'spectator' | 'both';
  capabilities: UserCapability[];
  icon: keyof typeof Ionicons.glyphMap;
  titleKey: string;
  descriptionKey: string;
}[] = [
  {
    key: 'athlete',
    capabilities: ['ATHLETE'],
    icon: 'walk-outline',
    titleKey: 'mobile:register.joinRace',
    descriptionKey: 'mobile:register.joinRaceDescription',
  },
  {
    key: 'spectator',
    capabilities: ['SPECTATOR'],
    icon: 'eye-outline',
    titleKey: 'mobile:register.followRaces',
    descriptionKey: 'mobile:register.followRacesDescription',
  },
  {
    key: 'both',
    capabilities: ['ATHLETE', 'SPECTATOR'],
    icon: 'people-outline',
    titleKey: 'mobile:register.both',
    descriptionKey: 'mobile:register.bothDescription',
  },
];

export default function RegisterScreen() {
  const { colors, styles } = useStyles();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [acceptedPrivacy, setAcceptedPrivacy] = useState(false);
  const [experiences, setExperiences] = useState<UserCapability[]>(['ATHLETE']);
  const { register } = useAuthStore();
  const { t } = useTranslation();

  const selectExperience = (capabilities: UserCapability[]) => {
    setExperiences(capabilities);
  };

  const handleRegister = async () => {
    
    if (!firstName || !lastName || !email || !password || !confirmPassword) {
      console.warn('[Register] Validation failed: missing required fields');
      Alert.alert(t('mobile:ui.register.error'), t('mobile:ui.register.pleaseFillInAllRequiredFields'));
      return;
    }

    if (password !== confirmPassword) {
      console.warn('[Register] Validation failed: password mismatch');
      Alert.alert(t('mobile:ui.register.error'), t('mobile:ui.register.passwordsDoNotMatch'));
      return;
    }

    if (password.length < 8) {
      console.warn('[Register] Validation failed: password too short');
      Alert.alert(t('mobile:ui.register.error'), t('mobile:ui.register.passwordMustBeAtLeast8'));
      return;
    }

    if (!acceptedPrivacy) {
      Alert.alert(t('legal:registration.errorTitle'), t('legal:registration.required'));
      return;
    }

    setIsLoading(true);
    try {
      const response = await register({
        firstName: firstName.trim(), 
        lastName: lastName.trim(), 
        email: email.trim(), 
        phone: phone.trim(), 
        password,
        privacyPolicyAccepted: true,
        privacyPolicyVersion: API_CONTRACT.legal.privacyPolicyVersion,
        termsAccepted: true,
        termsVersion: API_CONTRACT.legal.termsVersion,
        experiences,
      });

      if (response.requiresEmailVerification || !response.token) {
        Alert.alert(
          t('mobile:login.verifyTitle'),
          t('mobile:register.verifyEmailSent'),
          [{ text: t('mobile:register.ok'), onPress: () => router.replace('/(auth)/login') }],
        );
        return;
      }
      setTimeout(() => {
        router.replace('/(tabs)');
      }, 0);
      
    } catch (error: any) {
      Alert.alert(t('mobile:ui.register.error'), error?.isNetworkError
        ? t('mobile:login.failure.network')
        : error?.status === 409 ? t('mobile:register.emailInUse') : t('mobile:register.failed'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView 
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      enabled={Platform.OS !== 'web'}
    >
      <ScrollView 
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.title}>{t('mobile:ui.register.createAccount')}</Text>
          <Text style={styles.subtitle}>{t('mobile:ui.register.joinThousandsOfAthletesTrackingTheir')}</Text>
        </View>

        {/* Form */}
        <View style={styles.form}>
          <View style={styles.onboardingSection}>
            <Text style={styles.onboardingTitle}>{t('mobile:register.onboardingTitle')}</Text>
            <Text style={styles.onboardingSubtitle}>{t('mobile:register.onboardingSubtitle')}</Text>
            <View style={styles.experienceCards}>
              {experienceOptions.map((option) => {
                const selected = option.capabilities.length === experiences.length
                  && option.capabilities.every((capability) => experiences.includes(capability));
                return (
                  <TouchableOpacity
                    key={option.key}
                    style={[styles.experienceCard, selected && styles.experienceCardSelected]}
                    onPress={() => selectExperience(option.capabilities)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                  >
                    <View style={[styles.experienceIcon, selected && styles.experienceIconSelected]}>
                      <Ionicons name={option.icon} size={22} color={selected ? colors.onPrimary : colors.primary} />
                    </View>
                    <View style={styles.experienceCopy}>
                      <Text style={styles.experienceTitle}>{t(option.titleKey)}</Text>
                      <Text style={styles.experienceDescription}>{t(option.descriptionKey)}</Text>
                    </View>
                    <Ionicons
                      name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                      size={24}
                      color={selected ? colors.primary : colors.mutedText}
                    />
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={styles.row}>
            <View style={[styles.inputContainer, styles.halfInput]}>
              <Ionicons name="person-outline" size={20} color={colors.subText} style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                placeholder={t('mobile:ui.register.firstName')}
                placeholderTextColor={colors.mutedText}
                value={firstName}
                onChangeText={setFirstName}
                autoCapitalize="words"
              />
            </View>
            <View style={[styles.inputContainer, styles.halfInput]}>
              <TextInput
                style={styles.input}
                placeholder={t('mobile:ui.register.lastName')}
                placeholderTextColor={colors.mutedText}
                value={lastName}
                onChangeText={setLastName}
                autoCapitalize="words"
              />
            </View>
          </View>

          <View style={styles.inputContainer}>
            <Ionicons name="mail-outline" size={20} color={colors.subText} style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder={t('mobile:ui.register.emailAddress')}
              placeholderTextColor={colors.mutedText}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
            />
          </View>

          <View style={styles.inputContainer}>
            <Ionicons name="call-outline" size={20} color={colors.subText} style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder={t('mobile:ui.register.phoneNumberOptional')}
              placeholderTextColor={colors.mutedText}
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
            />
          </View>

          <View style={styles.inputContainer}>
            <Ionicons name="lock-closed-outline" size={20} color={colors.subText} style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder={t('mobile:ui.register.passwordLabel')}
              placeholderTextColor={colors.mutedText}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
            />
            <TouchableOpacity onPress={() => setShowPassword(!showPassword)}>
              <Ionicons 
                name={showPassword ? 'eye-off-outline' : 'eye-outline'} 
                size={20} 
                color={colors.subText} 
              />
            </TouchableOpacity>
          </View>

          <View style={styles.inputContainer}>
            <Ionicons name="lock-closed-outline" size={20} color={colors.subText} style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder={t('mobile:ui.register.confirmPassword')}
              placeholderTextColor={colors.mutedText}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              secureTextEntry={!showPassword}
            />
          </View>

          <View style={styles.termsContainer}>
            <TouchableOpacity
              style={styles.checkboxRow}
              onPress={() => setAcceptedPrivacy((value) => !value)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: acceptedPrivacy }}
            >
              <Ionicons
                name={acceptedPrivacy ? 'checkbox' : 'square-outline'}
                size={20}
                color={acceptedPrivacy ? colors.primary : colors.subText}
              />
              <Text style={styles.termsText}>
                {t('legal:registration.prefix')}
                <Text
                  style={styles.termsLink}
                  accessibilityRole="link"
                  onPress={() => router.push('/terms')}
                >
                  {t('legal:common.terms')}
                </Text>
                {t('legal:registration.join')}
                <Text
                  style={styles.termsLink}
                  accessibilityRole="link"
                  onPress={() => router.push('/privacy')}
                >
                  {t('legal:common.privacyPolicy')}
                </Text>
                {t('legal:registration.suffix')}
              </Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity 
            style={[styles.signUpButton, isLoading && styles.signUpButtonDisabled]}
            onPress={handleRegister}
            disabled={isLoading}
          >
            <Text style={styles.signUpButtonText}>
              {isLoading ? t('mobile:register.creatingAccount') : t('mobile:register.createAccount')}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Sign In Link */}
        <View style={styles.signInContainer}>
          <Text style={styles.signInText}>{t('mobile:ui.register.alreadyHaveAnAccount')}</Text>
          <Link href="/(auth)/login" asChild>
            <TouchableOpacity>
              <Text style={styles.signInLink}>{t('mobile:ui.register.signIn')}</Text>
            </TouchableOpacity>
          </Link>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function createStyles(colors: AppColors) {
  return StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.cardBackground,
  },
  scrollContent: {
    flexGrow: 1,
    padding: 24,
    paddingTop: 60,
  },
  header: {
    marginBottom: 32,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surfaceMuted,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 24,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: colors.text,
  },
  subtitle: {
    fontSize: 16,
    color: colors.subText,
    marginTop: 8,
  },
  form: {
    gap: 16,
  },
  onboardingSection: {
    gap: 8,
    marginBottom: 4,
  },
  onboardingTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '700',
  },
  onboardingSubtitle: {
    color: colors.subText,
    fontSize: 14,
    lineHeight: 20,
  },
  experienceCards: {
    gap: 10,
    marginTop: 4,
  },
  experienceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.cardBackground,
  },
  experienceCardSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySurface,
  },
  experienceIcon: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 21,
    backgroundColor: colors.secondary,
  },
  experienceIconSelected: {
    backgroundColor: colors.primaryButton,
  },
  experienceCopy: {
    flex: 1,
    gap: 2,
  },
  experienceTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  experienceDescription: {
    color: colors.subText,
    fontSize: 13,
    lineHeight: 18,
  },
  row: {
    flexDirection: 'row',
    gap: 12,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceMuted,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  halfInput: {
    flex: 1,
  },
  inputIcon: {
    marginRight: 12,
  },
  input: {
    flex: 1,
    fontSize: 16,
    color: colors.text,
  },
  termsContainer: {
    marginTop: 8,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  termsText: {
    flex: 1,
    fontSize: 14,
    color: colors.subText,
    lineHeight: 20,
  },
  termsLink: {
    color: colors.primary,
    fontWeight: '500',
  },
  signUpButton: {
    backgroundColor: colors.primaryButton,
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 8,
  },
  signUpButtonDisabled: {
    opacity: 0.7,
  },
  signUpButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.onPrimary,
  },
  signInContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 32,
    marginBottom: 24,
  },
  signInText: {
    fontSize: 14,
    color: colors.subText,
  },
  signInLink: {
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
