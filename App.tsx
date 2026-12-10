import React, { useEffect, useState } from 'react';
import { StatusBar, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { EmergencyOverlay } from './src/components/EmergencyOverlay';
import { OfflineBanner } from './src/components/OfflineBanner';
import { COLORS } from './src/constants/theme';
import { useNetworkStatus } from './src/hooks/useNetworkStatus';
import { BottomTabNavigator } from './src/navigation/BottomTabNavigator';
import {
  EmergencyScreen,
  EmergencySubView,
} from './src/screens/EmergencyScreen';
import { GateScannerScreen } from './src/screens/GateScannerScreen';
import { WorkerPassScreen } from './src/screens/WorkerPassScreen';
import {
  connectMQTT,
  disconnectMQTT,
  reconnectMQTT,
} from './src/services/mqttService';
import { useAlarmStore } from './src/stores/useAlarmStore';
import { RootTab } from './src/types/gatepass';

export function App() {
  const [activeTab, setActiveTab] = useState<RootTab>('WorkerPass');
  const [emergencySubView, setEmergencySubView] =
    useState<EmergencySubView>('emergency');

  const { isConnected } = useNetworkStatus();
  const mqttStatus = useAlarmStore(state => state.mqttStatus);
  const activeAlarm = useAlarmStore(state => state.activeAlarm);
  const alarmQueue = useAlarmStore(state => state.alarmQueue);
  const setMqttStatus = useAlarmStore(state => state.setMqttStatus);
  const receiveAlarm = useAlarmStore(state => state.receiveAlarm);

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

  useEffect(() => {
    if (isConnected && (mqttStatus === 'disconnected' || mqttStatus === 'error')) {
      reconnectMQTT();
    }
  }, [isConnected, mqttStatus]);

  const emergencyBadgeCount =
    (activeAlarm ? 1 : 0) + alarmQueue.length;

  return (
    <SafeAreaProvider>
      <SafeAreaView edges={['top']} style={styles.root}>
        <StatusBar barStyle="dark-content" />

        <OfflineBanner
          isNetworkConnected={isConnected}
          mqttStatus={mqttStatus}
          onRetry={reconnectMQTT}
        />

        <View style={styles.screenContainer}>
          {activeTab === 'WorkerPass' ? <WorkerPassScreen /> : null}

          {activeTab === 'GateScanner' ? (
            <GateScannerScreen
              isActiveTab={activeTab === 'GateScanner'}
              onOpenActivityLog={() => {
                setEmergencySubView('activity');
                setActiveTab('Emergency');
              }}
            />
          ) : null}

          {activeTab === 'Emergency' ? (
            <EmergencyScreen
              subView={emergencySubView}
              onChangeSubView={setEmergencySubView}
            />
          ) : null}
        </View>

        <BottomTabNavigator
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          emergencyBadgeCount={emergencyBadgeCount}
        />

        <EmergencyOverlay />
      </SafeAreaView>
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
