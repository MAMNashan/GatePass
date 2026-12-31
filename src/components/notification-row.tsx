import React, { memo, useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { AppNotification, NotificationCategory } from '../types/notification';
import { formatDateTime } from '../utils/date-formatter';
import { Icon, IconName } from './icon';

export interface NotificationRowProps {
  notification: AppNotification;
  isSelected?: boolean;
  onPress: (notification: AppNotification) => void;
}

const CATEGORY_META: Record<
  NotificationCategory,
  { icon: IconName; label: string; tint: string; bg: string }
> = {
  ATTENDANCE: {
    icon: 'checkIn',
    label: 'Attendance',
    tint: COLORS.success,
    bg: COLORS.successLight,
  },
  SAFETY: {
    icon: 'shield',
    label: 'Safety',
    tint: COLORS.danger,
    bg: COLORS.dangerLight,
  },
  VISITOR: {
    icon: 'userPlus',
    label: 'Visitor',
    tint: COLORS.primary,
    bg: COLORS.primaryLight,
  },
  SYSTEM: {
    icon: 'info',
    label: 'System',
    tint: COLORS.brandNavy,
    bg: COLORS.surfaceAlt,
  },
};

/**
 * Memoized Notification Centre item with clear read vs. unread contrast,
 * category icon, site metadata, and formatted timestamp.
 */
function NotificationRowBase({
  notification,
  isSelected = false,
  onPress,
}: NotificationRowProps) {
  const category = CATEGORY_META[notification.category];
  const isUnread = !notification.read;

  const handlePress = useCallback(() => {
    onPress(notification);
  }, [notification, onPress]);

  return (
    <Pressable
      testID={`notification-row-${notification.id}`}
      accessibilityRole="button"
      accessibilityState={{ selected: isSelected }}
      accessibilityLabel={`${notification.title}, ${
        isUnread ? 'Unread' : 'Read'
      }, ${category.label}`}
      onPress={handlePress}
      style={({ pressed }) => [
        styles.card,
        isUnread ? styles.cardUnread : styles.cardRead,
        isSelected && styles.cardSelected,
        pressed && styles.pressed,
      ]}
    >
      <View
        style={[
          styles.accentBar,
          isUnread ? styles.accentUnread : styles.accentRead,
        ]}
        accessible={false}
      />
      <View style={[styles.iconWrap, { backgroundColor: category.bg }]}>
        <Icon name={category.icon} size={18} color={category.tint} />
      </View>
      <View style={styles.content}>
        <View style={styles.topRow}>
          <Text
            style={[
              styles.title,
              isUnread ? styles.titleUnread : styles.titleRead,
            ]}
            numberOfLines={1}
          >
            {notification.title}
          </Text>
          <Text
            testID={`notification-state-${notification.id}`}
            style={[
              styles.stateLabel,
              isUnread ? styles.stateUnread : styles.stateRead,
            ]}
          >
            {isUnread ? 'Unread' : 'Read'}
          </Text>
        </View>
        <Text style={styles.body} numberOfLines={2}>
          {notification.body}
        </Text>
        <Text style={styles.meta}>
          {category.label} · {notification.siteId} ·{' '}
          {formatDateTime(notification.timestamp)}
        </Text>
      </View>
    </Pressable>
  );
}

export const NotificationRow = memo(NotificationRowBase);

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  cardUnread: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primaryBorder,
  },
  cardRead: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
  },
  cardSelected: {
    borderColor: COLORS.primary,
  },
  accentBar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
  },
  accentUnread: {
    backgroundColor: COLORS.primary,
  },
  accentRead: {
    backgroundColor: 'transparent',
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2,
  },
  content: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  title: {
    flex: 1,
    minWidth: 0,
    fontSize: 15,
    lineHeight: 20,
  },
  titleUnread: {
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  titleRead: {
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  stateLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  stateUnread: {
    color: COLORS.primaryPressed,
  },
  stateRead: {
    color: COLORS.textMuted,
  },
  body: {
    ...TYPOGRAPHY.caption,
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.textSecondary,
  },
  meta: {
    ...TYPOGRAPHY.caption,
    fontSize: 11,
    color: COLORS.textMuted,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  pressed: {
    opacity: 0.78,
  },
});
