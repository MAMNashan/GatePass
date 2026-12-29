import React from 'react';
import { MarkedSafeEntry } from '../types/gatepass';
import { WorkerAttendanceSummary } from '../utils/attendance-summary';
import { formatDateTime } from '../utils/date-formatter';
import { getMarkSafeMethodLabel } from '../utils/mark-safe-method';
import { getWorkerProfile } from '../utils/worker-profile';
import { AppButton } from './app-button';
import { BottomSheet } from './bottom-sheet';
import { ListRow } from './list-row';
import { StatusBadge } from './status-badge';
import { WorkerProfileSummary } from './worker-profile-summary';

interface SafeWorkerSheetProps {
  entry: MarkedSafeEntry | null;
  /** Missing for someone who was never checked in. */
  worker?: WorkerAttendanceSummary;
  onClose: () => void;
}

/** Who was marked safe, when, and how. */
export function SafeWorkerSheet({
  entry,
  worker,
  onClose,
}: SafeWorkerSheetProps) {
  const checkedInAt = worker?.sessions.at(-1)?.checkInAt ?? null;

  return (
    <BottomSheet
      visible={entry !== null}
      onClose={onClose}
      testID="safe-worker-sheet"
    >
      {entry ? (
        <>
          <WorkerProfileSummary
            profile={getWorkerProfile(entry.workerId, {
              name: entry.workerName ?? worker?.workerName,
              siteId: worker?.siteId,
            })}
            indicator="SAFE"
            status={<StatusBadge label="Marked safe" tone="success" />}
          >
            <ListRow
              icon="checkIn"
              title="Checked in"
              subtitle={
                checkedInAt !== null
                  ? formatDateTime(checkedInAt)
                  : 'No check-in recorded today'
              }
            />
            <ListRow
              icon="shield"
              title="Marked safe"
              subtitle={formatDateTime(entry.time)}
            />
            <ListRow
              icon="scan"
              title="Method"
              subtitle={getMarkSafeMethodLabel(entry.method)}
            />
          </WorkerProfileSummary>
          <AppButton label="Done" onPress={onClose} />
        </>
      ) : null}
    </BottomSheet>
  );
}
