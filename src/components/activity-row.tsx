import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { ActivityLogEntry } from '../types/gatepass';
import { formatDate, formatTime } from '../utils/date-formatter';
import { Icon } from './icon';

interface ActivityRowProps {
  entry: ActivityLogEntry;
  showDate?: boolean;
  isFirst?: boolean;
}

/** One check-in / check-out line, shared by the Scanner and Activity screens. */
export function ActivityRow({
  entry,
  showDate = false,
  isFirst = false,
}: ActivityRowProps) {
  const isCheckIn = entry.action === 'CHECK_IN';
  const tint = isCheckIn ? COLORS.success : COLORS.primary;
  const displayName =
    entry.workerName?.replace(' (Sample)', '') ?? entry.workerId;

  return (
    <View style={[styles.row, !isFirst && styles.divider]}>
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
});
