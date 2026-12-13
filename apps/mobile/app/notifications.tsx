import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { registerForPushNotifications } from '@/lib/notifications';
import { routeForNotification } from '@/lib/notificationRoutes';
import { router } from 'expo-router';
import { useTheme } from '@/contexts/theme';
import { AuthenticatedGate } from '@/components/CapabilityGate';
import type { Notification } from '@/types';

const typeIcon: Record<Notification['type'], keyof typeof Ionicons.glyphMap> = {
  race_update: 'flag-outline',
  checkpoint_passed: 'location-outline',
  achievement: 'trophy-outline',
  reminder: 'alarm-outline',
  alert: 'warning-outline',
};

export default function NotificationsScreen() {
  return (
    <AuthenticatedGate>
      <NotificationsScreenContent />
    </AuthenticatedGate>
  );
}

function NotificationsScreenContent() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [enablingPush, setEnablingPush] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const items = await api.getNotifications();
      setNotifications(items);
    } catch {
      Alert.alert(t('mobile:ui.notifications.unableToLoadNotifications'), t('mobile:notificationsScreen.tryAgain'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const enablePush = async () => {
    setEnablingPush(true);
    try {
      const token = await registerForPushNotifications();
      Alert.alert(
        token ? t('mobile:notificationsScreen.pushEnabled') : t('mobile:notificationsScreen.pushUnavailable'),
        token
          ? t('mobile:notificationsScreen.pushEnabledBody')
          : t('mobile:notificationsScreen.pushUnavailableBody'),
      );
    } finally {
      setEnablingPush(false);
    }
  };

  const openNotification = (notification: Notification) => {
    void markRead(notification);
    const route = routeForNotification(notification.data);
    if (route.pathname !== '/notifications') router.push(route);
  };

  const markRead = async (notification: Notification) => {
    if (notification.read) return;
    try {
      await api.markNotificationRead(notification.id);
      setNotifications((current) =>
        current.map((item) => (item.id === notification.id ? { ...item, read: true } : item)),
      );
    } catch {
      // Keep the local state unchanged; the next refresh reconciles.
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <TouchableOpacity
        style={[styles.pushButton, { backgroundColor: colors.primaryButton }]}
        onPress={enablePush}
        disabled={enablingPush}
      >
        {enablingPush ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <>
            <Ionicons name="notifications" size={18} color="#FFFFFF" />
            <Text style={styles.pushButtonText}>{t('mobile:ui.notifications.enablePushNotifications')}</Text>
          </>
        )}
      </TouchableOpacity>

      {loading && notifications.length === 0 ? (
        <View style={styles.empty}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={(item) => item.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          contentContainerStyle={notifications.length === 0 ? styles.empty : undefined}
          ListEmptyComponent={
            <Text style={[styles.emptyText, { color: colors.subText }]}>{t('mobile:ui.notifications.noNotificationsYet')}</Text>
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              onPress={() => openNotification(item)}
              accessibilityRole="button"
              style={[
                styles.row,
                {
                  backgroundColor: colors.cardBackground,
                  borderColor: colors.border,
                  opacity: item.read ? 0.6 : 1,
                },
              ]}
            >
              <Ionicons name={typeIcon[item.type] ?? 'notifications-outline'} size={22} color={colors.primary} />
              <View style={styles.rowBody}>
                <Text style={[styles.rowTitle, { color: colors.text }]}>{item.title}</Text>
                <Text style={[styles.rowMessage, { color: colors.subText }]}>{item.message}</Text>
                <Text style={[styles.rowTimestamp, { color: colors.subText }]}>
                  {new Date(item.timestamp).toLocaleString()}
                </Text>
              </View>
              {!item.read && <View style={[styles.unreadDot, { backgroundColor: colors.cta }]} />}
            </TouchableOpacity>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  pushButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
    marginBottom: 16,
  },
  pushButtonText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
  },
  rowBody: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 16, fontWeight: '600' },
  rowMessage: { fontSize: 14 },
  rowTimestamp: { fontSize: 12, marginTop: 4 },
  unreadDot: { width: 10, height: 10, borderRadius: 5, marginTop: 6 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emptyText: { fontSize: 15, textAlign: 'center' },
});
