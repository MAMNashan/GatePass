import React from 'react';
import {
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ActivityDetailSheet } from '../components/activity-detail-sheet';
import { ActivityRow } from '../components/activity-row';
import { CustomCard } from '../components/custom-card';
import { Icon, IconName } from '../components/icon';
import { LoadingIndicator } from '../components/loading-indicator';
import { ScreenHeader } from '../components/screen-header';
import { StatusBanner } from '../components/status-banner';
import {
  COLORS,
  RADIUS,
  SPACING,
  SURFACES,
  TYPOGRAPHY,
} from '../constants/theme';
import { useActivityLog } from '../hooks/use-activity-log';

export function ActivityLogScreen() {
  const {
    activityLog,
    sections,
    checkedInCount,
    todayCount,
    hasHydrated,
    storageError,
    refreshing,
    handleRefresh,
    handleConfirmClear,
    selectedEntry,
    selectEntry,
    closeEntry,
  } = useActivityLog();

  if (!hasHydrated) {
    return (
      <View style={styles.centered}>
        <LoadingIndicator message="Loading saved attendance history..." />
      </View>
    );
  }

  return (
    <SectionList
      sections={sections}
      keyExtractor={item => item.id}
      style={styles.list}
      contentContainerStyle={styles.listContent}
      stickySectionHeadersEnabled={false}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={handleRefresh}
          tintColor={COLORS.primary}
        />
      }
      renderSectionHeader={({ section }) => (
        <Text style={styles.sectionTitle}>{section.title}</Text>
      )}
      renderItem={({ item, index, section }) => (
        <View
          style={[
            styles.rowWrap,
            index === 0 && styles.rowFirst,
            index === section.data.length - 1 && styles.rowLast,
          ]}
        >
          <ActivityRow
            entry={item}
            isFirst={index === 0}
            onPress={() => selectEntry(item)}
          />
        </View>
      )}
      ListHeaderComponent={
        <View style={styles.headerBlock}>
          <ScreenHeader
            title="Activity"
            subtitle="Saved on this device"
            right={
              activityLog.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear activity log"
                  hitSlop={8}
                  onPress={handleConfirmClear}
                  style={({ pressed }) => [
                    styles.iconButton,
                    pressed && styles.pressed,
                  ]}
                >
                  <Icon name="trash" size={20} color={COLORS.danger} />
                </Pressable>
              ) : null
            }
          />

          <View style={styles.statsRow}>
            <StatTile
              icon="user"
              label="On site now"
              value={checkedInCount}
              tint={COLORS.success}
            />
            <StatTile
              icon="activity"
              label="Today"
              value={todayCount}
              tint={COLORS.primary}
            />
            <StatTile
              icon="checkIn"
              label="All events"
              value={activityLog.length}
              tint={COLORS.brandNavy}
            />
          </View>

          {storageError ? (
            <StatusBanner
              variant="error"
              message={`Storage Error: ${storageError}`}
              onRetry={handleRefresh}
            />
          ) : null}
        </View>
      }
      ListEmptyComponent={
        <CustomCard style={styles.emptyCard}>
          <View style={styles.emptyIcon}>
            <Icon name="activity" size={28} color={COLORS.primary} />
          </View>
          <Text style={styles.emptyTitle}>No Attendance History Yet</Text>
          <Text style={styles.emptyText}>
            Scan a valid pass in the Scanner tab. Check-ins and check-outs are
            saved on this iPhone and stay after the app restarts.
          </Text>
        </CustomCard>
      }
      ListFooterComponent={
        // The sheet is a Modal, so it renders above the list wherever it mounts.
        <ActivityDetailSheet entry={selectedEntry} onClose={closeEntry} />
      }
    />
  );
}

interface StatTileProps {
  icon: IconName;
  label: string;
  value: number;
  tint: string;
}

function StatTile({ icon, label, value, tint }: StatTileProps) {
  return (
    <View style={styles.statTile}>
      <Icon name={icon} size={18} color={tint} />
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  listContent: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    backgroundColor: COLORS.background,
  },
  headerBlock: {
    gap: SPACING.lg,
    marginBottom: SPACING.sm,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.dangerLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
  statsRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  statTile: {
    ...SURFACES.card,
    flex: 1,
    padding: SPACING.md,
    gap: 4,
  },
  statValue: {
    fontSize: 24,
    fontWeight: '800',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    ...TYPOGRAPHY.caption,
  },
  sectionTitle: {
    ...TYPOGRAPHY.overline,
    marginTop: SPACING.lg,
    marginBottom: SPACING.sm,
    marginLeft: SPACING.xs,
  },
  rowWrap: {
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.lg,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: COLORS.border,
  },
  rowFirst: {
    borderTopWidth: 1,
    borderTopLeftRadius: RADIUS.lg,
    borderTopRightRadius: RADIUS.lg,
  },
  rowLast: {
    borderBottomWidth: 1,
    borderBottomLeftRadius: RADIUS.lg,
    borderBottomRightRadius: RADIUS.lg,
  },
  emptyCard: {
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.xl,
    marginTop: SPACING.sm,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    ...TYPOGRAPHY.heading,
  },
  emptyText: {
    ...TYPOGRAPHY.body,
    textAlign: 'center',
  },
});
