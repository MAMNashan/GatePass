import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { CustomButton } from '../components/custom-button';
import { CustomCard } from '../components/custom-card';
import { Icon, IconName } from '../components/icon';
import { ScreenHeader } from '../components/screen-header';
import { StatusBadge } from '../components/status-badge';
import { APP_CONFIG, MQTT_TOPICS } from '../constants/config';
import {
  CARD_SHADOW,
  COLORS,
  RADIUS,
  SPACING,
  TYPOGRAPHY,
} from '../constants/theme';
import { reconnectMQTT } from '../api/services/mqtt-service';
import { useAlarmStore } from '../store/use-alarm-store';
import { MqttConnectionStatus } from '../types/gatepass';
import { formatDateTime } from '../utils/date-formatter';

interface ConnectionView {
  title: string;
  text: string;
  icon: IconName;
  tint: string;
  background: string;
}

function getConnectionView(status: MqttConnectionStatus): ConnectionView {
  switch (status) {
    case 'connected':
      return {
        title: 'Listening for alarms',
        text: 'Evacuation alerts will appear full-screen the moment they arrive.',
        icon: 'broadcast',
        tint: COLORS.success,
        background: COLORS.successLight,
      };
    case 'connecting':
    case 'reconnecting':
      return {
        title: status === 'connecting' ? 'Connecting…' : 'Reconnecting…',
        text: 'Trying to reach the alarm server automatically.',
        icon: 'refresh',
        tint: COLORS.warning,
        background: COLORS.warningLight,
      };
    case 'error':
      return {
        title: 'Connection problem',
        text: 'Cannot reach the alarm server. GatePass keeps retrying.',
        icon: 'wifiOff',
        tint: COLORS.danger,
        background: COLORS.dangerLight,
      };
    default:
      return {
        title: 'Not connected',
        text: 'Alarm notifications are paused.',
        icon: 'wifiOff',
        tint: COLORS.textMuted,
        background: COLORS.surfaceAlt,
      };
  }
}

export function EmergencyScreen() {
  const mqttStatus = useAlarmStore(state => state.mqttStatus);
  const mqttError = useAlarmStore(state => state.mqttError);
  const activeAlarm = useAlarmStore(state => state.activeAlarm);
  const alarmQueue = useAlarmStore(state => state.alarmQueue);
  const seenAlarmIds = useAlarmStore(state => state.seenAlarmIds);
  const confirmedAlarms = useAlarmStore(state => state.confirmedAlarms);
  const receiveAlarm = useAlarmStore(state => state.receiveAlarm);

  const view = getConnectionView(mqttStatus);
  const isConnected = mqttStatus === 'connected';

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <ScreenHeader
        title="Safety Alerts"
        subtitle={`Evacuation channel · ${APP_CONFIG.MQTT_SITE_SEGMENT}`}
      />

      {/* Live connection status */}
      <CustomCard style={styles.statusCard}>
        <View style={styles.statusTop}>
          <View
            style={[styles.statusIcon, { backgroundColor: view.background }]}
          >
            <Icon name={view.icon} size={26} color={view.tint} />
          </View>
          <View style={styles.flex}>
            <Text style={[styles.statusTitle, { color: view.tint }]}>
              {view.title}
            </Text>
            <Text style={styles.statusText}>{view.text}</Text>
          </View>
        </View>
        {mqttError && !isConnected ? (
          <Text style={styles.errorText}>{mqttError}</Text>
        ) : null}
        {!isConnected ? (
          <CustomButton
            title="Reconnect now"
            icon="refresh"
            disabled={mqttStatus === 'connecting'}
            onPress={reconnectMQTT}
          />
        ) : null}
      </CustomCard>

      {/* Alarm counters */}
      <View style={styles.metricsRow}>
        <Metric
          label="Active"
          value={activeAlarm ? 1 : 0}
          tint={COLORS.danger}
        />
        <Metric
          label="Queued"
          value={alarmQueue.length}
          tint={COLORS.warning}
        />
        <Metric
          label="Received"
          value={seenAlarmIds.length}
          tint={COLORS.brandNavy}
        />
      </View>

      {/* Confirmed responses */}
      <CustomCard style={styles.card}>
        <Text style={styles.cardTitle}>Marked safe</Text>
        {confirmedAlarms.length === 0 ? (
          <Text style={styles.helperText}>
            No Mark Safe responses sent in this session yet.
          </Text>
        ) : (
          confirmedAlarms.map((item, index) => (
            <View
              key={`${item.alarmId}-${item.time}-${index}`}
              style={styles.confirmedRow}
            >
              <View style={styles.confirmedIcon}>
                <Icon
                  name="check"
                  size={16}
                  color={COLORS.success}
                  strokeWidth={2.6}
                />
              </View>
              <View style={styles.flex}>
                <Text style={styles.confirmedId}>Alarm {item.alarmId}</Text>
                <Text style={styles.confirmedTime}>
                  {item.workerId} · {formatDateTime(item.time)}
                </Text>
              </View>
              <StatusBadge label="Sent" tone="success" />
            </View>
          ))
        )}
      </CustomCard>

      {/* Connection details */}
      <CustomCard style={styles.card}>
        <Text style={styles.cardTitle}>Connection details</Text>
        <Detail label="BROKER (WSS)" value={APP_CONFIG.MQTT_BROKER_URL} />
        <Detail label="LISTENS ON" value={MQTT_TOPICS.evacuation} />
        <Detail label="MARK SAFE SENDS TO" value={MQTT_TOPICS.safe} />
        <Text style={styles.securityNotice}>
          Practice only: the public HiveMQ broker has no login. Never send
          personal data on it.
        </Text>
      </CustomCard>

      {/* Testing guide */}
      <CustomCard style={styles.card}>
        <Text style={styles.cardTitle}>Test with MQTTX / HiveMQ</Text>
        <Text style={styles.helperText}>
          Publish this JSON (QoS 1) to the "listens on" topic. Repeating the
          same alarmId is ignored; a new alarmId while one is showing is queued.
        </Text>
        <View style={styles.codeBlock}>
          <Text selectable style={styles.codeText}>
            {
              '{\n  "alarmId": "ALARM001",\n  "message": "Emergency evacuation"\n}'
            }
          </Text>
        </View>

        {__DEV__ ? (
          <View style={styles.devButtons}>
            <CustomButton
              title="Simulate alarm"
              icon="siren"
              variant="danger"
              onPress={() =>
                receiveAlarm({
                  alarmId: `ALARM-DEMO-${Date.now().toString().slice(-4)}`,
                  message: 'Simulated practice evacuation on Site 1.',
                })
              }
            />
            <CustomButton
              title="Simulate duplicate + queued"
              variant="outline"
              onPress={() => {
                const suffix = Date.now().toString().slice(-4);
                receiveAlarm({
                  alarmId: `ALARM-Q1-${suffix}`,
                  message: 'First evacuation alarm (North Gate).',
                });
                // Same alarmId again: must be ignored
                receiveAlarm({
                  alarmId: `ALARM-Q1-${suffix}`,
                  message: 'Duplicate alarm should be ignored.',
                });
                // A different alarm: must be queued
                receiveAlarm({
                  alarmId: `ALARM-Q2-${suffix}`,
                  message: 'Second evacuation alarm (Power Room).',
                });
              }}
            />
          </View>
        ) : null}
      </CustomCard>
    </ScrollView>
  );
}

