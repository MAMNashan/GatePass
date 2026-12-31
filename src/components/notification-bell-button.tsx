import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CARD_SHADOW, COLORS } from '../constants/theme';
import { Icon } from './icon';

interface NotificationBellButtonProps {
  unreadCount: number;
  onPress: () => void;
}

/** Modern circular header button opening the Notification Centre with unread badge. */
export function NotificationBellButton({
  unreadCount,
  onPress,
}: NotificationBellButtonProps) {
  const badgeLabel = unreadCount > 99 ? '99+' : String(unreadCount);
  const accessibilityLabel =
    unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications';

  return (
    <Pressable
      testID="notification-bell-button"
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <Icon name="bell" size={19} color={COLORS.textPrimary} />
      {unreadCount > 0 ? (
        <View style={styles.badge} testID="notification-unread-badge">
          <Text style={styles.badgeText}>{badgeLabel}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...CARD_SHADOW,
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: COLORS.primary,
    borderWidth: 2,
    borderColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: COLORS.white,
    fontSize: 10,
    fontWeight: '800',
  },
  pressed: {
    opacity: 0.72,
  },
});
