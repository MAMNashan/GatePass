import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { ActivityLogEntry } from '../types/gatepass';
import { WorkerAttendanceSummary } from '../utils/attendance-summary';
import { ActivityRow } from './activity-row';
import { AppButton } from './app-button';
import { formatDayTime } from './attendance-metrics';
import { CustomCard } from './custom-card';
import { SegmentedTabs } from './segmented-tabs';
import { WorkerAvatar } from './worker-avatar';

/** Keeps the scanner fast on busy sites; Activity has the full list. */
const MAX_ROWS = 20;

type ScannerTab = 'recent' | 'active';

interface ScannerActivityCardProps {
  /** Newest first. */
  entries: readonly ActivityLogEntry[];
  onSiteWorkers: readonly WorkerAttendanceSummary[];
  onSelectEntry: (entry: ActivityLogEntry) => void;
  onSelectWorker: (workerId: string) => void;
  /** Hidden when navigation is locked. */
  onSeeAll?: () => void;
}

function getActiveCheckIn({
  sessions,
}: WorkerAttendanceSummary): number | null {
  return sessions.find(session => session.isActive)?.checkInAt ?? null;
}

/** Latest scans and who is on site now, under one switcher. */
export function ScannerActivityCard({
  entries,
  onSiteWorkers,
  onSelectEntry,
  onSelectWorker,
  onSeeAll,
}: ScannerActivityCardProps) {
  const [tab, setTab] = useState<ScannerTab>('recent');
  const isRecent = tab === 'recent';
  // Latest arrival first.
  const activeWorkers = [...onSiteWorkers].sort(
    (a, b) => (getActiveCheckIn(b) ?? 0) - (getActiveCheckIn(a) ?? 0),
  );
  const total = isRecent ? entries.length : activeWorkers.length;

  return (
    <CustomCard testID="scanner-activity-card">
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>
          Gate activity
        </Text>
        {onSeeAll ? (
          <AppButton
            label="See all"
            variant="ghost"
            size="sm"
            onPress={onSeeAll}
          />
        ) : null}
      </View>
      <SegmentedTabs
        tabs={[
          { key: 'recent', label: 'Recent' },
          { key: 'active', label: 'Today active', count: activeWorkers.length },
        ]}
        value={tab}
        onChange={setTab}
      />

      {total === 0 ? (
        <Text style={styles.empty}>
          {isRecent
            ? 'No scans yet. Check-ins and check-outs appear here.'
            : 'Nobody is on site. Workers appear here when they check in.'}
        </Text>
      ) : null}
      {isRecent
        ? entries
            .slice(0, MAX_ROWS)
            .map((entry, index) => (
              <ActivityRow
                key={entry.id}
                entry={entry}
                showAvatar
                showDate
                isFirst={index === 0}
                onPress={() => onSelectEntry(entry)}
              />
            ))
        : activeWorkers.slice(0, MAX_ROWS).map((worker, index) => {
            const checkInAt = getActiveCheckIn(worker);
            return (
              <Pressable
                key={worker.workerId}
                accessibilityRole="button"
                accessibilityLabel={`View ${worker.workerName} attendance`}
                onPress={() => onSelectWorker(worker.workerId)}
                style={({ pressed }) => [
                  styles.row,
                  index > 0 && styles.divider,
                  pressed && styles.pressed,
                ]}
              >
                <WorkerAvatar name={worker.workerName} indicator="on_site" />
                <View style={styles.copy}>
                  <Text style={styles.name} numberOfLines={1}>
                    {worker.workerName}
                  </Text>
                  <Text style={styles.meta}>{worker.workerId}</Text>
                </View>
                <Text style={styles.meta}>
                  {checkInAt !== null
                    ? `In ${formatDayTime(checkInAt, worker.dayStart)}`
                    : 'Check-in time not saved'}
                </Text>
              </Pressable>
            );
          })}
      {total > MAX_ROWS ? (
        <Text style={[styles.more, styles.divider]}>
          {`And ${total - MAX_ROWS} more`}
        </Text>
      ) : null}
    </CustomCard>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  title: {
    flex: 1,
    ...TYPOGRAPHY.heading,
    fontSize: 16,
  },
  empty: {
    ...TYPOGRAPHY.body,
    marginTop: SPACING.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.sm + 2,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  copy: {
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
  more: {
    ...TYPOGRAPHY.caption,
    paddingTop: SPACING.sm,
  },
  pressed: {
    opacity: 0.6,
  },
});
