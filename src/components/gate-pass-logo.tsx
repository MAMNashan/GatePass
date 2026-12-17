import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { COLORS } from '../constants/theme';

/**
 * GatePass logo: a security shield with a gate doorway cut into it and a
 * green check ("access granted") inside the doorway.
 *
 * The same geometry (100 x 100 grid) is used by scripts/generate-icons.swift
 * to draw the iOS app icon and launch image, so keep them in sync.
 */
export const LOGO_PATHS = {
  shield: 'M50 6 L84 18 V46 C84 69 69 86 50 94 C31 86 16 69 16 46 V18 Z',
  doorway: 'M38 77 V50 A12 12 0 0 1 62 50 V77 Z',
  check: 'M43.5 61.5 L48.5 66.5 L57 57',
};

interface GatePassLogoProps {
  size?: number;
  /** "mark" = shield only, "tile" = shield on a navy rounded square. */
  variant?: 'mark' | 'tile';
}

export function GatePassLogo({
  size = 40,
  variant = 'mark',
}: GatePassLogoProps) {
  const isTile = variant === 'tile';

  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <LinearGradient id="gpShield" x1="0" y1="0" x2="0.6" y2="1">
          <Stop offset="0" stopColor="#4F8BFF" />
          <Stop offset="1" stopColor="#1E40AF" />
        </LinearGradient>
        <LinearGradient id="gpTile" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={COLORS.brandNavySoft} />
          <Stop offset="1" stopColor={COLORS.brandNavy} />
        </LinearGradient>
      </Defs>

      {isTile ? (
        <Rect width={100} height={100} rx={24} fill="url(#gpTile)" />
      ) : null}

      <Path
        d={LOGO_PATHS.shield}
        fill="url(#gpShield)"
        transform={isTile ? 'translate(14 14) scale(0.72)' : undefined}
      />
      <Path
        d={LOGO_PATHS.doorway}
        fill={COLORS.brandNavy}
        transform={isTile ? 'translate(14 14) scale(0.72)' : undefined}
      />
      <Path
        d={LOGO_PATHS.check}
        fill="none"
        stroke={COLORS.brandGreen}
        strokeWidth={5}
        strokeLinecap="round"
        strokeLinejoin="round"
        transform={isTile ? 'translate(14 14) scale(0.72)' : undefined}
      />
    </Svg>
  );
}

interface GatePassWordmarkProps {
  size?: number;
  tone?: 'dark' | 'light';
  /** "row" = logo beside the name, "stacked" = logo above the name. */
  layout?: 'row' | 'stacked';
}

/** Logo + "GatePass" name, for screen headers. */
export function GatePassWordmark({
  size = 28,
  tone = 'dark',
  layout = 'row',
}: GatePassWordmarkProps) {
  return (
    <View style={layout === 'stacked' ? styles.stacked : styles.row}>
      <GatePassLogo size={size} />
      <Text
        style={[
          styles.name,
          { fontSize: layout === 'stacked' ? size * 0.42 : size * 0.62 },
          tone === 'light' ? styles.light : styles.dark,
        ]}
      >
        Gate
        <Text style={tone === 'light' ? styles.accentLight : styles.accent}>
          Pass
        </Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stacked: {
    alignItems: 'center',
    gap: 10,
  },
  name: {
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  dark: {
    color: COLORS.brandNavy,
  },
  light: {
    color: COLORS.white,
  },
  accent: {
    color: COLORS.brandBlue,
  },
  accentLight: {
    color: COLORS.brandAccent,
  },
});
