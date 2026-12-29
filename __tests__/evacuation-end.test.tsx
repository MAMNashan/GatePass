import React from 'react';
import { Buffer } from 'buffer';
import mqtt, { MqttClient } from 'mqtt';
import { Animated } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import {
  isAlarmSoundPlaying,
  resetAlarmSoundForTests,
} from '../src/api/services/alarm-sound';
import {
  endSiteEvacuation,
  flushPendingEvacuationEnd,
} from '../src/api/services/evacuation-end-service';
import {
  connectMQTT,
  resetMqttServiceForTests,
} from '../src/api/services/mqtt-service';
import { EmergencyOverlay } from '../src/components/emergency-overlay';
import { EvacuationEndedCard } from '../src/components/evacuation-ended-card';
import { APP_CONFIG, MQTT_TOPICS } from '../src/constants/config';
import {
  ensureDatabaseSeeded,
  evacuationHistoryRepository,
  resetDatabaseForTests,
} from '../src/db';
import {
  flushAlarmDatabaseWrites,
  getEvacuationPhase,
  useAlarmStore,
} from '../src/store/use-alarm-store';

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

const ISSUED_AT = 1_798_700_000_000;
const ALARM = { alarmId: 'EVAC-END-1', sequence: 10, issuedAt: ISSUED_AT };
const NEWER_ALARM = {
  alarmId: 'EVAC-END-2',
  sequence: 11,
  issuedAt: ISSUED_AT + 1_000,
};
const ALL_CLEAR = {
  alarmId: ALARM.alarmId,
  siteId: 'SITE-1',
  issuedAt: ISSUED_AT + 60_000,
  sequence: 10,
  status: 'CLEARED',
  scope: 'SITE',
};
let client: ReturnType<typeof createClient>;
const store = () => useAlarmStore.getState();

async function connect() {
  await connectMQTT({
    onStatusChange: status => store().setMqttStatus(status),
    onEvacuationMessage: payload => store().receiveAlarm(payload),
  });
  client.emit('connect');
}

function deliver(message: object) {
  return act(async () => {
    client.emit(
      'message',
      MQTT_TOPICS.evacuation,
      Buffer.from(JSON.stringify(message)),
      { retain: true },
    );
  });
}

function sentAllClears() {
  return client.publish.mock.calls.filter(
    ([topic]) => topic === MQTT_TOPICS.evacuation,
  );
}

beforeEach(async () => {
  jest.spyOn(Animated, 'loop').mockReturnValue({
    start: jest.fn(),
    stop: jest.fn(),
    reset: jest.fn(),
  });
  resetMqttServiceForTests();
  resetAlarmSoundForTests();
  await resetDatabaseForTests();
  await ensureDatabaseSeeded();
  store().resetAlarms();
  client = createClient();
  jest.mocked(mqtt.connect).mockReturnValue(client as unknown as MqttClient);
});

afterEach(async () => {
  jest.useRealTimers();
  await flushAlarmDatabaseWrites();
  resetMqttServiceForTests();
  resetAlarmSoundForTests();
  jest.restoreAllMocks();
});

