import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { useTheme } from '@/contexts/theme';
import type { AppColors } from '@/constants/Colors';

function createAuthLinkStyles(colors: AppColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { flexGrow: 1, padding: 24, justifyContent: 'center', gap: 12 },
    title: { fontSize: 26, fontWeight: '700', color: colors.text },
    body: { fontSize: 15, lineHeight: 22, color: colors.subText },
    label: { fontSize: 14, fontWeight: '600', color: colors.text, marginTop: 4 },
    input: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      paddingHorizontal: 16,
      paddingVertical: 14,
      fontSize: 16,
      color: colors.text,
      backgroundColor: colors.inputBackground,
    },
    error: { color: colors.dangerText, fontSize: 14 },
    status: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    button: {
      backgroundColor: colors.primaryButton,
      borderRadius: 12,
      minHeight: 52,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 8,
    },
    buttonDisabled: { opacity: 0.6 },
    buttonText: { color: colors.onPrimary, fontSize: 16, fontWeight: '600' },
    secondaryButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
    secondaryButtonText: { color: colors.primary, fontSize: 15, fontWeight: '600' },
  });
}

export function useAuthLinkStyles() {
  const { colors } = useTheme();
  const styles = useMemo(() => createAuthLinkStyles(colors), [colors]);
  return { colors, styles };
}
