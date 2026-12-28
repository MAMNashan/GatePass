import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { ActivityLogEntry } from '../types/gatepass';
import { cleanWorkerName } from '../utils/attendance-summary';
import { formatDate, formatTime } from '../utils/date-formatter';
import { Icon } from './icon';
import { WorkerAvatar } from './worker-avatar';

interface ActivityRowProps {
  entry: ActivityLogEntry;
  showDate?: boolean;
  isFirst?: boolean;
  /** Shows who was scanned, for lists that mix workers. */
  showAvatar?: boolean;
  /** When set, the row becomes pressable (e.g. to open entry details). */
  onPress?: () => void;
}

/** One check-in / check-out line, shared by the Scanner and Activity screens. */
export function ActivityRow({
  entry,
  showDate = false,
  isFirst = false,
  showAvatar = false,
  onPress,
}: ActivityRowProps) {
  const isCheckIn = entry.action === 'CHECK_IN';
  const tint = isCheckIn ? COLORS.success : COLORS.primary;
  const displayName = cleanWorkerName(entry.workerName ?? '') || entry.workerId;

  const content = (
    <View style={[styles.row, !isFirst && styles.divider]}>
      {showAvatar ? (
        <WorkerAvatar name={displayName} indicator={entry.action} />
      ) : (
        <View
          style={[
            styles.iconCircle,
            {
              backgroundColor: isCheckIn
                ? COLORS.successLight
                : COLORS.primaryLight,
            },
          ]}
        >
          <Icon
            name={isCheckIn ? 'checkIn' : 'checkOut'}
            size={18}
            color={tint}
          />
        </View>
      )}

      <View style={styles.middle}>
        <Text style={styles.name} numberOfLines={1}>
          {displayName}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {entry.workerId} · {entry.siteId}
        </Text>
      </View>

      <View style={styles.right}>
        <Text style={[styles.action, { color: tint }]}>
          {isCheckIn ? 'Checked in' : 'Checked out'}
        </Text>
        <Text style={styles.time}>
          {showDate ? `${formatDate(entry.timestamp)} · ` : ''}
          {formatTime(entry.timestamp)}
        </Text>
      </View>
    </View>
  );

  if (!onPress) {
    return content;
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`View ${displayName} details`}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.md,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  middle: {
    flex: 1,
    gap: 2,
  },
  name: {
    ...TYPOGRAPHY.subheading,
  },
  meta: {
    ...TYPOGRAPHY.caption,
    fontVariant: ['tabular-nums'],
  },
  right: {
    alignItems: 'flex-end',
    gap: 2,
  },
  action: {
    fontSize: 13,
    fontWeight: '700',
  },
  time: {
    ...TYPOGRAPHY.caption,
    fontVariant: ['tabular-nums'],
  },
  pressed: {
    opacity: 0.6,
  },
});
