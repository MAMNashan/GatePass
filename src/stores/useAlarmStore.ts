import { create } from 'zustand';
import {
  EmergencyAlarm,
  MarkSafeStatus,
  MqttConnectionStatus,
} from '../types/gatepass';

export interface SafeConfirmationRecord {
  alarmId: string;
  workerId: string;
  time: number;
}

export interface AlarmState {
  activeAlarm: EmergencyAlarm | null;
  alarmQueue: EmergencyAlarm[];
  seenAlarmIds: string[];
  confirmedAlarms: SafeConfirmationRecord[];
  mqttStatus: MqttConnectionStatus;
  mqttError: string | null;
  markSafeStatus: MarkSafeStatus;
  markSafeError: string | null;
  lastSafeConfirmedAt: number | null;

  receiveAlarm: (
    raw: { alarmId?: unknown; message?: unknown },
    receivedAt?: number,
  ) => 'activated' | 'queued' | 'duplicate' | 'invalid';
  setMqttStatus: (status: MqttConnectionStatus, error?: string | null) => void;
  setMarkSafePublishing: () => void;
  setMarkSafeConfirmed: (workerId: string, time: number) => void;
  setMarkSafeFailed: (error: string) => void;
  advanceAlarmQueue: () => void;
  resetAlarms: () => void;
}

export const useAlarmStore = create<AlarmState>((set, get) => ({
  activeAlarm: null,
  alarmQueue: [],
  seenAlarmIds: [],
  confirmedAlarms: [],
  mqttStatus: 'disconnected',
  mqttError: null,
  markSafeStatus: 'idle',
  markSafeError: null,
  lastSafeConfirmedAt: null,

  receiveAlarm: (raw, receivedAt = Date.now()) => {
    if (
      typeof raw.alarmId !== 'string' ||
      raw.alarmId.trim().length === 0 ||
      typeof raw.message !== 'string' ||
      raw.message.trim().length === 0
    ) {
      return 'invalid';
    }

    const alarmId = raw.alarmId.trim();
    const message = raw.message.trim();
    const { seenAlarmIds, activeAlarm, alarmQueue } = get();

    // Edge Case 2: Ignore duplicate alarm IDs
    if (seenAlarmIds.includes(alarmId)) {
      return 'duplicate';
    }

    const nextAlarm: EmergencyAlarm = {
      alarmId,
      message,
      receivedAt,
    };

    // Edge Case 3: FIFO queue when another alarm is already displayed
    if (activeAlarm === null) {
      set({
        activeAlarm: nextAlarm,
        seenAlarmIds: [...seenAlarmIds, alarmId],
        markSafeStatus: 'idle',
        markSafeError: null,
        lastSafeConfirmedAt: null,
      });
      return 'activated';
    }

    set({
      alarmQueue: [...alarmQueue, nextAlarm],
      seenAlarmIds: [...seenAlarmIds, alarmId],
    });
    return 'queued';
  },

  setMqttStatus: (status, error = null) => {
    set({
      mqttStatus: status,
      mqttError: error,
    });
  },

  setMarkSafePublishing: () => {
    set({
      markSafeStatus: 'publishing',
      markSafeError: null,
    });
  },

  setMarkSafeConfirmed: (workerId, time) => {
    const activeAlarm = get().activeAlarm;
    set(state => ({
      markSafeStatus: 'confirmed',
      markSafeError: null,
      lastSafeConfirmedAt: time,
      confirmedAlarms: activeAlarm
        ? [
            { alarmId: activeAlarm.alarmId, workerId, time },
            ...state.confirmedAlarms,
          ]
        : state.confirmedAlarms,
    }));
  },

  setMarkSafeFailed: error => {
    set({
      markSafeStatus: 'failed',
      markSafeError: error,
    });
  },

  advanceAlarmQueue: () => {
    const { alarmQueue, markSafeStatus } = get();
    // Only allow moving past the active alarm once broker ACK is confirmed
    if (markSafeStatus !== 'confirmed') {
      return;
    }

    if (alarmQueue.length > 0) {
      const [nextAlarm, ...remainingQueue] = alarmQueue;
      set({
        activeAlarm: nextAlarm,
        alarmQueue: remainingQueue,
        markSafeStatus: 'idle',
        markSafeError: null,
        lastSafeConfirmedAt: null,
      });
      return;
    }

    set({
      activeAlarm: null,
      markSafeStatus: 'idle',
      markSafeError: null,
    });
  },

  resetAlarms: () => {
    set({
      activeAlarm: null,
      alarmQueue: [],
      seenAlarmIds: [],
      confirmedAlarms: [],
      markSafeStatus: 'idle',
      markSafeError: null,
      lastSafeConfirmedAt: null,
    });
  },
}));
