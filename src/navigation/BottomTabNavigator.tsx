import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, RADIUS, SPACING } from '../constants/theme';
import { RootTab } from '../types/gatepass';

interface TabItem {
  key: RootTab;
  label: string;
  shortTag: string;
}

const TABS: TabItem[] = [
  { key: 'WorkerPass', label: 'Worker Pass', shortTag: 'QR' },
  { key: 'GateScanner', label: 'Gate Scanner', shortTag: 'SCAN' },
  { key: 'Emergency', label: 'Emergency', shortTag: 'ALERT' },
];

interface BottomTabNavigatorProps {
  activeTab: RootTab;
  onSelectTab: (tab: RootTab) => void;
  emergencyBadgeCount?: number;
}

export function BottomTabNavigator({
  activeTab,
  onSelectTab,
  emergencyBadgeCount = 0,
}: BottomTabNavigatorProps) {
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.container,
        { paddingBottom: Math.max(insets.bottom, SPACING.sm) },
      ]}>
      {TABS.map(tab => {
        const isActive = tab.key === activeTab;
        const showBadge = tab.key === 'Emergency' && emergencyBadgeCount > 0;

        return (
          <Pressable
            key={tab.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            accessibilityLabel={tab.label}
            onPress={() => onSelectTab(tab.key)}
            style={styles.tabButton}>
            <View
              style={[
                styles.pill,
                isActive ? styles.activePill : styles.inactivePill,
              ]}>
              <Text
                style={[
                  styles.tagText,
                  isActive ? styles.activeTagText : styles.inactiveTagText,
                ]}>
                {tab.shortTag}
              </Text>
              {showBadge ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{emergencyBadgeCount}</Text>
                </View>
              ) : null}
            </View>
            <Text
              numberOfLines={1}
              style={[
                styles.label,
                isActive ? styles.activeLabel : styles.inactiveLabel,
              ]}>
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: SPACING.sm,
    paddingHorizontal: SPACING.sm,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 2,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    gap: 4,
  },
  activePill: {
    backgroundColor: COLORS.primaryLight,
  },
  inactivePill: {
    backgroundColor: COLORS.surfaceAlt,
  },
  tagText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  activeTagText: {
    color: COLORS.primary,
  },
  inactiveTagText: {
    color: COLORS.textMuted,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
  },
  activeLabel: {
    color: COLORS.primary,
    fontWeight: '700',
  },
  inactiveLabel: {
    color: COLORS.textSecondary,
  },
  badge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: COLORS.danger,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    color: COLORS.white,
    fontSize: 10,
    fontWeight: '800',
  },
});
