import React, { useEffect, useRef } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';

const RETICLE_SIZE = 220;
const CORNER = 36;
const CORNER_WIDTH = 4;
const SWEEP_MS = 2200;

interface ScanReticleProps {
  /** True while a scanned pass is being checked; pauses the sweep. */
  isLocked: boolean;
}

/**
 * Viewfinder overlay: status chip, corner brackets and a sweeping scan
 * line. The sweep pauses while a pass is checked and when Reduce Motion is on.
 */
export function ScanReticle({ isLocked }: ScanReticleProps) {
  const sweep = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let isMounted = true;
    let running: Animated.CompositeAnimation | null = null;

    if (isLocked) {
      return;
    }

    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then(reduceMotion => {
        if (!isMounted || reduceMotion) {
          return;
        }
        running = Animated.parallel([
          Animated.loop(
            Animated.sequence([
              Animated.timing(sweep, {
                toValue: 1,
                duration: SWEEP_MS,
                easing: Easing.inOut(Easing.quad),
                useNativeDriver: true,
              }),
              Animated.timing(sweep, {
                toValue: 0,
                duration: SWEEP_MS,
                easing: Easing.inOut(Easing.quad),
                useNativeDriver: true,
              }),
            ]),
          ),
          Animated.loop(
            Animated.sequence([
              Animated.timing(pulse, {
                toValue: 1,
                duration: 700,
                useNativeDriver: true,
              }),
              Animated.timing(pulse, {
                toValue: 0,
                duration: 700,
                useNativeDriver: true,
              }),
            ]),
          ),
        ]);
        running.start();
      });

    return () => {
      isMounted = false;
      running?.stop();
    };
  }, [isLocked, pulse, sweep]);

  const dotStyle = {
    backgroundColor: isLocked ? COLORS.warningBorder : COLORS.brandGreen,
    opacity: isLocked
      ? 1
      : pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 0.35] }),
  };

  return (
    <View pointerEvents="none" style={styles.overlay}>
      <View style={styles.chip}>
        <Animated.View style={[styles.dot, dotStyle]} />
        <Text style={styles.chipText}>
          {isLocked ? 'Checking pass…' : 'Scanning'}
        </Text>
      </View>

      <View style={styles.reticle}>
        <View style={[styles.corner, styles.cornerTL]} />
        <View style={[styles.corner, styles.cornerTR]} />
        <View style={[styles.corner, styles.cornerBL]} />
        <View style={[styles.corner, styles.cornerBR]} />
        {isLocked ? null : (
          <Animated.View
            style={[
              styles.scanLine,
              {
                transform: [
                  {
                    translateY: sweep.interpolate({
                      inputRange: [0, 1],
                      outputRange: [SPACING.lg, RETICLE_SIZE - SPACING.lg],
                    }),
                  },
                ],
              },
            ]}
          />
        )}
      </View>

      <Text style={styles.hint}>Point at the worker’s QR pass</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.lg,
    backgroundColor: COLORS.overlaySoft,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.overlayBackdrop,
    borderWidth: 1,
    borderColor: COLORS.hairlineOnDark,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  chipText: {
    ...TYPOGRAPHY.label,
    fontSize: 12,
    color: COLORS.white,
  },
  reticle: {
    width: RETICLE_SIZE,
    height: RETICLE_SIZE,
  },
  corner: {
    position: 'absolute',
    width: CORNER,
    height: CORNER,
    borderColor: COLORS.white,
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: CORNER_WIDTH,
    borderLeftWidth: CORNER_WIDTH,
    borderTopLeftRadius: RADIUS.lg,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: CORNER_WIDTH,
    borderRightWidth: CORNER_WIDTH,
    borderTopRightRadius: RADIUS.lg,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: CORNER_WIDTH,
    borderLeftWidth: CORNER_WIDTH,
    borderBottomLeftRadius: RADIUS.lg,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: CORNER_WIDTH,
    borderRightWidth: CORNER_WIDTH,
    borderBottomRightRadius: RADIUS.lg,
  },
  scanLine: {
    position: 'absolute',
    top: 0,
    left: SPACING.md,
    right: SPACING.md,
    height: 2,
    borderRadius: 1,
    backgroundColor: COLORS.brandAccent,
    shadowColor: COLORS.brandAccent,
    shadowOpacity: 0.9,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  hint: {
    ...TYPOGRAPHY.label,
    color: COLORS.white,
    backgroundColor: COLORS.overlayBackdrop,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    overflow: 'hidden',
  },
});
