import React, { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  CARD_SHADOW,
  COLORS,
  RADIUS,
  SPACING,
  TYPOGRAPHY,
} from '../constants/theme';
import { AppNotification } from '../types/notification';
import { formatLocalDateTime, toUtcIsoString } from '../utils/date-time';
import { Icon, IconName } from './icon';

export const SWIPE_ACTION_WIDTH = 88;
export const SWIPE_OPEN_THRESHOLD = 44;
export const SWIPE_CONFIRM_THRESHOLD = 112;
const SWIPE_MAX_DRAG = 136;

export type NotificationSwipeOutcome = 'confirm-delete' | 'open' | 'close';

/** Computes the target outcome for a right-to-left swipe release offset. */
export function resolveNotificationSwipeRelease(
  finalOffset: number,
): NotificationSwipeOutcome {
  if (finalOffset <= -SWIPE_CONFIRM_THRESHOLD) {
    return 'confirm-delete';
  }
  if (finalOffset <= -SWIPE_OPEN_THRESHOLD) {
    return 'open';
  }
  return 'close';
}

export interface NotificationRowProps {
  notification: AppNotification;
  isSelected?: boolean;
  /** Incremented by parent when a delete modal is cancelled so the row snaps closed. */
  swipeResetToken?: number;
  onPress: (notification: AppNotification) => void;
  onRequestDelete?: (notification: AppNotification) => void;
}

export interface NotificationVisualMeta {
  icon: IconName;
  label: string;
  tint: string;
  background: string;
  border: string;
}

/** Resolves icon, label, and tinted badge colors for a notification item. */
export function getNotificationVisualMeta(
  notification: AppNotification,
): NotificationVisualMeta {
  if (notification.action === 'CHECK_OUT') {
    return {
      icon: 'checkOut',
      label: 'Check-Out',
      tint: COLORS.primary,
      background: COLORS.primaryLight,
      border: COLORS.primaryBorder,
    };
  }

  if (
    notification.action === 'CHECK_IN' ||
    notification.category === 'ATTENDANCE'
  ) {
    return {
      icon: 'checkIn',
      label: 'Check-In',
      tint: COLORS.success,
      background: COLORS.successLight,
      border: COLORS.successBorder,
    };
  }

  if (notification.category === 'SAFETY') {
    return {
      icon: 'alertTriangle',
      label: 'Safety',
      tint: COLORS.warning,
      background: COLORS.warningLight,
      border: COLORS.warningBorder,
    };
  }

  if (notification.category === 'VISITOR') {
    return {
      icon: 'userPlus',
      label: 'Visitor',
      tint: COLORS.primary,
      background: COLORS.primaryLight,
      border: COLORS.primaryBorder,
    };
  }

  return {
    icon: 'bell',
    label: 'Update',
    tint: COLORS.brandNavy,
    background: COLORS.surfaceAlt,
    border: COLORS.border,
  };
}

/**
 * Elevated rounded Notification Centre card wrapped in a smooth right-to-left
 * swipeable container revealing a red Delete action panel.
 */
