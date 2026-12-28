import React from 'react';
import { Keyboard } from 'react-native';
import { MarkedSafeEntry } from '../types/gatepass';
import { WorkerAttendanceSummary } from '../utils/attendance-summary';
import { MarkSafeAction } from './mark-safe-action';
import { WorkerSearchSheet } from './worker-search-sheet';

interface ManualMarkSafeSheetProps {
  visible: boolean;
  workers: readonly WorkerAttendanceSummary[];
  markedSafe: readonly MarkedSafeEntry[];
  onClose: () => void;
  onSubmit: (worker: WorkerAttendanceSummary) => void;
}

/** Marks someone safe during an evacuation without their QR pass. */
export function ManualMarkSafeSheet({
  markedSafe,
  onSubmit,
  ...sheetProps
}: ManualMarkSafeSheetProps) {
  return (
    <WorkerSearchSheet
      {...sheetProps}
      title="Manual mark safe"
      testID="manual-mark-safe-sheet"
      renderAction={worker => (
        <MarkSafeAction
          workerName={worker.workerName}
          isSafe={markedSafe.some(entry => entry.workerId === worker.workerId)}
          onPress={() => {
            Keyboard.dismiss();
            onSubmit(worker);
          }}
        />
      )}
    />
  );
}
