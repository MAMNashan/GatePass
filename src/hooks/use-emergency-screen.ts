import { useCallback, useState } from 'react';
import { IconName } from '../components/icon';
import { COLORS } from '../constants/theme';
import {
  flushPendingMarkSafeQueue,
  retryMarkSafeQueueItem,
} from '../api/services/mark-safe-queue-service';
import { reconnectMQTT } from '../api/services/mqtt-service';
import { useAlarmStore } from '../store/use-alarm-store';
import { useMarkSafeQueueStore } from '../store/use-mark-safe-queue-store';
import { MqttConnectionStatus } from '../types/gatepass';
import {
  clearDevEvacuationState,
  fireDevDuplicateAlarm,
  fireDevEvacuationAlarm,
  fireDevStaleAlarm,
} from '../utils/evacuation-dev-tools';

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
  const markSafeQueueItems = useMarkSafeQueueStore(state => state.items);
  const isFlushingMarkSafe = useMarkSafeQueueStore(state => state.isFlushing);
  const [devStatusNote, setDevStatusNote] = useState<string | null>(null);

  const isConnected = mqttStatus === 'connected';
  const connectionView = getConnectionView(mqttStatus);
  const pendingMarkSafeCount = markSafeQueueItems.filter(
    item => item.status === 'pending',
  ).length;

  const retryMarkSafeItem = useCallback(async (itemId: string) => {
    await retryMarkSafeQueueItem(itemId);
  }, []);

  const flushPendingMarkSafe = useCallback(async () => {
    await flushPendingMarkSafeQueue();
  }, []);

  const simulateAlarm = useCallback(() => {
    const result = fireDevEvacuationAlarm();
    setDevStatusNote(`Fired ${result.alarmId} (${result.outcome})`);
  }, []);

  const simulateDuplicateAlarm = useCallback(() => {
    const result = fireDevDuplicateAlarm();
    setDevStatusNote(`Duplicate ${result.alarmId} → ${result.outcome}`);
  }, []);

  const simulateStaleAlarm = useCallback(() => {
    const result = fireDevStaleAlarm();
    setDevStatusNote(`Stale ${result.alarmId} → ${result.outcome}`);
  }, []);

  const clearEvacuationState = useCallback(async () => {
    const result = await clearDevEvacuationState();
    setDevStatusNote(
      result.clearedRetained
        ? 'Cleared local & broker retained evacuation state'
        : 'Cleared local evacuation state (broker offline)',
    );
  }, []);

  return {
    mqttStatus,
    mqttError,
    activeAlarm,
    alarmQueue,
    seenAlarmIds,
    confirmedAlarms,
    markSafeQueueItems,
    pendingMarkSafeCount,
    isFlushingMarkSafe,
    isConnected,
    connectionView,
    devStatusNote,
    reconnect: reconnectMQTT,
    retryMarkSafeItem,
    flushPendingMarkSafe,
    simulateAlarm,
    simulateDuplicateAlarm,
    simulateStaleAlarm,
    clearEvacuationState,
  };
}
