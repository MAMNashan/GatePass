import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { EmailLoginScreen } from './src/screens/email-login-screen';
import { EmailOtpScreen } from './src/screens/email-otp-screen';
import { OnboardingScreen } from './src/screens/onboarding-screen';
import { EmergencyOverlay } from './src/components/emergency-overlay';
import { LocalNotificationBanner } from './src/components/local-notification-banner';
import { OfflineBanner } from './src/components/offline-banner';
import { AnimatedSplashScreen } from './src/components/splash-screen';
import { StatusBanner } from './src/components/status-banner';
import { APP_CONFIG } from './src/constants/config';
import { COLORS, SPACING } from './src/constants/theme';
import { useNetworkStatus } from './src/hooks/use-network-status';
import { useSignedInWorkerId } from './src/hooks/use-signed-in-worker-id';
import { BottomTabNavigator } from './src/navigation/bottom-tab-navigator';
import { ActivityLogScreen } from './src/screens/activity-log-screen';
import { EmergencyScreen } from './src/screens/emergency-screen';
import { GateScannerScreen } from './src/screens/gate-scanner-screen';
import { NotificationCentreScreen } from './src/screens/notification-centre-screen';
import { ProfileScreen } from './src/screens/profile-screen';
import { SiteLeadModeScreen } from './src/screens/site-lead-mode-screen';
import { VisitorKioskScreen } from './src/screens/visitor-kiosk-screen';
import { WorkerPassScreen } from './src/screens/worker-pass-screen';
import {
  connectMQTT,
  disconnectMQTT,
  reconnectMQTT,
  triggerManagerEvacuation,
} from './src/api/services/mqtt-service';
import {
  flushPendingAttendance,
  listenForOwnAttendance,
} from './src/api/services/attendance-sync-service';
import {
  listenForSiteAttendance,
  shareSiteAttendance,
} from './src/api/services/manager-sync-service';
import { listenForSiteOccupancy } from './src/api/services/site-occupancy-service';
import {
  endSiteEvacuation,
  flushPendingEvacuationEnd,
} from './src/api/services/evacuation-end-service';
import { issueSiteEvacuationQrTokens } from './src/api/services/evacuation-qr-service';
import {
  flushPendingSafeConfirmations,
  listenForSafeConfirmation,
} from './src/api/services/safe-confirmation-service';
import { flushPendingMarkSafeQueue } from './src/api/services/mark-safe-queue-service';
import { countUnreadNotifications } from './src/api/services/notification-centre-service';
import {
  flushPendingPushNotifications,
  initializePushNotifications,
} from './src/api/services/push-notification-service';
import { ensureDatabaseSeeded } from './src/db';
import { useAlarmStore } from './src/store/use-alarm-store';
import { useAuthStore } from './src/store/use-auth-store';
import { useGateStore } from './src/store/use-gate-store';
import { useMarkSafeQueueStore } from './src/store/use-mark-safe-queue-store';
import { useNotificationStore } from './src/store/use-notification-store';
import { RootTab } from './src/types/gatepass';
import { registerEvacuationDevMenu } from './src/utils/evacuation-dev-tools';
import {
  buildDeviceScopedClientIdSeed,
  getOrCreateMqttDeviceTag,
} from './src/utils/mqtt-device-id';

type AuthStep = 'onboarding' | 'email-login' | 'email-otp' | 'visitor-kiosk';

