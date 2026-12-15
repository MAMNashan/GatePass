import React, { useCallback, useEffect, useState } from 'react';
import { StatusBar, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { EmergencyOverlay } from './src/components/EmergencyOverlay';
import { OfflineBanner } from './src/components/OfflineBanner';
import { AnimatedSplashScreen } from './src/components/SplashScreen';
import { COLORS } from './src/constants/theme';
import { useNetworkStatus } from './src/hooks/useNetworkStatus';
import { BottomTabNavigator } from './src/navigation/BottomTabNavigator';
import { ActivityLogScreen } from './src/screens/ActivityLogScreen';
import { EmergencyScreen } from './src/screens/EmergencyScreen';
import { GateScannerScreen } from './src/screens/GateScannerScreen';
import { WorkerPassScreen } from './src/screens/WorkerPassScreen';
import {
  connectMQTT,
  disconnectMQTT,
  reconnectMQTT,
} from './src/api/services/mqttService';
import { useAlarmStore } from './src/store/useAlarmStore';
import { useGateStore } from './src/store/useGateStore';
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
