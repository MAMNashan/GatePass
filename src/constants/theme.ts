import { Platform, ViewStyle } from 'react-native';

/**
 * GatePass design tokens.
 * Navy = security/brand, indigo = actions, green = allowed, red = denied/emergency.
 * `brandNavy` must stay in sync with ios/GatePass/LaunchScreen.storyboard.
 */
export const COLORS = {
  // Brand
  brandNavy: '#0B1B3A',
  brandNavySoft: '#16295A',
  brandBlue: '#3B5BDB',
  brandCyan: '#38BDF8',
  brandGreen: '#34D399',

  // Surfaces
  background: '#F5F7FB',
  surface: '#FFFFFF',
  surfaceAlt: '#F8FAFC',
  navy: '#0B1B3A',
  border: '#E2E8F0',
  borderStrong: '#CBD5E1',

  // Text
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  textOnDark: '#FFFFFF',
  textOnDarkMuted: '#A9B8D6',

  // Actions
  primary: '#3B5BDB',
  primaryPressed: '#2F4AC0',
  primaryLight: '#EDF1FF',
  primaryBorder: '#C7D2FE',

  // Status
  success: '#0E9F6E',
  successDark: '#057A55',
  successLight: '#E8F7F1',
  successBorder: '#A7E3CB',
  danger: '#D92D20',
  dangerDark: '#B42318',
  dangerDeep: '#7A271A',
  dangerLight: '#FEF1F0',
  dangerBorder: '#FBC7C2',
  warning: '#B7791F',
  warningLight: '#FEF7E6',
  warningBorder: '#F6D78F',

  white: '#FFFFFF',
  black: '#000000',
  overlayBackdrop: 'rgba(11, 27, 58, 0.72)',
  overlayScrim: 'rgba(15, 23, 42, 0.45)',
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

export const TYPOGRAPHY = {
  display: {
    fontSize: 30,
    fontWeight: '800' as const,
    color: COLORS.textPrimary,
    letterSpacing: -0.6,
  },
  title: {
    fontSize: 22,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
    letterSpacing: -0.4,
  },
  heading: {
    fontSize: 17,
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
    fontSize: 15,
    fontWeight: '400' as const,
    color: COLORS.textSecondary,
    lineHeight: 22,
  },
  label: {
    fontSize: 13,
    fontWeight: '600' as const,
    color: COLORS.textSecondary,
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
    letterSpacing: 1,
    textTransform: 'uppercase' as const,
  },
  mono: {
    fontFamily: MONO_FONT,
    fontSize: 13,
    fontWeight: '600' as const,
  },
};

export const CARD_SHADOW: ViewStyle = Platform.select({
  ios: {
    shadowColor: '#0F172A',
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
    shadowColor: '#0F172A',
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
    shadowColor: '#0F172A',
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
