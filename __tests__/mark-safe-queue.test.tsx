import React from 'react';
import { Animated, Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import App from '../App';
import {
  flushPendingMarkSafeQueue,
  MAX_AUTO_FLUSH_ATTEMPTS,
  OFFLINE_PENDING_MESSAGE,
  retryMarkSafeQueueItem,
  submitMarkSafeConfirmation,
} from '../src/api/services/mark-safe-queue-service';
import { publishMarkSafe } from '../src/api/services/mqtt-service';
import { resetAlarmSoundForTests } from '../src/api/services/alarm-sound';
import { EmergencyOverlay } from '../src/components/emergency-overlay';
import { resetDatabaseForTests } from '../src/db';
import { EmergencyScreen } from '../src/screens/emergency-screen';
import {
  flushAlarmDatabaseWrites,
  useAlarmStore,
} from '../src/store/use-alarm-store';
import { useAuthStore } from '../src/store/use-auth-store';
import {
  buildMarkSafeQueueKey,
  MARK_SAFE_QUEUE_STORAGE_KEY,
  useMarkSafeQueueStore,
} from '../src/store/use-mark-safe-queue-store';

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
  },
}));

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  NetInfoStateType: {
    none: 'none',
    bluetooth: 'bluetooth',
    cellular: 'cellular',
  },
  NetInfoCellularGeneration: {
    '2g': '2g',
    '3g': '3g',
  },
  default: {
    fetch: jest.fn(async () => ({
      isConnected: true,
      isInternetReachable: true,
      type: 'wifi',
    })),
    refresh: jest.fn(async () => ({
      isConnected: true,
      isInternetReachable: true,
      type: 'wifi',
    })),
    addEventListener: jest.fn(() => jest.fn()),
  },
}));

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

jest.mock('react-native-qrcode-svg', () => {
  const ReactLib = require('react');
  const { View } = require('react-native');
  return (props: Record<string, unknown>) =>
    ReactLib.createElement(View, { testID: 'qr-code', ...props });
});

jest.mock('react-native-vision-camera', () => {
  const ReactLib = require('react');
  const { View } = require('react-native');
  return {
    Camera: () => ReactLib.createElement(View),
    useCameraDevice: () => ({ id: 'back' }),
    useCameraPermission: () => ({
      hasPermission: true,
      requestPermission: jest.fn(async () => true),
    }),
    useCodeScanner: jest.fn(() => ({})),
  };
});

jest.mock('../src/components/splash-screen', () => ({
  AnimatedSplashScreen: () => null,
}));

jest.mock('../src/api/services/mqtt-service', () => ({
  connectMQTT: jest.fn(async () => null),
  disconnectMQTT: jest.fn(),
  reconnectMQTT: jest.fn(),
  triggerManagerEvacuation: jest.fn(),
  clearRetainedEvacuation: jest.fn(async () => undefined),
  publishMarkSafe: jest.fn(),
  subscribeToAttendance: jest.fn(() => jest.fn()),
  subscribeToSafeConfirmation: jest.fn(() => jest.fn()),
  subscribeToSiteOccupancy: jest.fn(() => jest.fn()),
  getMqttIndicatorState: (status: string) =>
    status === 'connected'
      ? 'connected'
      : status === 'connecting' || status === 'reconnecting'
      ? 'reconnecting'
      : 'offline',
}));

function getAllText(tree: ReactTestRenderer.ReactTestRenderer): string {
  return tree.root
    .findAllByType(Text)
    .map(node => node.props.children)
    .flat(Infinity)
    .join(' ');
}

