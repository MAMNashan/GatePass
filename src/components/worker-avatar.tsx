import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../constants/theme';
import { WorkerDayStatus } from '../utils/attendance-summary';
import { getInitials } from '../utils/get-initials';
import { WORKER_STATUS_STYLES } from './worker-status-badge';

interface WorkerAvatarProps {
  name: string;
  status: WorkerDayStatus;
  size?: number;
}

/**
 * Initials in a circle with a status ring and dot. Decorative: the name and
 * status always appear as text beside it.
 */
export function WorkerAvatar({ name, status, size = 42 }: WorkerAvatarProps) {
  const { accent } = WORKER_STATUS_STYLES[status];
  const dotSize = Math.round(size * 0.3);

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size }}
      testID={`worker-avatar-${status}`}
    >
      <View
        style={[styles.circle, { borderRadius: size / 2, borderColor: accent }]}
      >
        <Text
          allowFontScaling={false}
          style={[styles.initials, { fontSize: Math.round(size * 0.36) }]}
        >
          {getInitials(name) || '?'}
        </Text>
      </View>
      <View
        style={[
          styles.dot,
          {
            width: dotSize,
            height: dotSize,
            borderRadius: dotSize / 2,
            backgroundColor: accent,
          },
        ]}
      />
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
  dot: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    borderWidth: 2,
    borderColor: COLORS.surface,
  },
});
