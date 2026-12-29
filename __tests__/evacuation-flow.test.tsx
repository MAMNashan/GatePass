import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { Buffer } from 'buffer';
import mqtt, { MqttClient } from 'mqtt';
import {
  connectMQTT,
  resetMqttServiceForTests,
  triggerManagerEvacuation,
} from '../src/api/services/mqtt-service';
import { endSiteEvacuation } from '../src/api/services/evacuation-end-service';
import { verifyEvacuationQrForManagerScan } from '../src/api/services/evacuation-qr-service';
import { EmergencyOverlay } from '../src/components/emergency-overlay';
import { APP_CONFIG, MQTT_TOPICS } from '../src/constants/config';
import {
  ensureDatabaseSeeded,
  evacuationHistoryRepository,
  resetDatabaseForTests,
} from '../src/db';
import { GateScannerScreen } from '../src/screens/gate-scanner-screen';
import {
  flushAlarmDatabaseWrites,
  useAlarmStore,
} from '../src/store/use-alarm-store';
import { WorkerPassScreen } from '../src/screens/worker-pass-screen';
import { formatTime } from '../src/utils/date-formatter';

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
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
  const MockCamera = () => ReactLib.createElement(View, { testID: 'camera' });
  MockCamera.getCameraPermissionStatus = () => 'granted';
  return {
    Camera: MockCamera,
    useCameraDevice: () => ({ id: 'back' }),
    useCameraPermission: () => ({
      hasPermission: true,
      requestPermission: jest.fn(async () => true),
    }),
    useCodeScanner: jest.fn(() => ({})),
  };
});

jest.mock('mqtt', () => ({
  __esModule: true,
  default: {
    connect: jest.fn(),
  },
}));

type EventHandler = (...args: unknown[]) => void;

interface BrokerBackedClient {
  connected: boolean;
  reconnecting: boolean;
  on: jest.Mock;
  subscribe: jest.Mock;
  publish: jest.Mock;
  reconnect: jest.Mock;
  removeAllListeners: jest.Mock;
  end: jest.Mock;
  emit: (event: string, ...args: unknown[]) => void;
}

function createBrokerBackedClient(): {
  client: BrokerBackedClient;
  published: Array<{
    topic: string;
    payload: string;
    options: { qos: number; retain?: boolean };
  }>;
} {
  const listeners = new Map<string, EventHandler[]>();
  const published: Array<{
    topic: string;
    payload: string;
    options: { qos: number; retain?: boolean };
  }> = [];

  const client: BrokerBackedClient = {
    connected: false,
    reconnecting: false,
    on: jest.fn((event: string, handler: EventHandler) => {
      const existing = listeners.get(event) ?? [];
      listeners.set(event, [...existing, handler]);
      return client;
    }),
    subscribe: jest.fn((_topic, _opts, cb) => {
      cb?.(null);
      return client;
    }),
    publish: jest.fn((topic, payload, options, cb) => {
      published.push({ topic, payload, options });
      cb?.(null);
      // Echo broker delivery to subscribers on the same topic.
      if (topic === MQTT_TOPICS.evacuation || topic === MQTT_TOPICS.safe) {
        const handlers = listeners.get('message') ?? [];
        handlers.forEach(handler =>
          handler(topic, Buffer.from(payload, 'utf8'), {
            retain: Boolean(options?.retain),
          }),
        );
      }
      return client;
    }),
    reconnect: jest.fn(() => client),
    removeAllListeners: jest.fn(() => {
      listeners.clear();
      return client;
    }),
    end: jest.fn(() => {
      client.connected = false;
      return client;
    }),
    emit: (event: string, ...args: unknown[]) => {
      const handlers = listeners.get(event) ?? [];
      handlers.forEach(handler => handler(...args));
    },
  };

  return { client, published };
}

function getAllText(tree: ReactTestRenderer.ReactTestRenderer): string {
  return tree.root
    .findAllByType(Text)
    .map(node => node.props.children)
    .flat(Infinity)
    .join(' ');
}

