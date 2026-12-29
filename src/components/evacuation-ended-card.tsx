import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { APP_CONFIG } from '../constants/config';
import { COLORS, SPACING, TYPOGRAPHY } from '../constants/theme';
import { getEvacuationPhase, useAlarmStore } from '../store/use-alarm-store';
import { CustomCard } from './custom-card';
import { Icon } from './icon';

/** Tells a manager the evacuation is over, and if workers know it yet. */
export function EvacuationEndedCard() {
  const phase = useAlarmStore(getEvacuationPhase);
  const isWaiting = useAlarmStore(state => state.pendingEvacuationEnd !== null);
  const isConnected = useAlarmStore(state => state.mqttStatus === 'connected');
  const finish = useAlarmStore(state => state.finishEvacuationClearing);
  const canFinish = phase === 'clearing' && !isWaiting;

  useEffect(() => {
    if (!canFinish) {
      return;
    }
    const timer = setTimeout(finish, APP_CONFIG.SCAN_RESULT_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [canFinish, finish]);

  if (phase === 'active' || (phase !== 'clearing' && !isWaiting)) {
    return null;
  }

  const isStuck = isWaiting && !isConnected;
  return (
    <CustomCard
      style={isStuck ? [styles.card, styles.stuck] : styles.card}
      testID="evacuation-ended-banner"
    >
      <Icon
        name={isStuck ? 'wifiOff' : 'check'}
        size={22}
        color={isStuck ? COLORS.warning : COLORS.successDark}
      />
      <View style={styles.copy}>
        <Text accessibilityRole="header" style={styles.title}>
          Evacuation ended
        </Text>
        <Text style={styles.message}>
          {isStuck
            ? 'This phone is offline, so workers still see the red alert. The all-clear is sent when it reconnects.'
            : isWaiting
            ? 'Sending the all-clear to workers…'
            : 'The alarm is cleared and navigation is unlocked.'}
        </Text>
      </View>
    </CustomCard>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
    backgroundColor: COLORS.successLight,
  },
  stuck: {
    backgroundColor: COLORS.warningLight,
  },
  copy: {
    flex: 1,
    gap: 2,
  },
  title: {
    ...TYPOGRAPHY.heading,
    fontSize: 16,
  },
  message: {
    ...TYPOGRAPHY.body,
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.textPrimary,
  },
});
