import React from 'react';
import { WorkerAttendanceSummary } from '../utils/attendance-summary';
import { getWorkerProfile } from '../utils/worker-profile';
import { AppButton } from './app-button';
import { StatusBadge } from './status-badge';
import { WorkerProfileSummary } from './worker-profile-summary';
import { WorkerStatusBadge } from './worker-status-badge';

interface MarkSafeConfirmProps {
  worker: WorkerAttendanceSummary;
  /** Can turn true while this is open, if another phone marks them. */
  isSafe: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Last check before a worker's alarm is stopped. There is no undo. */
export function MarkSafeConfirm({
  worker,
  isSafe,
  onConfirm,
  onCancel,
}: MarkSafeConfirmProps) {
  return (
    <>
      <WorkerProfileSummary
        profile={getWorkerProfile(worker.workerId, {
          name: worker.workerName,
          siteId: worker.siteId,
        })}
        indicator={isSafe ? 'SAFE' : worker.currentStatus}
        status={
          <>
            <WorkerStatusBadge status={worker.currentStatus} />
            <StatusBadge
              label={isSafe ? 'Already safe' : 'Not marked safe'}
              tone={isSafe ? 'success' : 'danger'}
            />
          </>
        }
      />
      <AppButton
        label="Confirm Mark Safe"
        icon="shield"
        disabled={isSafe}
        onPress={onConfirm}
      />
      <AppButton label="Cancel" variant="outline" onPress={onCancel} />
    </>
  );
}
