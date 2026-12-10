import React, { useCallback, useState } from 'react';
import {
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { CustomButton } from '../components/CustomButton';
import { CustomCard } from '../components/CustomCard';
import { LoadingIndicator } from '../components/LoadingIndicator';
import { StatusBadge } from '../components/StatusBadge';
import { COLORS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { useGateStore } from '../stores/useGateStore';
import { ActivityLogEntry } from '../types/gatepass';
import { formatDate, formatTime } from '../utils/dateFormatter';

export function ActivityLogScreen() {
  const activityLog = useGateStore(state => state.activityLog);
  const attendanceByWorker = useGateStore(state => state.attendanceByWorker);
  const hasHydrated = useGateStore(state => state.hasHydrated);
  const storageError = useGateStore(state => state.storageError);
  const clearHistory = useGateStore(state => state.clearHistory);
  const setStorageError = useGateStore(state => state.setStorageError);

  const [refreshing, setRefreshing] = useState(false);

  const checkedInCount = Object.values(attendanceByWorker).filter(
    status => status === 'CHECKED_IN',
  ).length;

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
        {
          text: 'Clear All',
          style: 'destructive',
          onPress: clearHistory,
        },
      ],
    );
  }, [clearHistory]);

  const renderEntry = ({ item }: { item: ActivityLogEntry }) => {
    const isCheckIn = item.action === 'CHECK_IN';

    return (
      <CustomCard style={styles.entryCard}>
        <View style={styles.entryTop}>
          <View style={styles.entryTitleGroup}>
            <Text style={styles.workerText}>
              {item.workerId}
              {item.workerName ? ` · ${item.workerName}` : ''}
            </Text>
            <Text style={styles.siteText}>Site: {item.siteId}</Text>
          </View>
          <StatusBadge
            label={isCheckIn ? 'CHECK IN' : 'CHECK OUT'}
            tone={isCheckIn ? 'success' : 'info'}
          />
        </View>

        <View style={styles.entryBottom}>
          <Text style={styles.dateText}>
            {formatDate(item.timestamp)} · {formatTime(item.timestamp)}
          </Text>
          <StatusBadge label={item.result} tone="neutral" />
        </View>
      </CustomCard>
    );
  };

  if (!hasHydrated) {
    return (
      <View style={styles.centered}>
        <LoadingIndicator message="Loading saved attendance history..." />
      </View>
    );
  }

  return (
    <FlatList
      data={activityLog}
      keyExtractor={item => item.id}
      renderItem={renderEntry}
      style={styles.list}
      contentContainerStyle={styles.listContent}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
      }
      ListHeaderComponent={
        <View style={styles.headerBlock}>
          <CustomCard style={styles.summaryCard}>
            <View style={styles.summaryRow}>
              <View style={styles.statBox}>
                <Text style={styles.statNumber}>{activityLog.length}</Text>
                <Text style={styles.statLabel}>Total Events</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statBox}>
                <Text style={styles.statNumber}>{checkedInCount}</Text>
                <Text style={styles.statLabel}>Checked In</Text>
              </View>
            </View>

            <View style={styles.actionRow}>
              <CustomButton
                title="Refresh"
                variant="outline"
                loading={refreshing}
                onPress={handleRefresh}
                style={styles.actionBtn}
              />
              {activityLog.length > 0 ? (
                <CustomButton
                  title="Clear Log"
                  variant="outline"
                  onPress={handleConfirmClear}
                  style={styles.actionBtn}
                />
              ) : null}
            </View>
          </CustomCard>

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
          <Text style={styles.emptyTitle}>No Attendance History Yet</Text>
          <Text style={styles.emptyText}>
            Scan a valid employee QR pass in the Gate Scanner tab. Check-in and
            check-out records are persisted locally and survive app restarts.
          </Text>
        </CustomCard>
      }
    />
  );
}

const styles = StyleSheet.create({
  list: {
    flex: 1,
  },
  listContent: {
    padding: SPACING.lg,
    gap: SPACING.md,
    paddingBottom: SPACING.xl,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
  },
  headerBlock: {
    gap: SPACING.md,
  },
  summaryCard: {
    gap: SPACING.md,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statBox: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  statDivider: {
    width: 1,
    height: 36,
    backgroundColor: COLORS.border,
  },
  statNumber: {
    fontSize: 24,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  statLabel: {
    ...TYPOGRAPHY.caption,
  },
  actionRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  actionBtn: {
    flex: 1,
    minHeight: 40,
    paddingVertical: SPACING.xs,
  },
  errorCard: {
    backgroundColor: COLORS.dangerLight,
    borderColor: COLORS.dangerBorder,
    gap: 4,
  },
  errorTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.dangerDark,
  },
  errorText: {
    fontSize: 13,
    color: COLORS.danger,
  },
  entryCard: {
    gap: SPACING.sm,
  },
  entryTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  entryTitleGroup: {
    flex: 1,
    gap: 2,
  },
  workerText: {
    ...TYPOGRAPHY.subheading,
  },
  siteText: {
    ...TYPOGRAPHY.caption,
  },
  entryBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: SPACING.xs,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  dateText: {
    ...TYPOGRAPHY.mono,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  emptyCard: {
    alignItems: 'center',
    gap: SPACING.xs,
    paddingVertical: SPACING.xl,
  },
  emptyTitle: {
    ...TYPOGRAPHY.heading,
  },
  emptyText: {
    ...TYPOGRAPHY.body,
    textAlign: 'center',
    lineHeight: 20,
  },
});