function NotificationRowBase({
  notification,
  isSelected = false,
  swipeResetToken = 0,
  onPress,
  onRequestDelete,
}: NotificationRowProps) {
  const visual = getNotificationVisualMeta(notification);
  const isUnread = !notification.read;
  const previewText = notification.message ?? notification.body;

  const translateX = useRef(new Animated.Value(0)).current;
  const isOpenRef = useRef(false);
  const onRequestDeleteRef = useRef(onRequestDelete);
  const notificationRef = useRef(notification);
  onRequestDeleteRef.current = onRequestDelete;
  notificationRef.current = notification;

  const snapTo = useCallback(
    (toValue: number) => {
      isOpenRef.current = toValue < 0;
      Animated.spring(translateX, {
        toValue,
        useNativeDriver: true,
        speed: 24,
        bounciness: 0,
      }).start();
    },
    [translateX],
  );

  useEffect(() => {
    if (swipeResetToken > 0) {
      snapTo(0);
    }
  }, [snapTo, swipeResetToken]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_evt, gestureState) => {
          if (!onRequestDeleteRef.current) {
            return false;
          }
          const isHorizontal =
            Math.abs(gestureState.dx) > 10 &&
            Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 1.3;
          return isHorizontal && (gestureState.dx < 0 || isOpenRef.current);
        },
        onPanResponderMove: (_evt, gestureState) => {
          const baseOffset = isOpenRef.current ? -SWIPE_ACTION_WIDTH : 0;
          const clamped = Math.max(
            -SWIPE_MAX_DRAG,
            Math.min(0, baseOffset + gestureState.dx),
          );
          translateX.setValue(clamped);
        },
        onPanResponderRelease: (_evt, gestureState) => {
          const baseOffset = isOpenRef.current ? -SWIPE_ACTION_WIDTH : 0;
          const finalOffset = baseOffset + gestureState.dx;
          const outcome = resolveNotificationSwipeRelease(finalOffset);

          if (outcome === 'confirm-delete') {
            snapTo(-SWIPE_ACTION_WIDTH);
            onRequestDeleteRef.current?.(notificationRef.current);
            return;
          }

          if (outcome === 'open') {
            snapTo(-SWIPE_ACTION_WIDTH);
            return;
          }

          snapTo(0);
        },
        onPanResponderTerminate: () => {
          snapTo(0);
        },
      }),
    [snapTo, translateX],
  );

  const handlePressCard = useCallback(() => {
    if (isOpenRef.current) {
      snapTo(0);
      return;
    }
    onPress(notification);
  }, [notification, onPress, snapTo]);

  const handlePressDeleteAction = useCallback(() => {
    onRequestDelete?.(notification);
  }, [notification, onRequestDelete]);

  return (
    <View style={styles.shadowHost}>
      <View style={styles.clipFrame}>
        {onRequestDelete ? (
          <View style={styles.deleteBackdrop}>
            <Pressable
              testID={`notification-delete-action-${notification.id}`}
              accessibilityRole="button"
              accessibilityLabel={`Delete ${notification.title}`}
              onPress={handlePressDeleteAction}
              style={({ pressed }) => [
                styles.deleteActionButton,
                pressed && styles.pressed,
              ]}
            >
              <Icon name="trash" size={18} color={COLORS.white} />
              <Text style={styles.deleteActionText}>Delete</Text>
            </Pressable>
          </View>
        ) : null}

        <Animated.View
          testID={`notification-swipeable-${notification.id}`}
          style={{ transform: [{ translateX }] }}
          {...panResponder.panHandlers}
        >
          <Pressable
            testID={`notification-row-${notification.id}`}
            accessibilityRole="button"
            accessibilityState={{ selected: isSelected }}
            accessibilityLabel={`${notification.title}, ${
              isUnread ? 'Unread' : 'Read'
            }, ${visual.label}`}
            onPress={handlePressCard}
            style={({ pressed }) => [
              styles.card,
              isUnread ? styles.cardUnread : styles.cardRead,
              isSelected && styles.cardSelected,
              pressed && styles.pressed,
            ]}
          >
            {isUnread ? (
              <View style={styles.accentBar} accessible={false} />
            ) : null}

            <View
              style={[
                styles.iconCircle,
                {
                  backgroundColor: visual.background,
                  borderColor: visual.border,
                },
              ]}
              accessible={false}
            >
              <Icon name={visual.icon} size={18} color={visual.tint} />
            </View>

            <View style={styles.content}>
              <Text
                style={[
                  styles.title,
                  isUnread ? styles.titleUnread : styles.titleRead,
                ]}
                numberOfLines={1}
              >
                {notification.title}
              </Text>
              <Text style={styles.body} numberOfLines={2}>
                {previewText}
              </Text>
              <View style={styles.metaRow}>
                <View style={styles.sitePill}>
                  <Text style={styles.sitePillText}>{notification.siteId}</Text>
                </View>
                <Text style={styles.timestamp} numberOfLines={1}>
                  {formatLocalDateTime(
                    toUtcIsoString(notification.timestamp) ?? '',
                  )}
                </Text>
              </View>
            </View>

            {isUnread ? (
              <View
                testID={`notification-unread-dot-${notification.id}`}
                style={styles.unreadDot}
                accessible={false}
              />
            ) : null}
          </Pressable>
        </Animated.View>
      </View>
    </View>
  );
}

export const NotificationRow = memo(NotificationRowBase);

const styles = StyleSheet.create({
  shadowHost: {
    borderRadius: RADIUS.xl,
    ...CARD_SHADOW,
  },
  clipFrame: {
    borderRadius: RADIUS.xl,
    overflow: 'hidden',
    backgroundColor: COLORS.danger,
  },
  deleteBackdrop: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: SWIPE_ACTION_WIDTH,
    backgroundColor: COLORS.danger,
    justifyContent: 'center',
    alignItems: 'stretch',
  },
  deleteActionButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: SPACING.sm,
  },
  deleteActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.white,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.md + 2,
    borderRadius: RADIUS.xl,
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
    borderWidth: 1.5,
  },
  accentBar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
    backgroundColor: COLORS.primary,
  },
  iconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    marginTop: 1,
  },
  content: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  title: {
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
  body: {
    ...TYPOGRAPHY.caption,
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.textSecondary,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginTop: 4,
  },
  sitePill: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sitePillText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textSecondary,
    letterSpacing: 0.4,
  },
  timestamp: {
    ...TYPOGRAPHY.caption,
    fontSize: 11,
    color: COLORS.textMuted,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.primary,
    marginTop: 7,
    flexShrink: 0,
  },
  pressed: {
    opacity: 0.78,
  },
});
