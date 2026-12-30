import React, { useCallback, useId, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { AppButton } from '../components/app-button';
import { BottomSheet } from '../components/bottom-sheet';
import { Icon, IconName } from '../components/icon';
import { NewVisitorFlow } from '../components/new-visitor-flow';
import { PreRegisteredFlow } from '../components/pre-registered-flow';
import { VisitorInfoRows } from '../components/visitor-info-rows';
import { VisitorKioskShell } from '../components/visitor-kiosk-shell';
import { VisitorSignOutFlow } from '../components/visitor-sign-out-flow';
import { APP_CONFIG } from '../constants/config';
import {
  CARD_SHADOW,
  COLORS,
  GLASS,
  GLOW_SHADOW,
  RADIUS,
  SPACING,
  SURFACES,
  TYPOGRAPHY,
} from '../constants/theme';
import { SITE_CONTACT } from '../constants/visitor-config';
import { useTabletLandscapeLock } from '../hooks/use-tablet-landscape-lock';
import { useTabletLayout } from '../hooks/use-tablet-layout';
import { useVisitorStore } from '../store/use-visitor-store';

type KioskFlow = 'new-visitor' | 'pre-registered' | 'sign-out';

interface KioskAction {
  id: KioskFlow | 'help';
  title: string;
  description: string;
  icon: IconName;
  primary?: boolean;
  iconBg?: string;
  iconBorder?: string;
  iconColor?: string;
}

const ACTIONS: readonly KioskAction[] = [
  {
    id: 'new-visitor',
    title: 'New Visitor',
    description: 'Check in as an individual or group and get your QR badge',
    icon: 'userPlus',
    primary: true,
  },
  {
    id: 'pre-registered',
    title: 'Pre-registered',
    description: 'Look up your visit by booking code, phone, or email',
    icon: 'calendarCheck',
    iconBg: COLORS.primaryLight,
    iconBorder: COLORS.primaryBorder,
    iconColor: COLORS.primary,
  },
  {
    id: 'sign-out',
    title: 'Sign Out',
    description: 'Check out using your pass ID or mobile number',
    icon: 'checkOut',
    iconBg: COLORS.surfaceAlt,
    iconBorder: COLORS.border,
    iconColor: COLORS.brandNavy,
  },
  {
    id: 'help',
    title: 'Help',
    description: 'Reception desk contact & emergency guidance',
    icon: 'help',
    iconBg: COLORS.successLight,
    iconBorder: COLORS.successBorder,
    iconColor: COLORS.success,
  },
];

interface VisitorKioskScreenProps {
  /** Leaves Visitor Kiosk mode and returns to the welcome screen. */
  onExit: () => void;
}

export function VisitorKioskScreen({ onExit }: VisitorKioskScreenProps) {
  useTabletLandscapeLock(true);
  const { isTablet, sectionGap, cardPadding, minTouchTarget } =
    useTabletLayout();
  const [flow, setFlow] = useState<KioskFlow | null>(null);
  const [isHelpVisible, setIsHelpVisible] = useState(false);
  const visits = useVisitorStore(state => state.visits);
  const bookings = useVisitorStore(state => state.bookings);
  const goHome = useCallback(() => setFlow(null), []);
  const gradientKey = useId().replace(/[^a-zA-Z0-9]/g, '');

  const pendingPreRegisteredCount = useMemo(() => {
    const usedBookingCodes = new Set(
      visits
        .map(visit => visit.bookingCode)
        .filter((code): code is string => code !== null),
    );
    return bookings.filter(
      booking => !usedBookingCodes.has(booking.bookingCode),
    ).length;
  }, [visits, bookings]);

  // Each sub-flow owns its local form state, so leaving resets entered fields.
  switch (flow) {
    case 'new-visitor':
      return <NewVisitorFlow onExit={goHome} />;
    case 'pre-registered':
      return <PreRegisteredFlow onExit={goHome} />;
    case 'sign-out':
      return <VisitorSignOutFlow onExit={goHome} />;
    default:
      break;
  }

  return (
    <>
      <VisitorKioskShell
        isHub
        eyebrow={`WELCOME · ${APP_CONFIG.CURRENT_SITE_ID}`}
        title="Welcome to GatePass"
        description="Glad you’re here. Choose an option below to check in, confirm a booking, or sign out."
        onBack={onExit}
      >
        <View
          style={[
            styles.grid,
            isTablet && styles.gridTablet,
            { gap: sectionGap },
          ]}
        >
          {ACTIONS.map(
            ({
              id,
              title,
              description,
              icon,
              primary,
              iconBg,
              iconBorder,
              iconColor,
            }) => {
              const baseId = `hubCardBase${gradientKey}`;
              const sheenId = `hubCardSheen${gradientKey}`;
              const preRegHint =
                id === 'pre-registered' && pendingPreRegisteredCount > 0
                  ? `${pendingPreRegisteredCount} today`
                  : null;

              return (
                <Pressable
                  key={id}
                  accessibilityRole="button"
                  accessibilityLabel={title}
                  accessibilityHint={description}
                  onPress={() =>
                    id === 'help' ? setIsHelpVisible(true) : setFlow(id)
                  }
                  style={({ pressed }) => [
                    styles.card,
                    primary && styles.primaryCard,
                    isTablet && styles.cardTablet,
                    isTablet && { padding: cardPadding },
                    {
                      minHeight: isTablet ? 204 : Math.max(112, minTouchTarget),
                    },
                    isTablet && { padding: cardPadding },
                    {
                      minHeight: isTablet ? 204 : Math.max(112, minTouchTarget),
                    },
                    pressed && styles.pressed,
                  ]}
                >
                  {primary ? (
                    <View pointerEvents="none" style={styles.primaryGradient}>
                      <Svg
                        width="100%"
                        height="100%"
                        preserveAspectRatio="none"
                      >
                        <Defs>
                          <LinearGradient
                            id={baseId}
                            x1="0"
                            y1="0"
                            x2="1"
                            y2="1"
                          >
                            <Stop offset="0" stopColor={GLASS.gradientStart} />
                            <Stop offset="0.55" stopColor={GLASS.gradientMid} />
                            <Stop offset="1" stopColor={GLASS.gradientEnd} />
                          </LinearGradient>
                          <LinearGradient
                            id={sheenId}
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <Stop
                              offset="0"
                              stopColor={GLASS.sheen}
                              stopOpacity={0.22}
                            />
                            <Stop
                              offset="1"
                              stopColor={GLASS.sheen}
                              stopOpacity={0}
                            />
                          </LinearGradient>
                        </Defs>
                        <Rect
                          width="100%"
                          height="100%"
                          fill={`url(#${baseId})`}
                        />
                        <Rect
                          width="100%"
                          height="48%"
                          fill={`url(#${sheenId})`}
                        />
                      </Svg>
                    </View>
                  ) : null}

                  <View
                    style={[
                      styles.cardHeader,
                      !isTablet && styles.cardHeaderPhone,
                    ]}
                  >
                    <View
                      style={[
                        styles.iconTile,
                        isTablet && styles.iconTileTablet,
                        primary
                          ? styles.primaryIconTile
                          : {
                              backgroundColor: iconBg ?? COLORS.primaryLight,
                              borderColor: iconBorder ?? COLORS.border,
                            },
                      ]}
                    >
                      <Icon
                        name={icon}
                        size={isTablet ? 30 : 24}
                        color={
                          primary ? COLORS.white : iconColor ?? COLORS.primary
                        }
                      />
                    </View>
                    {isTablet && preRegHint ? (
                      <Text style={styles.preRegMeta}>{preRegHint}</Text>
                    ) : null}
                  </View>

                  <View style={[styles.cardCopy, !isTablet && styles.flex]}>
                    <Text
                      style={[
                        styles.cardTitle,
                        isTablet && styles.cardTitleTablet,
                        primary && styles.primaryText,
                      ]}
                    >
                      {title}
                    </Text>
                    <Text
                      style={[
                        styles.cardDescription,
                        primary && styles.primaryDescription,
                      ]}
                    >
                      {description}
                    </Text>
                  </View>

                  {isTablet ? (
                    <View
                      style={[
                        styles.tabletFooter,
                        primary && styles.tabletFooterPrimary,
                      ]}
                    >
                      <Text
                        style={[
                          styles.tabletActionLink,
                          primary && styles.primaryText,
                        ]}
                      >
                        {primary
                          ? 'Begin check-in'
                          : id === 'help'
                          ? 'View guidance'
                          : 'Continue'}
                      </Text>
                      <Icon
                        name="chevronRight"
                        size={18}
                        color={primary ? COLORS.white : COLORS.primary}
                      />
                    </View>
                  ) : (
                    <View style={styles.phoneTrailing}>
                      {preRegHint ? (
                        <Text style={styles.preRegMeta}>{preRegHint}</Text>
                      ) : null}
                      <Icon
                        name="chevronRight"
                        size={20}
                        color={primary ? COLORS.white : COLORS.textMuted}
                      />
                    </View>
                  )}
                </Pressable>
              );
            },
          )}
        </View>

        <View style={styles.groundedFooter}>
          <Icon name="shield" size={14} color={COLORS.textMuted} />
          <Text style={styles.groundedFooterText}>
            Secured by GatePass · Need assistance? Tap Help
          </Text>
        </View>
      </VisitorKioskShell>

      <BottomSheet
        visible={isHelpVisible}
        onClose={() => setIsHelpVisible(false)}
        title="Visitor Assistance & Safety"
        testID="visitor-help-sheet"
      >
        <Text style={styles.helpText}>
          Our reception team can assist with check-in, host contact, group
          arrivals, or signing out.
        </Text>
        <VisitorInfoRows
          rows={[
            { label: 'Site', value: APP_CONFIG.CURRENT_SITE_ID },
            { label: 'Reception', value: SITE_CONTACT.reception },
            { label: 'Phone', value: SITE_CONTACT.phone },
            { label: 'Hours', value: SITE_CONTACT.hours },
          ]}
        />
        <View style={styles.emergencyCallout}>
          <View style={styles.emergencyHeader}>
            <Icon name="siren" size={18} color={COLORS.danger} />
            <Text style={styles.emergencyTitle}>
              Emergency & Evacuation Notice
            </Text>
          </View>
          <Text style={styles.emergencyBody}>
            If the site evacuation alarm sounds, leave immediately via the
            nearest marked exit and assemble at {SITE_CONTACT.assemblyPoint}.
          </Text>
        </View>
        <AppButton
          label="Got it"
          variant="glass"
          onPress={() => setIsHelpVisible(false)}
        />
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  grid: {
    gap: SPACING.lg,
  },
  gridTablet: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.lg,
  },
  card: {
    ...SURFACES.card,
    minHeight: 112,
    paddingHorizontal: SPACING.lg + 2,
    paddingVertical: SPACING.lg + 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.lg,
    borderRadius: RADIUS.lg + 2,
    overflow: 'hidden',
    ...CARD_SHADOW,
  },
  primaryCard: {
    backgroundColor: COLORS.primary,
    borderColor: GLASS.border,
    ...GLOW_SHADOW,
  },
  primaryGradient: {
    ...StyleSheet.absoluteFill,
  },
  cardTablet: {
    flexGrow: 1,
    flexBasis: '46%',
    minHeight: 204,
    flexDirection: 'column',
    alignItems: 'stretch',
    justifyContent: 'space-between',
    padding: SPACING.xl,
    borderRadius: RADIUS.xl,
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.985 }],
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  cardHeaderPhone: {
    alignItems: 'center',
  },
  iconTile: {
    width: 54,
    height: 54,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconTileTablet: {
    width: 64,
    height: 64,
    borderRadius: RADIUS.lg,
  },
  primaryIconTile: {
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    borderColor: 'rgba(255, 255, 255, 0.28)',
  },
  cardCopy: {
    gap: SPACING.xs,
  },
  cardTitle: {
    ...TYPOGRAPHY.heading,
    color: COLORS.brandNavy,
  },
  cardTitleTablet: {
    ...TYPOGRAPHY.title,
    color: COLORS.brandNavy,
  },
  phoneTrailing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
    flexShrink: 0,
  },
  preRegMeta: {
    ...TYPOGRAPHY.caption,
    color: COLORS.primary,
    fontWeight: '600',
  },
  cardDescription: {
    ...TYPOGRAPHY.body,
    fontSize: 14,
    lineHeight: 20,
  },
  primaryText: {
    color: COLORS.white,
  },
  primaryDescription: {
    color: 'rgba(255, 255, 255, 0.88)',
  },
  tabletFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  tabletFooterPrimary: {
    borderTopColor: 'rgba(255, 255, 255, 0.22)',
  },
  tabletActionLink: {
    ...TYPOGRAPHY.label,
    color: COLORS.primary,
    fontWeight: '700',
  },
  groundedFooter: {
    marginTop: 'auto',
    paddingTop: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs + 2,
  },
  groundedFooterText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textMuted,
    textAlign: 'center',
  },
  helpText: {
    ...TYPOGRAPHY.body,
  },
  emergencyCallout: {
    padding: SPACING.md + 2,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.dangerLight,
    borderWidth: 1,
    borderColor: COLORS.dangerBorder,
    gap: SPACING.xs,
  },
  emergencyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
  },
  emergencyTitle: {
    ...TYPOGRAPHY.subheading,
    color: COLORS.dangerDeep,
  },
  emergencyBody: {
    ...TYPOGRAPHY.caption,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.dangerDark,
  },
});
