import React, { ReactNode, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { COLORS, SPACING, TYPOGRAPHY } from '../constants/theme';
import {
  matchesAttendanceSearch,
  WorkerAttendanceSummary,
} from '../utils/attendance-summary';
import { AppTextInput } from './app-text-input';
import { BottomSheet } from './bottom-sheet';
import { WorkerAvatar } from './worker-avatar';

const MAX_RESULTS = 20;

interface WorkerSearchSheetProps {
  visible: boolean;
  title: string;
  testID: string;
  workers: readonly WorkerAttendanceSummary[];
  onClose: () => void;
  renderAction: (worker: WorkerAttendanceSummary) => ReactNode;
  /** Shown in place of the search, which keeps its text for later. */
  children?: ReactNode;
}

/** Finds a worker or known visitor by name or ID, with one action per row. */
export function WorkerSearchSheet({
  visible,
  title,
  testID,
  workers,
  onClose,
  renderAction,
  children,
}: WorkerSearchSheetProps) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!visible) {
      setQuery('');
    }
  }, [visible]);

  const matches = workers.filter(worker =>
    matchesAttendanceSearch(worker, query),
  );

  if (children) {
    return (
      <BottomSheet visible={visible} onClose={onClose} testID={testID}>
        {children}
      </BottomSheet>
    );
  }

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={visible ? title : undefined}
      testID={testID}
    >
      {/* Hidden at once on close, so it never flashes after `children`. */}
      {visible ? (
        <>
          <AppTextInput
            label="Find a worker or visitor"
            value={query}
            onChangeText={setQuery}
            placeholder="Name or worker ID"
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="while-editing"
            returnKeyType="search"
          />
          <ScrollView
            style={styles.results}
            keyboardShouldPersistTaps="handled"
          >
            {matches.slice(0, MAX_RESULTS).map((worker, index) => (
              <View
                key={worker.workerId}
                style={[styles.row, index > 0 && styles.divider]}
              >
                <WorkerAvatar
                  name={worker.workerName}
                  indicator={worker.currentStatus}
                  size={38}
                />
                <View style={styles.copy}>
                  <Text style={styles.name} numberOfLines={1}>
                    {worker.workerName}
                  </Text>
                  <Text style={styles.meta} numberOfLines={1}>
                    {[worker.workerId, worker.siteId]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                {renderAction(worker)}
              </View>
            ))}
            {matches.length === 0 ? (
              <Text style={styles.note}>No matching worker or visitor.</Text>
            ) : null}
            {matches.length > MAX_RESULTS ? (
              <Text style={styles.note}>
                {`Showing ${MAX_RESULTS} of ${matches.length}. Keep typing to narrow.`}
              </Text>
            ) : null}
          </ScrollView>
        </>
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  results: {
    maxHeight: 320,
    flexGrow: 0,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  copy: {
    flex: 1,
    gap: 2,
  },
  name: {
    ...TYPOGRAPHY.subheading,
  },
  meta: {
    ...TYPOGRAPHY.caption,
  },
  note: {
    ...TYPOGRAPHY.body,
    paddingVertical: SPACING.sm,
  },
});
