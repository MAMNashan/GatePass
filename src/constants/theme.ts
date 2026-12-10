import { Platform, ViewStyle } from 'react-native';

export const COLORS = {
  background: '#F4F6F9',
  surface: '#FFFFFF',
  surfaceAlt: '#F8FAFC',
  navy: '#0F172A',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  primary: '#1D4ED8',
  primaryPressed: '#1E40AF',
  primaryLight: '#DBEAFE',
  success: '#15803D',
  successLight: '#DCFCE7',
  successBorder: '#86EFAC',
  danger: '#B91C1C',
  dangerDark: '#991B1B',
  dangerLight: '#FEE2E2',
  dangerBorder: '#FCA5A5',
  warning: '#B45309',
  warningLight: '#FEF3C7',
  warningBorder: '#FCD34D',
  border: '#E2E8F0',
  white: '#FFFFFF',
  black: '#000000',
  overlayBackdrop: 'rgba(15, 23, 42, 0.72)',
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
  full: 999,
} as const;

export const TYPOGRAPHY = {
  title: {
    fontSize: 22,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
    letterSpacing: -0.3,
  },
  heading: {
    fontSize: 18,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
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
  },
  caption: {
    fontSize: 12,
    fontWeight: '500' as const,
    color: COLORS.textMuted,
  },
  mono: {
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace' }),
    fontSize: 13,
    fontWeight: '600' as const,
  },
};

export const CARD_SHADOW: ViewStyle = Platform.select({
  ios: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
  },
  android: {
    elevation: 2,
  },
  default: {},
});
