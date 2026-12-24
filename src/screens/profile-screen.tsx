import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { AppButton } from '../components/app-button';
import { BottomSheet } from '../components/bottom-sheet';
import { GatePassWordmark } from '../components/gate-pass-logo';
import { Icon } from '../components/icon';
import { ListRow } from '../components/list-row';
import { MockProfileAvatar } from '../components/mock-profile-avatar';
import { ScreenHeader } from '../components/screen-header';
import {
  CARD_SHADOW,
  COLORS,
  RADIUS,
  SPACING,
  SURFACES,
  TYPOGRAPHY,
} from '../constants/theme';
import { fetchAndLogDevFcmToken } from '../api/services/push-notification-service';
import { useProfile } from '../hooks/use-profile';
import { useAlarmStore } from '../store/use-alarm-store';
import {
  clearDevEvacuationState,
  fireDevDuplicateAlarm,
  fireDevEvacuationAlarm,
  fireDevStaleAlarm,
} from '../utils/evacuation-dev-tools';

export function ProfileScreen() {
  const {
    name,
    email,
    accountId,
    workerId,
    role,
    accessRole,
    department,
    siteId,
    sessionLabel,
    sessionTone,
    isLogoutSheetOpen,
    isLoggingOut,
    openLogoutSheet,
    closeLogoutSheet,
    confirmLogout,
  } = useProfile();
  const [isDevSheetOpen, setIsDevSheetOpen] = useState(false);
  const [devFeedback, setDevFeedback] = useState<string | null>(null);
  const activeAlarmId = useAlarmStore(state => state.activeAlarm?.alarmId);
  const lastProcessedSequence = useAlarmStore(
    state => state.lastProcessedSequence,
  );
  const seenAlarmCount = useAlarmStore(state => state.seenAlarmIds.length);
  const lastGuardDecision = useAlarmStore(state => state.lastGuardDecision);

  return (
    <>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <ScreenHeader title="Profile" subtitle="Your account and session" />

        {/* Navy identity card, matching the My Pass card */}
        <View style={styles.identityCard}>
          <View style={styles.identityTop}>
            <GatePassWordmark size={20} tone="light" />
            <View style={styles.statusPill}>
              <View style={styles.statusDot} />
              <Text style={styles.statusText}>{sessionLabel}</Text>
            </View>
          </View>
          <View style={styles.identityMain}>
            <View style={styles.avatarRing}>
              <View style={styles.avatar}>
                <MockProfileAvatar size={58} name={name} />
              </View>
            </View>
            <View style={styles.identityText}>
              <Text style={styles.name} numberOfLines={1}>
                {name}
              </Text>
              <Text style={styles.role} numberOfLines={1}>
                {role} · {department}
              </Text>
            </View>
          </View>
          <View style={styles.emailChip}>
            <Icon name="mail" size={14} color={COLORS.brandAccent} />
            <Text style={styles.emailText} numberOfLines={1}>
              {email}
            </Text>
          </View>
        </View>

        <View style={styles.group}>
          <Text style={styles.groupTitle}>Work details</Text>
          <View style={styles.section}>
            <ListRow icon="idCard" title="Worker ID" subtitle={workerId} />
            <View style={styles.divider} />
            <ListRow icon="briefcase" title="Role" subtitle={role} />
            <View style={styles.divider} />
            <ListRow icon="building" title="Department" subtitle={department} />
            <View style={styles.divider} />
            <ListRow icon="mapPin" title="Site" subtitle={siteId} />
          </View>
        </View>

        <View style={styles.group}>
          <Text style={styles.groupTitle}>Session</Text>
          <View style={styles.section}>
            <ListRow
              icon="shield"
              title="Status"
              subtitle="Saved securely on this device"
              badge={sessionLabel}
              badgeTone={sessionTone}
            />
            <View style={styles.divider} />
            <ListRow
              icon="usersRound"
              title="Access role"
              subtitle={
                accessRole === 'manager'
                  ? 'Pass, scanner, and evacuation controls'
                  : 'Worker pass and activity history'
              }
              badge={accessRole === 'manager' ? 'Manager' : 'Worker'}
              badgeTone={accessRole === 'manager' ? 'warning' : 'neutral'}
            />
            <View style={styles.divider} />
            <ListRow icon="user" title="Account ID" subtitle={accountId} />
          </View>
        </View>

        {__DEV__ ? (
          <View style={styles.group}>
            <Text style={styles.groupTitle}>Developer tools</Text>
            <AppButton
              label="Evacuation dev tools"
              icon="flask"
              variant="outline"
              size="md"
              onPress={() => setIsDevSheetOpen(true)}
            />
          </View>
        ) : null}

        <AppButton
          label="Log out"
          icon="checkOut"
          variant="outline"
          size="md"
          tintColor={COLORS.danger}
          onPress={openLogoutSheet}
        />
      </ScrollView>

      {__DEV__ ? (
        <BottomSheet
          visible={isDevSheetOpen}
          onClose={() => setIsDevSheetOpen(false)}
          title="Evacuation dev tools"
          testID="evacuation-dev-sheet"
        >
          <Text style={styles.sheetText}>
            Fire local test alarms through receiveAlarm() to verify duplicate
            and out-of-order guards.
          </Text>
          <Text style={styles.devWatermark} testID="dev-alarm-watermark">
            {`Active: ${activeAlarmId ?? 'none'} · Seq: ${
              lastProcessedSequence ?? '—'
            } · Seen: ${seenAlarmCount}`}
            {lastGuardDecision ? ` · Last: ${lastGuardDecision.reason}` : ''}
          </Text>
          {devFeedback ? (
            <Text style={styles.devFeedback} testID="dev-alarm-feedback">
              {devFeedback}
            </Text>
          ) : null}
          <View style={styles.sheetActions}>
            <AppButton
              label="New Test Alarm"
              icon="siren"
              variant="danger"
              size="md"
              onPress={() => {
                const res = fireDevEvacuationAlarm();
                setDevFeedback(
                  `New alarm ${res.alarmId} (seq ${res.sequence ?? '—'}) → ${
                    res.reason
                  }`,
                );
                setIsDevSheetOpen(false);
              }}
            />
            <AppButton
              label="Duplicate Alarm"
              variant="outline"
              size="md"
              onPress={() => {
                const res = fireDevDuplicateAlarm();
                setDevFeedback(`Duplicate ${res.alarmId} → ${res.reason}`);
              }}
            />
            <AppButton
              label="Out-of-Order Alarm"
              variant="outline"
              size="md"
              onPress={() => {
                const res = fireDevStaleAlarm();
                setDevFeedback(
                  `Out-of-order ${res.alarmId} (seq ${
                    res.sequence ?? 'none'
                  }) → ${res.reason}`,
                );
              }}
            />
            <AppButton
              label="Log FCM Device Token"
              variant="outline"
              size="md"
              onPress={() => {
                fetchAndLogDevFcmToken()
                  .then(token => {
                    setDevFeedback(
                      token
                        ? `FCM token logged: ${token.slice(0, 18)}…`
                        : 'Firebase native messaging not linked yet (check console)',
                    );
                  })
                  .catch(() => undefined);
              }}
            />
            <AppButton
              label="Clear / Reset Alarm State"
              icon="trash"
              variant="ghost"
              size="md"
              onPress={() => {
                clearDevEvacuationState()
                  .then(res => {
                    setDevFeedback(
                      res.clearedRetained
                        ? 'Cleared local & broker retained state'
                        : 'Cleared local alarm state',
                    );
                  })
                  .catch(() => undefined);
              }}
            />
          </View>
        </BottomSheet>
      ) : null}

      <BottomSheet
        visible={isLogoutSheetOpen}
        onClose={closeLogoutSheet}
        testID="logout-sheet"
      >
        <View style={styles.sheetHeader}>
          <View style={styles.sheetIcon}>
            <Icon name="checkOut" size={22} color={COLORS.danger} />
          </View>
          <Text accessibilityRole="header" style={styles.sheetTitle}>
            Log out of GatePass?
          </Text>
          <Text style={styles.sheetText}>
            You’ll be signed out as{' '}
            <Text style={styles.sheetEmail}>{email}</Text>. Attendance history
            stays on this device.
          </Text>
        </View>
        <View style={styles.sheetActions}>
          <AppButton
            label="Log out"
            variant="danger"
            size="md"
            loading={isLoggingOut}
            onPress={confirmLogout}
            accessibilityLabel="Confirm log out"
          />
          <AppButton
            label="Cancel"
            variant="outline"
            size="md"
            disabled={isLoggingOut}
            onPress={closeLogoutSheet}
          />
        </View>
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: SPACING.lg,
    gap: SPACING.xl,
    paddingBottom: SPACING.xxl,
  },
  identityCard: {
    backgroundColor: COLORS.brandNavy,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    gap: SPACING.lg,
    ...CARD_SHADOW,
  },
  identityTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 1,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.brandGreenTint,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.brandGreen,
  },
  statusText: {
    ...TYPOGRAPHY.label,
    fontSize: 12,
    color: COLORS.white,
  },
  identityMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  avatarRing: {
    padding: 3,
    borderRadius: RADIUS.full,
    borderWidth: 1.5,
    borderColor: COLORS.brandAccent,
  },
  avatar: {
    width: 58,
    height: 58,
    borderRadius: RADIUS.full,
    overflow: 'hidden',
  },
  identityText: {
    flex: 1,
    gap: 2,
  },
  name: {
    ...TYPOGRAPHY.heading,
    fontSize: 20,
    lineHeight: 26,
    color: COLORS.white,
  },
  role: {
    ...TYPOGRAPHY.caption,
    fontSize: 13,
    color: COLORS.textOnDarkMuted,
  },
  emailChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    gap: SPACING.xs + 2,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.brandAccentTint,
  },
  emailText: {
    ...TYPOGRAPHY.label,
    flexShrink: 1,
    color: COLORS.white,
  },
  group: {
    gap: SPACING.sm,
  },
  groupTitle: {
    ...TYPOGRAPHY.overline,
    marginLeft: SPACING.xs,
  },
  section: {
    ...SURFACES.section,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: COLORS.border,
  },
  sheetHeader: {
    alignItems: 'center',
    gap: SPACING.sm,
  },
  sheetIcon: {
    width: 56,
    height: 56,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.dangerLight,
    borderWidth: 1,
    borderColor: COLORS.dangerBorder,
    marginBottom: SPACING.xs,
  },
  sheetTitle: {
    ...TYPOGRAPHY.heading,
    textAlign: 'center',
  },
  sheetText: {
    ...TYPOGRAPHY.body,
    textAlign: 'center',
  },
  sheetEmail: {
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  sheetActions: {
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  devWatermark: {
    ...TYPOGRAPHY.mono,
    fontSize: 11,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  devFeedback: {
    ...TYPOGRAPHY.caption,
    color: COLORS.primary,
    fontWeight: '600',
    textAlign: 'center',
  },
});
