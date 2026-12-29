import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, {
  Defs,
  G,
  Line,
  LinearGradient,
  Polygon,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import {
  CARD_SHADOW,
  COLORS,
  RADIUS,
  SPACING,
  TYPOGRAPHY,
} from '../constants/theme';
import { getVisitorSiteById, VISITOR_SITES } from '../constants/visitor-config';
import { useKioskLayout } from '../hooks/use-kiosk-layout';
import { SiteZone, SiteZoneCategory } from '../types/visitor';
import { AppButton } from './app-button';
import { CustomCard } from './custom-card';
import { Icon } from './icon';
import { VisitorInfoRows } from './visitor-info-rows';
import { VisitorKioskShell, VisitorStepProgress } from './visitor-kiosk-shell';

type ZoneFilter = 'all' | 'building' | 'access' | 'parking' | 'muster';

const ZONE_FILTERS: readonly { id: ZoneFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'building', label: 'Buildings' },
  { id: 'access', label: 'Gate & Reception' },
  { id: 'parking', label: 'Parking' },
  { id: 'muster', label: 'Muster' },
];

interface ZonePalette {
  top: string;
  left: string;
  right: string;
  stroke: string;
  label: string;
}

const ZONE_PALETTES: Record<SiteZoneCategory, ZonePalette> = {
  reception: {
    top: '#3B82F6',
    left: '#1D4ED8',
    right: '#1E40AF',
    stroke: '#93C5FD',
    label: '#FFFFFF',
  },
  building: {
    top: '#475569',
    left: '#1E293B',
    right: '#0F172A',
    stroke: '#94A3B8',
    label: '#FFFFFF',
  },
  entry: {
    top: '#F59E0B',
    left: '#D97706',
    right: '#B45309',
    stroke: '#FDE68A',
    label: '#FFFFFF',
  },
  parking: {
    top: '#CBD5E1',
    left: '#94A3B8',
    right: '#64748B',
    stroke: '#E2E8F0',
    label: '#0F172A',
  },
  muster: {
    top: '#10B981',
    left: '#059669',
    right: '#047857',
    stroke: '#A7F3D0',
    label: '#FFFFFF',
  },
};

function matchesZoneFilter(zone: SiteZone, filter: ZoneFilter): boolean {
  if (filter === 'all') {
    return true;
  }
  if (filter === 'access') {
    return zone.category === 'entry' || zone.category === 'reception';
  }
  return zone.category === filter;
}

/** Computes the 3 isometric prism face polygons (top, left, right) + shadow. */
function getIsometricPrism(zone: SiteZone, isSelected: boolean) {
  const halfW = zone.width / 2;
  const halfD = zone.depth / 2;
  const lift = isSelected ? 6 : 0;
  const baseY = zone.y - lift;
  const topY = baseY - zone.height;
  const cx = zone.x;

  // Diamond corners on top face: N, E, S, W
  const topN = `${cx},${topY - halfD}`;
  const topE = `${cx + halfW},${topY}`;
  const topS = `${cx},${topY + halfD}`;
  const topW = `${cx - halfW},${topY}`;

  // Bottom corners: E, S, W
  const botE = `${cx + halfW},${baseY}`;
  const botS = `${cx},${baseY + halfD}`;
  const botW = `${cx - halfW},${baseY}`;

  // Ground shadow footprint
  const shN = `${cx},${zone.y - halfD + 4}`;
  const shE = `${cx + halfW + 4},${zone.y + 4}`;
  const shS = `${cx},${zone.y + halfD + 6}`;
  const shW = `${cx - halfW - 2},${zone.y + 4}`;

  return {
    topPoints: `${topN} ${topE} ${topS} ${topW}`,
    leftPoints: `${topW} ${topS} ${botS} ${botW}`,
    rightPoints: `${topS} ${topE} ${botE} ${botS}`,
    shadowPoints: `${shN} ${shE} ${shS} ${shW}`,
    labelX: cx,
    labelY: topY + 4,
  };
}

interface VisitorSiteMapStepProps {
  progress: VisitorStepProgress;
  selectedSiteId: string;
  selectedZoneId: string;
  onSelectSite: (siteId: string) => void;
  onSelectZone: (zoneId: string) => void;
  onContinue: () => void;
  onBack: () => void;
}

