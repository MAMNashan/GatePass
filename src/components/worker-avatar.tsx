import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../constants/theme';
import { AttendanceAction } from '../types/gatepass';
import { WorkerDayStatus } from '../utils/attendance-summary';
import { getInitials } from '../utils/get-initials';
import { Icon } from './icon';
import { MockProfileAvatar } from './mock-profile-avatar';
import { WORKER_STATUS_STYLES } from './worker-status-badge';

interface WorkerAvatarProps {
  name: string;
  /** Current status as a dot, or one scan as a check-in/out icon. */
  indicator: WorkerDayStatus | AttendanceAction;
  size?: number;
  /**
   * Uses the profile portrait instead of initials. For the signed-in user
   * only: the sample portrait is the same for everyone.
   */
  showPortrait?: boolean;
}

function getAccent(indicator: WorkerAvatarProps['indicator']): string {
  switch (indicator) {
    case 'CHECK_IN':
      return COLORS.success;
    case 'CHECK_OUT':
      return COLORS.primary;
    default:
      return WORKER_STATUS_STYLES[indicator].accent;
  }
}

/**
 * Circular profile image with a ring and corner indicator. Decorative: the
 * name and status always appear as text beside it.
 */
export function WorkerAvatar({
  name,
  indicator,
  size = 42,
  showPortrait = false,
}: WorkerAvatarProps) {
  const accent = getAccent(indicator);
  const isScan = indicator === 'CHECK_IN' || indicator === 'CHECK_OUT';
  const badgeSize = Math.round(size * (isScan ? 0.44 : 0.3));

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size }}
      testID="worker-avatar"
    >
      <View
        style={[styles.circle, { borderRadius: size / 2, borderColor: accent }]}
      >
        {showPortrait ? (
          <MockProfileAvatar name={name} size={size - 4} />
        ) : (
          <Text
            allowFontScaling={false}
            style={[styles.initials, { fontSize: Math.round(size * 0.36) }]}
          >
            {getInitials(name) || '?'}
          </Text>
        )}
      </View>
      <View
        style={[
          styles.badge,
          {
            width: badgeSize,
            height: badgeSize,
            borderRadius: badgeSize / 2,
            backgroundColor: accent,
          },
        ]}
      >
        {isScan ? (
          <Icon
            name={indicator === 'CHECK_IN' ? 'checkIn' : 'checkOut'}
            size={Math.round(badgeSize * 0.55)}
            color={COLORS.white}
            strokeWidth={2.6}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    backgroundColor: COLORS.primaryLight,
  },
  initials: {
    fontWeight: '700',
    color: COLORS.brandNavy,
  },
  badge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: COLORS.surface,
  },
});
