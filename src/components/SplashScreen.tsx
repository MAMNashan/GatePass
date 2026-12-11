import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text } from 'react-native';
import { COLORS } from '../constants/theme';
import { GatePassLogo } from './GatePassLogo';

/** Must match the logo size in ios/GatePass/LaunchScreen.storyboard. */
export const SPLASH_LOGO_SIZE = 112;
/** Shortest time the splash stays, so the animation never looks like a flicker. */
const MIN_VISIBLE_MS = 900;

interface SplashScreenProps {
  /** True once the app is ready (saved data loaded). */
  isReady: boolean;
  onFinish: () => void;
}

/**
 * Animated continuation of the native iOS launch screen.
 * The native screen shows the same logo in the same spot, so the hand-over
 * is invisible; then the name fades in and the whole splash fades out as soon
 * as the app is ready (no artificial long delay).
 */
export function SplashScreen({ isReady, onFinish }: SplashScreenProps) {
  const textIn = useRef(new Animated.Value(0)).current;
  const exit = useRef(new Animated.Value(0)).current;
  const [minTimeDone, setMinTimeDone] = useState(false);

  useEffect(() => {
    Animated.timing(textIn, {
      toValue: 1,
      duration: 450,
      delay: 120,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
    const timer = setTimeout(() => setMinTimeDone(true), MIN_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [textIn]);

  useEffect(() => {
    if (!isReady || !minTimeDone) {
      return;
    }
    Animated.timing(exit, {
      toValue: 1,
      duration: 320,
      easing: Easing.in(Easing.quad),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) {
        onFinish();
      }
    });
  }, [exit, isReady, minTimeDone, onFinish]);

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
      <Animated.View
        style={{
          transform: [
            {
              scale: exit.interpolate({
                inputRange: [0, 1],
                outputRange: [1, 1.12],
              }),
            },
          ],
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
          Gate<Text style={styles.nameAccent}>Pass</Text>
        </Text>
        <Text style={styles.tagline}>Secure site access</Text>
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
  textBlock: {
    position: 'absolute',
    top: '50%',
    marginTop: SPLASH_LOGO_SIZE / 2 + 20,
    alignItems: 'center',
    gap: 6,
  },
  name: {
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -0.8,
    color: COLORS.white,
  },
  nameAccent: {
    color: COLORS.brandCyan,
  },
  tagline: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 2,
    textTransform: 'uppercase',
    color: COLORS.textOnDarkMuted,
  },
});
