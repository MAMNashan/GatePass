import React from 'react';
import { StyleSheet, View } from 'react-native';
import { COLORS, SPACING, SURFACES } from '../constants/theme';
import { ActivityLogEntry } from '../types/gatepass';
import { formatDate, formatTime } from '../utils/date-formatter';
import { BottomSheet } from './bottom-sheet';
import { CustomButton } from './custom-button';
import { ListRow } from './list-row';
import { StatusBadge } from './status-badge';

interface ActivityDetailSheetProps {
  entry: ActivityLogEntry | null;
  onClose: () => void;
}

/** Read-only details for one attendance event, shown from the Activity Log. */
export function ActivityDetailSheet({
  entry,
  onClose,
}: ActivityDetailSheetProps) {
  const isCheckIn = entry?.action === 'CHECK_IN';
  const displayName =
    entry?.workerName?.replace(' (Sample)', '') ?? entry?.workerId ?? '';

  return (
    <BottomSheet
      visible={entry !== null}
      onClose={onClose}
      title={displayName}
      testID="activity-detail-sheet"
    >
      {entry ? (
        <>
          <StatusBadge
            label={isCheckIn ? 'Checked in' : 'Checked out'}
            tone={isCheckIn ? 'success' : 'info'}
          />
          <View style={styles.section}>
            <ListRow title="Worker ID" subtitle={entry.workerId} />
            <View style={styles.divider} />
            <ListRow title="Site" subtitle={entry.siteId} />
            <View style={styles.divider} />
            <ListRow title="Date" subtitle={formatDate(entry.timestamp)} />
            <View style={styles.divider} />
            <ListRow title="Time" subtitle={formatTime(entry.timestamp)} />
            <View style={styles.divider} />
            <ListRow
              title="Result"
              subtitle="Pass verified at the gate"
              badge="Allowed"
              badgeTone="success"
            />
          </View>
          <CustomButton title="Done" variant="outline" onPress={onClose} />
        </>
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  section: {
    ...SURFACES.section,
    marginBottom: SPACING.xs,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: COLORS.border,
  },
});
