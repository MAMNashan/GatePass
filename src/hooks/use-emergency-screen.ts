import { useCallback } from 'react';
import { IconName } from '../components/icon';
import { COLORS } from '../constants/theme';
import { reconnectMQTT } from '../api/services/mqtt-service';
import { useAlarmStore } from '../store/use-alarm-store';
import { MqttConnectionStatus } from '../types/gatepass';

interface ConnectionView {
  title: string;
  text: string;
  icon: IconName;
  tint: string;
  background: string;
}

function getConnectionView(status: MqttConnectionStatus): ConnectionView {
  switch (status) {
    case 'connected':
      return {
        title: 'Listening for alarms',
        text: 'Evacuation alerts will appear full-screen the moment they arrive.',
        icon: 'broadcast',
        tint: COLORS.success,
        background: COLORS.successLight,
      };
    case 'connecting':
    case 'reconnecting':
      return {
        title: status === 'connecting' ? 'Connecting…' : 'Reconnecting…',
        text: 'Trying to reach the alarm server automatically.',
        icon: 'refresh',
        tint: COLORS.warning,
        background: COLORS.warningLight,
      };
    case 'error':
      return {
        title: 'Connection problem',
        text: 'Cannot reach the alarm server. GatePass keeps retrying.',
        icon: 'wifiOff',
        tint: COLORS.danger,
        background: COLORS.dangerLight,
      };
    default:
      return {
        title: 'Not connected',
        text: 'Alarm notifications are paused.',
        icon: 'wifiOff',
        tint: COLORS.textMuted,
        background: COLORS.surfaceAlt,
      };
  }
}

export function useEmergencyScreen() {
  const mqttStatus = useAlarmStore(state => state.mqttStatus);
  const mqttError = useAlarmStore(state => state.mqttError);
  const activeAlarm = useAlarmStore(state => state.activeAlarm);
  const alarmQueue = useAlarmStore(state => state.alarmQueue);
  const seenAlarmIds = useAlarmStore(state => state.seenAlarmIds);
  const confirmedAlarms = useAlarmStore(state => state.confirmedAlarms);
  const receiveAlarm = useAlarmStore(state => state.receiveAlarm);

  const isConnected = mqttStatus === 'connected';
  const connectionView = getConnectionView(mqttStatus);
  const simulateAlarm = useCallback(() => {
    receiveAlarm({
      alarmId: `ALARM-DEMO-${Date.now().toString().slice(-4)}`,
      message: 'Simulated practice evacuation on Site 1.',
    });
  }, [receiveAlarm]);
  const simulateDuplicateAndQueuedAlarms = useCallback(() => {
    const suffix = Date.now().toString().slice(-4);
    receiveAlarm({
      alarmId: `ALARM-Q1-${suffix}`,
      message: 'First evacuation alarm (North Gate).',
    });
    receiveAlarm({
      alarmId: `ALARM-Q1-${suffix}`,
      message: 'Duplicate alarm should be ignored.',
    });
    receiveAlarm({
      alarmId: `ALARM-Q2-${suffix}`,
      message: 'Second evacuation alarm (Power Room).',
    });
  }, [receiveAlarm]);

  return {
    mqttStatus,
    mqttError,
    activeAlarm,
    alarmQueue,
    seenAlarmIds,
    confirmedAlarms,
    isConnected,
    connectionView,
    reconnect: reconnectMQTT,
    simulateAlarm,
    simulateDuplicateAndQueuedAlarms,
  };
}
