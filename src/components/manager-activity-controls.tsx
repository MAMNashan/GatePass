import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { ManagerView, WorkerListFilter } from '../hooks/use-activity-log';
import { WorkerAttendanceSummary } from '../utils/attendance-summary';
import { AppTextInput } from './app-text-input';
import { Icon } from './icon';
import { WorkerSearchSuggestions } from './worker-search-suggestions';

const STATUS_CHIPS: ReadonlyArray<{
  key: Exclude<WorkerListFilter, 'today'>;
  label: string;
}> = [
  { key: 'all', label: 'All' },
  { key: 'on_site', label: 'On site' },
  { key: 'checked_out', label: 'Checked out' },
  { key: 'not_arrived', label: 'Not arrived today' },
];

interface ManagerActivityControlsProps {
  searchQuery: string;
  onSearch: (query: string) => void;
  view: ManagerView;
  onSelectView: (view: ManagerView) => void;
  counts: Record<WorkerListFilter, number>;
  movement: { arrivals: number; departures: number };
  suggestions: readonly WorkerAttendanceSummary[];
  onSelectWorker: (workerId: string) => void;
}

/** Today's movement, search and worker status chips. Manager only. */
export function ManagerActivityControls({
  searchQuery,
  onSearch,
  view,
  onSelectView,
  counts,
  movement,
  suggestions,
  onSelectWorker,
}: ManagerActivityControlsProps) {
  return (
    <>
      <View style={styles.strip} testID="today-history-strip">
        <Text style={styles.stripTitle}>Today’s history</Text>
        <View style={styles.stripItem}>
          <Icon name="checkIn" size={14} color={COLORS.success} />
          <Text
            style={styles.stripText}
          >{`${movement.arrivals} arrivals`}</Text>
        </View>
        <View style={styles.stripItem}>
          <Icon name="checkOut" size={14} color={COLORS.primary} />
          <Text
            style={styles.stripText}
          >{`${movement.departures} departures`}</Text>
        </View>
      </View>

      <AppTextInput
        label="Search workers"
        value={searchQuery}
        onChangeText={onSearch}
        placeholder="Name, worker ID or site"
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
        returnKeyType="search"
      />
      <WorkerSearchSuggestions
        workers={suggestions}
        onSelect={onSelectWorker}
      />

      <View accessibilityRole="tablist" style={styles.chips}>
        {STATUS_CHIPS.map(({ key, label }) => {
          const isActive = key === view;
          return (
            <Pressable
              key={key}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              accessibilityLabel={`${label} workers, ${counts[key]}`}
              onPress={() => onSelectView(key)}
              style={[styles.chip, isActive && styles.chipActive]}
            >
              <Text style={[styles.chipLabel, isActive && styles.chipTextOn]}>
                {`${label} ${counts[key]}`}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  strip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  stripTitle: {
    ...TYPOGRAPHY.label,
    flexGrow: 1,
  },
  stripItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  stripText: {
    ...TYPOGRAPHY.caption,
    fontVariant: ['tabular-nums'],
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  chip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  chipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  chipLabel: {
    ...TYPOGRAPHY.label,
    fontVariant: ['tabular-nums'],
  },
  chipTextOn: {
    color: COLORS.white,
  },
});
