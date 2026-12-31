import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  extractAvailableSites,
  filterActivityEntries,
  groupActivityEntriesByDay,
} from '../api/services/activity-log-service';
import {
  evacuationHistoryRepository,
  evacuationQrTokenRepository,
  EvacuationHistoryRecord,
  QrTokenRecord,
  QrTokenStatus,
} from '../db';
import { useAlarmStore } from '../store/use-alarm-store';
import { useAuthStore } from '../store/use-auth-store';
import { useGateStore } from '../store/use-gate-store';
import { useSiteLeadStore } from '../store/use-site-lead-store';
import { useSiteOccupancyStore } from '../store/use-site-occupancy-store';
import {
  ActivityActionFilter,
  ActivityDateRangeFilter,
} from '../types/activity';
import { UserRole } from '../types/auth';
import { ActivityLogEntry, EvacuationEventStatus } from '../types/gatepass';
import {
  countOccupancy,
  getDayStart,
  matchesAttendanceSearch,
  summarizeWorkerDay,
  WorkerAttendanceSummary,
} from '../utils/attendance-summary';
import { useNow } from './use-now';
import { useSelection } from './use-selection';
import { useSiteAttendance } from './use-site-attendance';
import { useSignedInWorkerId } from './use-signed-in-worker-id';

export type ActivityFilter = ActivityActionFilter;

/** Manager worker lists; `today` is reached from the Today card. */
export type WorkerListFilter =
  | 'all'
  | 'on_site'
  | 'checked_out'
  | 'not_arrived'
  | 'today';

/** `events` is the event feed; every other view is a list of workers. */
export type ManagerView = 'events' | WorkerListFilter;

/** Durations are shown in minutes, so a coarse tick is enough. */
const LIVE_DURATION_TICK_MS = 15_000;

const MIN_SUGGESTION_CHARS = 2;

