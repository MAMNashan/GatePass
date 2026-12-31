import React, { useCallback, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import Svg, { Circle } from 'react-native-svg';
import { AppButton } from '../components/app-button';
import { CustomCard } from '../components/custom-card';
import { EvacuationConfirmSheet } from '../components/evacuation-confirm-sheet';
import { GatePassWordmark } from '../components/gate-pass-logo';
import { Icon } from '../components/icon';
import { MockProfileAvatar } from '../components/mock-profile-avatar';
import { MqttStatusIndicator } from '../components/mqtt-status-indicator';
import { NotificationBellButton } from '../components/notification-bell-button';
import { QrPassSheet } from '../components/qr-pass-sheet';
import { ScreenHeader } from '../components/screen-header';
import {
  CARD_SHADOW,
  COLORS,
  RADIUS,
  SPACING,
  TYPOGRAPHY,
} from '../constants/theme';
import { useWorkerPass } from '../hooks/use-worker-pass';
import { useAuthStore } from '../store/use-auth-store';
import { formatTime } from '../utils/date-formatter';

const RING_SIZE = 56;
const RING_STROKE = 5;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

interface WorkerPassScreenProps {
  isManager?: boolean;
  onTriggerEvacuation?: () => Promise<void> | void;
  onOpenNotifications?: () => void;
  unreadNotificationCount?: number;
}

export function WorkerPassScreen({
  isManager,
  onTriggerEvacuation,
  onOpenNotifications,
  unreadNotificationCount = 0,
}: WorkerPassScreenProps = {}) {
  const { width } = useWindowDimensions();
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const storedRole = useAuthStore(
    state => state.role ?? state.user?.role ?? 'worker',
  );
  const showManagerControls = isManager ?? storedRole === 'manager';

  const handleConfirmEvacuation = useCallback(async () => {
    if (!onTriggerEvacuation) {
      setIsConfirmOpen(false);
      return;
    }
    try {
      await onTriggerEvacuation();
    } finally {
      setIsConfirmOpen(false);
    }
  }, [onTriggerEvacuation]);
  const {
    currentWorker,
    payload,
    secondsLeft,
    serializedQr,
    progress,
    isExpiringSoon,
    ringColor,
    isCheckedIn,
    displayName,
    regeneratePass,
    isQrExpanded,
    openQr,
    closeQr,
  } = useWorkerPass();
  const qrSize = Math.min(Math.max(width - 140, 180), 250);

  return (
    <>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <ScreenHeader
          title="My Pass"
          subtitle="Show this at the site gate"
          right={
            <View style={styles.headerRight}>
              <MqttStatusIndicator />
              {onOpenNotifications ? (
                <NotificationBellButton
                  unreadCount={unreadNotificationCount}
                  onPress={onOpenNotifications}
                />
              ) : null}
            </View>
          }
        />

        <View style={styles.passCard}>
          {/* Navy identity section */}
          <View style={styles.identity}>
            <View style={styles.identityTop}>
              <GatePassWordmark size={22} tone="light" />
              <View style={styles.siteChip}>
                <Icon name="mapPin" size={13} color={COLORS.brandAccent} />
                <Text style={styles.siteChipText}>{currentWorker.siteId}</Text>
              </View>
            </View>

            <View style={styles.profileRow}>
              <View style={styles.avatar}>
                <MockProfileAvatar size={52} name={displayName} />
              </View>
              <View style={styles.profileMeta}>
                <Text style={styles.employeeName} numberOfLines={1}>
                  {displayName}
                </Text>
                <Text style={styles.employeeRole} numberOfLines={1}>
                  {currentWorker.role} · {currentWorker.department}
                </Text>
              </View>
            </View>

            <View style={styles.idRow}>
              <View>
                <Text style={styles.idLabel}>WORKER ID</Text>
                <Text style={styles.idValue}>{currentWorker.workerId}</Text>
              </View>
              <View
                style={[
                  styles.statusPill,
                  isCheckedIn ? styles.statusPillIn : styles.statusPillOut,
                ]}
              >
                <View
                  style={[
                    styles.statusDot,
                    {
                      backgroundColor: isCheckedIn
                        ? COLORS.brandGreen
                        : COLORS.textOnDarkMuted,
                    },
                  ]}
                />
                <Text style={styles.statusPillText}>
                  {isCheckedIn ? 'On site' : 'Off site'}
                </Text>
              </View>
            </View>
          </View>

          {/* Perforation between the two halves, like a printed pass */}
          <View style={styles.perforation}>
            <View style={[styles.notch, styles.notchLeft]} />
            <View style={styles.dashes} />
            <View style={[styles.notch, styles.notchRight]} />
          </View>

          {/* QR section */}
          <View style={styles.qrSection}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Worker access QR code"
              accessibilityHint="Opens a larger QR code for scanning"
              onPress={openQr}
              style={({ pressed }) => [
                styles.qrFrame,
                pressed && styles.qrPressed,
              ]}
            >
              <QRCode
                value={serializedQr}
                size={qrSize}
                backgroundColor={COLORS.white}
                color={COLORS.brandNavy}
                ecl="M"
              />
            </Pressable>
            <View style={styles.enlargeHint}>
              <Icon name="expand" size={13} color={COLORS.textMuted} />
              <Text style={styles.enlargeHintText}>Tap code to enlarge</Text>
            </View>

            <View style={styles.countdownRow}>
              <View style={styles.ring}>
                <Svg width={RING_SIZE} height={RING_SIZE}>
                  <Circle
                    cx={RING_SIZE / 2}
                    cy={RING_SIZE / 2}
                    r={RING_RADIUS}
                    stroke={COLORS.border}
                    strokeWidth={RING_STROKE}
                    fill="none"
                  />
                  <Circle
                    cx={RING_SIZE / 2}
                    cy={RING_SIZE / 2}
                    r={RING_RADIUS}
                    stroke={ringColor}
                    strokeWidth={RING_STROKE}
                    strokeLinecap="round"
                    fill="none"
                    strokeDasharray={RING_CIRCUMFERENCE}
                    strokeDashoffset={RING_CIRCUMFERENCE * (1 - progress)}
                    transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
                  />
                </Svg>
                <Text
                  style={[styles.ringText, { color: ringColor }]}
                  accessibilityLabel={`${secondsLeft} seconds left`}
                >
                  {secondsLeft}
                </Text>
              </View>

              <View style={styles.countdownText}>
                <Text style={styles.countdownTitle}>
                  {isExpiringSoon ? 'Refreshing soon' : 'Pass is valid'}
                </Text>
                <Text style={styles.countdownSub}>
                  Issued {formatTime(payload.issuedAt)} · Expires{' '}
                  {formatTime(payload.expiresAt)}
                </Text>
              </View>

              <AppButton
                label="Refresh"
                icon="refresh"
                variant="ghost"
                size="sm"
                onPress={regeneratePass}
                accessibilityLabel="Refresh QR code now"
              />
            </View>
          </View>
        </View>

        {showManagerControls ? (
          <CustomCard style={styles.managerCard}>
            <View style={styles.managerHeader}>
              <View style={styles.managerIcon}>
                <Icon name="siren" size={20} color={COLORS.danger} />
              </View>
              <View style={styles.managerTextBlock}>
                <View style={styles.managerTitleRow}>
                  <Text style={styles.managerTitle}>Site evacuation</Text>
                  <Text style={styles.managerBadge}>MANAGER</Text>
                </View>
                <Text style={styles.managerSubtitle}>
                  Trigger an evacuation alert and open the scanner to account
                  for workers.
                </Text>
              </View>
            </View>
            <AppButton
              label="Trigger Evacuation"
              icon="siren"
              variant="danger"
              size="md"
              onPress={() => setIsConfirmOpen(true)}
            />
          </CustomCard>
        ) : null}

        <CustomCard style={styles.tipCard}>
          <View style={styles.tipIcon}>
            <Icon name="shield" size={20} color={COLORS.primary} />
          </View>
          <View style={styles.tipTextBlock}>
            <Text style={styles.tipTitle}>A new code every 30 seconds</Text>
            <Text style={styles.tipText}>
              Each code works once and only for a short time, so screenshots
              cannot be reused. Practice mode uses sample worker data.
            </Text>
          </View>
        </CustomCard>
      </ScrollView>

      <QrPassSheet
        visible={isQrExpanded}
        onClose={closeQr}
        serializedQr={serializedQr}
        name={displayName}
        workerId={currentWorker.workerId}
        siteId={currentWorker.siteId}
        secondsLeft={secondsLeft}
        progress={progress}
        isExpiringSoon={isExpiringSoon}
      />

      {showManagerControls ? (
        <EvacuationConfirmSheet
          visible={isConfirmOpen}
          onConfirm={handleConfirmEvacuation}
          onCancel={() => setIsConfirmOpen(false)}
        />
      ) : null}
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
    gap: SPACING.lg,
    paddingBottom: SPACING.xxl,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  passCard: {
    borderRadius: RADIUS.xl,
    backgroundColor: COLORS.surface,
    ...CARD_SHADOW,
  },
  identity: {
    backgroundColor: COLORS.brandNavy,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: SPACING.lg,
    paddingBottom: SPACING.xl,
    gap: SPACING.lg,
  },
  identityTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  siteChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.brandAccentTint,
  },
  siteChipText: {
    ...TYPOGRAPHY.label,
    fontSize: 12,
    letterSpacing: 0.8,
    color: COLORS.brandAccent,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: RADIUS.full,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.18)',
    overflow: 'hidden',
  },
  profileMeta: {
    flex: 1,
    gap: 2,
  },
  employeeName: {
    ...TYPOGRAPHY.heading,
    fontSize: 19,
    lineHeight: 24,
    color: COLORS.white,
  },
  employeeRole: {
    fontSize: 13,
    color: COLORS.textOnDarkMuted,
  },
  idRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  idLabel: {
    ...TYPOGRAPHY.overline,
    fontSize: 10,
    letterSpacing: 1.4,
    color: COLORS.textOnDarkMuted,
  },
  idValue: {
    ...TYPOGRAPHY.identifier,
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: 2.4,
    color: COLORS.white,
    marginTop: 2,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
  },
  statusPillIn: {
    backgroundColor: COLORS.brandGreenTint,
  },
  statusPillOut: {
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusPillText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.white,
  },
  perforation: {
    height: 20,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
  },
  notch: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: COLORS.background,
  },
  notchLeft: {
    marginLeft: -10,
  },
  notchRight: {
    marginRight: -10,
  },
  dashes: {
    flex: 1,
    marginHorizontal: SPACING.sm,
    borderTopWidth: 2,
    borderStyle: 'dashed',
    borderColor: COLORS.border,
  },
  qrSection: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.lg,
    gap: SPACING.md,
    alignItems: 'center',
  },
  qrPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.98 }],
  },
  enlargeHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    marginTop: -SPACING.xs,
  },
  enlargeHintText: {
    ...TYPOGRAPHY.caption,
  },
  qrFrame: {
    padding: SPACING.md,
    backgroundColor: COLORS.white,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  countdownRow: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.surfaceAlt,
  },
  ring: {
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringText: {
    position: 'absolute',
    fontSize: 18,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  countdownText: {
    flex: 1,
    gap: 2,
  },
  countdownTitle: {
    ...TYPOGRAPHY.subheading,
  },
  countdownSub: {
    ...TYPOGRAPHY.caption,
    fontVariant: ['tabular-nums'],
  },
  tipCard: {
    flexDirection: 'row',
    gap: SPACING.md,
    alignItems: 'flex-start',
  },
  tipIcon: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tipTextBlock: {
    flex: 1,
    gap: 2,
  },
  tipTitle: {
    ...TYPOGRAPHY.subheading,
  },
  tipText: {
    ...TYPOGRAPHY.body,
    fontSize: 13,
    lineHeight: 18,
  },
  managerCard: {
    gap: SPACING.md,
    borderColor: COLORS.dangerBorder,
  },
  managerHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  managerIcon: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.dangerLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  managerTextBlock: {
    flex: 1,
    gap: 3,
  },
  managerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  managerTitle: {
    ...TYPOGRAPHY.subheading,
    color: COLORS.textPrimary,
  },
  managerBadge: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
    color: COLORS.dangerDark,
    backgroundColor: COLORS.dangerLight,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADIUS.sm,
    overflow: 'hidden',
  },
  managerSubtitle: {
    ...TYPOGRAPHY.body,
    fontSize: 13,
    lineHeight: 18,
  },
});
