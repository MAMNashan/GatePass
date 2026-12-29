import React from 'react';
import { Keyboard } from 'react-native';
import { MarkedSafeEntry } from '../types/gatepass';
import { WorkerAttendanceSummary } from '../utils/attendance-summary';
import { MarkSafeAction } from './mark-safe-action';
import { MarkSafeConfirm } from './mark-safe-confirm';
import { WorkerSearchSheet } from './worker-search-sheet';

interface ManualMarkSafeSheetProps {
  isSearchOpen: boolean;
  /** Waiting for confirmation, picked here or in the headcount. */
  candidate: WorkerAttendanceSummary | null;
  workers: readonly WorkerAttendanceSummary[];
  markedSafe: readonly MarkedSafeEntry[];
  onSelect: (worker: WorkerAttendanceSummary) => void;
  onConfirm: (worker: WorkerAttendanceSummary) => void;
  /** Returns to the search, or closes if there was none. */
  onCancelConfirm: () => void;
  onClose: () => void;
}

/**
 * Marks someone safe during an evacuation without their QR pass. The search
 * and the confirmation share one modal because iOS can drop a modal that is
 * presented while another one is closing.
 */
export function ManualMarkSafeSheet({
  isSearchOpen,
  candidate,
  workers,
  markedSafe,
  onSelect,
  onConfirm,
  onCancelConfirm,
  onClose,
}: ManualMarkSafeSheetProps) {
  const isSafe = (worker: WorkerAttendanceSummary) =>
    markedSafe.some(entry => entry.workerId === worker.workerId);

  return (
    <WorkerSearchSheet
      visible={isSearchOpen || candidate !== null}
      title="Manual mark safe"
      testID={candidate ? 'mark-safe-confirm-sheet' : 'manual-mark-safe-sheet'}
      workers={workers}
      onClose={onClose}
      renderAction={worker => (
        <MarkSafeAction
          workerName={worker.workerName}
          isSafe={isSafe(worker)}
          onPress={() => {
            Keyboard.dismiss();
            onSelect(worker);
          }}
        />
      )}
    >
      {candidate ? (
        <MarkSafeConfirm
          worker={candidate}
          isSafe={isSafe(candidate)}
          onConfirm={() => onConfirm(candidate)}
          onCancel={onCancelConfirm}
        />
      ) : null}
    </WorkerSearchSheet>
  );
}
