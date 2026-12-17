import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, IconName } from '../components/icon';
import { COLORS, FLOATING_SHADOW, RADIUS, SPACING } from '../constants/theme';
import { RootTab } from '../types/gatepass';

interface TabItem {
  key: RootTab;
  label: string;
  icon: IconName;
}

const TABS: TabItem[] = [
  { key: 'WorkerPass', label: 'My Pass', icon: 'qr' },
  { key: 'GateScanner', label: 'Scanner', icon: 'scan' },
  { key: 'Activity', label: 'Activity', icon: 'activity' },
  { key: 'Emergency', label: 'Alerts', icon: 'siren' },
  { key: 'Profile', label: 'Profile', icon: 'user' },
];

/**
 * Tabs kept in code but hidden from navigation. Alerts returns with the
 * alarm milestones; the emergency overlay still shows live alarms meanwhile.
 */
const HIDDEN_TABS: ReadonlySet<RootTab> = new Set<RootTab>(['Emergency']);

const VISIBLE_TABS = TABS.filter(tab => !HIDDEN_TABS.has(tab.key));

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
      accessibilityRole="tablist"
      style={[
        styles.container,
        { paddingBottom: Math.max(insets.bottom, SPACING.sm) },
      ]}
    >
      {VISIBLE_TABS.map(tab => {
        const isActive = tab.key === activeTab;
        const showBadge = tab.key === 'Emergency' && emergencyBadgeCount > 0;
        const tint = isActive ? COLORS.primary : COLORS.textMuted;

        return (
          <Pressable
            key={tab.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            accessibilityLabel={tab.label}
            onPress={() => onSelectTab(tab.key)}
            style={styles.tabButton}
          >
            <View style={[styles.iconPill, isActive && styles.iconPillActive]}>
              <Icon
                name={tab.icon}
                size={22}
                color={tint}
                strokeWidth={isActive ? 2.3 : 2}
              />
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
                { color: tint },
                isActive && styles.labelActive,
              ]}
            >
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
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
    paddingTop: SPACING.sm,
    paddingHorizontal: SPACING.sm,
    ...FLOATING_SHADOW,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
    minHeight: 48,
  },
  iconPill: {
    width: 56,
    height: 32,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPillActive: {
    backgroundColor: COLORS.primaryLight,
  },
  label: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  labelActive: {
    fontWeight: '700',
  },
  badge: {
    position: 'absolute',
    top: -3,
    right: 8,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: COLORS.danger,
    borderWidth: 2,
    borderColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: COLORS.white,
    fontSize: 10,
    fontWeight: '800',
  },
});
