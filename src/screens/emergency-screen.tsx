import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { AppButton } from '../components/app-button';
import { CustomCard } from '../components/custom-card';
import { EvacuationHistorySummaryCard } from '../components/evacuation-history-summary-card';
import { Icon } from '../components/icon';
import { MqttStatusIndicator } from '../components/mqtt-status-indicator';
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
import { useEmergencyScreen } from '../hooks/use-emergency-screen';
import { useEvacuationAuditSummary } from '../hooks/use-evacuation-audit-summary';
import { formatDateTime } from '../utils/date-formatter';

export function EmergencyScreen() {
  const {
    mqttStatus,
    mqttError,
    activeAlarm,
    alarmQueue,
    seenAlarmIds,
    confirmedAlarms,
    markSafeQueueItems,
    pendingMarkSafeCount,
    isFlushingMarkSafe,
    isConnected,
    connectionView: view,
    devStatusNote,
    reconnect,
    retryMarkSafeItem,
    flushPendingMarkSafe,
    simulateAlarm,
    simulateDuplicateAlarm,
    simulateStaleAlarm,
    clearEvacuationState,
  } = useEmergencyScreen();
  const { summaries: evacuationSummaries } = useEvacuationAuditSummary(5);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <ScreenHeader
        title="Safety Alerts"
        subtitle={`Evacuation channel · ${APP_CONFIG.MQTT_SITE_SEGMENT}`}
        right={<MqttStatusIndicator />}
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
          <AppButton
            label="Reconnect now"
            icon="refresh"
            size="md"
            disabled={mqttStatus === 'connecting'}
            onPress={reconnect}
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

      {/* Mark Safe submissions & offline sync queue */}
      <CustomCard style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardTitle}>Marked safe</Text>
          {pendingMarkSafeCount > 0 ? (
            <StatusBadge
              label={`${pendingMarkSafeCount} pending`}
              tone="warning"
            />
          ) : null}
        </View>
        {markSafeQueueItems.length === 0 && confirmedAlarms.length === 0 ? (
          <Text style={styles.helperText}>
            No Mark Safe responses sent in this session yet.
          </Text>
        ) : markSafeQueueItems.length > 0 ? (
          <>
            {markSafeQueueItems.map(item => {
              const badgeLabel =
                item.status === 'sent'
                  ? 'Sent'
                  : item.status === 'failed'
                  ? 'Failed'
                  : 'Pending';
              const badgeTone =
                item.status === 'sent'
                  ? 'success'
                  : item.status === 'failed'
                  ? 'danger'
                  : 'warning';
              const iconBg =
                item.status === 'sent'
                  ? COLORS.successLight
                  : item.status === 'failed'
                  ? COLORS.dangerLight
                  : COLORS.warningLight;
              const iconColor =
                item.status === 'sent'
                  ? COLORS.success
                  : item.status === 'failed'
                  ? COLORS.danger
                  : COLORS.warning;

              const statusDescription =
                item.status === 'sent'
                  ? 'Confirmed with alarm server'
                  : item.status === 'failed'
                  ? item.lastError ?? 'Could not send safety confirmation.'
                  : item.lastError ??
                    'Saved on this phone. Will send automatically once connected.';

              return (
                <View
                  key={item.id}
                  style={styles.queueItemBlock}
                  testID={`mark-safe-queue-item-${item.alarmId}`}
                  accessibilityLabel={`Mark Safe for ${item.alarmId}, status ${badgeLabel}`}
                >
                  <View style={styles.confirmedRow}>
                    <View
                      style={[
                        styles.confirmedIcon,
                        { backgroundColor: iconBg },
                      ]}
                    >
                      <Icon
                        name={
                          item.status === 'sent'
                            ? 'check'
                            : item.status === 'failed'
                            ? 'wifiOff'
                            : 'refresh'
                        }
                        size={16}
                        color={iconColor}
                        strokeWidth={2.4}
                      />
                    </View>
                    <View style={styles.flex}>
                      <Text style={styles.confirmedId}>
                        Alarm {item.alarmId}
                      </Text>
                      <Text style={styles.confirmedTime}>
                        {`${item.workerId} · ${formatDateTime(
                          item.sentAt ?? item.timestamp,
                        )}`}
                      </Text>
                      <Text
                        style={
                          item.status === 'failed'
                            ? styles.queueErrorText
                            : styles.confirmedTime
                        }
                      >
                        {statusDescription}
                      </Text>
                    </View>
                    <StatusBadge label={badgeLabel} tone={badgeTone} />
                  </View>
                  {item.status === 'failed' ? (
                    <AppButton
                      label="Retry"
                      icon="refresh"
                      variant="outline"
                      size="md"
                      onPress={() => {
                        retryMarkSafeItem(item.id).catch(() => undefined);
                      }}
                      accessibilityLabel={`Retry Mark Safe ${item.alarmId}`}
                    />
                  ) : null}
                </View>
              );
            })}
            {pendingMarkSafeCount > 0 && isConnected ? (
              <AppButton
                label={isFlushingMarkSafe ? 'Syncing…' : 'Sync pending now'}
                icon="refresh"
                variant="outline"
                size="md"
                loading={isFlushingMarkSafe}
                disabled={isFlushingMarkSafe}
                onPress={() => {
                  flushPendingMarkSafe().catch(() => undefined);
                }}
                accessibilityLabel="Sync pending now"
              />
            ) : null}
          </>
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

      {/* Read-only evacuation & QR token history summary */}
      <EvacuationHistorySummaryCard summaries={evacuationSummaries} />

      {/* Connection details */}
      <CustomCard style={styles.card}>
        <Text style={styles.cardTitle}>Connection details</Text>
        <Detail label="BROKER" value={APP_CONFIG.MQTT_BROKER_URL} />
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
            {devStatusNote ? (
              <Text style={styles.devNote}>{devStatusNote}</Text>
            ) : null}
            <AppButton
              label="Simulate evacuation alarm"
              icon="siren"
              variant="danger"
              size="md"
              onPress={simulateAlarm}
            />
            <AppButton
              label="Simulate duplicate alarmId"
              variant="outline"
              size="md"
              onPress={simulateDuplicateAlarm}
            />
            <AppButton
              label="Simulate stale / out-of-order"
              variant="outline"
              size="md"
              onPress={simulateStaleAlarm}
            />
            <AppButton
              label="Clear / reset evacuation state"
              icon="trash"
              variant="ghost"
              size="md"
              onPress={() => {
                clearEvacuationState().catch(() => undefined);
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
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  queueItemBlock: {
    gap: SPACING.sm,
  },
  queueErrorText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.dangerDark,
    marginTop: 2,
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
    color: COLORS.brandAccent,
  },
  devButtons: {
    gap: SPACING.sm,
  },
  devNote: {
    ...TYPOGRAPHY.caption,
    color: COLORS.primary,
    fontWeight: '600',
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
