import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { endSiteEvacuation } from '../api/services/evacuation-end-service';
import { reconnectMQTT } from '../api/services/mqtt-service';
import { countUnreadNotifications } from '../api/services/notification-centre-service';
import { EmergencyOverlay } from '../components/emergency-overlay';
import { LocalNotificationBanner } from '../components/local-notification-banner';
import { OfflineBanner } from '../components/offline-banner';
import { useHardwareBack } from '../hooks/use-hardware-back';
import { ActivityLogScreen } from '../screens/activity-log-screen';
import { EmergencyScreen } from '../screens/emergency-screen';
import { GateScannerScreen } from '../screens/gate-scanner-screen';
import { NotificationCentreScreen } from '../screens/notification-centre-screen';
import { ProfileScreen } from '../screens/profile-screen';
import { SiteLeadModeScreen } from '../screens/site-lead-mode-screen';
import { WorkerPassScreen } from '../screens/worker-pass-screen';
import { useAlarmStore } from '../store/use-alarm-store';
import { useNotificationStore } from '../store/use-notification-store';
import { UserRole } from '../types/auth';
import { MqttConnectionStatus, RootTab } from '../types/gatepass';
import { BottomTabNavigator } from './bottom-tab-navigator';

export interface MainNavigatorProps {
  role: UserRole;
  isOnline: boolean;
  mqttStatus: MqttConnectionStatus;
  isEvacuationLockedForManager: boolean;
  onTriggerEvacuation: () => Promise<void>;
}

/**
 * Authenticated navigation flow: tabs (`My Pass`, `Scanner`, `Activity`,
 * `Profile`), modal/stack routes (`Site Lead Mode`, `Notification Centre`),
 * and emergency overlays. Mounted exclusively when authenticated so signed-in
 * users can never swipe or press back into the Login flow.
 */
export function MainNavigator({
  role,
  isOnline,
  mqttStatus,
  isEvacuationLockedForManager,
  onTriggerEvacuation,
}: MainNavigatorProps) {
  const isManager = role === 'manager';
  const [activeTab, setActiveTab] = useState<RootTab>('WorkerPass');
  const [isSiteLeadModeOpen, setIsSiteLeadModeOpen] = useState(false);
  const [isNotificationCentreOpen, setIsNotificationCentreOpen] =
    useState(false);

  const activeAlarm = useAlarmStore(state => state.activeAlarm);
  const alarmQueue = useAlarmStore(state => state.alarmQueue);
  const unreadNotificationCount = useNotificationStore(state =>
    countUnreadNotifications(state.notifications),
  );
  const foregroundBanner = useNotificationStore(
    state => state.foregroundBanner,
  );
  const dismissForegroundBanner = useNotificationStore(
    state => state.dismissForegroundBanner,
  );
  const markNotificationAsRead = useNotificationStore(
    state => state.markAsRead,
  );

  const effectiveTab: RootTab = isEvacuationLockedForManager
    ? 'GateScanner'
    : activeTab;
  const emergencyBadgeCount = (activeAlarm ? 1 : 0) + alarmQueue.length;

  useEffect(() => {
    if (!isManager && activeTab === 'GateScanner') {
      setActiveTab('WorkerPass');
    }
  }, [activeTab, isManager]);

  useEffect(() => {
    if (isEvacuationLockedForManager) {
      if (activeTab !== 'GateScanner') {
        setActiveTab('GateScanner');
      }
      setIsSiteLeadModeOpen(false);
      setIsNotificationCentreOpen(false);
    }
  }, [activeTab, isEvacuationLockedForManager]);

  const handleSelectTab = useCallback(
    (tab: RootTab) => {
      if (isEvacuationLockedForManager && tab !== 'GateScanner') {
        return;
      }
      setActiveTab(tab);
      setIsNotificationCentreOpen(false);
      if (tab !== 'GateScanner') {
        setIsSiteLeadModeOpen(false);
      }
    },
    [isEvacuationLockedForManager],
  );

  const handleTriggerEvacuation = useCallback(async () => {
    await onTriggerEvacuation();
    setActiveTab('GateScanner');
  }, [onTriggerEvacuation]);

  // Keep authenticated users inside MainNavigator on hardware back presses.
  const handleHardwareBack = useCallback((): boolean => {
    if (isEvacuationLockedForManager) {
      return true;
    }
    if (isNotificationCentreOpen) {
      setIsNotificationCentreOpen(false);
      return true;
    }
    if (isSiteLeadModeOpen) {
      setIsSiteLeadModeOpen(false);
      return true;
    }
    if (activeTab !== 'WorkerPass') {
      setActiveTab('WorkerPass');
      return true;
    }
    // Consume back on root authenticated tab so user never returns to Login.
    return true;
  }, [
    activeTab,
    isEvacuationLockedForManager,
    isNotificationCentreOpen,
    isSiteLeadModeOpen,
  ]);

  useHardwareBack(handleHardwareBack);

  return (
    <View style={styles.root} testID="main-navigator">
      <OfflineBanner
        isNetworkConnected={isOnline}
        mqttStatus={mqttStatus}
        onRetry={reconnectMQTT}
      />
      {!isEvacuationLockedForManager && activeAlarm === null ? (
        <LocalNotificationBanner
          notification={foregroundBanner}
          onPress={item => {
            markNotificationAsRead(item.id);
            dismissForegroundBanner();
            setIsNotificationCentreOpen(true);
          }}
          onDismiss={dismissForegroundBanner}
        />
      ) : null}

      <View style={styles.screenContainer}>
        {isNotificationCentreOpen && !isEvacuationLockedForManager ? (
          <NotificationCentreScreen
            onBack={() => setIsNotificationCentreOpen(false)}
          />
        ) : (
          <>
            {effectiveTab === 'WorkerPass' ? (
              <WorkerPassScreen
                isManager={isManager}
                onTriggerEvacuation={handleTriggerEvacuation}
                onOpenNotifications={() => setIsNotificationCentreOpen(true)}
                unreadNotificationCount={unreadNotificationCount}
              />
            ) : null}
            {isManager && effectiveTab === 'GateScanner' ? (
              isSiteLeadModeOpen && !isEvacuationLockedForManager ? (
                <SiteLeadModeScreen
                  onBack={() => setIsSiteLeadModeOpen(false)}
                />
              ) : (
                <GateScannerScreen
                  isActiveTab
                  onOpenActivityLog={() => handleSelectTab('Activity')}
                  onOpenSiteLeadMode={() => setIsSiteLeadModeOpen(true)}
                  isEvacuationActive={isEvacuationLockedForManager}
                  onEndEvacuation={() => endSiteEvacuation()}
                />
              )
            ) : null}
            {effectiveTab === 'Activity' ? (
              <ActivityLogScreen
                onOpenNotifications={() => setIsNotificationCentreOpen(true)}
                unreadNotificationCount={unreadNotificationCount}
              />
            ) : null}
            {/* Alerts tab is hidden for Demo 1; screen kept for the alarm milestones. */}
            {effectiveTab === 'Emergency' ? <EmergencyScreen /> : null}
            {effectiveTab === 'Profile' ? <ProfileScreen /> : null}
          </>
        )}
      </View>

      {!isEvacuationLockedForManager ? (
        <BottomTabNavigator
          activeTab={effectiveTab}
          onSelectTab={handleSelectTab}
          role={role}
          emergencyBadgeCount={emergencyBadgeCount}
        />
      ) : null}

      {/* Alarms always win on worker devices, even over other overlays. */}
      {!isManager ? (
        <EmergencyOverlay onExit={() => setActiveTab('WorkerPass')} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  screenContainer: {
    flex: 1,
  },
});