function matchesWorkerFilter(
  summary: WorkerAttendanceSummary,
  filter: WorkerListFilter,
): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'today':
      return summary.checkInCount > 0;
    default:
      return summary.currentStatus === filter;
  }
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
  const occupancy = useSiteOccupancyStore(state => state.occupancy);
  const queuedSiteLeadActions = useSiteLeadStore(state => state.queuedActions);

  const activeAlarmId = useAlarmStore(state => state.activeAlarm?.alarmId);
  const safeReportCount = useAlarmStore(
    state => state.markedSafeWorkers.length,
  );
  const lastClearedAt = useAlarmStore(state => state.lastClearedAt);

  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<ActivityFilter>('ALL');
  const [siteFilter, setSiteFilter] = useState<string>('ALL');
  const [dateRangeFilter, setDateRangeFilter] =
    useState<ActivityDateRangeFilter>('ALL');
  const [managerView, setManagerView] = useState<ManagerView>('events');
  const [searchQuery, setSearchQuery] = useState('');
  const [isClearSheetVisible, setIsClearSheetVisible] = useState(false);
  const [evacuationItems, setEvacuationItems] = useState<
    ActivityEvacuationItem[]
  >([]);
  const {
    selected: selectedEntry,
    select: selectEntry,
    clear: closeEntry,
  } = useSelection<ActivityLogEntry>();
  const {
    selected: selectedWorkerId,
    select: selectWorker,
    clear: clearWorker,
  } = useSelection<string>();
  const tick = useNow(LIVE_DURATION_TICK_MS);

  const signedInWorkerId = useSignedInWorkerId();
  const currentWorkerId = signedInWorkerId ?? currentWorker.workerId;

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

  // A scan can land between ticks, so never let "now" trail the newest entry.
  const now = Math.max(tick, activityLog[0]?.timestamp ?? 0);

  /** Always empty in worker mode. */
  const { knownWorkers, listedWorkers, reloadRoster } = useSiteAttendance(
    isManager,
    now,
  );

  /** The signed-in worker's own day. Null for managers. */
  const shiftSummary = useMemo(
    () =>
      isManager
        ? null
        : summarizeWorkerDay({
            worker: {
              workerId: currentWorkerId,
              name: authUser?.name ?? currentWorkerId,
              siteId: '',
            },
            entries: activityLog,
            now,
            attendanceStatus: attendanceByWorker[currentWorkerId],
          }),
    [
      activityLog,
      attendanceByWorker,
      authUser?.name,
      currentWorkerId,
      isManager,
      now,
    ],
  );

  const searchedLog = useMemo(
    () =>
      isManager
        ? activityLog.filter(entry =>
            matchesAttendanceSearch(entry, searchQuery),
          )
        : activityLog,
    [activityLog, isManager, searchQuery],
  );
  const availableSites = useMemo(
    () => extractAvailableSites(activityLog),
    [activityLog],
  );
  const scopedLog = useMemo(
    () =>
      filterActivityEntries(
        searchedLog,
        {
          action: 'ALL',
          siteId: siteFilter,
          dateRange: dateRangeFilter,
        },
        now,
      ),
    [dateRangeFilter, now, searchedLog, siteFilter],
  );
  const searchedWorkers = useMemo(
    () =>
      listedWorkers.filter(summary =>
        matchesAttendanceSearch(summary, searchQuery),
      ),
    [listedWorkers, searchQuery],
  );

  const searchSuggestions =
    searchQuery.trim().length >= MIN_SUGGESTION_CHARS ? searchedWorkers : [];

  const filteredLog = useMemo(
    () =>
      filter === 'ALL'
        ? scopedLog
        : scopedLog.filter(entry => entry.action === filter),
    [filter, scopedLog],
  );

  const sections = useMemo(
    () => groupActivityEntriesByDay(filteredLog, now),
    [filteredLog, now],
  );
  const pendingEntryIds = useMemo(
    () => new Set(queuedSiteLeadActions.map(item => item.entry.id)),
    [queuedSiteLeadActions],
  );
  const workerList = useMemo(
    () =>
      managerView === 'events'
        ? []
        : searchedWorkers.filter(summary =>
            matchesWorkerFilter(summary, managerView),
          ),
    [managerView, searchedWorkers],
  );

  const workerCounts = useMemo(() => {
    const count = (target: WorkerListFilter) =>
      searchedWorkers.filter(summary => matchesWorkerFilter(summary, target))
        .length;
    return {
      all: count('all'),
      on_site: count('on_site'),
      checked_out: count('checked_out'),
      not_arrived: count('not_arrived'),
      today: count('today'),
    };
  }, [searchedWorkers]);

  const todayMovement = useMemo(
    () =>
      knownWorkers.reduce(
        (totals, summary) => ({
          arrivals: totals.arrivals + summary.checkInCount,
          departures: totals.departures + summary.checkOutCount,
        }),
        { arrivals: 0, departures: 0 },
      ),
    [knownWorkers],
  );

  const checkInCount = useMemo(
    () => scopedLog.filter(entry => entry.action === 'CHECK_IN').length,
    [scopedLog],
  );

  // Both roles show the same site-wide totals. Workers only ever get the
  // numbers, sent by the manager's phone, and see none until they arrive.
  const siteTotals = useMemo(() => {
    if (isManager) {
      return countOccupancy(listedWorkers);
    }
    if (!occupancy) {
      return null;
    }
    return {
      onSite: occupancy.onSite,
      checkedInToday:
        getDayStart(occupancy.countedAt) === getDayStart(now)
          ? occupancy.checkedInToday
          : 0,
    };
  }, [isManager, listedWorkers, now, occupancy]);

  const selectedWorker =
    knownWorkers.find(summary => summary.workerId === selectedWorkerId) ?? null;

  const resetFilters = useCallback(() => {
    setFilter('ALL');
    setSiteFilter('ALL');
    setDateRangeFilter('ALL');
    setSearchQuery('');
  }, []);

  const hasActiveFilters =
    filter !== 'ALL' ||
    siteFilter !== 'ALL' ||
    dateRangeFilter !== 'ALL' ||
    searchQuery.trim().length > 0;

  /** Summary cards open their full list, so drop any leftover narrowing. */
  const openDrillDown = useCallback((view: ManagerView) => {
    setManagerView(view);
    setSearchQuery('');
    setFilter('ALL');
    setSiteFilter('ALL');
    setDateRangeFilter('ALL');
  }, []);

  const closeDetails = useCallback(() => {
    closeEntry();
    clearWorker();
  }, [clearWorker, closeEntry]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await useGateStore.persist.rehydrate();
      await useGateStore.getState().hydrateFromDatabase(authUser?.email);
      await reloadRoster();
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
  }, [authUser?.email, loadEvacuationItems, reloadRoster, setStorageError]);

  const openClearSheet = useCallback(() => setIsClearSheetVisible(true), []);
  const closeClearSheet = useCallback(() => setIsClearSheetVisible(false), []);
  const confirmClear = useCallback(() => {
    clearHistory();
    openDrillDown('events');
    setIsClearSheetVisible(false);
  }, [clearHistory, openDrillDown]);

  return {
    role,
    currentWorkerId,
    canClearHistory: isManager,
    activityLog,
    evacuationItems,
    sections,
    checkedInCount: siteTotals?.onSite ?? null,
    todayCount: siteTotals?.checkedInToday ?? null,
    hasHydrated,
    storageError,
    refreshing,
    handleRefresh,
    filter,
    setFilter,
    siteFilter,
    setSiteFilter,
    dateRangeFilter,
    setDateRangeFilter,
    availableSites,
    hasActiveFilters,
    resetFilters,
    pendingEntryIds,
    checkInCount,
    checkOutCount: scopedLog.length - checkInCount,
    isClearSheetVisible,
    openClearSheet,
    closeClearSheet,
    confirmClear,
    selectedEntry:
      isManager || selectedEntry?.workerId === currentWorkerId
        ? selectedEntry
        : null,
    selectEntry,
    closeDetails,
    managerView: isManager ? managerView : ('events' as const),
    setManagerView,
    openDrillDown,
    searchQuery,
    setSearchQuery,
    searchSuggestions,
    workerList,
    workerCounts,
    todayMovement,
    shiftSummary,
    selectedWorker,
    selectWorker,
  };
}
