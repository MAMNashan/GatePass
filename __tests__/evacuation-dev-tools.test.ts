import { clearRetainedEvacuation } from '../src/api/services/mqtt-service';
import { useAlarmStore } from '../src/store/use-alarm-store';
import {
  clearDevEvacuationState,
  fireDevDuplicateAlarm,
  fireDevEvacuationAlarm,
  fireDevStaleAlarm,
  registerEvacuationDevMenu,
  resetDevMenuRegistrationForTests,
} from '../src/utils/evacuation-dev-tools';

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
  },
}));

jest.mock('../src/api/services/mqtt-service', () => ({
  clearRetainedEvacuation: jest.fn(async () => undefined),
}));

describe('evacuation dev tools (W2-04)', () => {
  beforeEach(() => {
    useAlarmStore.getState().resetAlarms();
    resetDevMenuRegistrationForTests();
    jest.mocked(clearRetainedEvacuation).mockReset().mockResolvedValue();
  });

  test('fires a normal evacuation alarm, ignores duplicate alarmId, rejects stale alarm, and clears state', async () => {
    const fired = fireDevEvacuationAlarm(100_000);
    expect(fired.outcome).toBe('activated');
    expect(fired.reason).toBe('accepted');
    expect(fired.sequence).toBe(1);
    expect(useAlarmStore.getState().activeAlarm?.alarmId).toBe(fired.alarmId);

    const dup = fireDevDuplicateAlarm(101_000);
    expect(dup.outcome).toBe('duplicate');
    expect(dup.reason).toBe('ignored_duplicate');
    expect(dup.alarmId).toBe(fired.alarmId);
    expect(useAlarmStore.getState().alarmQueue).toEqual([]);
    expect(useAlarmStore.getState().lastGuardDecision?.reason).toBe(
      'ignored_duplicate',
    );

    const stale = fireDevStaleAlarm(102_000);
    expect(stale.outcome).toBe('stale');
    expect(stale.reason).toBe('ignored_out_of_order');
    expect(useAlarmStore.getState().activeAlarm?.alarmId).toBe(fired.alarmId);
    expect(useAlarmStore.getState().alarmQueue).toEqual([]);
    expect(useAlarmStore.getState().lastGuardDecision?.reason).toBe(
      'ignored_out_of_order',
    );

    const cleared = await clearDevEvacuationState();
    expect(cleared).toEqual({ clearedLocal: true, clearedRetained: true });
    expect(clearRetainedEvacuation).toHaveBeenCalledTimes(1);
    expect(useAlarmStore.getState().activeAlarm).toBeNull();
    expect(useAlarmStore.getState().seenAlarmIds).toEqual([]);
    expect(useAlarmStore.getState().lastGuardDecision).toBeNull();
  });

  test('still clears local state when clearing retained broker message fails offline', async () => {
    fireDevEvacuationAlarm(100_000);
    jest
      .mocked(clearRetainedEvacuation)
      .mockRejectedValueOnce(new Error('Not connected'));

    const cleared = await clearDevEvacuationState();
    expect(cleared).toEqual({ clearedLocal: true, clearedRetained: false });
    expect(useAlarmStore.getState().activeAlarm).toBeNull();
  });

  test('registers all 4 evacuation actions in DevSettings once under __DEV__', () => {
    const addMenuItemSpy = jest.fn();

    expect(registerEvacuationDevMenu({ addMenuItem: addMenuItemSpy })).toBe(
      true,
    );
    expect(registerEvacuationDevMenu({ addMenuItem: addMenuItemSpy })).toBe(
      false,
    );
    expect(addMenuItemSpy).toHaveBeenCalledTimes(4);
    expect(addMenuItemSpy.mock.calls.map(call => call[0])).toEqual([
      'GatePass: Fire Test Evacuation Alarm',
      'GatePass: Fire Duplicate Evacuation Alarm',
      'GatePass: Fire Stale / Out-of-Order Alarm',
      'GatePass: Clear / Reset Evacuation State',
    ]);
  });
});
