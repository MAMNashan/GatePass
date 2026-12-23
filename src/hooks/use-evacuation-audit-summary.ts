import { useCallback, useEffect, useState } from 'react';
import {
  EvacuationAuditSummary,
  listEvacuationAuditSummaries,
} from '../api/services/evacuation-qr-service';
import { useAlarmStore } from '../store/use-alarm-store';

export function useEvacuationAuditSummary(limit: number = 5) {
  const [summaries, setSummaries] = useState<EvacuationAuditSummary[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const activeAlarmId = useAlarmStore(state => state.activeAlarm?.alarmId);
  const safeCount = useAlarmStore(state => state.markedSafeWorkers.length);
  const lastClearedAt = useAlarmStore(state => state.lastClearedAt);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    try {
      const next = await listEvacuationAuditSummaries(limit);
      setSummaries(next);
    } catch {
      // Keep previous read-only snapshot if local DB read fails.
    } finally {
      setIsLoading(false);
    }
  }, [limit]);

  useEffect(() => {
    let cancelled = false;
    listEvacuationAuditSummaries(limit)
      .then(next => {
        if (!cancelled) {
          setSummaries(next);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [activeAlarmId, lastClearedAt, limit, safeCount]);

  return {
    summaries,
    isLoading,
    refresh,
  };
}