export function VisitorSiteMapStep({
  progress,
  selectedSiteId,
  selectedZoneId,
  onSelectSite,
  onSelectZone,
  onContinue,
  onBack,
}: VisitorSiteMapStepProps) {
  const { isTablet } = useKioskLayout();
  const [filter, setFilter] = useState<ZoneFilter>('all');

  const site = useMemo(
    () => getVisitorSiteById(selectedSiteId),
    [selectedSiteId],
  );
  const selectedZone = useMemo(
    () =>
      site.zones.find(zone => zone.id === selectedZoneId) ??
      site.zones.find(zone => zone.id === site.defaultZoneId) ??
      site.zones[0],
    [site, selectedZoneId],
  );

  const visibleZones = useMemo(
    () => site.zones.filter(zone => matchesZoneFilter(zone, filter)),
    [site, filter],
  );

  const handleReset = () => {
    setFilter('all');
    onSelectZone(site.defaultZoneId);
  };

  const handleSwitchSite = (nextSiteId: string) => {
    setFilter('all');
    onSelectSite(nextSiteId);
  };

  return (
    <VisitorKioskShell
      title="Site information & map"
      description="Explore the interactive 3D site layout, choose your destination zone, and review emergency guidance."
      progress={progress}
      onBack={onBack}
      footer={
        <AppButton label="Continue" variant="glass" onPress={onContinue} />
      }
    >
      <View style={[styles.layout, isTablet && styles.layoutTablet]}>
        {/* Left Column (or Top on Phone): 3D Isometric SVG Map + Filters */}
        <View style={[styles.mapColumn, isTablet && styles.mapColumnTablet]}>
          <CustomCard style={[styles.card, isTablet && styles.cardTablet]}>
            <View style={styles.mapHeader}>
              <View style={styles.flex}>
                <Text style={styles.sectionEyebrow}>3D SITE LAYOUT</Text>
                <Text style={styles.mapTitle}>{site.name}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Reset map"
                onPress={handleReset}
                style={({ pressed }) => [
                  styles.resetButton,
                  pressed && styles.pressed,
                ]}
              >
                <Icon name="rotateCcw" size={14} color={COLORS.primary} />
                <Text style={styles.resetButtonText}>Reset</Text>
              </Pressable>
            </View>

            {/* Category Filter Strip */}
            <View style={styles.filterRow}>
              {ZONE_FILTERS.map(({ id, label }) => {
                const isActive = filter === id;
                return (
                  <Pressable
                    key={id}
                    accessibilityRole="button"
                    accessibilityLabel={`Filter zones: ${label}`}
                    accessibilityState={{ selected: isActive }}
                    onPress={() => setFilter(id)}
                    style={({ pressed }) => [
                      styles.filterChip,
                      isActive && styles.filterChipActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        isActive && styles.filterChipTextActive,
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Pure react-native-svg 3D Isometric Campus Map */}
            <View style={styles.svgContainer} testID="site-3d-map">
              <Svg
                viewBox="0 0 420 270"
                width="100%"
                height={isTablet ? 200 : 228}
              >
                <Defs>
                  <LinearGradient id="campusGround" x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0" stopColor="#EEF2FF" />
                    <Stop offset="1" stopColor="#E2E8F0" />
                  </LinearGradient>
                </Defs>

                {/* Isometric Campus Base Plate */}
                <Rect
                  x="0"
                  y="0"
                  width="420"
                  height="270"
                  rx="14"
                  fill="#F8FAFC"
                />
                <Polygon
                  points="210,22 404,132 210,254 16,132"
                  fill="url(#campusGround)"
                  stroke="#CBD5E1"
                  strokeWidth="1.5"
                />
                {/* Isometric Campus Pathways */}
                <Line
                  x1="92"
                  y1="205"
                  x2="288"
                  y2="196"
                  stroke="#CBD5E1"
                  strokeWidth="5"
                  strokeLinecap="round"
                />
                <Line
                  x1="184"
                  y1="170"
                  x2="146"
                  y2="102"
                  stroke="#CBD5E1"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                <Line
                  x1="184"
                  y1="170"
                  x2="268"
                  y2="112"
                  stroke="#CBD5E1"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                <Line
                  x1="68"
                  y1="132"
                  x2="184"
                  y2="170"
                  stroke="#A7F3D0"
                  strokeWidth="3"
                  strokeDasharray="5,4"
                />

                {/* 3D Extruded Isometric Zones (back-to-front by Y) */}
                {[...site.zones]
                  .sort((a, b) => a.y - b.y)
                  .map(zone => {
                    const isVisible = matchesZoneFilter(zone, filter);
                    const isSelected = selectedZone.id === zone.id;
                    const palette = ZONE_PALETTES[zone.category];
                    const prism = getIsometricPrism(zone, isSelected);

                    return (
                      <G
                        key={zone.id}
                        opacity={isVisible ? 1 : 0.25}
                        onPress={() => onSelectZone(zone.id)}
                      >
                        <Polygon
                          points={prism.shadowPoints}
                          fill="rgba(15, 23, 42, 0.14)"
                        />
                        <Polygon
                          points={prism.leftPoints}
                          fill={palette.left}
                          stroke={isSelected ? COLORS.white : palette.stroke}
                          strokeWidth={isSelected ? 1.5 : 0.8}
                        />
                        <Polygon
                          points={prism.rightPoints}
                          fill={palette.right}
                          stroke={isSelected ? COLORS.white : palette.stroke}
                          strokeWidth={isSelected ? 1.5 : 0.8}
                        />
                        <Polygon
                          points={prism.topPoints}
                          fill={palette.top}
                          stroke={isSelected ? '#FFFFFF' : palette.stroke}
                          strokeWidth={isSelected ? 2.4 : 1}
                        />
                        <SvgText
                          x={prism.labelX}
                          y={prism.labelY}
                          fill={palette.label}
                          fontSize={isSelected ? 10 : 9}
                          fontWeight="700"
                          textAnchor="middle"
                        >
                          {zone.shortLabel}
                        </SvgText>
                      </G>
                    );
                  })}
              </Svg>
            </View>

            {/* Accessible Tappable Zone Selector Grid */}
            <View style={styles.zoneButtonsWrap}>
              {visibleZones.map(zone => {
                const isSelected = selectedZone.id === zone.id;
                return (
                  <Pressable
                    key={zone.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Select zone ${zone.name}`}
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => onSelectZone(zone.id)}
                    style={({ pressed }) => [
                      styles.zoneChip,
                      isSelected && styles.zoneChipSelected,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Icon
                      name="mapPin"
                      size={14}
                      color={isSelected ? COLORS.white : COLORS.primary}
                    />
                    <Text
                      style={[
                        styles.zoneChipText,
                        isSelected && styles.zoneChipTextSelected,
                      ]}
                    >
                      {zone.shortLabel}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </CustomCard>

          {/* Selected Zone Guidance Card */}
          <CustomCard
            style={[styles.zoneDetailCard, isTablet && styles.cardTablet]}
            testID="selected-zone-card"
          >
            <View style={styles.zoneDetailHeader}>
              <View style={styles.zoneIconTile}>
                <Icon name="mapPin" size={20} color={COLORS.primary} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.sectionEyebrow}>SELECTED ZONE</Text>
                <Text style={styles.zoneDetailTitle}>{selectedZone.name}</Text>
                <Text style={styles.zoneAccessText}>
                  {selectedZone.accessLevel}
                </Text>
              </View>
            </View>
            <Text style={styles.zoneGuidanceText}>{selectedZone.guidance}</Text>
          </CustomCard>
        </View>

        {/* Right Column (or Bottom on Phone): Site Switcher & Full Site Details */}
        <View style={[styles.infoColumn, isTablet && styles.infoColumnTablet]}>
          <CustomCard style={[styles.card, isTablet && styles.cardTablet]}>
            <View style={styles.siteCountHeader}>
              <Text style={styles.sectionEyebrow}>SITE DIRECTORY</Text>
              <Text style={styles.siteCountText} testID="sites-available-count">
                Sites available: {VISITOR_SITES.length}
              </Text>
            </View>

            <View style={styles.siteSelectorRow}>
              {VISITOR_SITES.map(candidate => {
                const isSelected = candidate.id === site.id;
                return (
                  <Pressable
                    key={candidate.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Select site ${candidate.id}, ${candidate.name}`}
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => handleSwitchSite(candidate.id)}
                    style={({ pressed }) => [
                      styles.siteOption,
                      isSelected && styles.siteOptionSelected,
                      pressed && styles.pressed,
                    ]}
                  >
                    <View style={styles.siteOptionTop}>
                      <Text
                        style={[
                          styles.siteOptionId,
                          isSelected && styles.siteOptionIdSelected,
                        ]}
                      >
                        {candidate.id}
                      </Text>
                      {isSelected ? (
                        <Icon
                          name="check"
                          size={16}
                          color={COLORS.primary}
                          strokeWidth={2.8}
                        />
                      ) : null}
                    </View>
                    <Text
                      numberOfLines={2}
                      style={[
                        styles.siteOptionName,
                        isSelected && styles.siteOptionNameSelected,
                      ]}
                    >
                      {candidate.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <VisitorInfoRows
              rows={[
                { label: 'Site ID', value: site.id },
                { label: 'Site Name', value: site.name },
                { label: 'Address', value: site.address },
                { label: 'Hours', value: site.operatingHours },
                { label: 'Reception', value: site.receptionContact },
                { label: 'Security', value: site.securityPhone },
                { label: 'Muster Point', value: site.musterPoint },
              ]}
            />
          </CustomCard>

          <View style={styles.emergencyBox}>
            <View style={styles.emergencyHeader}>
              <Icon name="siren" size={18} color={COLORS.danger} />
              <Text style={styles.emergencyTitle}>
                Emergency & Muster Guidance
              </Text>
            </View>
            <Text style={styles.emergencyBody}>
              {site.emergencyInstructions}
            </Text>
          </View>
        </View>
      </View>
    </VisitorKioskShell>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  layout: {
    gap: SPACING.lg,
  },
  layoutTablet: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.xl,
  },
  mapColumn: {
    gap: SPACING.lg,
  },
  mapColumnTablet: {
    flex: 6,
  },
  infoColumn: {
    gap: SPACING.lg,
  },
  infoColumnTablet: {
    flex: 5,
  },
  card: {
    gap: SPACING.md,
  },
  cardTablet: {
    padding: SPACING.xl,
    borderRadius: RADIUS.xl,
  },
  sectionEyebrow: {
    ...TYPOGRAPHY.overline,
    color: COLORS.primary,
    letterSpacing: 1.2,
  },
  mapHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  mapTitle: {
    ...TYPOGRAPHY.heading,
    color: COLORS.brandNavy,
  },
  resetButton: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
  },
  resetButtonText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.primary,
    fontWeight: '700',
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs + 2,
  },
  filterChip: {
    minHeight: 36,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceAlt,
    justifyContent: 'center',
  },
  filterChipActive: {
    borderColor: COLORS.brandNavy,
    backgroundColor: COLORS.brandNavy,
  },
  filterChipText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  filterChipTextActive: {
    color: COLORS.white,
  },
  svgContainer: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceAlt,
  },
  zoneButtonsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  zoneChip: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    ...CARD_SHADOW,
  },
  zoneChipSelected: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primary,
  },
  zoneChipText: {
    ...TYPOGRAPHY.label,
    color: COLORS.brandNavy,
  },
  zoneChipTextSelected: {
    color: COLORS.white,
  },
  zoneDetailCard: {
    gap: SPACING.sm + 2,
  },
  zoneDetailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  zoneIconTile: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoneDetailTitle: {
    ...TYPOGRAPHY.heading,
    color: COLORS.brandNavy,
  },
  zoneAccessText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  zoneGuidanceText: {
    ...TYPOGRAPHY.body,
    fontSize: 14,
    lineHeight: 20,
  },
  siteCountHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  siteCountText: {
    ...TYPOGRAPHY.label,
    color: COLORS.brandNavy,
    fontWeight: '700',
  },
  siteSelectorRow: {
    flexDirection: 'row',
    gap: SPACING.sm + 2,
  },
  siteOption: {
    flex: 1,
    minHeight: 74,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceAlt,
    gap: 4,
  },
  siteOptionSelected: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryLight,
  },
  siteOptionTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  siteOptionId: {
    ...TYPOGRAPHY.mono,
    color: COLORS.textSecondary,
  },
  siteOptionIdSelected: {
    color: COLORS.primary,
  },
  siteOptionName: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  siteOptionNameSelected: {
    color: COLORS.brandNavy,
  },
  emergencyBox: {
    padding: SPACING.lg,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.dangerLight,
    borderWidth: 1,
    borderColor: COLORS.dangerBorder,
    gap: SPACING.xs + 2,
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
  pressed: {
    opacity: 0.78,
    transform: [{ scale: 0.98 }],
  },
});
