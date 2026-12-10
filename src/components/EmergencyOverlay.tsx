import React from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { useAlarmStore } from '../stores/useAlarmStore';
import { useGateStore } from '../stores/useGateStore';
import { publishMarkSafe } from '../services/mqttService';
import { formatDateTime } from '../utils/dateFormatter';
import { CustomButton } from './CustomButton';
import { StatusBadge } from './StatusBadge';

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
  const isConfirmed = markSafeStatus === 'confirmed';

  return (
    <Modal
      visible={Boolean(activeAlarm)}
      animationType="fade"
      statusBarTranslucent
      presentationStyle="fullScreen">
      <SafeAreaView style={styles.backdrop}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          bounces={false}>
          <View style={styles.topBanner}>
            <View style={styles.alertTag}>
              <Text style={styles.alertTagText}>EMERGENCY EVACUATION</Text>
            </View>
            {alarmQueue.length > 0 ? (
              <View style={styles.queuePill}>
                <Text style={styles.queuePillText}>
                  +{alarmQueue.length} queued alert
                  {alarmQueue.length > 1 ? 's' : ''}
                </Text>
              </View>
            ) : null}
          </View>

          <View style={styles.card}>
            <View style={styles.metaRow}>
              <StatusBadge label={`ID: ${activeAlarm.alarmId}`} tone="danger" />
              <StatusBadge
                label={
                  mqttStatus === 'connected'
                    ? 'Broker Connected'
                    : `Broker: ${mqttStatus}`
                }
                tone={mqttStatus === 'connected' ? 'success' : 'warning'}
              />
            </View>

            <Text style={styles.headline}>Immediate Action Required</Text>
            <Text style={styles.messageText}>{activeAlarm.message}</Text>

            <View style={styles.infoBox}>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Received At</Text>
                <Text style={styles.infoValue}>
                  {formatDateTime(activeAlarm.receivedAt)}
                </Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Worker</Text>
                <Text style={styles.infoValue}>
                  {currentWorker.workerId} · {currentWorker.name}
                </Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Site</Text>
                <Text style={styles.infoValue}>{currentWorker.siteId}</Text>
              </View>
            </View>

            <Text style={styles.instruction}>
              Proceed calmly to the nearest designated assembly point, then tap
              MARK SAFE once you are in a secure area.
            </Text>

            {markSafeStatus === 'failed' && markSafeError ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorTitle}>Submission Not Confirmed</Text>
                <Text style={styles.errorText}>{markSafeError}</Text>
              </View>
            ) : null}

            {isConfirmed ? (
              <View style={styles.confirmedBox}>
                <Text style={styles.confirmedTitle}>
                  Safety Confirmed by Broker
                </Text>
                <Text style={styles.confirmedText}>
                  MQTT broker acknowledged {currentWorker.workerId} at{' '}
                  {lastSafeConfirmedAt
                    ? formatDateTime(lastSafeConfirmedAt)
                    : 'now'}
                  .
                </Text>
              </View>
            ) : null}

            {!isConfirmed ? (
              <CustomButton
                title={
                  isPublishing ? 'Confirming with Broker...' : 'MARK SAFE'
                }
                variant="danger"
                loading={isPublishing}
                disabled={isPublishing}
                onPress={handleMarkSafe}
                style={styles.actionButton}
              />
            ) : (
              <CustomButton
                title={
                  alarmQueue.length > 0
                    ? `Review Next Alarm (${alarmQueue.length} waiting)`
                    : 'Acknowledge & Close Alert'
                }
                variant="primary"
                onPress={advanceAlarmQueue}
                style={styles.actionButton}
              />
            )}
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: COLORS.dangerDark,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: SPACING.lg,
    gap: SPACING.lg,
  },
  topBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  alertTag: {
    backgroundColor: COLORS.white,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    borderRadius: RADIUS.full,
  },
  alertTagText: {
    color: COLORS.dangerDark,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  queuePill: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.45)',
  },
  queuePillText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '700',
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.xl,
    gap: SPACING.md,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  headline: {
    ...TYPOGRAPHY.title,
    color: COLORS.dangerDark,
  },
  messageText: {
    fontSize: 17,
    fontWeight: '600',
    color: COLORS.textPrimary,
    lineHeight: 24,
  },
  infoBox: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.xs + 2,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  infoLabel: {
    ...TYPOGRAPHY.caption,
  },
  infoValue: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
    flexShrink: 1,
    textAlign: 'right',
  },
  instruction: {
    ...TYPOGRAPHY.body,
    lineHeight: 20,
  },
  errorBox: {
    backgroundColor: COLORS.dangerLight,
    borderColor: COLORS.dangerBorder,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    gap: 2,
  },
  errorTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.dangerDark,
  },
  errorText: {
    fontSize: 12,
    color: COLORS.danger,
  },
  confirmedBox: {
    backgroundColor: COLORS.successLight,
    borderColor: COLORS.successBorder,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    gap: 2,
  },
  confirmedTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.success,
  },
  confirmedText: {
    fontSize: 12,
    color: COLORS.success,
  },
  actionButton: {
    marginTop: SPACING.xs,
  },
});
