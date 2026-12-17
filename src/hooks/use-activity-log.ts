import { Alert } from 'react-native';
import { useCallback, useMemo, useState } from 'react';
import { useGateStore } from '../store/use-gate-store';
import { ActivityLogEntry } from '../types/gatepass';
import { formatDate } from '../utils/date-formatter';

interface DaySection {
  title: string;
  data: ActivityLogEntry[];
}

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

export function useActivityLog() {
  const activityLog = useGateStore(state => state.activityLog);
  const attendanceByWorker = useGateStore(state => state.attendanceByWorker);
  const hasHydrated = useGateStore(state => state.hasHydrated);
  const storageError = useGateStore(state => state.storageError);
  const clearHistory = useGateStore(state => state.clearHistory);
  const setStorageError = useGateStore(state => state.setStorageError);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedEntry, setSelectedEntry] = useState<ActivityLogEntry | null>(
    null,
  );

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

  const selectEntry = useCallback((entry: ActivityLogEntry) => {
    setSelectedEntry(entry);
  }, []);

  const closeEntry = useCallback(() => {
    setSelectedEntry(null);
  }, []);

  return {
    activityLog,
    sections,
    checkedInCount,
    todayCount,
    hasHydrated,
    storageError,
    refreshing,
    handleRefresh,
    handleConfirmClear,
    selectedEntry,
    selectEntry,
    closeEntry,
  };
}