export function App() {
  const [activeTab, setActiveTab] = useState<RootTab>('WorkerPass');
  const [isSiteLeadModeOpen, setIsSiteLeadModeOpen] = useState(false);
  const [isNotificationCentreOpen, setIsNotificationCentreOpen] =
    useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [authStep, setAuthStep] = useState<AuthStep>('onboarding');
  const [pendingEmail, setPendingEmail] = useState('');

  const { isOnline, isSlowConnection, refreshNetworkStatus } =
    useNetworkStatus();
  const hasHydrated = useGateStore(state => state.hasHydrated);
  const authUser = useAuthStore(state => state.user);
  const authRole = useAuthStore(
    state => state.role ?? state.user?.role ?? 'worker',
  );
  const isManager = authRole === 'manager';
  const signedInWorkerId = useSignedInWorkerId();
  const isRestoring = useAuthStore(state => state.isRestoring);
  const restoreSession = useAuthStore(state => state.restoreSession);
  const isAuthenticated = authUser !== null;
  const wasAuthenticated = useRef(isAuthenticated);
  const mqttStatus = useAlarmStore(state => state.mqttStatus);
  const activeAlarm = useAlarmStore(state => state.activeAlarm);
  const alarmQueue = useAlarmStore(state => state.alarmQueue);
  const alarmHasHydrated = useAlarmStore(state => state.hasHydrated);
  const pendingMarkSafeCount = useMarkSafeQueueStore(
    state => state.items.filter(item => item.status === 'pending').length,
  );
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
  const isManagerEvacuationActive = useAlarmStore(
    state => state.isManagerEvacuationActive,
  );
  const isPushRoutingReadyRef = useRef(false);
  isPushRoutingReadyRef.current =
    isAuthenticated && alarmHasHydrated && !isRestoring;
  const setMqttStatus = useAlarmStore(state => state.setMqttStatus);
  const receiveAlarm = useAlarmStore(state => state.receiveAlarm);
  const receiveSafeReport = useAlarmStore(state => state.receiveSafeReport);
  const startManagerEvacuation = useAlarmStore(
    state => state.startManagerEvacuation,
  );

  const isEvacuationLockedForManager =
    isAuthenticated &&
    isManager &&
    (isManagerEvacuationActive || activeAlarm !== null);
  const effectiveTab: RootTab = isEvacuationLockedForManager
    ? 'GateScanner'
    : activeTab;

  useEffect(() => {
    if (__DEV__) {
      registerEvacuationDevMenu();
    }
  }, []);

  useEffect(() => {
    restoreSession().catch(error => {
      console.error('Unable to restore the saved GatePass session.', error);
    });
    ensureDatabaseSeeded()
      .then(async () => {
        await useGateStore.getState().hydrateFromDatabase();
        await useAlarmStore.getState().hydrateFromDatabase();
      })
      .catch(error => {
        console.error(
          'Unable to initialize the local GatePass database.',
          error,
        );
      });
  }, [restoreSession]);

  useEffect(() => {
    if (isAuthenticated && authUser?.email) {
      useGateStore
        .getState()
        .hydrateFromDatabase(authUser.email)
        .catch(() => undefined);
    }
  }, [authUser?.email, isAuthenticated]);

  useEffect(() => {
    if (wasAuthenticated.current && !isAuthenticated) {
      setAuthStep('onboarding');
      setActiveTab('WorkerPass');
      setIsSiteLeadModeOpen(false);
      setIsNotificationCentreOpen(false);
    }
    wasAuthenticated.current = isAuthenticated;
  }, [isAuthenticated]);

  useEffect(() => {
    if (isEvacuationLockedForManager && isSiteLeadModeOpen) {
      setIsSiteLeadModeOpen(false);
    }
    if (isEvacuationLockedForManager && isNotificationCentreOpen) {
      setIsNotificationCentreOpen(false);
    }
  }, [
    isEvacuationLockedForManager,
    isNotificationCentreOpen,
    isSiteLeadModeOpen,
  ]);

  useEffect(() => {
    if (isAuthenticated && !isManager && activeTab === 'GateScanner') {
      setActiveTab('WorkerPass');
    }
  }, [activeTab, isAuthenticated, isManager]);

  useEffect(() => {
    if (isEvacuationLockedForManager && activeTab !== 'GateScanner') {
      setActiveTab('GateScanner');
    }
  }, [activeTab, isEvacuationLockedForManager]);

  useEffect(() => {
    if (!isEvacuationLockedForManager || !activeAlarm) {
      return;
    }
    issueSiteEvacuationQrTokens(
      activeAlarm.alarmId,
      APP_CONFIG.CURRENT_SITE_ID,
      activeAlarm.issuedAt ?? activeAlarm.receivedAt,
    ).catch(() => undefined);
  }, [activeAlarm, isEvacuationLockedForManager]);

  // Connect to the alarm broker while the authenticated app is active.
  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }

    let cancelled = false;

    const initializeMqtt = async () => {
      const deviceTag = await getOrCreateMqttDeviceTag();
      if (cancelled) {
        return;
      }

      const clientIdSeed = buildDeviceScopedClientIdSeed(
        authUser?.id,
        deviceTag,
      );

      await connectMQTT({
        clientIdSeed,
        onStatusChange: (status, error) => {
          setMqttStatus(status, error ?? null);
        },
        onEvacuationMessage: payload => {
          receiveAlarm(payload);
        },
        onSafeMessage: isManager
          ? payload => {
            receiveSafeReport(payload);
          }
          : undefined,
      });
    };

    initializeMqtt().catch(error => {
      console.error('Unable to initialize MQTT connection.', error);
    });

    return () => {
      cancelled = true;
      disconnectMQTT();
    };
  }, [
    authUser?.id,
    isAuthenticated,
    isManager,
    receiveAlarm,
    receiveSafeReport,
    setMqttStatus,
  ]);

  // Workers receive their own gate scans live, and nobody else's.
  useEffect(() => {
    if (!isAuthenticated || isManager || !signedInWorkerId) {
      return;
    }
    return listenForOwnAttendance(signedInWorkerId);
  }, [isAuthenticated, isManager, signedInWorkerId]);

  // A manager's evacuation scan turns this worker's alert green.
  useEffect(() => {
    if (
      !isAuthenticated ||
      isManager ||
      !signedInWorkerId ||
      !alarmHasHydrated
    ) {
      return;
    }
    return listenForSafeConfirmation(signedInWorkerId);
  }, [alarmHasHydrated, isAuthenticated, isManager, signedInWorkerId]);

  // Workers follow the site totals (numbers only, never who is on site).
  useEffect(() => {
    if (!isAuthenticated || isManager) {
      return;
    }
    return listenForSiteOccupancy();
  }, [isAuthenticated, isManager]);

  // Manager phones merge each other's scans.
  useEffect(() => {
    if (!isAuthenticated || !isManager) {
      return;
    }
    return listenForSiteAttendance();
  }, [isAuthenticated, isManager]);

  // Managers share the scan log and totals on every (re)connect and change.
  useEffect(() => {
    if (
      !isAuthenticated ||
      !isManager ||
      !hasHydrated ||
      mqttStatus !== 'connected'
    ) {
      return;
    }
    return shareSiteAttendance();
  }, [hasHydrated, isAuthenticated, isManager, mqttStatus]);

  // Send scans made while the broker was unreachable.
  useEffect(() => {
    if (isAuthenticated && mqttStatus === 'connected') {
      flushPendingAttendance().catch(() => undefined);
      flushPendingSafeConfirmations().catch(() => undefined);
    }
  }, [isAuthenticated, mqttStatus]);

  // Send an all-clear that could not go out when the evacuation was ended. A
  // newer alarm arriving first cancels it.
  useEffect(() => {
    if (!isAuthenticated || !alarmHasHydrated || mqttStatus !== 'connected') {
      return;
    }
    const timer = setTimeout(() => {
      flushPendingEvacuationEnd().catch(() => undefined);
    }, APP_CONFIG.LATE_ALL_CLEAR_DELAY_MS);
    return () => clearTimeout(timer);
  }, [alarmHasHydrated, isAuthenticated, mqttStatus]);

  // Attach foreground, background-open, and killed-state push notification hooks
  // immediately on app mount so cold-start taps are never dropped before auth or
  // store hydration finishes.
  useEffect(() => {
    return initializePushNotifications({
      isReady: () => isPushRoutingReadyRef.current,
      onAlarmPayload: (payload, receivedAt) =>
        receiveAlarm(payload, receivedAt),
    });
  }, [receiveAlarm]);

  // Flush any initial or background-tap notifications queued while auth or
  // alarm store hydration was completing.
  useEffect(() => {
    if (!isAuthenticated || !alarmHasHydrated || isRestoring) {
      return;
    }

    flushPendingPushNotifications({
      onAlarmPayload: (payload, receivedAt) =>
        receiveAlarm(payload, receivedAt),
    });
  }, [alarmHasHydrated, isAuthenticated, isRestoring, receiveAlarm]);

  // When the phone comes back online, reconnect immediately.
  useEffect(() => {
    if (
      isAuthenticated &&
      isOnline &&
      (mqttStatus === 'disconnected' || mqttStatus === 'error')
    ) {
      reconnectMQTT();
    }
  }, [isAuthenticated, isOnline, mqttStatus]);

  // Automatically flush any queued offline Mark Safe confirmations once
  // network and MQTT broker connectivity are restored.
  useEffect(() => {
    if (
      !isAuthenticated ||
      !isOnline ||
      mqttStatus !== 'connected' ||
      pendingMarkSafeCount === 0
    ) {
      return;
    }

    flushPendingMarkSafeQueue().catch(() => undefined);
  }, [isAuthenticated, isOnline, mqttStatus, pendingMarkSafeCount]);

  const hideSplash = useCallback(() => setShowSplash(false), []);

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

  const handleManagerTriggerEvacuation = useCallback(async () => {
    const triggeredBy = authUser?.email ?? 'manager';
    const lastSequence = useAlarmStore.getState().lastProcessedSequence;

    try {
      const published = await triggerManagerEvacuation({
        triggeredBy,
        lastSequence,
      });
      receiveAlarm(published, published.issuedAt);
      issueSiteEvacuationQrTokens(
        published.alarmId,
        published.siteId,
        published.issuedAt,
      ).catch(() => undefined);
    } catch (error) {
      if (__DEV__) {
        console.warn(
          '[MQTT][publish] Could not publish evacuation trigger (opening scanner):',
          error instanceof Error ? error.message : error,
        );
      }
    } finally {
      startManagerEvacuation();
      setActiveTab('GateScanner');
    }
  }, [authUser?.email, receiveAlarm, startManagerEvacuation]);

  const emergencyBadgeCount = (activeAlarm ? 1 : 0) + alarmQueue.length;
  const isVisitorKiosk = !isAuthenticated && authStep === 'visitor-kiosk';

  return (
    <SafeAreaProvider>
      <View style={styles.root}>
        <StatusBar
          barStyle={
            showSplash || isVisitorKiosk ? 'light-content' : 'dark-content'
          }
        />
        <SafeAreaView
          edges={['top']}
          style={[styles.root, isVisitorKiosk && styles.kioskSafeArea]}
        >
          {!isOnline || isSlowConnection ? (
            <View style={styles.networkBanner}>
              {!isOnline ? (
                <StatusBanner
                  variant="offline"
                  message="No internet connection. Check your connection and retry."
                  onRetry={refreshNetworkStatus}
                />
              ) : (
                <StatusBanner
                  variant="slow-network"
                  message="Slow 2G/3G connection. Some requests may take longer."
                />
              )}
            </View>
          ) : null}
          {isAuthenticated ? (
            <>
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
                        onTriggerEvacuation={handleManagerTriggerEvacuation}
                        onOpenNotifications={() =>
                          setIsNotificationCentreOpen(true)
                        }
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
                        onOpenNotifications={() =>
                          setIsNotificationCentreOpen(true)
                        }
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
                  role={authRole}
                  emergencyBadgeCount={emergencyBadgeCount}
                />
              ) : null}
            </>
          ) : (
            <KeyboardAvoidingView
              style={styles.screenContainer}
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            >
              {authStep === 'onboarding' ? (
                <OnboardingScreen
                  onContinue={() => setAuthStep('email-login')}
                  onVisitorMode={() => setAuthStep('visitor-kiosk')}
                />
              ) : null}
              {authStep === 'visitor-kiosk' ? (
                <VisitorKioskScreen onExit={() => setAuthStep('onboarding')} />
              ) : null}
              {authStep === 'email-login' ? (
                <EmailLoginScreen
                  initialEmail={pendingEmail}
                  onOtpRequested={email => {
                    setPendingEmail(email);
                    setAuthStep('email-otp');
                  }}
                />
              ) : null}
              {authStep === 'email-otp' ? (
                <EmailOtpScreen
                  email={pendingEmail}
                  onChangeEmail={() => setAuthStep('email-login')}
                />
              ) : null}
            </KeyboardAvoidingView>
          )}
        </SafeAreaView>

        {showSplash ? (
          <AnimatedSplashScreen
            isReady={hasHydrated && !isRestoring}
            onAnimationComplete={hideSplash}
          />
        ) : null}

        {/* Alarms always win on worker devices, even over the splash screen. */}
        {isAuthenticated && !isManager ? (
          <EmergencyOverlay onExit={() => setActiveTab('WorkerPass')} />
        ) : null}
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  kioskSafeArea: {
    backgroundColor: COLORS.brandNavy,
  },
  screenContainer: {
    flex: 1,
  },
  networkBanner: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
  },
});

export default App;