describe('W2-08: Offline Mark Safe Queue', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    resetAlarmSoundForTests();
    await resetDatabaseForTests();
    useAlarmStore.getState().resetAlarms();
    useAuthStore.getState().clearSession();
    useMarkSafeQueueStore.getState().clearQueue();
  });

  afterEach(async () => {
    resetAlarmSoundForTests();
    await flushAlarmDatabaseWrites();
    useAlarmStore.getState().resetAlarms();
    useAuthStore.getState().clearSession();
    useMarkSafeQueueStore.getState().clearQueue();
    jest.restoreAllMocks();
  });

  test('persists offline Mark Safe submissions as pending and suppresses duplicate alarmId + workerId entries', async () => {
    const offlinePublisher = jest.fn(async () => {
      throw new Error(
        'Not connected to MQTT broker. Wait for reconnection and try again.',
      );
    });

    const first = await submitMarkSafeConfirmation({
      alarmId: 'EVAC-OFFLINE-1',
      workerId: 'W001',
      workerName: 'Alex Perera',
      timestamp: 1_798_600_000_000,
      publisher: offlinePublisher,
    });

    expect(first.status).toBe('pending');
    expect(first.deduplicated).toBe(false);
    expect(first.item.id).toBe(buildMarkSafeQueueKey('EVAC-OFFLINE-1', 'W001'));
    expect(first.item.lastError).toBe(OFFLINE_PENDING_MESSAGE);
    expect(useMarkSafeQueueStore.getState().items).toHaveLength(1);

    // Persisted to AsyncStorage for cold restart survival.
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      MARK_SAFE_QUEUE_STORAGE_KEY,
      expect.stringContaining('EVAC-OFFLINE-1'),
    );

    // Repeated tap for same alarmId + workerId never creates a duplicate entry.
    const second = await submitMarkSafeConfirmation({
      alarmId: 'EVAC-OFFLINE-1',
      workerId: 'W001',
      workerName: 'Alex Perera',
      timestamp: 1_798_600_005_000,
      isOnline: false,
      publisher: offlinePublisher,
    });

    expect(second.deduplicated).toBe(true);
    expect(second.status).toBe('pending');
    expect(useMarkSafeQueueStore.getState().items).toHaveLength(1);

    // Distinct alarmId for same worker is tracked separately.
    await submitMarkSafeConfirmation({
      alarmId: 'EVAC-OFFLINE-2',
      workerId: 'W001',
      workerName: 'Alex Perera',
      timestamp: 1_798_600_010_000,
      isOnline: false,
      publisher: offlinePublisher,
    });
    expect(useMarkSafeQueueStore.getState().items).toHaveLength(2);
  });

  test('auto-flushes pending items chronologically on reconnect, updates status to sent, and prevents concurrent duplicate publishes', async () => {
    useAlarmStore.getState().receiveAlarm({
      alarmId: 'EVAC-FLUSH-2',
      message: 'Active flush evacuation',
    });

    await submitMarkSafeConfirmation({
      alarmId: 'EVAC-FLUSH-1',
      workerId: 'W001',
      workerName: 'Alex Perera',
      timestamp: 1_798_610_000_000,
      isOnline: false,
    });
    await submitMarkSafeConfirmation({
      alarmId: 'EVAC-FLUSH-2',
      workerId: 'W001',
      workerName: 'Alex Perera',
      timestamp: 1_798_610_005_000,
      isOnline: false,
    });

    const publishedOrder: string[] = [];
    const onlinePublisher = jest.fn(
      async (
        workerId: string,
        time = Date.now(),
        metadata?: { alarmId?: string },
      ) => {
        publishedOrder.push(`${metadata?.alarmId ?? ''}:${workerId}`);
        return { workerId, time, alarmId: metadata?.alarmId };
      },
    );

    // Concurrent reconnect flushes share one in-flight execution.
    const [resultA, resultB] = await Promise.all([
      flushPendingMarkSafeQueue(onlinePublisher),
      flushPendingMarkSafeQueue(onlinePublisher),
    ]);

    expect(resultA).toEqual({ attempted: 2, sent: 2, pending: 0, failed: 0 });
    expect(resultB).toEqual(resultA);
    expect(publishedOrder).toEqual(['EVAC-FLUSH-1:W001', 'EVAC-FLUSH-2:W001']);
    expect(onlinePublisher).toHaveBeenCalledTimes(2);

    const items = useMarkSafeQueueStore.getState().items;
    expect(items.every(item => item.status === 'sent')).toBe(true);
    expect(items.every(item => item.sentAt !== null)).toBe(true);
    expect(useAlarmStore.getState().markSafeStatus).toBe('confirmed');

    // Re-submitting an already-sent alarmId + workerId is suppressed cleanly.
    const duplicateAfterSent = await submitMarkSafeConfirmation({
      alarmId: 'EVAC-FLUSH-2',
      workerId: 'W001',
      publisher: onlinePublisher,
    });
    expect(duplicateAfterSent.deduplicated).toBe(true);
    expect(duplicateAfterSent.status).toBe('sent');
    expect(onlinePublisher).toHaveBeenCalledTimes(2);
  });

  test('marks non-offline errors or exhausted auto-retries as failed and supports manual retry to sent', async () => {
    const failingPublisher = jest.fn(async () => {
      throw new Error('Broker rejected QoS 1 publish (ACL denied)');
    });

    const failedResult = await submitMarkSafeConfirmation({
      alarmId: 'EVAC-FAIL-1',
      workerId: 'W004',
      workerName: 'Priya Nair',
      timestamp: 1_798_620_000_000,
      publisher: failingPublisher,
    });

    expect(failedResult.status).toBe('failed');
    expect(failedResult.error).toContain('ACL denied');
    expect(
      useMarkSafeQueueStore
        .getState()
        .getItemByAlarmAndWorker('EVAC-FAIL-1', 'W004'),
    ).toMatchObject({
      status: 'failed',
      lastError: 'Broker rejected QoS 1 publish (ACL denied)',
    });

    // Manual retry succeeds and updates status to sent.
    const recoveredPublisher = jest.fn(
      async (workerId: string, time = Date.now()) => ({ workerId, time }),
    );
    const retried = await retryMarkSafeQueueItem('EVAC-FAIL-1', {
      workerId: 'W004',
      publisher: recoveredPublisher,
    });

    expect(retried?.status).toBe('sent');
    expect(recoveredPublisher).toHaveBeenCalledTimes(1);
    expect(
      useMarkSafeQueueStore
        .getState()
        .getItemByAlarmAndWorker('EVAC-FAIL-1', 'W004')?.status,
    ).toBe('sent');

    // Repeated offline flush failures eventually transition to failed after MAX_AUTO_FLUSH_ATTEMPTS.
    await submitMarkSafeConfirmation({
      alarmId: 'EVAC-RETRY-CAP',
      workerId: 'W004',
      isOnline: false,
    });
    const offlinePublisher = jest.fn(async () => {
      throw new Error('Network connection timed out');
    });

    for (let attempt = 1; attempt < MAX_AUTO_FLUSH_ATTEMPTS; attempt += 1) {
      const flushRes = await flushPendingMarkSafeQueue(offlinePublisher);
      expect(flushRes.pending).toBe(1);
      expect(flushRes.failed).toBe(0);
    }

    const finalFlush = await flushPendingMarkSafeQueue(offlinePublisher);
    expect(finalFlush.failed).toBe(1);
    expect(
      useMarkSafeQueueStore
        .getState()
        .getItemByAlarmAndWorker('EVAC-RETRY-CAP', 'W004')?.status,
    ).toBe('failed');
  });

  test('displays pending, failed, retry, and sent states in EmergencyOverlay', async () => {
    jest.spyOn(Animated, 'loop').mockImplementation(() => ({
      start: jest.fn(),
      stop: jest.fn(),
      reset: jest.fn(),
    }));

    useAlarmStore.getState().receiveAlarm({
      alarmId: 'EVAC-UI-QUEUE-1',
      message: 'Overlay queue feedback test',
    });

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(<EmergencyOverlay />);
    });

    // 1. Offline tap -> shows Pending card and persists queued entry.
    jest
      .mocked(publishMarkSafe)
      .mockRejectedValueOnce(new Error('Not connected to MQTT broker.'));

    const [markSafeBtn] = tree.root.findAllByProps({
      accessibilityLabel: 'Mark safe (testing only)',
    });
    await ReactTestRenderer.act(async () => {
      markSafeBtn.props.onPress();
    });
    const [confirmSafeButton] = tree.root.findAllByProps({
      accessibilityLabel: 'Confirm Mark Safe',
    });
    await ReactTestRenderer.act(async () => {
      confirmSafeButton.props.onPress();
    });

    expect(
      tree.root.findByProps({ testID: 'mark-safe-pending-card' }),
    ).toBeTruthy();
    expect(getAllText(tree)).toContain('Pending');

    // 2. Manual retry fails with broker error -> shows Failed card with Retry button.
    jest
      .mocked(publishMarkSafe)
      .mockRejectedValueOnce(new Error('Server 503 unavailable'));

    const [retryPendingBtn] = tree.root.findAllByProps({
      accessibilityLabel: 'Retry Mark Safe',
    });
    await ReactTestRenderer.act(async () => {
      await retryPendingBtn.props.onPress();
    });

    expect(
      tree.root.findByProps({ testID: 'mark-safe-failed-card' }),
    ).toBeTruthy();
    expect(getAllText(tree)).toContain('Server 503 unavailable');

    // 3. Manual retry succeeds -> updates to Sent confirmation card.
    jest.mocked(publishMarkSafe).mockResolvedValueOnce({
      workerId: 'W001',
      time: 1_798_630_000_000,
    });

    const [retryFailedBtn] = tree.root.findAllByProps({
      accessibilityLabel: 'Retry Mark Safe',
    });
    await ReactTestRenderer.act(async () => {
      await retryFailedBtn.props.onPress();
    });

    expect(
      tree.root.findByProps({ testID: 'mark-safe-sent-card' }),
    ).toBeTruthy();
    expect(getAllText(tree)).toContain('You are marked safe');
    expect(getAllText(tree)).toContain('Sent');

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('survives cold restart via gatepass-mark-safe-queue persistence and suppresses double-publish during concurrent submit + flush', async () => {
    // 1. Enqueue offline and capture persisted AsyncStorage snapshot.
    await submitMarkSafeConfirmation({
      alarmId: 'EVAC-RESTART-1',
      workerId: 'W001',
      workerName: 'Alex Perera',
      timestamp: 1_798_640_000_000,
      isOnline: false,
    });

    const writeCalls = jest
      .mocked(AsyncStorage.setItem)
      .mock.calls.filter(([key]) => key === MARK_SAFE_QUEUE_STORAGE_KEY);
    const latestSnapshot = writeCalls[writeCalls.length - 1]?.[1];
    expect(latestSnapshot).toBeTruthy();

    // 2. Simulate cold app restart: clear in-memory queue and rehydrate from AsyncStorage.
    useMarkSafeQueueStore.setState({ items: [], hasHydrated: false });
    jest
      .mocked(AsyncStorage.getItem)
      .mockResolvedValueOnce(latestSnapshot ?? null);
    await useMarkSafeQueueStore.persist.rehydrate();

    expect(useMarkSafeQueueStore.getState().items).toHaveLength(1);
    expect(useMarkSafeQueueStore.getState().items[0]).toMatchObject({
      id: 'EVAC-RESTART-1:W001',
      status: 'pending',
    });

    // 3. Slow in-flight submit + rapid double-tap + simultaneous auto-flush must publish ONLY ONCE per item.
    const pendingResolvers: Array<() => void> = [];
    const slowPublisher = jest.fn(
      (workerId: string, time = Date.now()) =>
        new Promise<{ workerId: string; time: number }>(resolve => {
          pendingResolvers.push(() => resolve({ workerId, time }));
        }),
    );

    const submitA = submitMarkSafeConfirmation({
      alarmId: 'EVAC-INFLIGHT-1',
      workerId: 'W004',
      timestamp: 1_798_640_010_000,
      publisher: slowPublisher,
    });
    const submitB = submitMarkSafeConfirmation({
      alarmId: 'EVAC-INFLIGHT-1',
      workerId: 'W004',
      timestamp: 1_798_640_010_000,
      publisher: slowPublisher,
    });
    const concurrentFlush = flushPendingMarkSafeQueue(slowPublisher);

    // Flush resolves EVAC-RESTART-1 while EVAC-INFLIGHT-1 is already in flight (skipped by flush).
    while (pendingResolvers.length > 0) {
      pendingResolvers.shift()?.();
      await Promise.resolve();
    }
    await Promise.all([submitA, submitB, concurrentFlush]);

    // Publisher called once for EVAC-INFLIGHT-1 + once for EVAC-RESTART-1 = 2 total (never 3).
    expect(slowPublisher).toHaveBeenCalledTimes(2);
    expect(
      useMarkSafeQueueStore
        .getState()
        .getItemByAlarmAndWorker('EVAC-INFLIGHT-1', 'W004')?.status,
    ).toBe('sent');
    expect(
      useMarkSafeQueueStore
        .getState()
        .getItemByAlarmAndWorker('EVAC-RESTART-1', 'W001')?.status,
    ).toBe('sent');
  });

  test('auto-flushes pending Mark Safe queue in App when MQTT reconnects while online and supports manual retry in EmergencyScreen', async () => {
    jest.spyOn(Animated, 'loop').mockImplementation(() => ({
      start: jest.fn(),
      stop: jest.fn(),
      reset: jest.fn(),
    }));

    // Enqueue a pending offline confirmation before reconnect.
    await submitMarkSafeConfirmation({
      alarmId: 'EVAC-APP-RECONNECT-1',
      workerId: 'W001',
      workerName: 'Alex Perera',
      timestamp: 1_798_650_000_000,
      isOnline: false,
    });

    useAuthStore.setState({
      user: {
        id: 'user-alex',
        email: 'alex@example.com',
        name: 'Alex Perera',
        role: 'worker',
      },
      role: 'worker',
      tokens: {
        accessToken: 'token',
        refreshToken: 'refresh',
        tokenType: 'Bearer',
        expiresIn: 3600,
      },
      isRestoring: false,
    });
    useAlarmStore.setState({
      hasHydrated: true,
      mqttStatus: 'disconnected',
    });

    jest.mocked(publishMarkSafe).mockResolvedValue({
      workerId: 'W001',
      time: 1_798_650_000_000,
      alarmId: 'EVAC-APP-RECONNECT-1',
    });

    let appTree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      appTree = ReactTestRenderer.create(<App />);
    });

    // While disconnected, pending item is NOT published yet.
    expect(publishMarkSafe).not.toHaveBeenCalled();

    // Once MQTT transitions to connected while online, App auto-flushes once to `sent`.
    await ReactTestRenderer.act(async () => {
      useAlarmStore.getState().setMqttStatus('connected');
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(publishMarkSafe).toHaveBeenCalledTimes(1);
    expect(
      useMarkSafeQueueStore
        .getState()
        .getItemByAlarmAndWorker('EVAC-APP-RECONNECT-1', 'W001')?.status,
    ).toBe('sent');

    await ReactTestRenderer.act(async () => {
      appTree.unmount();
    });

    // EmergencyScreen displays failed items with manual Retry button and transitions to Sent.
    jest
      .mocked(publishMarkSafe)
      .mockRejectedValueOnce(new Error('Broker ACL denied'));
    await submitMarkSafeConfirmation({
      alarmId: 'EVAC-SCREEN-FAIL-1',
      workerId: 'W001',
      timestamp: 1_798_650_020_000,
    });

    let screenTree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      screenTree = ReactTestRenderer.create(<EmergencyScreen />);
    });

    expect(getAllText(screenTree)).toContain('Failed');
    expect(getAllText(screenTree)).toContain('Broker ACL denied');

    jest.mocked(publishMarkSafe).mockResolvedValueOnce({
      workerId: 'W001',
      time: 1_798_650_020_000,
      alarmId: 'EVAC-SCREEN-FAIL-1',
    });

    const [retryBtn] = screenTree.root.findAllByProps({
      accessibilityLabel: 'Retry Mark Safe EVAC-SCREEN-FAIL-1',
    });
    await ReactTestRenderer.act(async () => {
      await retryBtn.props.onPress();
    });

    expect(
      useMarkSafeQueueStore
        .getState()
        .getItemByAlarmAndWorker('EVAC-SCREEN-FAIL-1', 'W001')?.status,
    ).toBe('sent');

    await ReactTestRenderer.act(async () => {
      screenTree.unmount();
    });
  });

  test('isolates queued Mark Safe states per worker and shows accessible Pending, Sent, Failed, Retry, and Sync pending now controls', async () => {
    jest.spyOn(Animated, 'loop').mockImplementation(() => ({
      start: jest.fn(),
      stop: jest.fn(),
      reset: jest.fn(),
    }));

    // Seed Worker A (W001) entries across all 3 states.
    await submitMarkSafeConfirmation({
      alarmId: 'EVAC-W1-PENDING',
      workerId: 'W001',
      workerName: 'Alex Perera',
      timestamp: 1_798_660_000_000,
      isOnline: false,
    });
    jest
      .mocked(publishMarkSafe)
      .mockRejectedValueOnce(new Error('W1 secret error'));
    await submitMarkSafeConfirmation({
      alarmId: 'EVAC-W1-FAILED',
      workerId: 'W001',
      workerName: 'Alex Perera',
      timestamp: 1_798_660_010_000,
    });

    // Seed Worker B (W004) entries across Pending, Sent, and Failed.
    await submitMarkSafeConfirmation({
      alarmId: 'EVAC-W4-PENDING',
      workerId: 'W004',
      workerName: 'Priya Nair',
      timestamp: 1_798_660_020_000,
      isOnline: false,
    });
    jest.mocked(publishMarkSafe).mockResolvedValueOnce({
      workerId: 'W004',
      time: 1_798_660_030_000,
      alarmId: 'EVAC-W4-SENT',
    });
    await submitMarkSafeConfirmation({
      alarmId: 'EVAC-W4-SENT',
      workerId: 'W004',
      workerName: 'Priya Nair',
      timestamp: 1_798_660_030_000,
    });
    jest
      .mocked(publishMarkSafe)
      .mockRejectedValueOnce(new Error('W4 delivery rejected'));
    await submitMarkSafeConfirmation({
      alarmId: 'EVAC-W4-FAILED',
      workerId: 'W004',
      workerName: 'Priya Nair',
      timestamp: 1_798_660_040_000,
    });

    // Sign in as Worker B (Priya Nair, W004) while connected.
    useAuthStore.setState({
      user: {
        id: 'user-priya-nair',
        email: 'priya.nair@example.com',
        name: 'Priya Nair',
        role: 'worker',
      },
      role: 'worker',
      isRestoring: false,
    });
    useAlarmStore.setState({
      mqttStatus: 'connected',
      activeAlarm: {
        alarmId: 'EVAC-W4-PENDING',
        message: 'Worker B pending test',
        receivedAt: 1_798_660_020_000,
      },
      markSafeStatus: 'idle',
      markSafeError: null,
    });

    // 1. EmergencyScreen shows ONLY W004's Pending, Sent, Failed entries — zero W001 leakage.
    let screenTree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      screenTree = ReactTestRenderer.create(<EmergencyScreen />);
    });

    const screenText = getAllText(screenTree);
    expect(screenText).toContain('EVAC-W4-PENDING');
    expect(screenText).toContain('EVAC-W4-SENT');
    expect(screenText).toContain('EVAC-W4-FAILED');
    expect(screenText).toContain('1 pending');
    expect(screenText).toContain('W4 delivery rejected');
    expect(screenText).not.toContain('EVAC-W1-PENDING');
    expect(screenText).not.toContain('EVAC-W1-FAILED');
    expect(screenText).not.toContain('W1 secret error');

    // Accessible labels for each status row + Retry + Sync pending now (when connected).
    expect(
      screenTree.root.findByProps({
        accessibilityLabel: 'Mark Safe for EVAC-W4-PENDING, status Pending',
      }),
    ).toBeTruthy();
    expect(
      screenTree.root.findByProps({
        accessibilityLabel: 'Mark Safe for EVAC-W4-SENT, status Sent',
      }),
    ).toBeTruthy();
    expect(
      screenTree.root.findByProps({
        accessibilityLabel: 'Mark Safe for EVAC-W4-FAILED, status Failed',
      }),
    ).toBeTruthy();
    expect(
      screenTree.root.findByProps({
        accessibilityLabel: 'Retry Mark Safe EVAC-W4-FAILED',
      }),
    ).toBeTruthy();
    expect(
      screenTree.root.findByProps({
        accessibilityLabel: 'Sync pending now',
      }),
    ).toBeTruthy();

    // When disconnected, Sync pending now is hidden.
    await ReactTestRenderer.act(async () => {
      useAlarmStore.getState().setMqttStatus('disconnected');
    });
    expect(
      screenTree.root.findAllByProps({
        accessibilityLabel: 'Sync pending now',
      }),
    ).toHaveLength(0);

    await ReactTestRenderer.act(async () => {
      screenTree.unmount();
    });

    // 2. EmergencyOverlay scopes strictly to W004 (never shows W001's status) and exposes Sync pending now when connected.
    await ReactTestRenderer.act(async () => {
      useAlarmStore.getState().setMqttStatus('connected');
    });
    let overlayTree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      overlayTree = ReactTestRenderer.create(<EmergencyOverlay />);
    });

    expect(
      overlayTree.root.findByProps({
        accessibilityLabel: 'Mark Safe status: Pending',
      }),
    ).toBeTruthy();
    expect(
      overlayTree.root.findByProps({
        accessibilityLabel: 'Sync pending now',
      }),
    ).toBeTruthy();

    // Switch active alarm to EVAC-W1-FAILED (where W001 failed, W004 has NOT tapped yet)
    // -> W004 sees clean testing icon, never W001's failed error!
    await ReactTestRenderer.act(async () => {
      useAlarmStore.setState({
        activeAlarm: {
          alarmId: 'EVAC-W1-FAILED',
          message: 'Shared site alarm',
          receivedAt: 1_798_660_010_000,
        },
        markSafeStatus: 'idle',
        markSafeError: null,
      });
    });

    const overlayText = getAllText(overlayTree);
    expect(overlayText).not.toContain('W1 secret error');
    expect(
      overlayTree.root.findByProps({
        accessibilityLabel: 'Mark safe (testing only)',
      }),
    ).toBeTruthy();

    await ReactTestRenderer.act(async () => {
      overlayTree.unmount();
    });
  });
});
