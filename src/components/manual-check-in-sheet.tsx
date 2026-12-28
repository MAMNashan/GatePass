import React, { useEffect, useState } from 'react';
import { Keyboard, ScrollView, StyleSheet, Text, View } from 'react-native';
import { COLORS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { AttendanceAction } from '../types/gatepass';
import {
  matchesAttendanceSearch,
  WorkerAttendanceSummary,
} from '../utils/attendance-summary';
import { AppButton } from './app-button';
import { AppTextInput } from './app-text-input';
import { BottomSheet } from './bottom-sheet';
import { WorkerAvatar } from './worker-avatar';

const MAX_RESULTS = 20;

interface ManualCheckInSheetProps {
  visible: boolean;
  workers: readonly WorkerAttendanceSummary[];
  onClose: () => void;
  onSubmit: (worker: WorkerAttendanceSummary, action: AttendanceAction) => void;
}

/** Checks a worker or known visitor in or out without a QR pass. */
export function ManualCheckInSheet({
  visible,
  workers,
  onClose,
  onSubmit,
}: ManualCheckInSheetProps) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!visible) {
      setQuery('');
    }
  }, [visible]);

  const matches = workers.filter(worker =>
    matchesAttendanceSearch(worker, query),
  );

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Manual check-in"
      testID="manual-check-in-sheet"
    >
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
      <ScrollView style={styles.results} keyboardShouldPersistTaps="handled">
        {matches.slice(0, MAX_RESULTS).map((worker, index) => {
          const isOnSite = worker.currentStatus === 'on_site';
          const label = isOnSite ? 'Check out' : 'Check in';
          return (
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
                  {[worker.workerId, worker.siteId].filter(Boolean).join(' · ')}
                </Text>
              </View>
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
            </View>
          );
        })}
        {matches.length === 0 ? (
          <Text style={styles.note}>No matching worker or visitor.</Text>
        ) : null}
        {matches.length > MAX_RESULTS ? (
          <Text style={styles.note}>
            {`Showing ${MAX_RESULTS} of ${matches.length}. Keep typing to narrow.`}
          </Text>
        ) : null}
      </ScrollView>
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
