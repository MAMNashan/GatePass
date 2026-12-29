import React from 'react';
import { Buffer } from 'buffer';
import mqtt, { MqttClient } from 'mqtt';
import { Animated } from 'react-native';
import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react-native';
import {
  isAlarmSoundPlaying,
  resetAlarmSoundForTests,
} from '../src/api/services/alarm-sound';
import { submitMarkSafeConfirmation } from '../src/api/services/mark-safe-queue-service';
import {
  connectMQTT,
  resetMqttServiceForTests,
} from '../src/api/services/mqtt-service';
import {
  flushPendingSafeConfirmations,
  listenForSafeConfirmation,
  parseSafeConfirmation,
  resetSafeConfirmationsForTests,
  shareSafeConfirmation,
} from '../src/api/services/safe-confirmation-service';
import { EmergencyOverlay } from '../src/components/emergency-overlay';
import {
  APP_CONFIG,
  getSafeConfirmedTopic,
  MQTT_TOPICS,
} from '../src/constants/config';
import { ensureDatabaseSeeded, resetDatabaseForTests } from '../src/db';
import {
  flushAlarmDatabaseWrites,
  useAlarmStore,
} from '../src/store/use-alarm-store';
import { useMarkSafeQueueStore } from '../src/store/use-mark-safe-queue-store';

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
  const { View } = require('react-native');
  return () => require('react').createElement(View, { testID: 'qr-code' });
});

jest.mock('mqtt', () => ({
  __esModule: true,
  default: { connect: jest.fn() },
}));

type Listener = (...args: unknown[]) => void;
type Callback = (err?: Error | null) => void;

function createClient() {
  const listeners = new Map<string, Listener[]>();
  return {
    connected: true,
    on: jest.fn((event: string, listener: Listener) => {
      listeners.set(event, [...(listeners.get(event) ?? []), listener]);
    }),
    subscribe: jest.fn((_topic: string, _options: object, done?: Callback) =>
      done?.(null),
    ),
    publish: jest.fn(
      (_topic: string, _body: string, _options: object, done?: Callback) =>
        done?.(null),
    ),
    reconnect: jest.fn(),
    removeAllListeners: jest.fn(),
    end: jest.fn(),
    emit: (event: string, ...args: unknown[]) =>
      listeners.get(event)?.forEach(listener => listener(...args)),
  };
}

const ALARM_ID = 'EVAC-SAFE-1';
const TOPIC = getSafeConfirmedTopic('W001');
const CONFIRMATION = {
  alarmId: ALARM_ID,
  workerId: 'W001',
  time: 1_798_700_000_000,
};
let client: ReturnType<typeof createClient>;

async function connect() {
  await connectMQTT({
    onStatusChange: jest.fn(),
    onEvacuationMessage: jest.fn(),
  });
  client.emit('connect');
}

/** Delivers a message to the worker's phone, as the broker would. */
function deliver(message: object) {
  return act(async () => {
    client.emit('message', TOPIC, Buffer.from(JSON.stringify(message)), {});
  });
}

function sentConfirmations() {
  return client.publish.mock.calls.filter(([topic]) => topic === TOPIC);
}

beforeEach(async () => {
  jest.spyOn(Animated, 'loop').mockReturnValue({
    start: jest.fn(),
    stop: jest.fn(),
    reset: jest.fn(),
  });
  resetMqttServiceForTests();
  resetSafeConfirmationsForTests();
  resetAlarmSoundForTests();
  await resetDatabaseForTests();
  await ensureDatabaseSeeded();
  useAlarmStore.getState().resetAlarms();
  useMarkSafeQueueStore.getState().clearQueue();
  client = createClient();
  jest.mocked(mqtt.connect).mockReturnValue(client as unknown as MqttClient);
});

afterEach(async () => {
  await flushAlarmDatabaseWrites();
  resetMqttServiceForTests();
  resetAlarmSoundForTests();
  jest.restoreAllMocks();
});

test('sends a confirmation to the worker, holding it while offline', async () => {
  await shareSafeConfirmation(CONFIRMATION);
  await connect();
  expect(sentConfirmations()).toHaveLength(0);

  await flushPendingSafeConfirmations();
  await flushPendingSafeConfirmations();
  expect(sentConfirmations()).toHaveLength(1);
  const [[, body, options]] = sentConfirmations();
  expect(JSON.parse(body)).toEqual(CONFIRMATION);
  expect(options).toEqual({ qos: 1, retain: false });

  client.publish.mockClear();
  await shareSafeConfirmation({ ...CONFIRMATION, workerId: '#' });
  expect(client.publish).not.toHaveBeenCalled();
});