describe('Manager trigger -> MQTT -> Worker EmergencyOverlay end-to-end flow', () => {
  beforeEach(async () => {
    resetMqttServiceForTests();
    await resetDatabaseForTests();
    await ensureDatabaseSeeded();
    useAlarmStore.getState().resetAlarms();
    jest.mocked(mqtt.connect).mockReset();
  });

  afterEach(async () => {
    await flushAlarmDatabaseWrites();
    resetMqttServiceForTests();
    useAlarmStore.getState().resetAlarms();
  });

  test('Trigger Evacuation publishes retained QoS 1 alert + gate unlock and wakes EmergencyOverlay on Worker', async () => {
    const { client, published } = createBrokerBackedClient();
    jest.mocked(mqtt.connect).mockReturnValue(client as unknown as MqttClient);

    // Connect and subscribe to both evacuation and safe topics.
    await connectMQTT({
      clientIdSeed: 'user-worker',
      onStatusChange: (status, err) =>
        useAlarmStore.getState().setMqttStatus(status, err ?? null),
      onEvacuationMessage: payload => {
        useAlarmStore.getState().receiveAlarm(payload);
      },
      onSafeMessage: payload => {
        useAlarmStore.getState().receiveSafeReport(payload);
      },
    });
    client.connected = true;
    client.emit('connect');

    let overlayTree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      overlayTree = ReactTestRenderer.create(<EmergencyOverlay />);
    });
    expect(getAllText(overlayTree)).toBe('');

    // Manager taps Trigger Evacuation from WorkerPassScreen.
    const navigateToScanner = jest.fn();
    let managerPassTree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      managerPassTree = ReactTestRenderer.create(
        <WorkerPassScreen
          isManager
          onTriggerEvacuation={async () => {
            await triggerManagerEvacuation({
              triggeredBy: 'manager@example.com',
              lastSequence: useAlarmStore.getState().lastProcessedSequence,
              issuedAt: 1_797_855_000_000,
            });
            useAlarmStore.getState().startManagerEvacuation();
            navigateToScanner();
          }}
        />,
      );
    });

    const [triggerButton] = managerPassTree.root.findAllByProps({
      accessibilityLabel: 'Trigger Evacuation',
    });

    await ReactTestRenderer.act(async () => {
      triggerButton.props.onPress();
    });

    // Confirmation modal gates publishing until the 4-digit passcode is entered.
    expect(
      published.filter(item => item.topic === MQTT_TOPICS.evacuation),
    ).toHaveLength(0);
    expect(navigateToScanner).not.toHaveBeenCalled();

    const passcodeInput = managerPassTree.root.findByProps({
      accessibilityLabel: '4-digit evacuation passcode',
    });
    await ReactTestRenderer.act(async () => {
      passcodeInput.props.onChangeText(APP_CONFIG.EVACUATION_CONFIRM_PASSCODE);
    });

    const [confirmButton] = managerPassTree.root.findAllByProps({
      accessibilityLabel: 'Confirm Evacuation',
    });
    await ReactTestRenderer.act(async () => {
      confirmButton.props.onPress();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(navigateToScanner).toHaveBeenCalledTimes(1);

    const evacPub = published.find(
      item => item.topic === MQTT_TOPICS.evacuation,
    );
    const unlockPub = published.find(
      item => item.topic === MQTT_TOPICS.gateUnlock,
    );

    expect(evacPub).toBeDefined();
    expect(evacPub?.options).toEqual({ qos: 1, retain: true });
    const evacBody = JSON.parse(evacPub?.payload ?? '{}') as {
      alarmId: string;
      sequence: number;
      issuedAt: number;
      status: string;
      triggeredBy: string;
    };
    expect(evacBody.alarmId).toMatch(/^EVAC-/u);
    expect(evacBody.status).toBe('ACTIVE');
    expect(evacBody.sequence).toBeGreaterThanOrEqual(1_797_855_000);
    expect(evacBody.issuedAt).toBe(1_797_855_000_000);
    expect(evacBody.triggeredBy).toBe('manager@example.com');

    expect(unlockPub).toBeDefined();
    expect(unlockPub?.options).toEqual({ qos: 1, retain: false });

    // Worker's EmergencyOverlay immediately displays the evacuation alert AND
    // a per-worker, per-event Evacuation QR token.
    const overlayText = getAllText(overlayTree);
    expect(overlayText).toContain('EMERGENCY EVACUATION');
    expect(overlayText).toContain('Evacuate now');
    expect(overlayText).toContain(evacBody.alarmId);
    expect(overlayText).toContain('Evacuation Check-In QR');

    const evacuationQrNode = overlayTree.root.findByProps({
      testID: 'qr-code',
    });
    const evacuationQrPayload = JSON.parse(
      String(evacuationQrNode.props.value),
    ) as {
      type: string;
      token: string;
      evacuationId: string;
      alarmId: string;
      workerId: string;
      name: string;
      email: string;
      issuedAt: number;
    };
    expect(evacuationQrPayload).toMatchObject({
      type: 'EVACUATION_QR',
      evacuationId: evacBody.alarmId,
      alarmId: evacBody.alarmId,
      workerId: 'W001',
      name: 'Alex Perera',
      email: 'alex@example.com',
    });
    expect(evacuationQrPayload.token).toMatch(/^EVACQR-[A-F0-9]{12}-W001$/u);
    expect(overlayText).toContain(`Token ${evacuationQrPayload.token}`);

    // Wait for Worker's overlay token issuance to persist to evacuation_qr_tokens.
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Manager scanning the Worker's Evacuation QR identifies the exact worker in WatermelonDB.
    const qrScanResult = await verifyEvacuationQrForManagerScan(
      String(evacuationQrNode.props.value),
      evacBody.alarmId,
      1_797_855_004_000,
    );
    expect(qrScanResult).toMatchObject({
      valid: true,
      token: evacuationQrPayload.token,
      evacuationId: evacBody.alarmId,
      alarmId: evacBody.alarmId,
      workerId: 'W001',
      workerName: 'Alex Perera',
      email: 'alex@example.com',
    });

    // Re-delivering the same retained alarm is ignored as duplicate.
    client.emit(
      'message',
      MQTT_TOPICS.evacuation,
      Buffer.from(evacPub?.payload ?? '', 'utf8'),
      { retain: true },
    );
    expect(useAlarmStore.getState().alarmQueue).toEqual([]);

    // Worker taps the testing icon -> publishes QoS 1 payload with alarmId, workerId,
    // name, and timestamp to gatepass-nashan/site-1/safe, updating Manager's live
    // Marked as Safe list and persisting to WatermelonDB.
    let scannerTree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      scannerTree = ReactTestRenderer.create(
        <GateScannerScreen
          isActiveTab
          onOpenActivityLog={jest.fn()}
          isEvacuationActive
          onEndEvacuation={() => endSiteEvacuation(1_797_855_010_000)}
        />,
      );
    });

    const [markSafeButton] = overlayTree.root.findAllByProps({
      accessibilityLabel: 'Mark safe (testing only)',
    });
    await ReactTestRenderer.act(async () => {
      markSafeButton.props.onPress();
    });
    const [confirmSafeButton] = overlayTree.root.findAllByProps({
      accessibilityLabel: 'Confirm Mark Safe',
    });
    await ReactTestRenderer.act(async () => {
      confirmSafeButton.props.onPress();
      await Promise.resolve();
      await Promise.resolve();
    });
    await flushAlarmDatabaseWrites();

    const safePub = published.find(item => item.topic === MQTT_TOPICS.safe);
    expect(safePub).toBeDefined();
    expect(safePub?.options).toEqual({ qos: 1, retain: false });
    const safeBody = JSON.parse(safePub?.payload ?? '{}') as {
      alarmId: string;
      workerId: string;
      name: string;
      timestamp: number;
      time: number;
    };
    expect(safeBody).toMatchObject({
      alarmId: evacBody.alarmId,
      workerId: 'W001',
      name: 'Alex Perera',
    });
    expect(typeof safeBody.timestamp).toBe('number');

    const scannerText = getAllText(scannerTree);
    expect(scannerText).toContain('Marked as Safe');
    expect(scannerText).toContain('Alex Perera');
    expect(scannerText).toContain(`W001 · ${formatTime(safeBody.timestamp)}`);

    // Simulate Manager app restart during active evacuation -> list survives via WatermelonDB.
    await ReactTestRenderer.act(async () => {
      useAlarmStore.setState({
        activeAlarm: null,
        markedSafeWorkers: [],
      });
      await useAlarmStore.getState().hydrateFromDatabase();
    });
    expect(useAlarmStore.getState().activeAlarm?.alarmId).toBe(
      evacBody.alarmId,
    );
    expect(useAlarmStore.getState().markedSafeWorkers).toHaveLength(1);
    expect(getAllText(scannerTree)).toContain('Alex Perera');

    // Manager ends evacuation via confirmation sheet -> replaces the retained alarm,
    // preserves safe workers in evacuation_history, and clears active state.
    const [endButton] = scannerTree.root.findAllByProps({
      accessibilityLabel: 'End Evacuation',
    });
    await ReactTestRenderer.act(async () => {
      endButton.props.onPress();
    });
    const [confirmEndButton] = scannerTree.root.findAllByProps({
      accessibilityLabel: 'Confirm end evacuation',
    });
    await ReactTestRenderer.act(async () => {
      confirmEndButton.props.onPress();
      await Promise.resolve();
      await Promise.resolve();
    });
    await flushAlarmDatabaseWrites();

    const endPub = published
      .filter(item => item.topic === MQTT_TOPICS.evacuation)
      .at(-1);
    expect(endPub?.options).toEqual({ qos: 1, retain: true });
    expect(JSON.parse(endPub?.payload ?? '{}')).toMatchObject({
      alarmId: evacBody.alarmId,
      status: 'CLEARED',
    });
    expect(useAlarmStore.getState().activeAlarm).toBeNull();
    expect(useAlarmStore.getState().isManagerEvacuationActive).toBe(false);
    expect(useAlarmStore.getState().markedSafeWorkers).toEqual([]);
    expect(getAllText(overlayTree)).toContain('All clear');
    const [continueButton] = overlayTree.root.findAllByProps({
      accessibilityLabel: 'Continue',
    });
    await ReactTestRenderer.act(async () => {
      continueButton.props.onPress();
    });
    expect(getAllText(overlayTree)).toBe('');

    const historyRecord = await evacuationHistoryRepository.findByAlarmId(
      evacBody.alarmId,
    );
    expect(historyRecord).toMatchObject({
      alarmId: evacBody.alarmId,
      status: 'CLEARED',
    });
    expect(historyRecord?.safeWorkers).toHaveLength(1);
    expect(historyRecord?.safeWorkers[0]).toMatchObject({
      alarmId: evacBody.alarmId,
      workerId: 'W001',
      workerName: 'Alex Perera',
    });

    await ReactTestRenderer.act(async () => {
      await triggerManagerEvacuation({
        triggeredBy: 'manager@example.com',
        lastSequence: useAlarmStore.getState().lastProcessedSequence,
        issuedAt: 1_797_855_020_000,
      });
    });

    expect(getAllText(overlayTree)).toContain('Evacuate now');
    expect(useAlarmStore.getState().activeAlarm?.alarmId).not.toBe(
      evacBody.alarmId,
    );

    await ReactTestRenderer.act(async () => {
      scannerTree.unmount();
      managerPassTree.unmount();
      overlayTree.unmount();
    });
  });
});
