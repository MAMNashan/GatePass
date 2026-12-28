import React from 'react';
import { Keyboard } from 'react-native';
import { AttendanceAction } from '../types/gatepass';
import { WorkerAttendanceSummary } from '../utils/attendance-summary';
import { AppButton } from './app-button';
import { WorkerSearchSheet } from './worker-search-sheet';

interface ManualCheckInSheetProps {
  visible: boolean;
  workers: readonly WorkerAttendanceSummary[];
  onClose: () => void;
  onSubmit: (worker: WorkerAttendanceSummary, action: AttendanceAction) => void;
}

/** Checks a worker or known visitor in or out without a QR pass. */
export function ManualCheckInSheet({
  onSubmit,
  ...sheetProps
}: ManualCheckInSheetProps) {
  return (
    <WorkerSearchSheet
      {...sheetProps}
      title="Manual check-in"
      testID="manual-check-in-sheet"
      renderAction={worker => {
        const isOnSite = worker.currentStatus === 'on_site';
        const label = isOnSite ? 'Check out' : 'Check in';
        return (
          <AppButton
            label={label}
            accessibilityLabel={`${label} ${worker.workerName}`}
            variant={isOnSite ? 'outline' : 'primary'}
            size="sm"
            onPress={() => {
              Keyboard.dismiss();
              onSubmit(worker, isOnSite ? 'CHECK_OUT' : 'CHECK_IN');
            }}
          />
        );
      }}
    />
  );
}
