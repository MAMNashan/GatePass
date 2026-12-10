import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CustomButton } from '../components/CustomButton';
import { CustomCard } from '../components/CustomCard';
import { BadgeTone, StatusBadge } from '../components/StatusBadge';
import { APP_CONFIG, MQTT_TOPICS } from '../constants/config';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { reconnectMQTT } from '../services/mqttService';
import { useAlarmStore } from '../stores/useAlarmStore';
import { MqttConnectionStatus } from '../types/gatepass';
import { formatDateTime } from '../utils/dateFormatter';
import { ActivityLogScreen } from './ActivityLogScreen';

export type EmergencySubView = 'emergency' | 'activity';

interface EmergencyScreenProps {
  subView: EmergencySubView;
  onChangeSubView: (view: EmergencySubView) => void;
}

function getMqttBadgeProps(status: MqttConnectionStatus): {
  label: string;
  tone: BadgeTone;
} {
  switch (status) {
    case 'connected':
      return { label: 'Connected', tone: 'success' };
    case 'connecting':
      return { label: 'Connecting...', tone: 'info' };
    case 'reconnecting':
      return { label: 'Reconnecting...', tone: 'warning' };
    case 'error':
      return { label: 'Connection Error', tone: 'danger' };
    default:
      return { label: 'Disconnected', tone: 'neutral' };
  }
}

