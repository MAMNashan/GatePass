import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { CustomButton } from '../components/CustomButton';
import { CustomCard } from '../components/CustomCard';
import { StatusBadge } from '../components/StatusBadge';
import { APP_CONFIG } from '../constants/config';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { useAlarmStore } from '../stores/useAlarmStore';
import { useGateStore } from '../stores/useGateStore';
import { QrPassPayload } from '../types/gatepass';
import { formatTime, getRemainingSeconds } from '../utils/dateFormatter';
import { createQrPassPayload } from '../utils/qrValidator';

export function WorkerPassScreen() {
  const currentWorker = useGateStore(state => state.currentWorker);
  const attendanceStatus = useGateStore(
    state => state.attendanceByWorker[state.currentWorker.workerId] ?? 'CHECKED_OUT',
  );
  const mqttStatus = useAlarmStore(state => state.mqttStatus);

  const [payload, setPayload] = useState<QrPassPayload>(() =>
    createQrPassPayload(
      currentWorker.workerId,
      currentWorker.siteId,
      Date.now(),
      APP_CONFIG.QR_VALIDITY_MS,
    ),
  );
  const [secondsLeft, setSecondsLeft] = useState<number>(() =>
    Math.ceil(APP_CONFIG.QR_VALIDITY_MS / 1000),
  );

  const regeneratePass = useCallback(() => {
    const now = Date.now();
    const fresh = createQrPassPayload(
      currentWorker.workerId,
      currentWorker.siteId,
      now,
      APP_CONFIG.QR_VALIDITY_MS,
    );
    setPayload(fresh);
    setSecondsLeft(getRemainingSeconds(fresh.expiresAt, now));
  }, [currentWorker.siteId, currentWorker.workerId]);

  useEffect(() => {
    regeneratePass();
  }, [regeneratePass]);

  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now();
      if (now >= payload.expiresAt) {
        const fresh = createQrPassPayload(
          currentWorker.workerId,
          currentWorker.siteId,
          now,
          APP_CONFIG.QR_VALIDITY_MS,
        );
        setPayload(fresh);
        setSecondsLeft(getRemainingSeconds(fresh.expiresAt, now));
      } else {
        setSecondsLeft(getRemainingSeconds(payload.expiresAt, now));
      }
    }, APP_CONFIG.QR_REFRESH_TICK_MS);

    return () => clearInterval(interval);
  }, [currentWorker.siteId, currentWorker.workerId, payload.expiresAt]);

  const serializedQr = useMemo(() => JSON.stringify(payload), [payload]);
  const progressRatio = Math.max(
    0,
    Math.min(1, secondsLeft / (APP_CONFIG.QR_VALIDITY_MS / 1000)),
  );
  const isExpiringSoon = secondsLeft <= 7;

  const initials = currentWorker.name
    .replace('(Sample)', '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}>
      {/* Corporate Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.brandText}>GatePass</Text>
          <Text style={styles.subtitleText}>Digital Employee Access Pass</Text>
        </View>
        <StatusBadge
          label={
            mqttStatus === 'connected'
              ? 'Safety Live'
              : mqttStatus === 'reconnecting'
                ? 'Reconnecting'
                : 'Safety Offline'
          }
          tone={
            mqttStatus === 'connected'
              ? 'success'
              : mqttStatus === 'reconnecting'
                ? 'warning'
                : 'neutral'
          }
        />
      </View>

      {/* Employee Profile Card */}
      <CustomCard style={styles.profileCard}>
        <View style={styles.profileTop}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials || 'GP'}</Text>
          </View>
          <View style={styles.profileMeta}>
            <Text style={styles.employeeName}>{currentWorker.name}</Text>
            <Text style={styles.employeeRole}>
              {currentWorker.role} · {currentWorker.department}
            </Text>
          </View>
        </View>

        <View style={styles.divider} />

        <View style={styles.detailGrid}>
          <View style={styles.detailItem}>
            <Text style={styles.detailLabel}>WORKER ID</Text>
            <Text style={styles.detailValue}>{currentWorker.workerId}</Text>
          </View>
          <View style={styles.detailItem}>
            <Text style={styles.detailLabel}>ASSIGNED SITE</Text>
            <Text style={styles.detailValue}>{currentWorker.siteId}</Text>
          </View>
          <View style={styles.detailItem}>
            <Text style={styles.detailLabel}>ATTENDANCE</Text>
            <StatusBadge
              label={
                attendanceStatus === 'CHECKED_IN' ? 'CHECKED IN' : 'CHECKED OUT'
              }
              tone={attendanceStatus === 'CHECKED_IN' ? 'success' : 'neutral'}
            />
          </View>
        </View>
      </CustomCard>

      {/* Dynamic QR Code Pass Card */}
      <CustomCard style={styles.qrCard}>
        <View style={styles.qrHeader}>
          <Text style={styles.qrTitle}>Dynamic Gate QR</Text>
          <StatusBadge
            label={isExpiringSoon ? `Refreshing in ${secondsLeft}s` : `Valid · ${secondsLeft}s`}
            tone={isExpiringSoon ? 'warning' : 'info'}
          />
        </View>

        <View style={styles.qrFrame}>
          <QRCode
            value={serializedQr}
            size={210}
            backgroundColor={COLORS.white}
            color={COLORS.navy}
          />
        </View>

        <View style={styles.progressTrack}>
          <View
            style={[
              styles.progressFill,
              {
                width: `${Math.round(progressRatio * 100)}%`,
                backgroundColor: isExpiringSoon
                  ? COLORS.warning
                  : COLORS.primary,
              },
            ]}
          />
        </View>

        <View style={styles.timestampsRow}>
          <View style={styles.timeBlock}>
            <Text style={styles.timeLabel}>ISSUED AT</Text>
            <Text style={styles.timeValue}>{formatTime(payload.issuedAt)}</Text>
          </View>
          <View style={styles.timeBlockRight}>
            <Text style={styles.timeLabel}>EXPIRES AT</Text>
            <Text style={styles.timeValue}>{formatTime(payload.expiresAt)}</Text>
          </View>
        </View>

        <CustomButton
          title="Regenerate QR Now"
          variant="outline"
          onPress={regeneratePass}
        />

        <Text style={styles.securityNote}>
          Auto-regenerates every 30 seconds. Practice mode uses sample
          employee data and client-generated JSON payloads.
        </Text>
      </CustomCard>
    </ScrollView>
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
    paddingBottom: SPACING.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  brandText: {
    ...TYPOGRAPHY.title,
  },
  subtitleText: {
    ...TYPOGRAPHY.caption,
    marginTop: 2,
  },
  profileCard: {
    gap: SPACING.md,
  },
  profileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  avatarText: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.primary,
  },
  profileMeta: {
    flex: 1,
    gap: 2,
  },
  employeeName: {
    ...TYPOGRAPHY.heading,
  },
  employeeRole: {
    ...TYPOGRAPHY.body,
    fontSize: 13,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.border,
  },
  detailGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  detailItem: {
    gap: 4,
  },
  detailLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
    letterSpacing: 0.5,
  },
  detailValue: {
    ...TYPOGRAPHY.mono,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  qrCard: {
    gap: SPACING.md,
  },
  qrHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  qrTitle: {
    ...TYPOGRAPHY.heading,
  },
  qrFrame: {
    alignSelf: 'center',
    padding: SPACING.lg,
    backgroundColor: COLORS.white,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  progressTrack: {
    height: 6,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.border,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: RADIUS.full,
  },
  timestampsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  timeBlock: {
    gap: 2,
  },
  timeBlockRight: {
    alignItems: 'flex-end',
    gap: 2,
  },
  timeLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textMuted,
    letterSpacing: 0.5,
  },
  timeValue: {
    ...TYPOGRAPHY.mono,
    color: COLORS.textPrimary,
  },
  securityNote: {
    ...TYPOGRAPHY.caption,
    textAlign: 'center',
    lineHeight: 17,
  },
});
