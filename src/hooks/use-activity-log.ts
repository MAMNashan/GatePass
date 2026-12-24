import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  evacuationHistoryRepository,
  evacuationQrTokenRepository,
  EvacuationHistoryRecord,
  findCachedProfileByEmail,
  QrTokenRecord,
  QrTokenStatus,
} from '../db';
import { useAlarmStore } from '../store/use-alarm-store';
import { useAuthStore } from '../store/use-auth-store';
import { useGateStore } from '../store/use-gate-store';
import { UserRole } from '../types/auth';
import {
  ActivityLogEntry,
  AttendanceAction,
  EvacuationEventStatus,
} from '../types/gatepass';
import { formatDate } from '../utils/date-formatter';
import { useSelection } from './use-selection';

export type ActivityFilter = 'ALL' | AttendanceAction;

interface DaySection {
  title: string;
  data: ActivityLogEntry[];
}

export interface ActivityEvacuationItem {
  id: string;
  alarmId: string;
  siteId: string;
  status: EvacuationEventStatus;
  receivedAt: number;
  clearedAt: number | null;
  safeConfirmedAt: number | null;
  safeWorkerCount: number;
  qrTokenCode: string | null;
  qrTokenStatus: QrTokenStatus | null;
  qrTokenIssuedAt: number | null;
  qrTokenConsumedAt: number | null;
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

function buildEvacuationItems(params: {
  role: UserRole;
  workerId: string;
  history: readonly EvacuationHistoryRecord[];
  workerTokens: readonly QrTokenRecord[];
}): ActivityEvacuationItem[] {
  const { role, workerId, history, workerTokens } = params;

  if (role === 'manager') {
    return history.map(record => ({
      id: record.id,
      alarmId: record.alarmId,
      siteId: record.siteId,
      status: record.status,
      receivedAt: record.receivedAt,
      clearedAt: record.clearedAt,
      safeConfirmedAt: null,
      safeWorkerCount: record.safeWorkers.length,
      qrTokenCode: null,
      qrTokenStatus: null,
      qrTokenIssuedAt: null,
      qrTokenConsumedAt: null,
    }));
  }

  const tokenByAlarmId = new Map<string, QrTokenRecord>();
  for (const token of workerTokens) {
    if (token.alarmId && !tokenByAlarmId.has(token.alarmId)) {
      tokenByAlarmId.set(token.alarmId, token);
    }
  }

  const items: ActivityEvacuationItem[] = [];
  const seenAlarmIds = new Set<string>();

  for (const record of history) {
    const safeEntry = record.safeWorkers.find(
      entry => entry.workerId === workerId,
    );
    const token = tokenByAlarmId.get(record.alarmId) ?? null;
    if (!safeEntry && !token) {
      continue;
    }

    seenAlarmIds.add(record.alarmId);
    items.push({
      id: record.id,
      alarmId: record.alarmId,
      siteId: record.siteId,
      status: record.status,
      receivedAt: record.receivedAt,
      clearedAt: record.clearedAt,
      safeConfirmedAt: safeEntry?.time ?? null,
      safeWorkerCount: record.safeWorkers.length,
      qrTokenCode: token?.token ?? null,
      qrTokenStatus: token?.status ?? null,
      qrTokenIssuedAt: token?.issuedAt ?? null,
      qrTokenConsumedAt: token?.consumedAt ?? null,
    });
  }

  for (const token of workerTokens) {
    if (!token.alarmId || seenAlarmIds.has(token.alarmId)) {
      continue;
    }
    seenAlarmIds.add(token.alarmId);
    items.push({
      id: token.id,
      alarmId: token.alarmId,
      siteId: token.siteId,
      status: token.status === 'active' ? 'ACTIVE' : 'CLEARED',
      receivedAt: token.issuedAt,
      clearedAt: token.status === 'active' ? null : token.consumedAt,
      safeConfirmedAt: token.consumedAt,
      safeWorkerCount: token.consumedAt !== null ? 1 : 0,
      qrTokenCode: token.token,
      qrTokenStatus: token.status,
      qrTokenIssuedAt: token.issuedAt,
      qrTokenConsumedAt: token.consumedAt,
    });
  }

  return items.sort((a, b) => b.receivedAt - a.receivedAt);
}

export function useActivityLog() {
  const rawActivityLog = useGateStore(state => state.activityLog);
  const currentWorker = useGateStore(state => state.currentWorker);
  const attendanceByWorker = useGateStore(state => state.attendanceByWorker);
  const hasHydrated = useGateStore(state => state.hasHydrated);
  const storageError = useGateStore(state => state.storageError);
  const clearHistory = useGateStore(state => state.clearHistory);
  const setStorageError = useGateStore(state => state.setStorageError);

  const authUser = useAuthStore(state => state.user);
  const role: UserRole = useAuthStore(
    state => state.role ?? state.user?.role ?? 'worker',
  );
  const isManager = role === 'manager';

  const activeAlarmId = useAlarmStore(state => state.activeAlarm?.alarmId);
  const safeReportCount = useAlarmStore(
    state => state.markedSafeWorkers.length,
  );
  const lastClearedAt = useAlarmStore(state => state.lastClearedAt);

  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<ActivityFilter>('ALL');
  const [isClearSheetVisible, setIsClearSheetVisible] = useState(false);
  const [evacuationItems, setEvacuationItems] = useState<
    ActivityEvacuationItem[]
  >([]);
  const {
    selected: selectedEntry,
    select: selectEntry,
    clear: closeEntry,
  } = useSelection<ActivityLogEntry>();

  const currentWorkerId = useMemo(() => {
    if (authUser?.email) {
      const cached = findCachedProfileByEmail(authUser.email);
      if (cached) {
        return cached.workerId;
      }
    }
    return currentWorker.workerId;
  }, [authUser?.email, currentWorker.workerId]);

  const activityLog = useMemo(
    () =>
      isManager
        ? rawActivityLog
        : rawActivityLog.filter(entry => entry.workerId === currentWorkerId),
    [currentWorkerId, isManager, rawActivityLog],
  );

  const loadEvacuationItems = useCallback(async () => {
    try {
      const [history, workerTokens] = await Promise.all([
        evacuationHistoryRepository.listAll(20),
        isManager
          ? Promise.resolve<QrTokenRecord[]>([])
          : evacuationQrTokenRepository.listEvacuationTokensByWorker(
              currentWorkerId,
            ),
      ]);
      return buildEvacuationItems({
        role,
        workerId: currentWorkerId,
        history,
        workerTokens,
      });
    } catch {
      return [];
    }
  }, [currentWorkerId, isManager, role]);

  useEffect(() => {
    let cancelled = false;
    loadEvacuationItems()
      .then(items => {
        if (!cancelled) {
          setEvacuationItems(items);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [activeAlarmId, lastClearedAt, loadEvacuationItems, safeReportCount]);

  const allSections = useMemo(() => groupByDay(activityLog), [activityLog]);
  const sections = useMemo(
    () =>
      filter === 'ALL'
        ? allSections
        : groupByDay(activityLog.filter(entry => entry.action === filter)),
    [activityLog, allSections, filter],
  );

  const checkInCount = useMemo(
    () => activityLog.filter(entry => entry.action === 'CHECK_IN').length,
    [activityLog],
  );

  const checkedInCount = useMemo(() => {
    if (isManager) {
      return Object.values(attendanceByWorker).filter(
        status => status === 'CHECKED_IN',
      ).length;
    }
    return attendanceByWorker[currentWorkerId] === 'CHECKED_IN' ? 1 : 0;
  }, [attendanceByWorker, currentWorkerId, isManager]);

  const todayCount = useMemo(() => {
    const today = formatDate(Date.now());
    return activityLog.filter(entry => formatDate(entry.timestamp) === today)
      .length;
  }, [activityLog]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await useGateStore.persist.rehydrate();
      await useGateStore.getState().hydrateFromDatabase(authUser?.email);
      const nextEvacuations = await loadEvacuationItems();
      setEvacuationItems(nextEvacuations);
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
  }, [authUser?.email, loadEvacuationItems, setStorageError]);

  const openClearSheet = useCallback(() => setIsClearSheetVisible(true), []);
  const closeClearSheet = useCallback(() => setIsClearSheetVisible(false), []);
  const confirmClear = useCallback(() => {
    clearHistory();
    setFilter('ALL');
    setIsClearSheetVisible(false);
  }, [clearHistory]);

  return {
    role,
    currentWorkerId,
    canClearHistory: isManager,
    activityLog,
    evacuationItems,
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
