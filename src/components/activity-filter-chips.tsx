import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { ActivityDateRangeFilter } from '../types/activity';

interface ActivityFilterChipsProps {
  dateRange: ActivityDateRangeFilter;
  onSelectDateRange: (range: ActivityDateRangeFilter) => void;
  siteFilter: string;
  availableSites: readonly string[];
  onSelectSite: (siteId: string) => void;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
}

const DATE_OPTIONS: ReadonlyArray<{
  key: ActivityDateRangeFilter;
  label: string;
}> = [
  { key: 'ALL', label: 'All dates' },
  { key: 'TODAY', label: 'Today' },
  { key: 'LAST_7_DAYS', label: 'Last 7 days' },
];

/** Quick site & date range filter chips for the W3-07 Worker Activity Log. */
export function ActivityFilterChips({
  dateRange,
  onSelectDateRange,
  siteFilter,
  availableSites,
  onSelectSite,
  hasActiveFilters,
  onResetFilters,
}: ActivityFilterChipsProps) {
  const siteOptions = ['ALL', ...availableSites];

  return (
    <View style={styles.container} testID="activity-filter-chips">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {DATE_OPTIONS.map(option => {
          const isSelected = dateRange === option.key;
          return (
            <Pressable
              key={option.key}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`Filter by date: ${option.label}`}
              onPress={() => onSelectDateRange(option.key)}
              style={({ pressed }) => [
                styles.chip,
                isSelected && styles.chipSelected,
                pressed && styles.pressed,
              ]}
            >
              <Text
                style={[styles.chipText, isSelected && styles.chipTextSelected]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}

        {availableSites.length > 0 ? (
          <View style={styles.separator} accessible={false} />
        ) : null}

        {availableSites.length > 0
          ? siteOptions.map(site => {
              const isSelected = siteFilter === site;
              const label = site === 'ALL' ? 'All sites' : site;
              return (
                <Pressable
                  key={site}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={`Filter by site: ${label}`}
                  onPress={() => onSelectSite(site)}
                  style={({ pressed }) => [
                    styles.chip,
                    isSelected && styles.chipSelected,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      isSelected && styles.chipTextSelected,
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })
          : null}

        {hasActiveFilters ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Reset activity filters"
            onPress={onResetFilters}
            style={({ pressed }) => [
              styles.resetButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.resetText}>Reset</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
    paddingVertical: 2,
  },
  chip: {
    minHeight: 34,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipSelected: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryLight,
  },
  chipText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  chipTextSelected: {
    color: COLORS.primaryPressed,
    fontWeight: '700',
  },
  separator: {
    width: 1,
    height: 18,
    backgroundColor: COLORS.borderStrong,
    marginHorizontal: 2,
  },
  resetButton: {
    minHeight: 34,
    paddingHorizontal: SPACING.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.primary,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.72,
  },
});