export function EmergencyScreen({
  subView,
  onChangeSubView,
}: EmergencyScreenProps) {
  const mqttStatus = useAlarmStore(state => state.mqttStatus);
  const mqttError = useAlarmStore(state => state.mqttError);
  const activeAlarm = useAlarmStore(state => state.activeAlarm);
  const alarmQueue = useAlarmStore(state => state.alarmQueue);
  const seenAlarmIds = useAlarmStore(state => state.seenAlarmIds);
  const confirmedAlarms = useAlarmStore(state => state.confirmedAlarms);
  const receiveAlarm = useAlarmStore(state => state.receiveAlarm);

  const badge = getMqttBadgeProps(mqttStatus);

  return (
    <View style={styles.container}>
      {/* Sub-navigation between Emergency Console and Persisted Activity Log */}
      <View style={styles.headerArea}>
        <Text style={styles.title}>
          {subView === 'emergency' ? 'Emergency Safety' : 'Activity Log'}
        </Text>

        <View style={styles.segmented}>
          <Pressable
            accessibilityRole="button"
            onPress={() => onChangeSubView('emergency')}
            style={[
              styles.segmentBtn,
              subView === 'emergency' && styles.segmentBtnActive,
            ]}>
            <Text
              style={[
                styles.segmentText,
                subView === 'emergency' && styles.segmentTextActive,
              ]}>
              Emergency
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => onChangeSubView('activity')}
            style={[
              styles.segmentBtn,
              subView === 'activity' && styles.segmentBtnActive,
            ]}>
            <Text
              style={[
                styles.segmentText,
                subView === 'activity' && styles.segmentTextActive,
              ]}>
              Activity Log
            </Text>
          </Pressable>
        </View>
      </View>

      {subView === 'activity' ? (
        <ActivityLogScreen />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {/* MQTT Broker Card */}
          <CustomCard style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>MQTT Evacuation Channel</Text>
              <StatusBadge label={badge.label} tone={badge.tone} />
            </View>

            <View style={styles.topicBox}>
              <Text style={styles.topicLabel}>BROKER (WSS)</Text>
              <Text style={styles.topicValue}>{APP_CONFIG.MQTT_BROKER_URL}</Text>

              <Text style={[styles.topicLabel, styles.topicSpacer]}>
                SUBSCRIBE TOPIC
              </Text>
              <Text style={styles.topicValue}>{MQTT_TOPICS.evacuation}</Text>

              <Text style={[styles.topicLabel, styles.topicSpacer]}>
                PUBLISH SAFE TOPIC
              </Text>
              <Text style={styles.topicValue}>{MQTT_TOPICS.safe}</Text>
            </View>

            {mqttError ? (
              <Text style={styles.errorText}>{mqttError}</Text>
            ) : null}

            <CustomButton
              title={
                mqttStatus === 'connected'
                  ? 'Broker Connected'
                  : 'Reconnect MQTT Broker'
              }
              variant={mqttStatus === 'connected' ? 'outline' : 'primary'}
              disabled={mqttStatus === 'connected' || mqttStatus === 'connecting'}
              onPress={reconnectMQTT}
            />

            <Text style={styles.securityNotice}>
              Development practice only: HiveMQ public broker has no
              authentication. Never send sensitive personal data here.
            </Text>
          </CustomCard>

          {/* Queue & Deduplication Summary */}
          <CustomCard style={styles.card}>
            <Text style={styles.cardTitle}>Alarm Handling Status</Text>
            <View style={styles.metricsRow}>
              <View style={styles.metricItem}>
                <Text style={styles.metricValue}>{activeAlarm ? 1 : 0}</Text>
                <Text style={styles.metricLabel}>Active Alert</Text>
              </View>
              <View style={styles.metricItem}>
                <Text style={styles.metricValue}>{alarmQueue.length}</Text>
                <Text style={styles.metricLabel}>Queued</Text>
              </View>
              <View style={styles.metricItem}>
                <Text style={styles.metricValue}>{seenAlarmIds.length}</Text>
                <Text style={styles.metricLabel}>Tracked IDs</Text>
              </View>
            </View>
            <Text style={styles.helperText}>
              Duplicate alarmIds are ignored automatically. If a second alarm
              arrives while one is showing, it enters a FIFO queue so no
              emergency alert is dropped.
            </Text>
          </CustomCard>

          {/* MQTTX Testing Guide */}
          <CustomCard style={styles.card}>
            <Text style={styles.cardTitle}>Test With MQTTX / HiveMQ Web</Text>
            <Text style={styles.helperText}>
              Publish a JSON message to{' '}
              <Text style={styles.inlineCode}>{MQTT_TOPICS.evacuation}</Text>:
            </Text>
            <View style={styles.codeBlock}>
              <Text style={styles.codeText}>
                {'{\n  "alarmId": "ALARM001",\n  "message": "Emergency evacuation"\n}'}
              </Text>
            </View>

            {__DEV__ ? (
              <View style={styles.devButtons}>
                <CustomButton
                  title="Simulate Alarm (ALARM-DEMO-1)"
                  variant="danger"
                  onPress={() =>
                    receiveAlarm({
                      alarmId: `ALARM-DEMO-${Date.now().toString().slice(-4)}`,
                      message: 'Simulated practice evacuation on Site 1.',
                    })
                  }
                />
                <CustomButton
                  title="Simulate Duplicate + Queued"
                  variant="outline"
                  onPress={() => {
                    receiveAlarm({
                      alarmId: 'ALARM-QUEUE-1',
                      message: 'First evacuation alarm (North Gate).',
                    });
                    // Duplicate of ALARM-QUEUE-1 is ignored
                    receiveAlarm({
                      alarmId: 'ALARM-QUEUE-1',
                      message: 'Duplicate alarm should be ignored.',
                    });
                    // Second distinct alarm is queued
                    receiveAlarm({
                      alarmId: 'ALARM-QUEUE-2',
                      message: 'Second evacuation alarm (Power Room).',
                    });
                  }}
                />
              </View>
            ) : null}
          </CustomCard>

          {/* Confirmed Safety Responses */}
          <CustomCard style={styles.card}>
            <Text style={styles.cardTitle}>Confirmed Safe Responses</Text>
            {confirmedAlarms.length === 0 ? (
              <Text style={styles.helperText}>
                No Mark Safe responses confirmed in this session yet.
              </Text>
            ) : (
              confirmedAlarms.map((item, index) => (
                <View
                  key={`${item.alarmId}-${item.time}-${index}`}
                  style={styles.confirmedRow}>
                  <View style={styles.confirmedInfo}>
                    <Text style={styles.confirmedId}>
                      Alarm {item.alarmId} · Worker {item.workerId}
                    </Text>
                    <Text style={styles.confirmedTime}>
                      Confirmed: {formatDateTime(item.time)}
                    </Text>
                  </View>
                  <StatusBadge label="CONFIRMED" tone="success" />
                </View>
              ))
            )}
          </CustomCard>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  headerArea: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.sm,
    gap: SPACING.md,
  },
  title: {
    ...TYPOGRAPHY.title,
  },
  segmented: {
    flexDirection: 'row',
    backgroundColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: 3,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: SPACING.sm,
    alignItems: 'center',
    borderRadius: RADIUS.sm,
  },
  segmentBtnActive: {
    backgroundColor: COLORS.surface,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  segmentTextActive: {
    color: COLORS.textPrimary,
    fontWeight: '700',
  },
  content: {
    padding: SPACING.lg,
    gap: SPACING.lg,
    paddingBottom: SPACING.xl,
  },
  card: {
    gap: SPACING.md,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  cardTitle: {
    ...TYPOGRAPHY.heading,
  },
  topicBox: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  topicLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textMuted,
    letterSpacing: 0.5,
  },
  topicSpacer: {
    marginTop: SPACING.sm,
  },
  topicValue: {
    ...TYPOGRAPHY.mono,
    fontSize: 12,
    color: COLORS.textPrimary,
    marginTop: 2,
  },
  errorText: {
    fontSize: 12,
    color: COLORS.danger,
    fontWeight: '600',
  },
  securityNotice: {
    ...TYPOGRAPHY.caption,
    lineHeight: 17,
  },
  metricsRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  metricItem: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  metricValue: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  metricLabel: {
    ...TYPOGRAPHY.caption,
  },
  helperText: {
    ...TYPOGRAPHY.body,
    lineHeight: 20,
  },
  inlineCode: {
    ...TYPOGRAPHY.mono,
    fontSize: 12,
    color: COLORS.primary,
  },
  codeBlock: {
    backgroundColor: COLORS.navy,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
  },
  codeText: {
    ...TYPOGRAPHY.mono,
    fontSize: 12,
    color: COLORS.white,
    lineHeight: 18,
  },
  devButtons: {
    gap: SPACING.sm,
  },
  confirmedRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    gap: SPACING.sm,
  },
  confirmedInfo: {
    flex: 1,
    gap: 2,
  },
  confirmedId: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  confirmedTime: {
    ...TYPOGRAPHY.caption,
  },
});
