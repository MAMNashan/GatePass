import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { GatePassLogo } from './gate-pass-logo';

/** The native launch screen is plain navy, so this logo fades in from nothing. */
export const SPLASH_LOGO_SIZE = 112;
const PROGRESS_WIDTH = 72;
const GLOW_SIZE = SPLASH_LOGO_SIZE * 3;

interface AnimatedSplashScreenProps {
  /** True once the app is ready (saved data loaded). */
  isReady: boolean;
  onAnimationComplete: () => void;
}

export function AnimatedSplashScreen({
  isReady,
  onAnimationComplete,
}: AnimatedSplashScreenProps) {
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.8)).current;
  const textIn = useRef(new Animated.Value(0)).current;
  const exit = useRef(new Animated.Value(0)).current;
  const [entranceComplete, setEntranceComplete] = useState(false);

  useEffect(() => {
    const entranceAnimation = Animated.sequence([
      Animated.parallel([
        Animated.timing(logoOpacity, {
          toValue: 1,
          duration: 800,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(logoScale, {
          toValue: 1,
          duration: 800,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(textIn, {
        toValue: 1,
        duration: 600,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);

    entranceAnimation.start(({ finished }) => {
      if (finished) {
        setEntranceComplete(true);
      }
    });

    return () => entranceAnimation.stop();
  }, [logoOpacity, logoScale, textIn]);

  useEffect(() => {
    if (!isReady || !entranceComplete) {
      return;
    }

    Animated.timing(exit, {
      toValue: 1,
      duration: 250,
      easing: Easing.in(Easing.quad),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) {
        onAnimationComplete();
      }
    });
  }, [entranceComplete, exit, isReady, onAnimationComplete]);

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityLabel="GatePass is loading"
      style={[
        styles.container,
        {
          opacity: exit.interpolate({
            inputRange: [0, 1],
            outputRange: [1, 0],
          }),
        },
      ]}
    >
      {/* Soft royal-blue glow behind the logo */}
      <Animated.View style={[styles.glow, { opacity: logoOpacity }]}>
        <Svg width={GLOW_SIZE} height={GLOW_SIZE}>
          <Defs>
            <RadialGradient id="splashGlow" cx="50%" cy="50%" r="50%">
              <Stop
                offset="0"
                stopColor={COLORS.brandBlue}
                stopOpacity={0.35}
              />
              <Stop offset="1" stopColor={COLORS.brandBlue} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle
            cx={GLOW_SIZE / 2}
            cy={GLOW_SIZE / 2}
            r={GLOW_SIZE / 2}
            fill="url(#splashGlow)"
          />
        </Svg>
      </Animated.View>

      <Animated.View
        style={{
          opacity: logoOpacity,
          transform: [{ scale: logoScale }],
        }}
      >
        <GatePassLogo size={SPLASH_LOGO_SIZE} />
      </Animated.View>

      {/* Absolutely positioned so the logo stays exactly centred, like the native screen */}
      <Animated.View
        style={[
          styles.textBlock,
          {
            opacity: textIn,
            transform: [
              {
                translateY: textIn.interpolate({
                  inputRange: [0, 1],
                  outputRange: [12, 0],
                }),
              },
            ],
          },
        ]}
      >
        <Text style={styles.name}>
          GATE<Text style={styles.nameAccent}>PASS</Text>
        </Text>
        <Text style={styles.tagline}>SMART SITE ACCESS</Text>
        <View style={styles.progressTrack}>
          <Animated.View
            style={[
              styles.progressFill,
              {
                transform: [
                  {
                    translateX: textIn.interpolate({
                      inputRange: [0, 1],
                      outputRange: [-PROGRESS_WIDTH, 0],
                    }),
                  },
                ],
              },
            ]}
          />
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    backgroundColor: COLORS.brandNavy,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 100,
  },
  glow: {
    position: 'absolute',
    width: GLOW_SIZE,
    height: GLOW_SIZE,
  },
  textBlock: {
    position: 'absolute',
    top: '50%',
    marginTop: SPLASH_LOGO_SIZE / 2 + 20,
    alignItems: 'center',
    gap: SPACING.sm,
  },
  name: {
    ...TYPOGRAPHY.display,
    fontSize: 32,
    lineHeight: 40,
    letterSpacing: 1.4,
    color: COLORS.textOnDark,
  },
  nameAccent: {
    color: COLORS.brandAccent,
  },
  tagline: {
    ...TYPOGRAPHY.overline,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 2.4,
    color: COLORS.textOnDarkMuted,
  },
  progressTrack: {
    width: PROGRESS_WIDTH,
    height: 3,
    marginTop: SPACING.md,
    borderRadius: RADIUS.full,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    overflow: 'hidden',
  },
  progressFill: {
    width: PROGRESS_WIDTH,
    height: 3,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.brandAccent,
  },
});
