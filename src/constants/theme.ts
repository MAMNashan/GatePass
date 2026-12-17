import { Platform, ViewStyle } from 'react-native';

/**
 * GatePass design tokens — enterprise access-control palette.
 * Midnight slate = brand/security, royal blue = actions,
 * emerald = allowed, amber = caution, red = denied/emergency.
 * Every text colour meets WCAG AA (4.5:1) on its intended surface.
 * `brandNavy` must stay in sync with ios/GatePass/LaunchScreen.storyboard.
 */
export const COLORS = {
  // Brand (dark surfaces)
  brandNavy: '#091326',
  brandNavySoft: '#16223A',
  brandBlue: '#1D4ED8',
  brandAccent: '#60A5FA',
  brandAccentTint: 'rgba(96, 165, 250, 0.16)',
  brandGreen: '#34D399',
  brandGreenTint: 'rgba(52, 211, 153, 0.16)',

  // Surfaces
  background: '#F4F6FA',
  surface: '#FFFFFF',
  surfaceAlt: '#F8FAFC',
  navy: '#0F172A',
  border: '#E2E8F0',
  borderStrong: '#CBD5E1',

  // Text
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#5F6E84',
  textOnDark: '#FFFFFF',
  textOnDarkMuted: '#94A3B8',

  // Actions
  primary: '#1D4ED8',
  primaryPressed: '#1E40AF',
  primaryLight: '#EFF4FF',
  primaryBorder: '#BFDBFE',

  // Status
  success: '#047857',
  successDark: '#065F46',
  successLight: '#ECFDF5',
  successBorder: '#A7F3D0',
  danger: '#D02222',
  dangerDark: '#B91C1C',
  dangerDeep: '#7F1D1D',
  dangerLight: '#FEF2F2',
  dangerBorder: '#FECACA',
  warning: '#B45309',
  warningLight: '#FFFBEB',
  warningBorder: '#FDE68A',

  white: '#FFFFFF',
  black: '#000000',
  overlayBackdrop: 'rgba(9, 19, 38, 0.72)',
  overlaySoft: 'rgba(9, 19, 38, 0.18)',
  hairlineOnDark: 'rgba(255, 255, 255, 0.14)',
  overlayScrim: 'rgba(9, 19, 38, 0.36)',
} as const;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 40,
} as const;

export const RADIUS = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 999,
} as const;

const MONO_FONT = Platform.select({ ios: 'Menlo', android: 'monospace' });

/** Type scale: each step has a fixed size, weight and line height. */
export const TYPOGRAPHY = {
  display: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '800' as const,
    color: COLORS.textPrimary,
    letterSpacing: -0.5,
  },
  title: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
    letterSpacing: -0.3,
  },
  heading: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
    letterSpacing: -0.2,
  },
  subheading: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600' as const,
    color: COLORS.textPrimary,
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '400' as const,
    color: COLORS.textSecondary,
  },
  label: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600' as const,
    color: COLORS.textSecondary,
  },
  caption: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500' as const,
    color: COLORS.textMuted,
  },
  overline: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700' as const,
    color: COLORS.textMuted,
    letterSpacing: 1,
    textTransform: 'uppercase' as const,
  },
  /** IDs and codes: system font, wide tracking, even-width digits. */
  identifier: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '700' as const,
    letterSpacing: 1.6,
    fontVariant: ['tabular-nums' as const],
    color: COLORS.textPrimary,
  },
  mono: {
    fontFamily: MONO_FONT,
    fontSize: 13,
    fontWeight: '600' as const,
  },
};

export const CARD_SHADOW: ViewStyle = Platform.select({
  ios: {
    shadowColor: COLORS.navy,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
  },
  android: {
    elevation: 2,
  },
  default: {},
});

export const FLOATING_SHADOW: ViewStyle = Platform.select({
  ios: {
    shadowColor: COLORS.navy,
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
  },
  android: {
    elevation: 8,
  },
  default: {},
});

export const SHEET_SHADOW: ViewStyle = Platform.select({
  ios: {
    shadowColor: COLORS.navy,
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.12,
    shadowRadius: 24,
  },
  android: {
    elevation: 16,
  },
  default: {},
});

/** Shared surface presets so every card and grouped list looks the same. */
export const SURFACES: Record<'card' | 'section', ViewStyle> = {
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    ...CARD_SHADOW,
  },
  section: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.lg,
    ...CARD_SHADOW,
  },
};

/** Glass CTA: royal-blue gradient base, white sheen and highlight border. */
export const GLASS = {
  gradientStart: '#3B6CF6',
  gradientMid: COLORS.primary,
  gradientEnd: COLORS.primaryPressed,
  sheen: '#FFFFFF',
  sheenOpacity: 0.28,
  border: 'rgba(255, 255, 255, 0.34)',
  innerHighlight: 'rgba(255, 255, 255, 0.45)',
  pressedOverlay: 'rgba(9, 19, 38, 0.18)',
} as const;

/** Floating glass sheet: translucent white, cool tint sheen, bright edge. */
export const GLASS_SHEET = {
  surface: 'rgba(255, 255, 255, 0.9)',
  tint: '#EAF0FF',
  tintOpacity: 0.9,
  border: 'rgba(255, 255, 255, 0.85)',
  closeButton: 'rgba(15, 23, 42, 0.06)',
  radius: 28,
} as const;

export const GLOW_SHADOW: ViewStyle = Platform.select({
  ios: {
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.32,
    shadowRadius: 18,
  },
  android: {
    elevation: 6,
  },
  default: {},
});