function Metric({
  label,
  value,
  tint,
}: {
  label: string;
  value: number;
  tint: string;
}) {
  return (
    <View style={styles.metric}>
      <Text style={[styles.metricValue, { color: tint }]}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </View>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detail}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text selectable style={styles.detailValue}>
        {value}
      </Text>
    </View>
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
  flex: {
    flex: 1,
  },
  statusCard: {
    gap: SPACING.md,
  },
  statusTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  statusIcon: {
    width: 52,
    height: 52,
    borderRadius: RADIUS.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusTitle: {
    ...TYPOGRAPHY.heading,
  },
  statusText: {
    ...TYPOGRAPHY.body,
    fontSize: 13,
    lineHeight: 18,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.dangerDark,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  metric: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    paddingVertical: SPACING.md,
    alignItems: 'center',
    ...CARD_SHADOW,
  },
  metricValue: {
    fontSize: 26,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  metricLabel: {
    ...TYPOGRAPHY.caption,
  },
  card: {
    gap: SPACING.md,
  },
  cardTitle: {
    ...TYPOGRAPHY.heading,
    fontSize: 16,
  },
  helperText: {
    ...TYPOGRAPHY.body,
    fontSize: 13,
    lineHeight: 19,
  },
  detail: {
    gap: 3,
  },
  detailLabel: {
    ...TYPOGRAPHY.overline,
  },
  detailValue: {
    ...TYPOGRAPHY.mono,
    fontSize: 12,
    color: COLORS.textPrimary,
    backgroundColor: COLORS.surfaceAlt,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
    overflow: 'hidden',
  },
  securityNotice: {
    ...TYPOGRAPHY.caption,
    color: COLORS.warning,
  },
  codeBlock: {
    backgroundColor: COLORS.brandNavy,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
  },
  codeText: {
    ...TYPOGRAPHY.mono,
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.brandCyan,
  },
  devButtons: {
    gap: SPACING.sm,
  },
  confirmedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  confirmedIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: COLORS.successLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmedId: {
    ...TYPOGRAPHY.subheading,
    fontSize: 14,
  },
  confirmedTime: {
    ...TYPOGRAPHY.caption,
  },
});
