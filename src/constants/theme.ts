import { Platform, ViewStyle } from 'react-native';

/**
 * GatePass design tokens.
 * Navy = security/brand, blue = actions, green = allowed, red = denied/emergency.
 */
export const COLORS = {
  // Brand
  brandNavy: '#0B1B3A',
  brandNavySoft: '#132A55',
  brandBlue: '#2563EB',
  brandCyan: '#38BDF8',
  brandGreen: '#34D399',

  // Surfaces
  background: '#F3F5F9',
  surface: '#FFFFFF',
  surfaceAlt: '#F7F9FC',
  navy: '#0B1B3A',
  border: '#E3E8F0',
  borderStrong: '#CBD5E1',

  // Text
  textPrimary: '#0B1B3A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  textOnDark: '#FFFFFF',
  textOnDarkMuted: '#A9B8D6',

  // Actions
  primary: '#2563EB',
  primaryPressed: '#1D4ED8',
  primaryLight: '#E0EAFF',

  // Status
  success: '#059669',
  successDark: '#047857',
  successLight: '#E7F8F1',
  successBorder: '#A7E9CF',
  danger: '#DC2626',
  dangerDark: '#B91C1C',
  dangerDeep: '#7F1D1D',
  dangerLight: '#FDECEC',
  dangerBorder: '#F8B4B4',
  warning: '#B45309',
  warningLight: '#FEF6E4',
  warningBorder: '#F7D58A',

  white: '#FFFFFF',
  black: '#000000',
  overlayBackdrop: 'rgba(11, 27, 58, 0.72)',
} as const;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const RADIUS = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  full: 999,
} as const;

const MONO_FONT = Platform.select({ ios: 'Menlo', android: 'monospace' });

export const TYPOGRAPHY = {
  display: {
    fontSize: 28,
    fontWeight: '800' as const,
    color: COLORS.textPrimary,
    letterSpacing: -0.6,
  },
  title: {
    fontSize: 24,
    fontWeight: '800' as const,
    color: COLORS.textPrimary,
    letterSpacing: -0.4,
  },
  heading: {
    fontSize: 18,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
    letterSpacing: -0.2,
  },
  subheading: {
    fontSize: 15,
    fontWeight: '600' as const,
    color: COLORS.textPrimary,
  },
  body: {
    fontSize: 14,
    fontWeight: '400' as const,
    color: COLORS.textSecondary,
    lineHeight: 20,
  },
  caption: {
    fontSize: 12,
    fontWeight: '500' as const,
    color: COLORS.textMuted,
  },
  overline: {
    fontSize: 11,
    fontWeight: '700' as const,
    color: COLORS.textMuted,
    letterSpacing: 0.8,
  },
  mono: {
    fontFamily: MONO_FONT,
    fontSize: 13,
    fontWeight: '600' as const,
  },
};

export const CARD_SHADOW: ViewStyle = Platform.select({
  ios: {
    shadowColor: '#0B1B3A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.07,
    shadowRadius: 16,
  },
  android: {
    elevation: 3,
  },
  default: {},
});

export const FLOATING_SHADOW: ViewStyle = Platform.select({
  ios: {
    shadowColor: '#0B1B3A',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
  },
  android: {
    elevation: 8,
  },
  default: {},
});
