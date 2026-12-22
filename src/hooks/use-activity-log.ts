import { useCallback, useMemo, useState } from 'react';
import { useGateStore } from '../store/use-gate-store';
import { ActivityLogEntry, AttendanceAction } from '../types/gatepass';
import { formatDate } from '../utils/date-formatter';
import { useSelection } from './use-selection';

export type ActivityFilter = 'ALL' | AttendanceAction;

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
  const [filter, setFilter] = useState<ActivityFilter>('ALL');
  const [isClearSheetVisible, setIsClearSheetVisible] = useState(false);
  const {
    selected: selectedEntry,
    select: selectEntry,
    clear: closeEntry,
  } = useSelection<ActivityLogEntry>();

  const allSections = useMemo(() => groupByDay(activityLog), [activityLog]);
  const sections = useMemo(
    () =>
      filter === 'ALL'
        ? allSections
        : groupByDay(activityLog.filter(entry => entry.action === filter)),
    [activityLog, allSections, filter],
  );
  const checkInCount = activityLog.filter(
    entry => entry.action === 'CHECK_IN',
  ).length;
  const checkedInCount = Object.values(attendanceByWorker).filter(
    status => status === 'CHECKED_IN',
  ).length;
  const todayCount =
    allSections[0]?.title === 'Today' ? allSections[0].data.length : 0;

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await useGateStore.persist.rehydrate();
      await useGateStore.getState().hydrateFromDatabase();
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

  const openClearSheet = useCallback(() => setIsClearSheetVisible(true), []);
  const closeClearSheet = useCallback(() => setIsClearSheetVisible(false), []);
  const confirmClear = useCallback(() => {
    clearHistory();
    setFilter('ALL');
    setIsClearSheetVisible(false);
  }, [clearHistory]);

  return {
    activityLog,
    sections,
    checkedInCount,
    todayCount,
    hasHydrated,
    storageError,
    refreshing,
    handleRefresh,
    filter,
    setFilter,
    checkInCount,
    checkOutCount: activityLog.length - checkInCount,
    isClearSheetVisible,
    openClearSheet,
    closeClearSheet,
    confirmClear,
    selectedEntry,
    selectEntry,
    closeEntry,
  };
}
