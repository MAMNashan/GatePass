import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ActivityRow } from '../components/activity-row';
import { CustomCard } from '../components/custom-card';
import { Icon, IconName } from '../components/icon';
import { LoadingIndicator } from '../components/loading-indicator';
import { ScreenHeader } from '../components/screen-header';
import {
  CARD_SHADOW,
  COLORS,
  RADIUS,
  SPACING,
  TYPOGRAPHY,
} from '../constants/theme';
import { useGateStore } from '../store/use-gate-store';
import { ActivityLogEntry } from '../types/gatepass';
import { formatDate } from '../utils/date-formatter';

interface DaySection {
  title: string;
  data: ActivityLogEntry[];
}

/** Group the newest-first log into one section per calendar day. */
function groupByDay(entries: ActivityLogEntry[]): DaySection[] {
  const today = formatDate(Date.now());
  const yesterday = formatDate(Date.now() - 86_400_000);
  const sections: DaySection[] = [];

  for (const entry of entries) {
    const day = formatDate(entry.timestamp);
    const title =
      day === today ? 'Today' : day === yesterday ? 'Yesterday' : day;
    const last = sections[sections.length - 1];
    if (last && last.title === title) {
      last.data.push(entry);
    } else {
      sections.push({ title, data: [entry] });
    }
  }
  return sections;
}

export function ActivityLogScreen() {
  const activityLog = useGateStore(state => state.activityLog);
  const attendanceByWorker = useGateStore(state => state.attendanceByWorker);
  const hasHydrated = useGateStore(state => state.hasHydrated);
  const storageError = useGateStore(state => state.storageError);
  const clearHistory = useGateStore(state => state.clearHistory);
  const setStorageError = useGateStore(state => state.setStorageError);

  const [refreshing, setRefreshing] = useState(false);

  const sections = useMemo(() => groupByDay(activityLog), [activityLog]);
  const checkedInCount = Object.values(attendanceByWorker).filter(
    status => status === 'CHECKED_IN',
  ).length;
  const todayCount =
    sections[0]?.title === 'Today' ? sections[0].data.length : 0;

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await useGateStore.persist.rehydrate();
      setStorageError(null);
    } catch (err) {
      setStorageError(
        err instanceof Error
          ? err.message
          : 'Unable to refresh saved attendance logs.',
      );
    } finally {
      setRefreshing(false);
    }
  }, [setStorageError]);

  const handleConfirmClear = useCallback(() => {
    Alert.alert(
      'Clear Activity Log?',
      'This removes all locally saved check-in and check-out history.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Clear All', style: 'destructive', onPress: clearHistory },
      ],
    );
  }, [clearHistory]);

  if (!hasHydrated) {
    return (
      <View style={styles.centered}>
        <LoadingIndicator message="Loading saved attendance history..." />
      </View>
    );
  }

  return (
    <SectionList
      sections={sections}
      keyExtractor={item => item.id}
      style={styles.list}
      contentContainerStyle={styles.listContent}
      stickySectionHeadersEnabled={false}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={handleRefresh}
          tintColor={COLORS.primary}
        />
      }
      renderSectionHeader={({ section }) => (
        <Text style={styles.sectionTitle}>{section.title}</Text>
      )}
      renderItem={({ item, index, section }) => (
        <View
          style={[
            styles.rowWrap,
            index === 0 && styles.rowFirst,
            index === section.data.length - 1 && styles.rowLast,
          ]}
        >
          <ActivityRow entry={item} isFirst={index === 0} />
        </View>
      )}
      ListHeaderComponent={
        <View style={styles.headerBlock}>
          <ScreenHeader
            title="Activity"
            subtitle="Saved on this device"
            right={
              activityLog.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear activity log"
                  hitSlop={8}
                  onPress={handleConfirmClear}
                  style={({ pressed }) => [
                    styles.iconButton,
                    pressed && styles.pressed,
                  ]}
                >
                  <Icon name="trash" size={20} color={COLORS.danger} />
                </Pressable>
              ) : null
            }
          />

          <View style={styles.statsRow}>
            <StatTile
              icon="user"
              label="On site now"
              value={checkedInCount}
              tint={COLORS.success}
            />
            <StatTile
              icon="activity"
              label="Today"
              value={todayCount}
              tint={COLORS.primary}
            />
            <StatTile
              icon="checkIn"
              label="All events"
              value={activityLog.length}
              tint={COLORS.brandNavy}
            />
          </View>

          {storageError ? (
            <CustomCard style={styles.errorCard}>
              <Text style={styles.errorTitle}>Storage Error</Text>
              <Text style={styles.errorText}>{storageError}</Text>
            </CustomCard>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        <CustomCard style={styles.emptyCard}>
          <View style={styles.emptyIcon}>
            <Icon name="activity" size={28} color={COLORS.primary} />
          </View>
          <Text style={styles.emptyTitle}>No Attendance History Yet</Text>
          <Text style={styles.emptyText}>
            Scan a valid pass in the Scanner tab. Check-ins and check-outs are
            saved on this iPhone and stay after the app restarts.
          </Text>
        </CustomCard>
      }
    />
  );
}

interface StatTileProps {
  icon: IconName;
  label: string;
  value: number;
  tint: string;
}

function StatTile({ icon, label, value, tint }: StatTileProps) {
  return (
    <View style={styles.statTile}>
      <Icon name={icon} size={18} color={tint} />
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  listContent: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    backgroundColor: COLORS.background,
  },
  headerBlock: {
    gap: SPACING.lg,
    marginBottom: SPACING.sm,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.dangerLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
  statsRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  statTile: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: 4,
    ...CARD_SHADOW,
  },
  statValue: {
    fontSize: 24,
    fontWeight: '800',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    ...TYPOGRAPHY.caption,
  },
  sectionTitle: {
    ...TYPOGRAPHY.overline,
    marginTop: SPACING.lg,
    marginBottom: SPACING.sm,
    marginLeft: SPACING.xs,
  },
  rowWrap: {
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.lg,
  },
  rowFirst: {
    borderTopLeftRadius: RADIUS.lg,
    borderTopRightRadius: RADIUS.lg,
  },
  rowLast: {
    borderBottomLeftRadius: RADIUS.lg,
    borderBottomRightRadius: RADIUS.lg,
  },
  errorCard: {
    backgroundColor: COLORS.dangerLight,
    borderColor: COLORS.dangerBorder,
  },
  errorTitle: {
    ...TYPOGRAPHY.subheading,
    color: COLORS.dangerDark,
  },
  errorText: {
    ...TYPOGRAPHY.body,
    color: COLORS.dangerDark,
  },
  emptyCard: {
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.xl,
    marginTop: SPACING.sm,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    ...TYPOGRAPHY.heading,
  },
  emptyText: {
    ...TYPOGRAPHY.body,
    textAlign: 'center',
  },
});
