import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MQTT_TOPICS } from '../constants/config';
import { COLORS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { MarkedSafeEntry } from '../types/gatepass';
import { formatTime } from '../utils/date-formatter';
import { CustomCard } from './custom-card';
import { Icon } from './icon';
import { StatusBadge } from './status-badge';
import { WorkerAvatar } from './worker-avatar';

interface MarkedSafeListProps {
  entries: MarkedSafeEntry[];
  onSelect: (workerId: string) => void;
}

/**
 * Live list of workers marked safe during an active evacuation, by a manager
 * or by themselves.
 */
export function MarkedSafeList({ entries, onSelect }: MarkedSafeListProps) {
  return (
    <CustomCard style={styles.card} testID="marked-safe-list">
      <View style={styles.header}>
        <View style={styles.titleGroup}>
          <Icon name="shield" size={18} color={COLORS.success} />
          <Text style={styles.title}>Marked as Safe</Text>
        </View>
        <StatusBadge
          label={`${entries.length} safe`}
          tone={entries.length > 0 ? 'success' : 'neutral'}
        />
      </View>

      <Text style={styles.topicCaption} numberOfLines={1}>
        Live topic · {MQTT_TOPICS.safe}
      </Text>

      {entries.length === 0 ? (
        <Text style={styles.emptyText}>
          Nobody yet. Scan evacuation passes or use Manual mark safe.
        </Text>
      ) : (
        <View style={styles.list}>
          {entries.map((entry, index) => (
            <Pressable
              key={`${entry.alarmId ?? 'active'}-${entry.workerId}`}
              accessibilityRole="button"
              accessibilityHint="Opens worker details"
              onPress={() => onSelect(entry.workerId)}
              style={({ pressed }) => [
                styles.row,
                index === 0 && styles.firstRow,
                pressed && styles.pressed,
              ]}
            >
              <WorkerAvatar
                name={entry.workerName ?? entry.workerId}
                indicator="SAFE"
              />
              <View style={styles.rowMeta}>
                <Text style={styles.workerName} numberOfLines={1}>
                  {entry.workerName ?? entry.workerId}
                </Text>
                <Text style={styles.workerSub} numberOfLines={1}>
                  {entry.workerName
                    ? `${entry.workerId} · ${formatTime(entry.time)}`
                    : formatTime(entry.time)}
                </Text>
              </View>
              <StatusBadge label="Safe" tone="success" />
            </Pressable>
          ))}
        </View>
      )}
    </CustomCard>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: SPACING.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  titleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    flex: 1,
  },
  title: {
    ...TYPOGRAPHY.heading,
    fontSize: 16,
  },
  topicCaption: {
    ...TYPOGRAPHY.mono,
    fontSize: 11,
    color: COLORS.textMuted,
  },
  emptyText: {
    ...TYPOGRAPHY.body,
    fontSize: 14,
    marginTop: SPACING.xs,
  },
  list: {
    marginTop: SPACING.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  firstRow: {
    borderTopWidth: 0,
    paddingTop: SPACING.xs,
  },
  pressed: {
    opacity: 0.65,
  },
  rowMeta: {
    flex: 1,
    gap: 2,
  },
  workerName: {
    ...TYPOGRAPHY.subheading,
    fontSize: 14,
  },
  workerSub: {
    ...TYPOGRAPHY.caption,
    fontVariant: ['tabular-nums'],
  },
});
