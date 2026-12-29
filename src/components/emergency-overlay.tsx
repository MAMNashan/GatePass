import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { APP_CONFIG } from '../constants/config';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { issueWorkerEvacuationQrToken } from '../api/services/evacuation-qr-service';
import {
  OFFLINE_PENDING_MESSAGE,
  retryMarkSafeQueueItem,
  submitMarkSafeConfirmation,
} from '../api/services/mark-safe-queue-service';
import {
  buildEvacuationQrToken,
  createEvacuationQrPayload,
  findCachedProfileByEmail,
  findCachedProfileByWorkerId,
} from '../db';
import { useAlarmSound } from '../hooks/use-alarm-sound';
import { useAlarmStore } from '../store/use-alarm-store';
import { useAuthStore } from '../store/use-auth-store';
import { useGateStore } from '../store/use-gate-store';
import {
  buildMarkSafeQueueKey,
  useMarkSafeQueueStore,
} from '../store/use-mark-safe-queue-store';
import { formatDateTime, formatTime } from '../utils/date-formatter';
import { AppButton } from './app-button';
import { ConfirmSheet } from './confirm-sheet';
import { EvacuationAllClear } from './evacuation-all-clear';
import { Icon } from './icon';
import { StatusBadge } from './status-badge';

const SAFE_NOTICE_VISIBLE_MS = 5_000;

/** The red alert and the all-clear share one modal, so it never reopens. */
const MODAL_PROPS = {
  visible: true,
  animationType: 'fade',
  statusBarTranslucent: true,
  presentationStyle: 'fullScreen',
} as const;

interface EmergencyOverlayProps {
  /** Called when a worker marked safe leaves the last alert. */
  onExit?: () => void;
}

