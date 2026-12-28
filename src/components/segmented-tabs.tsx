import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';

export interface SegmentedTab<Key extends string> {
  key: Key;
  label: string;
  count?: number;
}

interface SegmentedTabsProps<Key extends string> {
  tabs: ReadonlyArray<SegmentedTab<Key>>;
  value: Key;
  onChange: (key: Key) => void;
}

/** Compact switcher between views of the same list. */
export function SegmentedTabs<Key extends string>({
  tabs,
  value,
  onChange,
}: SegmentedTabsProps<Key>) {
  return (
    <View accessibilityRole="tablist" style={styles.track}>
      {tabs.map(({ key, label, count }) => {
        const isActive = key === value;
        return (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            accessibilityLabel={
              count === undefined ? label : `${label}, ${count}`
            }
            onPress={() => onChange(key)}
            style={[styles.tab, isActive && styles.tabActive]}
          >
            <Text style={[styles.label, isActive && styles.labelActive]}>
              {label}
            </Text>
            {count !== undefined ? (
              <Text style={[styles.count, isActive && styles.countActive]}>
                {count}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    padding: SPACING.xs,
    gap: SPACING.xs,
    borderRadius: RADIUS.md + 2,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs + 2,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md - 2,
  },
  tabActive: {
    backgroundColor: COLORS.primary,
  },
  label: {
    ...TYPOGRAPHY.label,
  },
  labelActive: {
    color: COLORS.white,
  },
  count: {
    ...TYPOGRAPHY.caption,
    fontVariant: ['tabular-nums'],
  },
  countActive: {
    color: COLORS.primaryLight,
  },
});
