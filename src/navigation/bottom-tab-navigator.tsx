import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, IconName } from '../components/icon';
import { COLORS, GLASS_SHEET, RADIUS, SPACING } from '../constants/theme';
import { UserRole } from '../types/auth';
import { RootTab } from '../types/gatepass';

interface TabItem {
  key: RootTab;
  label: string;
  icon: IconName;
  managerOnly?: boolean;
}

const TABS: TabItem[] = [
  { key: 'WorkerPass', label: 'My Pass', icon: 'qr' },
  { key: 'GateScanner', label: 'Scanner', icon: 'scan', managerOnly: true },
  { key: 'Activity', label: 'Activity', icon: 'activity' },
  { key: 'Emergency', label: 'Alerts', icon: 'siren' },
  { key: 'Profile', label: 'Profile', icon: 'user' },
];

/**
 * Tabs kept in code but hidden from navigation. Alerts returns with the
 * alarm milestones; the emergency overlay still shows live alarms meanwhile.
 */
const HIDDEN_TABS: ReadonlySet<RootTab> = new Set<RootTab>(['Emergency']);

function getVisibleTabs(role: UserRole): TabItem[] {
  return TABS.filter(tab => {
    if (HIDDEN_TABS.has(tab.key)) {
      return false;
    }
    if (tab.managerOnly && role !== 'manager') {
      return false;
    }
    return true;
  });
}

interface BottomTabNavigatorProps {
  activeTab: RootTab;
  onSelectTab: (tab: RootTab) => void;
  role?: UserRole;
  emergencyBadgeCount?: number;
}

export function BottomTabNavigator({
  activeTab,
  onSelectTab,
  role = 'worker',
  emergencyBadgeCount = 0,
}: BottomTabNavigatorProps) {
  const insets = useSafeAreaInsets();
  const visibleTabs = getVisibleTabs(role);

  return (
    <View
      style={[
        styles.dock,
        { paddingBottom: Math.max(insets.bottom, SPACING.sm) },
      ]}
    >
      <View accessibilityRole="tablist" style={styles.container}>
        {visibleTabs.map(tab => {
          const isActive = tab.key === activeTab;
          const showBadge = tab.key === 'Emergency' && emergencyBadgeCount > 0;
          const tint = isActive ? COLORS.primary : COLORS.textSecondary;

          return (
            <Pressable
              key={tab.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              accessibilityLabel={tab.label}
              onPress={() => onSelectTab(tab.key)}
              style={[styles.tabButton, isActive && styles.tabButtonActive]}
            >
              <View style={styles.iconWrap}>
                <Icon
                  name={tab.icon}
                  size={21}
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
        <View
          accessible={false}
          pointerEvents="none"
          style={styles.glassHighlight}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dock: {
    backgroundColor: 'transparent',
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
  },
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: GLASS_SHEET.border,
    backgroundColor: GLASS_SHEET.surface,
    padding: SPACING.xs,
    shadowColor: COLORS.navy,
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.12,
    shadowRadius: 14,
    elevation: 8,
  },
  glassHighlight: {
    position: 'absolute',
    top: 1,
    left: SPACING.xl,
    right: SPACING.xl,
    height: 1,
    borderRadius: RADIUS.full,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    minHeight: 54,
    minWidth: 0,
    paddingHorizontal: 2,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.full,
  },
  tabButtonActive: {
    backgroundColor: 'rgba(29, 78, 216, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(29, 78, 216, 0.14)',
  },
  iconWrap: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.1,
    lineHeight: 14,
  },
  labelActive: {
    fontWeight: '700',
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -7,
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
