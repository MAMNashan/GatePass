import React, { useCallback, useEffect, useState } from 'react';
import { StatusBar, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { EmergencyOverlay } from './src/components/emergency-overlay';
import { OfflineBanner } from './src/components/offline-banner';
import { AnimatedSplashScreen } from './src/components/splash-screen';
import { COLORS } from './src/constants/theme';
import { useNetworkStatus } from './src/hooks/use-network-status';
import { BottomTabNavigator } from './src/navigation/bottom-tab-navigator';
import { ActivityLogScreen } from './src/screens/activity-log-screen';
import { EmergencyScreen } from './src/screens/emergency-screen';
import { GateScannerScreen } from './src/screens/gate-scanner-screen';
import { WorkerPassScreen } from './src/screens/worker-pass-screen';
import {
  connectMQTT,
  disconnectMQTT,
  reconnectMQTT,
} from './src/api/services/mqtt-service';
import { useAlarmStore } from './src/store/use-alarm-store';
import { useGateStore } from './src/store/use-gate-store';
import { RootTab } from './src/types/gatepass';

export function App() {
  const [activeTab, setActiveTab] = useState<RootTab>('WorkerPass');
  const [showSplash, setShowSplash] = useState(true);

  const { isConnected } = useNetworkStatus();
  const hasHydrated = useGateStore(state => state.hasHydrated);
  const mqttStatus = useAlarmStore(state => state.mqttStatus);
  const activeAlarm = useAlarmStore(state => state.activeAlarm);
  const alarmQueue = useAlarmStore(state => state.alarmQueue);
  const setMqttStatus = useAlarmStore(state => state.setMqttStatus);
  const receiveAlarm = useAlarmStore(state => state.receiveAlarm);

  // Connect to the alarm broker straight away, even while the splash shows.
  useEffect(() => {
    connectMQTT({
      onStatusChange: (status, error) => {
        setMqttStatus(status, error ?? null);
      },
      onEvacuationMessage: payload => {
        receiveAlarm(payload);
      },
    });

    return () => {
      disconnectMQTT();
    };
  }, [receiveAlarm, setMqttStatus]);

  // When the phone comes back online, reconnect immediately.
  useEffect(() => {
    if (
      isConnected &&
      (mqttStatus === 'disconnected' || mqttStatus === 'error')
    ) {
      reconnectMQTT();
    }
  }, [isConnected, mqttStatus]);

  const hideSplash = useCallback(() => setShowSplash(false), []);

  const emergencyBadgeCount = (activeAlarm ? 1 : 0) + alarmQueue.length;

  return (
    <SafeAreaProvider>
      <View style={styles.root}>
        <StatusBar barStyle={showSplash ? 'light-content' : 'dark-content'} />
        <SafeAreaView edges={['top']} style={styles.root}>
          <OfflineBanner
            isNetworkConnected={isConnected}
            mqttStatus={mqttStatus}
            onRetry={reconnectMQTT}
          />

          <View style={styles.screenContainer}>
            {activeTab === 'WorkerPass' ? <WorkerPassScreen /> : null}
            {activeTab === 'GateScanner' ? (
              <GateScannerScreen
                isActiveTab
                onOpenActivityLog={() => setActiveTab('Activity')}
              />
            ) : null}
            {activeTab === 'Activity' ? <ActivityLogScreen /> : null}
            {activeTab === 'Emergency' ? <EmergencyScreen /> : null}
          </View>

          <BottomTabNavigator
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            emergencyBadgeCount={emergencyBadgeCount}
          />
        </SafeAreaView>

        {showSplash ? (
          <AnimatedSplashScreen
            isReady={hasHydrated}
            onAnimationComplete={hideSplash}
          />
        ) : null}

        {/* Alarms always win, even over the splash screen. */}
        <EmergencyOverlay />
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  screenContainer: {
    flex: 1,
  },
});

export default App;