test('puts the worker on the list of every other manager', async () => {
  await connect();
  await shareSafeConfirmation({ ...CONFIRMATION, method: 'qr_scan' });
  // The worker's own phone does not need to know how.
  expect(JSON.parse(sentConfirmations()[0][1])).toEqual(CONFIRMATION);
  const [, body] =
    client.publish.mock.calls.find(([topic]) => topic === MQTT_TOPICS.safe) ??
    [];
  await connectMQTT({
    onStatusChange: jest.fn(),
    onEvacuationMessage: jest.fn(),
    onSafeMessage: payload =>
      useAlarmStore.getState().receiveSafeReport(payload),
  });
  useAlarmStore.getState().receiveAlarm({ alarmId: ALARM_ID });
  client.emit('message', MQTT_TOPICS.safe, Buffer.from(body ?? ''), {});

  expect(useAlarmStore.getState().markedSafeWorkers).toEqual([
    { ...CONFIRMATION, workerName: 'Alex Perera', method: 'qr_scan' },
  ]);
});

test('rejects confirmations with a missing field or another worker', () => {
  expect(parseSafeConfirmation(CONFIRMATION, 'W001')).toEqual(CONFIRMATION);
  for (const change of [
    { alarmId: undefined },
    { alarmId: ' ' },
    { workerId: 'W002' },
    { time: 'now' },
  ]) {
    expect(
      parseSafeConfirmation({ ...CONFIRMATION, ...change }, 'W001'),
    ).toBeNull();
  }
});

test('manager scan stops the alarm, turns the overlay green and lets the worker leave', async () => {
  const onExit = jest.fn();
  listenForSafeConfirmation('W001');
  await connect();
  await render(<EmergencyOverlay onExit={onExit} />);
  await act(async () => {
    useAlarmStore.getState().receiveAlarm({ alarmId: ALARM_ID });
  });

  expect(screen.getByText('Evacuate now')).toBeTruthy();
  expect(screen.getByTestId('alarm-mute-toggle')).toBeTruthy();
  expect(isAlarmSoundPlaying()).toBe(true);

  // Neither another alarm nor another worker may silence this one.
  await deliver({ ...CONFIRMATION, alarmId: 'EVAC-OLD' });
  await deliver({ ...CONFIRMATION, workerId: 'W002' });
  expect(isAlarmSoundPlaying()).toBe(true);
  expect(screen.queryByText('Go to My Pass')).toBeNull();
  useAlarmStore.getState().advanceAlarmQueue();
  expect(useAlarmStore.getState().activeAlarm?.alarmId).toBe(ALARM_ID);

  await deliver(CONFIRMATION);
  expect(isAlarmSoundPlaying()).toBe(false);
  expect(screen.getByText('You are marked safe')).toBeTruthy();
  expect(screen.getByTestId('marked-safe-notice')).toBeTruthy();
  expect(screen.queryByText('Evacuate now')).toBeNull();
  expect(screen.queryByTestId('alarm-mute-toggle')).toBeNull();
  expect(screen.queryByTestId('evacuation-qr-card')).toBeNull();

  await fireEvent.press(screen.getByText('Go to My Pass'));
  expect(onExit).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('You are marked safe')).toBeNull();

  // The evacuation is still running, but a restart must not reopen the alert.
  await flushAlarmDatabaseWrites();
  await act(async () => {
    await useAlarmStore.getState().hydrateFromDatabase();
  });
  expect(useAlarmStore.getState().activeAlarm).toBeNull();
});

