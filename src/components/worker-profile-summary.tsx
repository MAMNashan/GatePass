import React, { ReactNode } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SPACING, SURFACES, TYPOGRAPHY } from '../constants/theme';
import { WorkerProfile } from '../types/evacuation';
import { ListRow } from './list-row';
import { AvatarIndicator, WorkerAvatar } from './worker-avatar';

interface WorkerProfileSummaryProps {
  profile: WorkerProfile;
  indicator: AvatarIndicator;
  /** Shown under the name. */
  status: ReactNode;
  /** Extra rows below the profile. */
  children?: ReactNode;
}

/** Large avatar, name and profile rows, used by the evacuation sheets. */
export function WorkerProfileSummary({
  profile,
  indicator,
  status,
  children,
}: WorkerProfileSummaryProps) {
  const { height } = useWindowDimensions();
  const role = [profile.jobTitle, profile.department]
    .filter(Boolean)
    .join(' · ');

  return (
    <>
      <View style={styles.hero}>
        <WorkerAvatar name={profile.name} indicator={indicator} size={80} />
        <Text accessibilityRole="header" style={styles.name}>
          {profile.name}
        </Text>
        <View style={styles.status}>{status}</View>
      </View>
      {/* Scrolls on small phones, so the buttons below stay in reach. */}
      <ScrollView style={[styles.section, { maxHeight: height * 0.45 }]}>
        <ListRow icon="idCard" title="Worker ID" subtitle={profile.workerId} />
        <ListRow icon="mapPin" title="Site" subtitle={profile.siteId} />
        <ListRow
          icon="user"
          title="Role"
          subtitle={role || 'No saved profile'}
        />
        {children}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  hero: {
    alignItems: 'center',
    gap: SPACING.xs + 2,
  },
  name: {
    ...TYPOGRAPHY.heading,
    fontSize: 19,
    lineHeight: 24,
    textAlign: 'center',
  },
  status: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  section: {
    ...SURFACES.section,
    shadowOpacity: 0,
    elevation: 0,
    flexGrow: 0,
  },
});
