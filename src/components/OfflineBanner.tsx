import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS, SPACING } from '../constants/theme';
import { MqttConnectionStatus } from '../types/gatepass';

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

  let title = 'Reconnecting to safety service...';
  let subtitle = 'Attempting automatic MQTT reconnection.';
  let isOffline = false;

  if (!isNetworkConnected) {
    isOffline = true;
    title = 'Offline — No Internet Connection';
    subtitle =
      'Local QR pass & attendance still work. Emergency updates will resume when online.';
  } else if (mqttStatus === 'error') {
    isOffline = true;
    title = 'Safety Broker Disconnected';
    subtitle = 'Unable to reach emergency broker. Tap Retry or wait.';
  } else if (mqttStatus === 'disconnected') {
    title = 'Safety Broker Disconnected';
    subtitle = 'Waiting to connect to emergency notifications.';
  }

  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.banner,
        isOffline ? styles.offlineBanner : styles.reconnectingBanner,
      ]}>
      <View style={styles.textColumn}>
        <Text
          style={[
            styles.title,
            isOffline ? styles.offlineText : styles.reconnectingText,
          ]}>
          {title}
        </Text>
        <Text
          style={[
            styles.subtitle,
            isOffline ? styles.offlineText : styles.reconnectingText,
          ]}>
          {subtitle}
        </Text>
      </View>

      {isNetworkConnected && onRetry && mqttStatus !== 'connecting' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Retry MQTT connection"
          onPress={onRetry}
          style={styles.retryButton}>
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm + 2,
    borderBottomWidth: 1,
    gap: SPACING.md,
  },
  offlineBanner: {
    backgroundColor: COLORS.dangerLight,
    borderBottomColor: COLORS.dangerBorder,
  },
  reconnectingBanner: {
    backgroundColor: COLORS.warningLight,
    borderBottomColor: COLORS.warningBorder,
  },
  textColumn: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 13,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 12,
  },
  offlineText: {
    color: COLORS.dangerDark,
  },
  reconnectingText: {
    color: COLORS.warning,
  },
  retryButton: {
    backgroundColor: COLORS.white,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  retryText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
});