test.each([true, false])(
  'the red alert sends workers to their manager (testing icon: %s)',
  async isIconShown => {
    jest.replaceProperty(APP_CONFIG, 'SHOW_DEV_SELF_MARK_SAFE', isIconShown);
    await connect();
    await render(<EmergencyOverlay />);
    await act(async () => {
      useAlarmStore.getState().receiveAlarm({ alarmId: ALARM_ID });
    });

    expect(screen.getByText(/check in with your Site Manager/u)).toBeTruthy();
    expect(screen.getByTestId('evacuation-qr-card')).toBeTruthy();
    expect(screen.queryByText(/mark safe/iu)).toBeNull();
    const icon = screen.queryByRole('button', {
      name: 'Mark safe (testing only)',
    });
    expect(icon !== null).toBe(isIconShown);

    if (icon) {
      await fireEvent.press(icon);
      const sheet = within(screen.getByTestId('self-mark-safe-sheet'));
      expect(sheet.getByText('W001 · Alex Perera')).toBeTruthy();
      expect(sheet.getByText('SITE-1')).toBeTruthy();
      expect(sheet.getByText(`Alarm ${ALARM_ID}`)).toBeTruthy();
      expect(sheet.getByText(/Testing only/u)).toBeTruthy();

      for (const closeLabel of ['Cancel', 'Close']) {
        await fireEvent.press(screen.getByRole('button', { name: closeLabel }));
        expect(screen.queryByText('Confirm Mark Safe')).toBeNull();
        expect(screen.getByText('Evacuate now')).toBeTruthy();
        expect(isAlarmSoundPlaying()).toBe(true);
        expect(useMarkSafeQueueStore.getState().items).toEqual([]);
        expect(useAlarmStore.getState().markSafeStatus).toBe('idle');
        expect(
          client.publish.mock.calls.filter(
            ([topic]) => topic === MQTT_TOPICS.safe,
          ),
        ).toHaveLength(0);
        await fireEvent.press(
          screen.getByRole('button', { name: 'Mark safe (testing only)' }),
        );
      }

      await fireEvent.press(
        screen.getByRole('button', { name: 'Confirm Mark Safe' }),
      );
      expect(screen.queryByText('Confirm Mark Safe')).toBeNull();
      expect(await screen.findByText('You are marked safe')).toBeTruthy();
      expect(isAlarmSoundPlaying()).toBe(false);
    }
  },
);

test('a manager scan or a new alarm closes the open testing confirmation', async () => {
  await render(<EmergencyOverlay />);
  await act(async () => {
    const { receiveAlarm } = useAlarmStore.getState();
    receiveAlarm({ alarmId: ALARM_ID });
    receiveAlarm({ alarmId: 'EVAC-SAFE-2' });
  });
  await fireEvent.press(
    screen.getByRole('button', { name: 'Mark safe (testing only)' }),
  );
  expect(screen.getByText('Confirm Mark Safe')).toBeTruthy();

  await act(async () => {
    useAlarmStore.getState().receiveSafeConfirmation(CONFIRMATION);
  });
  expect(screen.queryByText('Confirm Mark Safe')).toBeNull();
  await fireEvent.press(screen.getByText('Review Next Alarm (1 waiting)'));
  expect(screen.getByText('Evacuate now')).toBeTruthy();
  expect(screen.queryByText('Confirm Mark Safe')).toBeNull();
});

test('a manager scan wins over a report that is still failing', async () => {
  await render(<EmergencyOverlay />);
  await act(async () => {
    useAlarmStore.getState().receiveAlarm({ alarmId: ALARM_ID });
  });
  let fail: (error: Error) => void = () => undefined;
  let report: Promise<unknown> = Promise.resolve();
  await act(async () => {
    report = submitMarkSafeConfirmation({
      alarmId: ALARM_ID,
      workerId: 'W001',
      publisher: () =>
        new Promise((_resolve, reject) => {
          fail = reject;
        }),
    });
  });
  await act(async () => {
    useAlarmStore.getState().receiveSafeConfirmation(CONFIRMATION);
    fail(new Error('Server 503'));
    await report;
  });

  expect(screen.getByText('You are marked safe')).toBeTruthy();
  expect(screen.queryByTestId('mark-safe-failed-card')).toBeNull();
  await fireEvent.press(screen.getByText('Go to My Pass'));
  expect(useAlarmStore.getState().activeAlarm).toBeNull();
});

test('the next alarm sounds again and must be confirmed separately', async () => {
  const onExit = jest.fn();
  await render(<EmergencyOverlay onExit={onExit} />);
  await act(async () => {
    const { receiveAlarm, receiveSafeConfirmation } = useAlarmStore.getState();
    receiveAlarm({ alarmId: ALARM_ID });
    receiveAlarm({ alarmId: 'EVAC-SAFE-2' });
    receiveSafeConfirmation(CONFIRMATION);
  });
  expect(isAlarmSoundPlaying()).toBe(false);

  await fireEvent.press(screen.getByText('Review Next Alarm (1 waiting)'));
  expect(onExit).not.toHaveBeenCalled();
  expect(screen.getByText('Evacuate now')).toBeTruthy();
  expect(isAlarmSoundPlaying()).toBe(true);
});
