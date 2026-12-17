import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Modal,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { publishMarkSafe } from '../api/services/mqtt-service';
import { useAlarmStore } from '../store/use-alarm-store';
import { useGateStore } from '../store/use-gate-store';
import { formatDateTime, formatTime } from '../utils/date-formatter';
import { CustomButton } from './custom-button';
import { Icon } from './icon';

export function EmergencyOverlay() {
  const activeAlarm = useAlarmStore(state => state.activeAlarm);
  const alarmQueue = useAlarmStore(state => state.alarmQueue);
  const mqttStatus = useAlarmStore(state => state.mqttStatus);
  const markSafeStatus = useAlarmStore(state => state.markSafeStatus);
  const markSafeError = useAlarmStore(state => state.markSafeError);
  const lastSafeConfirmedAt = useAlarmStore(state => state.lastSafeConfirmedAt);
  const setMarkSafePublishing = useAlarmStore(
    state => state.setMarkSafePublishing,
  );
  const setMarkSafeConfirmed = useAlarmStore(
    state => state.setMarkSafeConfirmed,
  );
  const setMarkSafeFailed = useAlarmStore(state => state.setMarkSafeFailed);
  const advanceAlarmQueue = useAlarmStore(state => state.advanceAlarmQueue);

  const currentWorker = useGateStore(state => state.currentWorker);

  const pulse = useRef(new Animated.Value(0)).current;
  const isConfirmed = markSafeStatus === 'confirmed';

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

    setMarkSafePublishing();
    try {
      const confirmedPayload = await publishMarkSafe(currentWorker.workerId);
      setMarkSafeConfirmed(confirmedPayload.workerId, confirmedPayload.time);
    } catch (err) {
      setMarkSafeFailed(
        err instanceof Error
          ? err.message
          : 'Failed to publish safety confirmation.',
      );
    }
  };

  if (!activeAlarm) {
    return null;
  }

  const isPublishing = markSafeStatus === 'publishing';
  const background = isConfirmed ? COLORS.successDark : COLORS.dangerDark;

  return (
    <Modal
      visible={Boolean(activeAlarm)}
      animationType="fade"
      statusBarTranslucent
      presentationStyle="fullScreen"
    >
      <StatusBar barStyle="light-content" />
      <SafeAreaView style={[styles.backdrop, { backgroundColor: background }]}>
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
            {alarmQueue.length > 0 ? (
              <View style={styles.queuePill}>
                <Text style={styles.queuePillText}>
                  +{alarmQueue.length} more alarm
                  {alarmQueue.length > 1 ? 's' : ''}
                </Text>
              </View>
            ) : null}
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
              value={`${currentWorker.workerId} · ${currentWorker.name}`}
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

          {!isConfirmed ? (
            <Text style={styles.instruction}>
              Walk calmly to your nearest assembly point. When you are in a safe
              area, tap MARK SAFE.
            </Text>
          ) : (
            <View style={styles.confirmedBox}>
              <Text style={styles.confirmedTitle}>
                Safety Confirmed by Broker
              </Text>
              <Text style={styles.confirmedText}>
                The alarm server received your Mark Safe at{' '}
                {lastSafeConfirmedAt
                  ? formatDateTime(lastSafeConfirmedAt)
                  : 'now'}
                .
              </Text>
            </View>
          )}

          {markSafeStatus === 'failed' && markSafeError ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorTitle}>Not sent yet</Text>
              <Text style={styles.errorText}>{markSafeError}</Text>
            </View>
          ) : null}

          {!isConfirmed ? (
            <CustomButton
              title={isPublishing ? 'Sending…' : 'MARK SAFE'}
              icon="shield"
              variant="light"
              size="lg"
              loading={isPublishing}
              disabled={isPublishing}
              onPress={handleMarkSafe}
            />
          ) : (
            <CustomButton
              title={
                alarmQueue.length > 0
                  ? `Review Next Alarm (${alarmQueue.length} waiting)`
                  : 'Acknowledge & Close Alert'
              }
              variant="light"
              size="lg"
              tintColor={COLORS.successDark}
              onPress={advanceAlarmQueue}
              style={styles.closeButton}
            />
          )}
        </ScrollView>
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
  errorBox: {
    backgroundColor: COLORS.white,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    gap: 2,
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
    gap: 2,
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
});