describe('worker phone', () => {
  test('goes from red to a short green all-clear, then back to the app', async () => {
    await connect();
    await render(<EmergencyOverlay />);
    await deliver(ALARM);
    await deliver(NEWER_ALARM);
    expect(screen.getByText('Evacuate now')).toBeTruthy();
    expect(isAlarmSoundPlaying()).toBe(true);
    expect(getEvacuationPhase(store())).toBe('active');
    await flushAlarmDatabaseWrites();

    // One message ends every alarm at the site, including waiting ones.
    jest.useFakeTimers();
    await deliver({
      ...ALL_CLEAR,
      alarmId: NEWER_ALARM.alarmId,
      sequence: NEWER_ALARM.sequence,
    });
    expect(isAlarmSoundPlaying()).toBe(false);
    expect(screen.queryByText('Evacuate now')).toBeNull();
    expect(screen.getByTestId('evacuation-all-clear')).toBeTruthy();
    expect(getEvacuationPhase(store())).toBe('clearing');

    await act(async () => {
      jest.advanceTimersByTime(APP_CONFIG.ALL_CLEAR_VISIBLE_MS - 1);
    });
    expect(screen.getByTestId('evacuation-all-clear')).toBeTruthy();
    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(screen.queryByTestId('evacuation-all-clear')).toBeNull();
    expect(getEvacuationPhase(store())).toBe('ended');

    jest.useRealTimers();
    await flushAlarmDatabaseWrites();
    const history = await evacuationHistoryRepository.listAll();
    expect(history.map(record => record.status)).toEqual([
      'CLEARED',
      'CLEARED',
    ]);
  });

  test('also reaches someone already marked safe, but only once', async () => {
    await connect();
    await render(<EmergencyOverlay />);
    await deliver(ALARM);
    await act(async () => {
      store().receiveSafeConfirmation({
        alarmId: ALARM.alarmId,
        workerId: 'W001',
        time: ISSUED_AT,
      });
    });
    await fireEvent.press(screen.getByText('Go to My Pass'));
    expect(store().activeAlarm).toBeNull();

    await deliver(ALL_CLEAR);
    await fireEvent.press(screen.getByText('Continue'));
    expect(screen.queryByTestId('evacuation-all-clear')).toBeNull();

    // The broker repeats retained messages on every reconnect.
    await deliver(ALL_CLEAR);
    expect(screen.queryByTestId('evacuation-all-clear')).toBeNull();
  });

  test('ignores an old all-clear, and a new alarm replaces a fresh one', async () => {
    await connect();
    await render(<EmergencyOverlay />);
    await deliver(NEWER_ALARM);
    await deliver(ALL_CLEAR);
    expect(screen.getByText('Evacuate now')).toBeTruthy();
    expect(isAlarmSoundPlaying()).toBe(true);

    await deliver({ ...ALL_CLEAR, sequence: NEWER_ALARM.sequence });
    expect(screen.getByTestId('evacuation-all-clear')).toBeTruthy();
    await deliver({
      alarmId: 'EVAC-END-3',
      sequence: 12,
      issuedAt: ISSUED_AT + 90_000,
    });
    expect(screen.queryByTestId('evacuation-all-clear')).toBeNull();
    expect(screen.getByText('Evacuate now')).toBeTruthy();
    expect(isAlarmSoundPlaying()).toBe(true);
  });
});

describe('manager phone', () => {
  test('sends one retained all-clear naming the alarm', async () => {
    await connect();
    await deliver(ALARM);
    await act(async () => endSiteEvacuation(ALL_CLEAR.issuedAt));

    const [[, body, options]] = sentAllClears();
    expect(sentAllClears()).toHaveLength(1);
    expect(JSON.parse(body)).toEqual(ALL_CLEAR);
    expect(options).toEqual({ qos: 1, retain: true });
    expect(store().pendingEvacuationEnd).toBeNull();
    expect(getEvacuationPhase(store())).toBe('clearing');

    // Its own message coming back changes nothing.
    act(() => store().finishEvacuationClearing());
    await deliver(ALL_CLEAR);
    expect(getEvacuationPhase(store())).toBe('ended');
  });

  test('ends offline at once and sends the all-clear after reconnecting', async () => {
    store().receiveAlarm(ALARM);
    await render(<EvacuationEndedCard />);
    await act(async () => endSiteEvacuation(ALL_CLEAR.issuedAt));
    expect(store().activeAlarm).toBeNull();
    expect(screen.getByText(/workers still see the red alert/u)).toBeTruthy();

    await act(connect);
    await act(flushPendingEvacuationEnd);
    expect(sentAllClears()).toHaveLength(1);
    expect(screen.getByText(/navigation is unlocked/u)).toBeTruthy();
  });

  test.each([
    ['another manager’s alarm', () => store().receiveAlarm(NEWER_ALARM)],
    ['a new evacuation here', () => store().startManagerEvacuation()],
  ])('never sends a late all-clear over %s', async (_name, start) => {
    store().receiveAlarm(ALARM);
    endSiteEvacuation(ALL_CLEAR.issuedAt);
    await act(async () => undefined);
    expect(store().pendingEvacuationEnd).not.toBeNull();

    start();
    await connect();
    await flushPendingEvacuationEnd();
    expect(sentAllClears()).toHaveLength(0);
  });

  test('a repeated all-clear does not end an evacuation started offline', async () => {
    store().startManagerEvacuation();
    store().receiveSafeReport({ workerId: 'W001', time: ISSUED_AT });
    await connect();
    await deliver(ALL_CLEAR);
    expect(getEvacuationPhase(store())).toBe('active');
    expect(store().markedSafeWorkers).toHaveLength(1);
  });
});
