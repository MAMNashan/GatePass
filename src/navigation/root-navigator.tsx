import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LoadingIndicator } from '../components/loading-indicator';
import { COLORS } from '../constants/theme';
import { UserRole } from '../types/auth';
import { MqttConnectionStatus } from '../types/gatepass';
import { AuthNavigator } from './auth-navigator';
import { MainNavigator } from './main-navigator';

export interface RootNavigatorProps {
  isRestoring: boolean;
  isAuthenticated: boolean;
  role: UserRole;
  isOnline: boolean;
  mqttStatus: MqttConnectionStatus;
  isEvacuationLockedForManager: boolean;
  onTriggerEvacuation: () => Promise<void>;
  onVisitorKioskChange?: (isVisitorKiosk: boolean) => void;
}

/**
 * Root auth-gated navigator (W3-10).
 * - While `isRestoring` is true, renders a calm bootstrap gate (never flashing
 *   the Login/Onboarding flow while checking the persisted session).
 * - When authenticated, mounts ONLY `MainNavigator`.
 * - When signed out, mounts ONLY `AuthNavigator`.
 */
export function RootNavigator({
  isRestoring,
  isAuthenticated,
  role,
  isOnline,
  mqttStatus,
  isEvacuationLockedForManager,
  onTriggerEvacuation,
  onVisitorKioskChange,
}: RootNavigatorProps) {
  if (isRestoring) {
    return (
      <View style={styles.bootstrap} testID="session-bootstrap-gate">
        <LoadingIndicator message="Restoring GatePass session..." />
      </View>
    );
  }

  if (isAuthenticated) {
    return (
      <MainNavigator
        role={role}
        isOnline={isOnline}
        mqttStatus={mqttStatus}
        isEvacuationLockedForManager={isEvacuationLockedForManager}
        onTriggerEvacuation={onTriggerEvacuation}
      />
    );
  }

  return <AuthNavigator onVisitorKioskChange={onVisitorKioskChange} />;
}

const styles = StyleSheet.create({
  bootstrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.background,
  },
});
