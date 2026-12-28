import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  COLORS,
  RADIUS,
  SHEET_SHADOW,
  SPACING,
  TYPOGRAPHY,
} from '../constants/theme';
import { ScanFeedback } from '../types/gatepass';
import { cleanWorkerName } from '../utils/attendance-summary';
import { formatTime } from '../utils/date-formatter';
import { AppButton } from './app-button';
import { Icon, IconName } from './icon';
import { AvatarIndicator, WorkerAvatar } from './worker-avatar';

interface ResultStyle {
  title: string;
  color: string;
  icon: IconName;
  indicator: AvatarIndicator;
}

function getResultStyle({ status, action }: ScanFeedback): ResultStyle {
  if (status === 'DENIED') {
    return {
      title: 'DENIED',
      color: COLORS.danger,
      icon: 'x',
      indicator: 'DENIED',
    };
  }
  if (action === 'CHECK_IN') {
    return {
      title: 'CHECKED IN',
      color: COLORS.success,
      icon: 'checkIn',
      indicator: 'CHECK_IN',
    };
  }
  if (action === 'CHECK_OUT') {
    return {
      title: 'CHECKED OUT',
      color: COLORS.primary,
      icon: 'checkOut',
      indicator: 'CHECK_OUT',
    };
  }
  // Evacuation passes mark a worker safe without checking them in or out.
  return {
    title: 'MARKED SAFE',
    color: COLORS.success,
    icon: 'shield',
    indicator: 'SAFE',
  };
}

interface ScanResultPopupProps {
  feedback: ScanFeedback;
  onScanNext: () => void;
  onDismiss: () => void;
}

/**
 * Floating result of the latest scan or manual check. Not a Modal, so the
 * camera and the rest of the screen stay usable. Give it a new `key` for each
 * result to replay the entrance.
 */
export function ScanResultPopup({
  feedback,
  onScanNext,
  onDismiss,
}: ScanResultPopupProps) {
  const appear = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.spring(appear, {
      toValue: 1,
      friction: 8,
      tension: 90,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [appear]);

  const { title, color, icon, indicator } = getResultStyle(feedback);
  const name = cleanWorkerName(feedback.workerName ?? '');
  const message =
    feedback.status === 'DENIED' ? feedback.reason : feedback.headline;

  return (
    <View pointerEvents="box-none" style={styles.overlay}>
      <Animated.View
        accessibilityLiveRegion="assertive"
        testID="scan-result-popup"
        style={[
          styles.card,
          {
            opacity: appear,
            transform: [
              {
                translateY: appear.interpolate({
                  inputRange: [0, 1],
                  outputRange: [32, 0],
                }),
              },
            ],
          },
        ]}
      >
        <View style={[styles.header, { backgroundColor: color }]}>
          <Icon name={icon} size={20} color={COLORS.white} strokeWidth={2.6} />
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss scan result"
            hitSlop={12}
            onPress={onDismiss}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <Icon name="x" size={20} color={COLORS.white} />
          </Pressable>
        </View>

        <View style={styles.body}>
          {message ? (
            <Text style={[styles.message, { color }]}>{message}</Text>
          ) : null}
          <View style={styles.worker}>
            <WorkerAvatar name={name} indicator={indicator} size={60} />
            <View style={styles.copy}>
              <Text style={styles.name} numberOfLines={1}>
                {name || 'Unknown worker'}
              </Text>
              <Text style={styles.meta} numberOfLines={1}>
                {`${feedback.workerId ?? 'No worker ID'} · ${
                  feedback.siteId ?? 'No site'
                }`}
              </Text>
              <Text style={styles.meta}>{formatTime(feedback.scannedAt)}</Text>
            </View>
          </View>
          <AppButton
            label="Scan next pass"
            icon="scan"
            size="md"
            onPress={onScanNext}
          />
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'flex-end',
    padding: SPACING.md,
  },
  card: {
    borderRadius: RADIUS.xl,
    backgroundColor: COLORS.surface,
    ...SHEET_SHADOW,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
  },
  title: {
    ...TYPOGRAPHY.heading,
    flex: 1,
    color: COLORS.white,
    letterSpacing: 0.8,
  },
  body: {
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  message: {
    ...TYPOGRAPHY.subheading,
  },
  worker: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  copy: {
    flex: 1,
    gap: 2,
  },
  name: {
    ...TYPOGRAPHY.heading,
  },
  meta: {
    ...TYPOGRAPHY.label,
    fontVariant: ['tabular-nums'],
  },
  pressed: {
    opacity: 0.6,
  },
});
