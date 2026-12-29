import React from 'react';
import { NativeModules, Platform, Vibration } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { EmergencyOverlay } from '../src/components/emergency-overlay';
import { useAlarmStore } from '../src/store/use-alarm-store';
import {
  ALARM_SOUND_ANDROID_RESOURCE,
  ALARM_SOUND_ASSET,
  ALARM_SOUND_BUNDLE_FILENAME,
  ALARM_SOUND_INTERVAL_MS,
  AlarmAudioEngine,
  NativeAlarmSoundModule,
  getAlarmSoundSource,
  isAlarmSoundPlaying,
  resetAlarmSoundForTests,
  setAlarmSoundEngine,
  startAlarmSound,
  stopAlarmSound,
} from '../src/api/services/alarm-sound';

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

jest.mock('../src/api/services/mqtt-service', () => ({
  publishMarkSafe: jest.fn(async (workerId: string, time: number) => ({
    workerId,
    time,
  })),
}));

type MutableNativeModules = {
  GatePassAlarmSound?: NativeAlarmSoundModule;
};

describe('W2-07: alarm sound controller and EmergencyOverlay lifecycle', () => {
  const nativeModulesRef = NativeModules as MutableNativeModules;
  const originalPlatformOS = Platform.OS;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    delete nativeModulesRef.GatePassAlarmSound;
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: originalPlatformOS,
    });
    resetAlarmSoundForTests();
    useAlarmStore.getState().resetAlarms();
  });

  afterEach(() => {
    resetAlarmSoundForTests();
    delete nativeModulesRef.GatePassAlarmSound;
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: originalPlatformOS,
    });
    useAlarmStore.getState().resetAlarms();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  test('starts a single looping alarm with bundled mp3 metadata, ignores duplicate starts, and stops cleanly', () => {
    const mockEngine: AlarmAudioEngine & {
      startLoop: jest.Mock;
      playPulse: jest.Mock;
      stop: jest.Mock;
    } = {
      startLoop: jest.fn(),
      playPulse: jest.fn(),
      stop: jest.fn(),
    };
    setAlarmSoundEngine(mockEngine);

    expect(isAlarmSoundPlaying()).toBe(false);
    expect(getAlarmSoundSource()).toMatchObject({
      asset: ALARM_SOUND_ASSET,
      bundleFilename: ALARM_SOUND_BUNDLE_FILENAME,
      androidResourceName: ALARM_SOUND_ANDROID_RESOURCE,
    });

    expect(startAlarmSound()).toBe(true);
    expect(isAlarmSoundPlaying()).toBe(true);
    expect(mockEngine.startLoop).toHaveBeenCalledTimes(1);
    expect(mockEngine.startLoop).toHaveBeenCalledWith(
      expect.objectContaining({
        asset: ALARM_SOUND_ASSET,
        bundleFilename: 'alarm-sound.mp3',
        androidResourceName: 'alarm_sound',
      }),
    );
    expect(mockEngine.playPulse).toHaveBeenCalledTimes(1);

    // Duplicate start is idempotent and does not spawn a second loop.
    expect(startAlarmSound()).toBe(false);
    jest.advanceTimersByTime(ALARM_SOUND_INTERVAL_MS * 2);
    expect(mockEngine.startLoop).toHaveBeenCalledTimes(1);
    expect(mockEngine.playPulse).toHaveBeenCalledTimes(3);

    // Stop cancels loop and stops active audio/vibration once.
    stopAlarmSound();
    expect(isAlarmSoundPlaying()).toBe(false);
    expect(mockEngine.stop).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(ALARM_SOUND_INTERVAL_MS * 3);
    expect(mockEngine.playPulse).toHaveBeenCalledTimes(3);

    // Repeated stop is a safe no-op.
    stopAlarmSound();
    expect(mockEngine.stop).toHaveBeenCalledTimes(1);
  });

  test('loops alarm-sound.mp3 via GatePassAlarmSound alongside Vibration and cleans up both on stop', () => {
    const playLoopingAlarm = jest.fn();
    const stopAlarm = jest.fn();
    nativeModulesRef.GatePassAlarmSound = {
      playLoopingAlarm,
      stopAlarm,
    };

    const vibrateSpy = jest
      .spyOn(Vibration, 'vibrate')
      .mockImplementation(() => undefined);
    const cancelSpy = jest
      .spyOn(Vibration, 'cancel')
      .mockImplementation(() => undefined);

    expect(startAlarmSound()).toBe(true);
    expect(playLoopingAlarm).toHaveBeenCalledTimes(1);
    expect(playLoopingAlarm).toHaveBeenCalledWith(ALARM_SOUND_BUNDLE_FILENAME);
    expect(vibrateSpy).toHaveBeenCalledTimes(1);

    // Interval ticks keep pulsing Vibration without restarting the looping MP3 track.
    jest.advanceTimersByTime(ALARM_SOUND_INTERVAL_MS * 2);
    expect(playLoopingAlarm).toHaveBeenCalledTimes(1);
    expect(vibrateSpy).toHaveBeenCalledTimes(3);

    stopAlarmSound();
    expect(stopAlarm).toHaveBeenCalledTimes(1);
    expect(cancelSpy).toHaveBeenCalledTimes(1);
  });

  test('uses Android raw resource name alarm_sound on Android and falls back safely if native module is unavailable or throws', () => {
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: 'android',
    });

    const playLoopingAlarm = jest.fn();
    const stopAlarm = jest.fn();
    nativeModulesRef.GatePassAlarmSound = {
      playLoopingAlarm,
      stopAlarm,
    };

    const vibrateSpy = jest
      .spyOn(Vibration, 'vibrate')
      .mockImplementation(() => undefined);
    const cancelSpy = jest
      .spyOn(Vibration, 'cancel')
      .mockImplementation(() => undefined);

    expect(startAlarmSound()).toBe(true);
    expect(playLoopingAlarm).toHaveBeenCalledWith(ALARM_SOUND_ANDROID_RESOURCE);
    expect(vibrateSpy).toHaveBeenCalledWith([0, 450, 250, 450], false);

    stopAlarmSound();
    expect(stopAlarm).toHaveBeenCalledTimes(1);
    expect(cancelSpy).toHaveBeenCalledTimes(1);

    // Missing native audio module still runs Vibration cleanly without throwing.
    delete nativeModulesRef.GatePassAlarmSound;
    expect(() => startAlarmSound()).not.toThrow();
    expect(vibrateSpy).toHaveBeenCalledTimes(2);
    expect(() => stopAlarmSound()).not.toThrow();
    expect(cancelSpy).toHaveBeenCalledTimes(2);

    // Throwing native module is guarded so Vibration still runs and cancels.
    nativeModulesRef.GatePassAlarmSound = {
      playLoopingAlarm: jest.fn(() => {
        throw new Error('native audio unavailable');
      }),
      stopAlarm: jest.fn(() => {
        throw new Error('native stop failed');
      }),
    };
    expect(() => startAlarmSound()).not.toThrow();
    expect(vibrateSpy).toHaveBeenCalledTimes(3);
    expect(() => stopAlarmSound()).not.toThrow();
    expect(cancelSpy).toHaveBeenCalledTimes(3);
  });

  test('plays while EmergencyOverlay is active and stops audio + vibration on Mark Safe, End Evacuation, and unmount', async () => {
    const playLoopingAlarm = jest.fn();
    const stopAlarm = jest.fn();
    nativeModulesRef.GatePassAlarmSound = {
      playLoopingAlarm,
      stopAlarm,
    };

    const vibrateSpy = jest
      .spyOn(Vibration, 'vibrate')
      .mockImplementation(() => undefined);
    const cancelSpy = jest
      .spyOn(Vibration, 'cancel')
      .mockImplementation(() => undefined);

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(<EmergencyOverlay />);
    });
    expect(isAlarmSoundPlaying()).toBe(false);
    expect(playLoopingAlarm).not.toHaveBeenCalled();

    // 1. Receiving an active alarm starts looping audio and vibration.
    await ReactTestRenderer.act(async () => {
      useAlarmStore.getState().receiveAlarm({
        alarmId: 'EVAC-SOUND-1',
        message: 'Sound test evacuation',
      });
    });
    expect(isAlarmSoundPlaying()).toBe(true);
    expect(playLoopingAlarm).toHaveBeenCalledTimes(1);
    expect(playLoopingAlarm).toHaveBeenCalledWith(ALARM_SOUND_BUNDLE_FILENAME);
    expect(vibrateSpy).toHaveBeenCalledTimes(1);

    // 2. Confirming Mark Safe stops both native audio and vibration immediately.
    const [markSafeButton] = tree.root.findAllByProps({
      accessibilityLabel: 'Mark safe (testing only)',
    });
    await ReactTestRenderer.act(async () => {
      markSafeButton.props.onPress();
    });
    const [confirmSafeButton] = tree.root.findAllByProps({
      accessibilityLabel: 'Confirm Mark Safe',
    });
    await ReactTestRenderer.act(async () => {
      confirmSafeButton.props.onPress();
    });
    expect(isAlarmSoundPlaying()).toBe(false);
    expect(stopAlarm).toHaveBeenCalledTimes(1);
    expect(cancelSpy).toHaveBeenCalledTimes(1);

    // 3. Clearing / End Evacuation while a new alarm is sounding stops both immediately.
    await ReactTestRenderer.act(async () => {
      useAlarmStore.getState().clearEvacuation();
      useAlarmStore.getState().receiveAlarm({
        alarmId: 'EVAC-SOUND-2',
        message: 'Second evacuation',
      });
    });
    expect(isAlarmSoundPlaying()).toBe(true);
    expect(playLoopingAlarm).toHaveBeenCalledTimes(2);

    await ReactTestRenderer.act(async () => {
      useAlarmStore.getState().clearEvacuation();
    });
    expect(isAlarmSoundPlaying()).toBe(false);
    expect(stopAlarm).toHaveBeenCalledTimes(2);
    expect(cancelSpy).toHaveBeenCalledTimes(2);

    // 4. Unmounting while an alarm is active stops both cleanly.
    await ReactTestRenderer.act(async () => {
      useAlarmStore.getState().receiveAlarm({
        alarmId: 'EVAC-SOUND-3',
        message: 'Third evacuation',
      });
    });
    expect(isAlarmSoundPlaying()).toBe(true);
    expect(playLoopingAlarm).toHaveBeenCalledTimes(3);

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
    expect(isAlarmSoundPlaying()).toBe(false);
    expect(stopAlarm).toHaveBeenCalledTimes(3);
    expect(cancelSpy).toHaveBeenCalledTimes(3);
  });

  test('toggles Mute and Unmute without dismissing overlay and resets mute when a new alarmId arrives', async () => {
    const playLoopingAlarm = jest.fn();
    const stopAlarm = jest.fn();
    nativeModulesRef.GatePassAlarmSound = {
      playLoopingAlarm,
      stopAlarm,
    };

    const vibrateSpy = jest
      .spyOn(Vibration, 'vibrate')
      .mockImplementation(() => undefined);
    const cancelSpy = jest
      .spyOn(Vibration, 'cancel')
      .mockImplementation(() => undefined);

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(<EmergencyOverlay />);
    });

    // 1. Initial alarm plays unmuted by default.
    await ReactTestRenderer.act(async () => {
      useAlarmStore.getState().receiveAlarm({
        alarmId: 'EVAC-MUTE-1',
        message: 'Mute toggle test evacuation',
      });
    });
    expect(isAlarmSoundPlaying()).toBe(true);
    expect(playLoopingAlarm).toHaveBeenCalledTimes(1);
    expect(vibrateSpy).toHaveBeenCalledTimes(1);

    const getMuteToggle = () =>
      tree.root.findByProps({ testID: 'alarm-mute-toggle' });

    expect(getMuteToggle().props.accessibilityLabel).toBe('Mute alarm');

    // 2. Tapping Mute stops sound & vibration while keeping overlay visible and unconfirmed.
    await ReactTestRenderer.act(async () => {
      getMuteToggle().props.onPress();
    });
    expect(isAlarmSoundPlaying()).toBe(false);
    expect(stopAlarm).toHaveBeenCalledTimes(1);
    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(useAlarmStore.getState().activeAlarm?.alarmId).toBe('EVAC-MUTE-1');
    expect(useAlarmStore.getState().markSafeStatus).toBe('idle');
    expect(getMuteToggle().props.accessibilityLabel).toBe('Unmute alarm');

    // Advancing timer while muted does not pulse vibration again.
    jest.advanceTimersByTime(ALARM_SOUND_INTERVAL_MS * 2);
    expect(vibrateSpy).toHaveBeenCalledTimes(1);

    // 3. Tapping Unmute resumes looping sound & vibration.
    await ReactTestRenderer.act(async () => {
      getMuteToggle().props.onPress();
    });
    expect(isAlarmSoundPlaying()).toBe(true);
    expect(playLoopingAlarm).toHaveBeenCalledTimes(2);
    expect(vibrateSpy).toHaveBeenCalledTimes(2);
    expect(getMuteToggle().props.accessibilityLabel).toBe('Mute alarm');

    // 4. Mute again, then deliver a new alarmId directly (even while overlay stays active)
    //    -> must reset isMuted back to false and start sounding immediately.
    await ReactTestRenderer.act(async () => {
      getMuteToggle().props.onPress();
    });
    expect(isAlarmSoundPlaying()).toBe(false);
    expect(stopAlarm).toHaveBeenCalledTimes(2);
    expect(cancelSpy).toHaveBeenCalledTimes(2);

    await ReactTestRenderer.act(async () => {
      useAlarmStore.setState({
        activeAlarm: {
          alarmId: 'EVAC-MUTE-2',
          message: 'Second urgent evacuation',
          receivedAt: Date.now(),
        },
        markSafeStatus: 'idle',
      });
    });

    expect(useAlarmStore.getState().activeAlarm?.alarmId).toBe('EVAC-MUTE-2');
    expect(isAlarmSoundPlaying()).toBe(true);
    expect(playLoopingAlarm).toHaveBeenCalledTimes(3);
    expect(vibrateSpy).toHaveBeenCalledTimes(3);
    expect(getMuteToggle().props.accessibilityLabel).toBe('Mute alarm');

    // 5. Mute again, clear evacuation, and receive a third alarmId -> also starts unmuted.
    await ReactTestRenderer.act(async () => {
      getMuteToggle().props.onPress();
    });
    expect(isAlarmSoundPlaying()).toBe(false);
    expect(stopAlarm).toHaveBeenCalledTimes(3);
    expect(cancelSpy).toHaveBeenCalledTimes(3);

    await ReactTestRenderer.act(async () => {
      useAlarmStore.getState().clearEvacuation();
      useAlarmStore.getState().receiveAlarm({
        alarmId: 'EVAC-MUTE-3',
        message: 'Third urgent evacuation',
      });
    });
    expect(useAlarmStore.getState().activeAlarm?.alarmId).toBe('EVAC-MUTE-3');
    expect(isAlarmSoundPlaying()).toBe(true);
    expect(playLoopingAlarm).toHaveBeenCalledTimes(4);
    expect(vibrateSpy).toHaveBeenCalledTimes(4);
    expect(getMuteToggle().props.accessibilityLabel).toBe('Mute alarm');

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
    expect(isAlarmSoundPlaying()).toBe(false);
    expect(stopAlarm).toHaveBeenCalledTimes(4);
    expect(cancelSpy).toHaveBeenCalledTimes(4);
  });
});
