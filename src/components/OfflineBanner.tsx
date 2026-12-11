import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS, SPACING } from '../constants/theme';
import { MqttConnectionStatus } from '../types/gatepass';
import { Icon, IconName } from './Icon';

interface OfflineBannerProps {
  isNetworkConnected: boolean;
  mqttStatus: MqttConnectionStatus;
  onRetry?: () => void;
}

export function OfflineBanner({
  isNetworkConnected,
  mqttStatus,
  onRetry,
}: OfflineBannerProps) {
  if (isNetworkConnected && mqttStatus === 'connected') {
    return null;
  }

  let title = 'Reconnecting to safety alerts…';
  let subtitle = 'Trying again automatically.';
  let icon: IconName = 'refresh';
  let isOffline = false;

  if (!isNetworkConnected) {
    isOffline = true;
    icon = 'wifiOff';
    title = 'You are offline';
    subtitle = 'Pass and scanner still work. Alerts resume when back online.';
  } else if (mqttStatus === 'connecting') {
    icon = 'broadcast';
    title = 'Connecting to safety alerts…';
    subtitle = 'Emergency alarms will appear here automatically.';
  } else if (mqttStatus === 'error') {
    isOffline = true;
    icon = 'wifiOff';
    title = 'Safety alerts unavailable';
    subtitle = 'Cannot reach the alarm server. Retrying…';
  } else if (mqttStatus === 'disconnected') {
    icon = 'broadcast';
    title = 'Safety alerts disconnected';
    subtitle = 'Waiting to connect to the alarm server.';
  }

  const tint = isOffline ? COLORS.dangerDark : COLORS.warning;
  const showRetry =
    isNetworkConnected && onRetry && mqttStatus !== 'connecting';

  return (
    <View
      accessibilityRole="alert"
      style={[styles.banner, isOffline ? styles.offline : styles.reconnecting]}
    >
      <Icon name={icon} size={18} color={tint} />
      <View style={styles.textColumn}>
        <Text style={[styles.title, { color: tint }]}>{title}</Text>
        <Text style={[styles.subtitle, { color: tint }]}>{subtitle}</Text>
      </View>

      {showRetry ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Retry connection"
          hitSlop={8}
          onPress={onRetry}
          style={({ pressed }) => [
            styles.retryButton,
            { borderColor: tint },
            pressed && styles.pressed,
          ]}
        >
          <Text style={[styles.retryText, { color: tint }]}>Retry</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    gap: SPACING.md,
  },
  offline: {
    backgroundColor: COLORS.dangerLight,
    borderColor: COLORS.dangerBorder,
  },
  reconnecting: {
    backgroundColor: COLORS.warningLight,
    borderColor: COLORS.warningBorder,
  },
  textColumn: {
    flex: 1,
    gap: 1,
  },
  title: {
    fontSize: 13,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '500',
    opacity: 0.9,
  },
  retryButton: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  retryText: {
    fontSize: 12,
    fontWeight: '800',
  },
  pressed: {
    opacity: 0.6,
  },
});
