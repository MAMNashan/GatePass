import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { BottomSheet } from '../components/bottom-sheet';
import { CustomButton } from '../components/custom-button';
import { CustomCard } from '../components/custom-card';
import { ListRow } from '../components/list-row';
import { ScreenHeader } from '../components/screen-header';
import { StatusBadge } from '../components/status-badge';
import {
  COLORS,
  RADIUS,
  SPACING,
  SURFACES,
  TYPOGRAPHY,
} from '../constants/theme';
import { useProfile } from '../hooks/use-profile';

export function ProfileScreen() {
  const {
    initials,
    name,
    email,
    accountId,
    workerId,
    role,
    department,
    siteId,
    sessionLabel,
    sessionTone,
    isLogoutSheetOpen,
    isLoggingOut,
    openLogoutSheet,
    closeLogoutSheet,
    confirmLogout,
  } = useProfile();

  return (
    <>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <ScreenHeader title="Profile" subtitle="Your account and session" />

        <CustomCard style={styles.identityCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials}</Text>
          </View>
          <View style={styles.identityText}>
            <Text style={styles.name} numberOfLines={1}>
              {name}
            </Text>
            <Text style={styles.email} numberOfLines={1}>
              {email}
            </Text>
          </View>
        </CustomCard>

        <View style={styles.group}>
          <Text style={styles.groupTitle}>Work details</Text>
          <View style={styles.section}>
            <ListRow title="Worker ID" subtitle={workerId} />
            <View style={styles.divider} />
            <ListRow title="Role" subtitle={role} />
            <View style={styles.divider} />
            <ListRow title="Department" subtitle={department} />
            <View style={styles.divider} />
            <ListRow title="Site" subtitle={siteId} />
          </View>
        </View>

        <View style={styles.group}>
          <Text style={styles.groupTitle}>Session</Text>
          <View style={styles.section}>
            <ListRow
              title="Status"
              subtitle="Saved securely on this device"
              badge={sessionLabel}
              badgeTone={sessionTone}
            />
            <View style={styles.divider} />
            <ListRow title="Account ID" subtitle={accountId} />
          </View>
        </View>

        <CustomButton
          title="Log out"
          icon="checkOut"
          variant="outline"
          tintColor={COLORS.danger}
          onPress={openLogoutSheet}
        />
      </ScrollView>

      <BottomSheet
        visible={isLogoutSheetOpen}
        onClose={closeLogoutSheet}
        title="Log out of GatePass?"
        testID="logout-sheet"
      >
        <Text style={styles.sheetText}>
          Your saved session will be removed from this device. Attendance
          history stays on the device.
        </Text>
        <View style={styles.sheetBadge}>
          <StatusBadge label={email} tone="info" />
        </View>
        <View style={styles.sheetActions}>
          <CustomButton
            title="Log out"
            variant="danger"
            loading={isLoggingOut}
            onPress={confirmLogout}
            accessibilityLabel="Confirm log out"
          />
          <CustomButton
            title="Cancel"
            variant="outline"
            disabled={isLoggingOut}
            onPress={closeLogoutSheet}
          />
        </View>
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: SPACING.lg,
    gap: SPACING.xl,
    paddingBottom: SPACING.xxl,
  },
  identityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.brandNavy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.white,
  },
  identityText: {
    flex: 1,
    gap: 2,
  },
  name: {
    ...TYPOGRAPHY.heading,
  },
  email: {
    ...TYPOGRAPHY.body,
  },
  group: {
    gap: SPACING.sm,
  },
  groupTitle: {
    ...TYPOGRAPHY.overline,
    marginLeft: SPACING.xs,
  },
  section: {
    ...SURFACES.section,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: COLORS.border,
  },
  sheetText: {
    ...TYPOGRAPHY.body,
  },
  sheetBadge: {
    flexDirection: 'row',
  },
  sheetActions: {
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
});
