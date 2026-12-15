import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import Svg, { Circle } from 'react-native-svg';
import { CustomButton } from '../components/custom-button';
import { CustomCard } from '../components/custom-card';
import { GatePassWordmark } from '../components/gate-pass-logo';
import { Icon } from '../components/icon';
import { ScreenHeader } from '../components/screen-header';
import { StatusBadge } from '../components/status-badge';
import { APP_CONFIG } from '../constants/config';
import {
  CARD_SHADOW,
  COLORS,
  RADIUS,
  SPACING,
  TYPOGRAPHY,
} from '../constants/theme';
import { useAlarmStore } from '../store/use-alarm-store';
import { useGateStore } from '../store/use-gate-store';
import { MqttConnectionStatus, QrPassPayload } from '../types/gatepass';
import { formatTime, getRemainingSeconds } from '../utils/date-formatter';
import { createQrPassPayload } from '../utils/qr-validator';

const VALIDITY_SECONDS = Math.ceil(APP_CONFIG.QR_VALIDITY_MS / 1000);
const RING_SIZE = 56;
const RING_STROKE = 5;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function getSafetyBadge(status: MqttConnectionStatus) {
  if (status === 'connected') {
    return { label: 'Alerts live', tone: 'success' as const };
  }
  if (status === 'connecting' || status === 'reconnecting') {
    return { label: 'Connecting', tone: 'warning' as const };
  }
  return { label: 'Alerts offline', tone: 'neutral' as const };
}

export function WorkerPassScreen() {
  const { width } = useWindowDimensions();
  const currentWorker = useGateStore(state => state.currentWorker);
  const attendanceStatus = useGateStore(
    state =>
      state.attendanceByWorker[state.currentWorker.workerId] ?? 'CHECKED_OUT',
  );
  const mqttStatus = useAlarmStore(state => state.mqttStatus);

  const [payload, setPayload] = useState<QrPassPayload>(() =>
    createQrPassPayload(currentWorker.workerId, currentWorker.siteId),
  );
  const [secondsLeft, setSecondsLeft] = useState<number>(VALIDITY_SECONDS);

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

  // Tick a few times per second: update the countdown, and issue a new pass
  // as soon as the current one expires.
  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now();
      if (now >= payload.expiresAt) {
        regeneratePass();
      } else {
        setSecondsLeft(getRemainingSeconds(payload.expiresAt, now));
      }
    }, APP_CONFIG.QR_REFRESH_TICK_MS);

    return () => clearInterval(interval);
  }, [payload.expiresAt, regeneratePass]);

  const serializedQr = useMemo(() => JSON.stringify(payload), [payload]);
  const progress = Math.max(0, Math.min(1, secondsLeft / VALIDITY_SECONDS));
  const isExpiringSoon = secondsLeft <= 7;
  const ringColor = isExpiringSoon ? COLORS.warning : COLORS.primary;

  // QR fills the card on small and large iPhones alike.
  const qrSize = Math.min(Math.max(width - 140, 180), 250);

  const initials = currentWorker.name
    .replace('(Sample)', '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? '')
    .join('');

  const isCheckedIn = attendanceStatus === 'CHECKED_IN';
  const safety = getSafetyBadge(mqttStatus);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <ScreenHeader
        title="My Pass"
        subtitle="Show this at the site gate"
        right={<StatusBadge label={safety.label} tone={safety.tone} />}
      />

      <View style={styles.passCard}>
        {/* Navy identity section */}
        <View style={styles.identity}>
          <View style={styles.identityTop}>
            <GatePassWordmark size={22} tone="light" />
            <View style={styles.siteChip}>
              <Icon name="mapPin" size={13} color={COLORS.brandCyan} />
              <Text style={styles.siteChipText}>{currentWorker.siteId}</Text>
            </View>
          </View>

          <View style={styles.profileRow}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initials || 'GP'}</Text>
            </View>
            <View style={styles.profileMeta}>
              <Text style={styles.employeeName} numberOfLines={1}>
                {currentWorker.name}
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
          <View
            style={styles.qrFrame}
            accessibilityLabel="Worker access QR code"
          >
            <QRCode
              value={serializedQr}
              size={qrSize}
              backgroundColor={COLORS.white}
              color={COLORS.brandNavy}
              ecl="M"
            />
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

            <CustomButton
              title="Refresh"
              icon="refresh"
              variant="ghost"
              size="sm"
              onPress={regeneratePass}
              accessibilityLabel="Refresh QR code now"
            />
          </View>
        </View>
      </View>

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
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
  },
  siteChipText: {
    ...TYPOGRAPHY.mono,
    fontSize: 12,
    color: COLORS.brandCyan,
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
    backgroundColor: COLORS.brandNavySoft,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.white,
  },
  profileMeta: {
    flex: 1,
    gap: 2,
  },
  employeeName: {
    fontSize: 19,
    fontWeight: '700',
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
    color: COLORS.textOnDarkMuted,
  },
  idValue: {
    ...TYPOGRAPHY.mono,
    fontSize: 18,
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
    backgroundColor: 'rgba(52, 211, 153, 0.16)',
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
    gap: SPACING.lg,
    alignItems: 'center',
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
});
