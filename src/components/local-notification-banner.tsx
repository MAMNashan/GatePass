import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  CARD_SHADOW,
  COLORS,
  RADIUS,
  SPACING,
  TYPOGRAPHY,
} from '../constants/theme';
import { AppNotification } from '../types/notification';
import { Icon } from './icon';

const AUTO_DISMISS_MS = 4_000;

interface LocalNotificationBannerProps {
  notification: AppNotification | null;
  onPress: (notification: AppNotification) => void;
  onDismiss: () => void;
}

/**
 * Lightweight foreground local notification preview banner shown when an
 * attendance notification is dispatched. Automatically dismisses after 4 s.
 */
export function LocalNotificationBanner({
  notification,
  onPress,
  onDismiss,
}: LocalNotificationBannerProps) {
  useEffect(() => {
    if (!notification) {
      return undefined;
    }
    const timer = setTimeout(() => {
      onDismiss();
    }, AUTO_DISMISS_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [notification, onDismiss]);

  if (!notification) {
    return null;
  }

  const isCheckOut = notification.action === 'CHECK_OUT';

  return (
    <View style={styles.wrapper} testID="local-notification-banner">
      <View style={styles.banner}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${notification.title}. ${
            notification.message ?? notification.body
          }`}
          onPress={() => onPress(notification)}
          style={({ pressed }) => [
            styles.bannerBody,
            pressed && styles.pressed,
          ]}
        >
          <View
            style={[
              styles.iconWrap,
              isCheckOut ? styles.iconOut : styles.iconIn,
            ]}
          >
            <Icon
              name={isCheckOut ? 'checkOut' : 'checkIn'}
              size={18}
              color={isCheckOut ? COLORS.primary : COLORS.success}
            />
          </View>
          <View style={styles.content}>
            <Text style={styles.title} numberOfLines={1}>
              {notification.title}
            </Text>
            <Text style={styles.message} numberOfLines={2}>
              {notification.message ?? notification.body}
            </Text>
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss notification banner"
          hitSlop={8}
          onPress={onDismiss}
          style={({ pressed }) => [
            styles.closeButton,
            pressed && styles.pressed,
          ]}
        >
          <Icon name="x" size={16} color={COLORS.textMuted} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    ...CARD_SHADOW,
  },
  bannerBody: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconIn: {
    backgroundColor: COLORS.successLight,
  },
  iconOut: {
    backgroundColor: COLORS.primaryLight,
  },
  content: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    ...TYPOGRAPHY.subheading,
    color: COLORS.textPrimary,
  },
  message: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  closeButton: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.78,
  },
});
