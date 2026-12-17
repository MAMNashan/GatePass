import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  COLORS,
  RADIUS,
  SPACING,
  SURFACES,
  TYPOGRAPHY,
} from '../constants/theme';
import { ActivityLogEntry } from '../types/gatepass';
import { formatDate, formatTime } from '../utils/date-formatter';
import { AppButton } from './app-button';
import { BottomSheet } from './bottom-sheet';
import { Icon } from './icon';
import { ListRow } from './list-row';
import { StatusBadge } from './status-badge';

interface ActivityDetailSheetProps {
  entry: ActivityLogEntry | null;
  onClose: () => void;
}

/** Read-only details for one attendance event (Activity and Scanner). */
export function ActivityDetailSheet({
  entry,
  onClose,
}: ActivityDetailSheetProps) {
  const isCheckIn = entry?.action === 'CHECK_IN';
  const tint = isCheckIn ? COLORS.success : COLORS.primary;
  const displayName =
    entry?.workerName?.replace(' (Sample)', '') ?? entry?.workerId ?? '';

  return (
    <BottomSheet
      visible={entry !== null}
      onClose={onClose}
      testID="activity-detail-sheet"
    >
      {entry ? (
        <>
          <View style={styles.hero}>
            <View
              style={[
                styles.heroIcon,
                {
                  backgroundColor: isCheckIn
                    ? COLORS.successLight
                    : COLORS.primaryLight,
                  borderColor: isCheckIn
                    ? COLORS.successBorder
                    : COLORS.primaryBorder,
                },
              ]}
            >
              <Icon
                name={isCheckIn ? 'checkIn' : 'checkOut'}
                size={26}
                color={tint}
              />
            </View>
            <Text accessibilityRole="header" style={styles.name}>
              {displayName}
            </Text>
            <StatusBadge
              label={isCheckIn ? 'Checked in' : 'Checked out'}
              tone={isCheckIn ? 'success' : 'info'}
            />
            <Text style={styles.time}>{formatTime(entry.timestamp)}</Text>
            <Text style={styles.date}>{formatDate(entry.timestamp)}</Text>
          </View>

          <View style={styles.section}>
            <ListRow
              icon="idCard"
              title="Worker ID"
              subtitle={entry.workerId}
            />
            <View style={styles.divider} />
            <ListRow icon="mapPin" title="Site" subtitle={entry.siteId} />
            <View style={styles.divider} />
            <ListRow
              icon="shield"
              title="Result"
              subtitle="Pass verified at the gate"
              badge="Allowed"
              badgeTone="success"
            />
          </View>

          <AppButton label="Done" onPress={onClose} />
        </>
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  hero: {
    alignItems: 'center',
    gap: SPACING.xs + 2,
  },
  heroIcon: {
    width: 60,
    height: 60,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.xs,
  },
  name: {
    ...TYPOGRAPHY.heading,
    fontSize: 19,
    lineHeight: 24,
    textAlign: 'center',
  },
  time: {
    ...TYPOGRAPHY.identifier,
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: 0.6,
    marginTop: SPACING.xs,
  },
  date: {
    ...TYPOGRAPHY.caption,
  },
  section: {
    ...SURFACES.section,
    shadowOpacity: 0,
    elevation: 0,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: COLORS.border,
  },
});
