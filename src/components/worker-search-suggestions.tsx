import React from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, SPACING, SURFACES, TYPOGRAPHY } from '../constants/theme';
import { WorkerAttendanceSummary } from '../utils/attendance-summary';
import { WorkerAvatar } from './worker-avatar';
import { WorkerStatusBadge } from './worker-status-badge';

const MAX_SUGGESTIONS = 5;

interface WorkerSearchSuggestionsProps {
  workers: readonly WorkerAttendanceSummary[];
  onSelect: (workerId: string) => void;
}

/** Quick matches under the manager search box. */
export function WorkerSearchSuggestions({
  workers,
  onSelect,
}: WorkerSearchSuggestionsProps) {
  if (workers.length === 0) {
    return null;
  }

  return (
    <View style={styles.list} testID="worker-search-suggestions">
      {workers.slice(0, MAX_SUGGESTIONS).map((worker, index) => (
        <Pressable
          key={worker.workerId}
          accessibilityRole="button"
          accessibilityLabel={`Open ${worker.workerName} attendance`}
          onPress={() => {
            Keyboard.dismiss();
            onSelect(worker.workerId);
          }}
          style={({ pressed }) => [
            styles.row,
            index > 0 && styles.divider,
            pressed && styles.pressed,
          ]}
        >
          <WorkerAvatar
            name={worker.workerName}
            indicator={worker.currentStatus}
            size={34}
          />
          <View style={styles.copy}>
            <Text style={styles.name} numberOfLines={1}>
              {worker.workerName}
            </Text>
            <Text style={styles.meta} numberOfLines={1}>
              {[worker.workerId, worker.siteId].filter(Boolean).join(' · ')}
            </Text>
          </View>
          <WorkerStatusBadge status={worker.currentStatus} />
        </Pressable>
      ))}
      {workers.length > MAX_SUGGESTIONS ? (
        <Text style={[styles.more, styles.divider]}>
          {`Showing ${MAX_SUGGESTIONS} of ${workers.length}. Keep typing to narrow.`}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    ...SURFACES.section,
    paddingHorizontal: SPACING.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  copy: {
    flex: 1,
  },
  name: {
    ...TYPOGRAPHY.subheading,
  },
  meta: {
    ...TYPOGRAPHY.caption,
  },
  more: {
    ...TYPOGRAPHY.caption,
    paddingVertical: SPACING.sm,
  },
  pressed: {
    opacity: 0.6,
  },
});