export function EmergencyOverlay({ onExit }: EmergencyOverlayProps) {
  const activeAlarm = useAlarmStore(state => state.activeAlarm);
  const alarmQueue = useAlarmStore(state => state.alarmQueue);
  const mqttStatus = useAlarmStore(state => state.mqttStatus);
  const markSafeStatus = useAlarmStore(state => state.markSafeStatus);
  const markSafeError = useAlarmStore(state => state.markSafeError);
  const confirmedAlarms = useAlarmStore(state => state.confirmedAlarms);
  const evacuationTransition = useAlarmStore(
    state => state.evacuationTransition,
  );
  const finishEvacuationClearing = useAlarmStore(
    state => state.finishEvacuationClearing,
  );
  const advanceAlarmQueue = useAlarmStore(state => state.advanceAlarmQueue);

  const currentWorker = useGateStore(state => state.currentWorker);
  const authEmail = useAuthStore(state => state.user?.email);
  const markSafeQueueItems = useMarkSafeQueueStore(state => state.items);
  const isFlushingMarkSafe = useMarkSafeQueueStore(state => state.isFlushing);
  const [evacuationQrJson, setEvacuationQrJson] = useState<string | null>(null);
  const [evacuationQrToken, setEvacuationQrToken] = useState<string | null>(
    null,
  );

  const resolvedWorkerId = useMemo(() => {
    if (authEmail) {
      const cached = findCachedProfileByEmail(authEmail);
      if (cached) {
        return cached.workerId;
      }
    }
    return currentWorker.workerId;
  }, [authEmail, currentWorker.workerId]);

  const currentQueueItem = useMemo(() => {
    if (!activeAlarm) {
      return undefined;
    }
    const key = buildMarkSafeQueueKey(activeAlarm.alarmId, resolvedWorkerId);
    return markSafeQueueItems.find(item => item.id === key);
  }, [activeAlarm, markSafeQueueItems, resolvedWorkerId]);

  // Tied to one alarm, so a newer alarm is never confirmed by mistake.
  const [selfMarkAlarmId, setSelfMarkAlarmId] = useState<string | null>(null);

  const pulse = useRef(new Animated.Value(0)).current;
  // Per worker, so one worker's confirmation never silences another's alarm.
  const confirmation = confirmedAlarms.find(
    item =>
      item.alarmId === activeAlarm?.alarmId &&
      item.workerId === resolvedWorkerId,
  );
  const isSelfReported = currentQueueItem?.status === 'sent';
  const isConfirmed = isSelfReported || confirmation !== undefined;
  const isConfirmedByManager = isConfirmed && !isSelfReported;
  const confirmedAt =
    confirmation?.time ??
    currentQueueItem?.sentAt ??
    currentQueueItem?.timestamp ??
    0;
  const isQueuedPending =
    !isConfirmed && currentQueueItem?.status === 'pending';
  const isQueuedFailed =
    !isConfirmed &&
    (currentQueueItem?.status === 'failed' ||
      (currentQueueItem === undefined && markSafeStatus === 'failed'));
  const { isMuted, toggleMute } = useAlarmSound(
    Boolean(activeAlarm) && !isConfirmed,
    activeAlarm?.alarmId ?? null,
  );

  // `markSafeStatus` is not persisted, and an alarm can be confirmed before it
  // is shown. The exit button needs the store to agree with this screen.
  useEffect(() => {
    if (activeAlarm && isConfirmed && markSafeStatus !== 'confirmed') {
      useAlarmStore
        .getState()
        .setMarkSafeConfirmed(resolvedWorkerId, confirmedAt);
    }
  }, [activeAlarm, confirmedAt, isConfirmed, markSafeStatus, resolvedWorkerId]);

  // Announce the change from red to green, but not an alert reopened green.
  const alarmId = activeAlarm?.alarmId ?? null;
  const unsafeAlarmIdRef = useRef<string | null>(null);
  const [safeNoticeAlarmId, setSafeNoticeAlarmId] = useState<string | null>(
    null,
  );
  useEffect(() => {
    if (!isConfirmed) {
      unsafeAlarmIdRef.current = alarmId;
      return;
    }
    if (alarmId === null || unsafeAlarmIdRef.current !== alarmId) {
      return;
    }
    unsafeAlarmIdRef.current = null;
    setSafeNoticeAlarmId(alarmId);
    AccessibilityInfo.announceForAccessibility('You are marked safe');
  }, [alarmId, isConfirmed]);
  useEffect(() => {
    if (safeNoticeAlarmId === null) {
      return;
    }
    const timer = setTimeout(
      () => setSafeNoticeAlarmId(null),
      SAFE_NOTICE_VISIBLE_MS,
    );
    return () => clearTimeout(timer);
  }, [safeNoticeAlarmId]);

  const cleanWorkerName = currentWorker.name.replace(/\s*\(Sample\)/u, '');
  const resolvedWorkerEmail =
    authEmail ??
    findCachedProfileByWorkerId(currentWorker.workerId)?.email ??
    `${currentWorker.workerId.toLowerCase()}@local`;

  const fallbackEvacuationQrJson = useMemo(() => {
    if (!activeAlarm) {
      return null;
    }
    return JSON.stringify(
      createEvacuationQrPayload({
        alarmId: activeAlarm.alarmId,
        workerId: currentWorker.workerId,
        name: cleanWorkerName,
        email: resolvedWorkerEmail,
        siteId: currentWorker.siteId,
        issuedAt: activeAlarm.issuedAt ?? activeAlarm.receivedAt,
      }),
    );
  }, [
    activeAlarm,
    cleanWorkerName,
    currentWorker.siteId,
    currentWorker.workerId,
    resolvedWorkerEmail,
  ]);

  useEffect(() => {
    if (!activeAlarm) {
      setEvacuationQrJson(null);
      setEvacuationQrToken(null);
      return;
    }
    let cancelled = false;
    issueWorkerEvacuationQrToken({
      alarmId: activeAlarm.alarmId,
      workerId: currentWorker.workerId,
      name: cleanWorkerName,
      email: resolvedWorkerEmail,
      siteId: currentWorker.siteId,
      issuedAt: activeAlarm.issuedAt ?? activeAlarm.receivedAt,
    })
      .then(token => {
        if (!cancelled) {
          setEvacuationQrJson(token.payloadJson);
          setEvacuationQrToken(token.token);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [
    activeAlarm,
    cleanWorkerName,
    currentWorker.siteId,
    currentWorker.workerId,
    resolvedWorkerEmail,
  ]);

  // Pulsing ring around the siren until the worker is marked safe.
  useEffect(() => {
    if (!activeAlarm || isConfirmed) {
      pulse.stopAnimation();
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(pulse, {
        toValue: 1,
        duration: 1400,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [activeAlarm, isConfirmed, pulse]);

  const handleMarkSafe = async () => {
    if (!activeAlarm || markSafeStatus === 'publishing') {
      return;
    }

    await submitMarkSafeConfirmation({
      alarmId: activeAlarm.alarmId,
      workerId: resolvedWorkerId,
      workerName: cleanWorkerName,
      timestamp: Date.now(),
    });
  };

  const handleRetryMarkSafe = async () => {
    if (!activeAlarm || markSafeStatus === 'publishing') {
      return;
    }

    if (currentQueueItem) {
      await retryMarkSafeQueueItem(currentQueueItem.id);
      return;
    }

    await handleMarkSafe();
  };

  const handleExit = () => {
    const isLastAlarm = alarmQueue.length === 0;
    advanceAlarmQueue();
    if (isLastAlarm) {
      onExit?.();
    }
  };

  if (!activeAlarm) {
    return evacuationTransition?.phase === 'clearing' ? (
      <Modal {...MODAL_PROPS} onRequestClose={finishEvacuationClearing}>
        <EvacuationAllClear
          endedAt={evacuationTransition.endedAt}
          onDone={finishEvacuationClearing}
        />
      </Modal>
    ) : null;
  }

  const displayedEvacuationQr = evacuationQrJson ?? fallbackEvacuationQrJson;
  const displayedTokenCode =
    evacuationQrToken ??
    buildEvacuationQrToken(activeAlarm.alarmId, currentWorker.workerId);

  const isPublishing = markSafeStatus === 'publishing';
  const background = isConfirmed ? COLORS.successDark : COLORS.dangerDark;

  // Not needed once a manager has scanned it.
  const qrCard =
    displayedEvacuationQr && !isConfirmedByManager ? (
      <View
        style={styles.qrCard}
        testID="evacuation-qr-card"
        accessibilityLabel="Worker evacuation QR code"
      >
        <Text style={styles.qrCardTitle}>Evacuation Check-In QR</Text>
        <Text style={styles.qrCardSubtitle}>
          Dedicated one-time evacuation pass (separate from daily gate QR). Show
          to your Site Manager at the assembly point.
        </Text>
        <View style={styles.qrFrame}>
          <QRCode
            value={displayedEvacuationQr}
            size={156}
            backgroundColor={COLORS.white}
            color={COLORS.brandNavy}
            ecl="M"
          />
        </View>
        <Text style={styles.qrCardMeta} numberOfLines={1}>
          {currentWorker.workerId} · {activeAlarm.alarmId}
        </Text>
        <Text style={styles.qrTokenCode} numberOfLines={1}>
          {`Token ${displayedTokenCode}`}
        </Text>
      </View>
    ) : null;

  return (
    <Modal {...MODAL_PROPS}>
      <StatusBar barStyle="light-content" />
      <SafeAreaView style={[styles.backdrop, { backgroundColor: background }]}>
        {isConfirmed && safeNoticeAlarmId === activeAlarm.alarmId ? (
          <View style={styles.safeNotice} testID="marked-safe-notice">
            <Icon
              name="shield"
              size={20}
              color={COLORS.successDark}
              strokeWidth={2.4}
            />
            <Text style={styles.safeNoticeText}>
              {isConfirmedByManager
                ? 'Your site manager marked you safe. Alarm stopped.'
                : 'Your safety report was received. Alarm stopped.'}
            </Text>
          </View>
        ) : null}
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          bounces={false}
        >
          <View style={styles.topRow}>
            <View style={styles.alertTag}>
              <Text style={[styles.alertTagText, { color: background }]}>
                {isConfirmed ? 'MARKED SAFE' : 'EMERGENCY EVACUATION'}
              </Text>
            </View>
            <View style={styles.topRowActions}>
              {alarmQueue.length > 0 ? (
                <View style={styles.queuePill}>
                  <Text style={styles.queuePillText}>
                    +{alarmQueue.length} more alarm
                    {alarmQueue.length > 1 ? 's' : ''}
                  </Text>
                </View>
              ) : null}
              {!isConfirmed ? (
                <Pressable
                  onPress={toggleMute}
                  testID="alarm-mute-toggle"
                  accessibilityRole="button"
                  accessibilityLabel={isMuted ? 'Unmute alarm' : 'Mute alarm'}
                  accessibilityState={{ selected: isMuted }}
                  hitSlop={8}
                  style={({ pressed }) => [
                    styles.mutePill,
                    isMuted && styles.mutePillActive,
                    pressed && styles.mutePillPressed,
                  ]}
                >
                  <Icon
                    name={isMuted ? 'volumeOff' : 'volumeOn'}
                    size={15}
                    color={isMuted ? background : COLORS.white}
                    strokeWidth={2.4}
                  />
                  <Text
                    style={[
                      styles.mutePillText,
                      isMuted && { color: background },
                    ]}
                  >
                    {isMuted ? 'Muted' : 'Mute'}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>

          <View style={styles.hero}>
            <View style={styles.sirenWrap}>
              <Animated.View
                style={[
                  styles.pulseRing,
                  {
                    opacity: pulse.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.5, 0],
                    }),
                    transform: [
                      {
                        scale: pulse.interpolate({
                          inputRange: [0, 1],
                          outputRange: [1, 1.8],
                        }),
                      },
                    ],
                  },
                ]}
              />
              <View style={styles.sirenCircle}>
                <Icon
                  name={isConfirmed ? 'check' : 'siren'}
                  size={44}
                  color={background}
                  strokeWidth={isConfirmed ? 3 : 2.2}
                />
              </View>
            </View>

            <Text style={styles.headline}>
              {isConfirmed ? 'You are marked safe' : 'Evacuate now'}
            </Text>
            <Text style={styles.messageText}>{activeAlarm.message}</Text>
            <Text style={styles.alarmMeta}>
              Alarm {activeAlarm.alarmId} · {formatTime(activeAlarm.receivedAt)}
            </Text>
          </View>

          <View style={styles.infoBox}>
            <InfoRow
              label="Worker"
              value={`${currentWorker.workerId} · ${cleanWorkerName}`}
            />
            <InfoRow label="Site" value={currentWorker.siteId} />
            <InfoRow
              label="Received"
              value={formatDateTime(activeAlarm.receivedAt)}
            />
            <InfoRow
              label="Alarm server"
              value={
                mqttStatus === 'connected'
                  ? 'Connected'
                  : `Not connected (${mqttStatus})`
              }
            />
          </View>

          {isConfirmed ? null : qrCard}

          {!isConfirmed ? (
            <Text style={styles.instruction}>
              Walk calmly to your nearest assembly point and check in with your
              Site Manager. Show them the QR above.
            </Text>
          ) : (
            <View
              style={styles.confirmedBox}
              testID="mark-safe-sent-card"
              accessibilityLabel={`Mark Safe status: ${
                isConfirmedByManager ? 'Confirmed' : 'Sent'
              }`}
            >
              <View style={styles.statusHeaderRow}>
                <Text style={styles.confirmedTitle}>Safety Confirmed</Text>
                <StatusBadge
                  label={isConfirmedByManager ? 'Confirmed' : 'Sent'}
                  tone="success"
                />
              </View>
              <Text style={styles.confirmedText}>
                {isConfirmedByManager
                  ? 'Your site manager checked you in at the assembly point at '
                  : 'The alarm server received your Mark Safe at '}
                {formatDateTime(confirmedAt)}. Stay at the assembly point until
                you are told it is safe to return.
              </Text>
            </View>
          )}

          {isQueuedPending ? (
            <View
              style={styles.pendingBox}
              testID="mark-safe-pending-card"
              accessibilityLabel="Mark Safe status: Pending"
            >
              <View style={styles.statusHeaderRow}>
                <Text style={styles.pendingTitle}>Waiting to Send</Text>
                <StatusBadge label="Pending" tone="warning" />
              </View>
              <Text style={styles.pendingText}>
                {currentQueueItem?.lastError ?? OFFLINE_PENDING_MESSAGE}
              </Text>
            </View>
          ) : null}

          {isQueuedFailed ? (
            <View
              style={styles.errorBox}
              testID="mark-safe-failed-card"
              accessibilityLabel="Mark Safe status: Failed"
            >
              <View style={styles.statusHeaderRow}>
                <Text style={styles.errorTitle}>Could Not Send</Text>
                <StatusBadge label="Failed" tone="danger" />
              </View>
              <Text style={styles.errorText}>
                {currentQueueItem?.lastError ??
                  markSafeError ??
                  'Could not send your safety confirmation. Tap Retry Mark Safe to try again.'}
              </Text>
            </View>
          ) : null}

          {!isConfirmed ? (
            isQueuedFailed ? (
              <AppButton
                label={isPublishing ? 'Retrying…' : 'Retry Mark Safe'}
                icon="refresh"
                variant="light"
                size="lg"
                loading={isPublishing}
                disabled={isPublishing}
                onPress={handleRetryMarkSafe}
                accessibilityLabel="Retry Mark Safe"
              />
            ) : isQueuedPending ? (
              <AppButton
                label={
                  isPublishing || isFlushingMarkSafe
                    ? 'Syncing…'
                    : mqttStatus === 'connected'
                    ? 'Sync pending now'
                    : 'Retry Mark Safe'
                }
                icon="refresh"
                variant="light"
                size="lg"
                loading={isPublishing || isFlushingMarkSafe}
                disabled={isPublishing || isFlushingMarkSafe}
                onPress={handleRetryMarkSafe}
                accessibilityLabel={
                  mqttStatus === 'connected'
                    ? 'Sync pending now'
                    : 'Retry Mark Safe'
                }
              />
            ) : APP_CONFIG.SHOW_DEV_SELF_MARK_SAFE ? (
              <Pressable
                onPress={() => setSelfMarkAlarmId(activeAlarm.alarmId)}
                disabled={isPublishing}
                testID="self-mark-safe-trigger"
                accessibilityRole="button"
                accessibilityLabel="Mark safe (testing only)"
                accessibilityState={{
                  busy: isPublishing,
                  disabled: isPublishing,
                }}
                style={({ pressed }) => [
                  styles.selfMarkSafe,
                  (pressed || isPublishing) && styles.selfMarkSafePressed,
                ]}
              >
                <Icon name="shield" size={16} color={COLORS.white} />
              </Pressable>
            ) : null
          ) : (
            <AppButton
              label={
                alarmQueue.length > 0
                  ? `Review Next Alarm (${alarmQueue.length} waiting)`
                  : 'Go to My Pass'
              }
              variant="light"
              size="lg"
              tintColor={COLORS.successDark}
              onPress={handleExit}
              style={styles.closeButton}
            />
          )}

          {isConfirmed ? qrCard : null}
        </ScrollView>
        {APP_CONFIG.SHOW_DEV_SELF_MARK_SAFE ? (
          <ConfirmSheet
            visible={!isConfirmed && selfMarkAlarmId === activeAlarm.alarmId}
            icon="shield"
            title="Mark yourself safe?"
            message="Testing only. This stops the alarm without a Site Manager checking you in."
            confirmLabel="Confirm Mark Safe"
            onConfirm={() => {
              setSelfMarkAlarmId(null);
              handleMarkSafe().catch(() => undefined);
            }}
            onCancel={() => setSelfMarkAlarmId(null)}
            testID="self-mark-safe-sheet"
          >
            <View style={styles.selfMarkSummary}>
              <Text style={styles.selfMarkWorker}>
                {`${resolvedWorkerId} · ${cleanWorkerName}`}
              </Text>
              <Text style={styles.selfMarkMeta}>{currentWorker.siteId}</Text>
              <Text style={styles.selfMarkMeta}>
                {`Alarm ${activeAlarm.alarmId}`}
              </Text>
            </View>
          </ConfirmSheet>
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: SPACING.xl,
    gap: SPACING.lg,
  },
  safeNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginHorizontal: SPACING.xl,
    marginTop: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.successLight,
  },
  safeNoticeText: {
    ...TYPOGRAPHY.subheading,
    flex: 1,
    color: COLORS.successDark,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  alertTag: {
    backgroundColor: COLORS.white,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
  },
  alertTagText: {
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1,
  },
  topRowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
  },
  mutePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(0,0,0,0.28)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
    paddingHorizontal: SPACING.md - 2,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
  },
  mutePillActive: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.white,
  },
  mutePillPressed: {
    opacity: 0.8,
  },
  mutePillText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  queuePill: {
    backgroundColor: 'rgba(0,0,0,0.25)',
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
  },
  queuePillText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '800',
  },
  hero: {
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.md,
  },
  sirenWrap: {
    width: 120,
    height: 120,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
  },
  pulseRing: {
    position: 'absolute',
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: COLORS.white,
  },
  sirenCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headline: {
    ...TYPOGRAPHY.display,
    fontSize: 34,
    lineHeight: 40,
    color: COLORS.white,
    textAlign: 'center',
    textTransform: 'uppercase',
  },
  messageText: {
    fontSize: 18,
    lineHeight: 25,
    fontWeight: '600',
    color: COLORS.white,
    textAlign: 'center',
  },
  alarmMeta: {
    ...TYPOGRAPHY.mono,
    fontSize: 12,
    color: 'rgba(255,255,255,0.75)',
  },
  infoBox: {
    backgroundColor: 'rgba(0,0,0,0.18)',
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  infoLabel: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.75)',
    fontWeight: '600',
  },
  infoValue: {
    flex: 1,
    textAlign: 'right',
    fontSize: 13,
    color: COLORS.white,
    fontWeight: '700',
  },
  instruction: {
    fontSize: 15,
    lineHeight: 22,
    color: COLORS.white,
    textAlign: 'center',
    fontWeight: '500',
  },
  selfMarkSafe: {
    alignSelf: 'flex-end',
    width: 32,
    height: 32,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
    opacity: 0.45,
  },
  selfMarkSummary: {
    alignItems: 'center',
    gap: 2,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceAlt,
  },
  selfMarkWorker: {
    ...TYPOGRAPHY.subheading,
  },
  selfMarkMeta: {
    ...TYPOGRAPHY.caption,
  },
  selfMarkSafePressed: {
    opacity: 0.2,
  },
  errorBox: {
    backgroundColor: COLORS.white,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    gap: 6,
  },
  statusHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  pendingBox: {
    backgroundColor: COLORS.warningLight,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    gap: 6,
  },
  pendingTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.warning,
  },
  pendingText: {
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  errorTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.dangerDark,
  },
  errorText: {
    fontSize: 13,
    color: COLORS.dangerDark,
  },
  confirmedBox: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    gap: 6,
  },
  confirmedTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.white,
  },
  confirmedText: {
    fontSize: 13,
    color: COLORS.white,
  },
  closeButton: {
    marginTop: SPACING.xs,
  },
  qrCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    alignItems: 'center',
    gap: SPACING.xs + 2,
  },
  qrCardTitle: {
    ...TYPOGRAPHY.subheading,
    color: COLORS.brandNavy,
  },
  qrCardSubtitle: {
    ...TYPOGRAPHY.caption,
    textAlign: 'center',
    color: COLORS.textSecondary,
  },
  qrFrame: {
    padding: SPACING.sm + 2,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    marginVertical: SPACING.xs,
  },
  qrCardMeta: {
    ...TYPOGRAPHY.mono,
    fontSize: 11,
    color: COLORS.textMuted,
  },
  qrTokenCode: {
    ...TYPOGRAPHY.mono,
    fontSize: 11,
    color: COLORS.brandNavy,
  },
});
