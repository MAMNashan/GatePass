import AsyncStorage from '@react-native-async-storage/async-storage';
import { SAMPLE_CURRENT_WORKER } from '../src/constants/config';
import {
  MAX_ACTIVITY_LOG_ENTRIES,
  useGateStore,
} from '../src/store/use-gate-store';
import { createQrPassPayload } from '../src/utils/qr-validator';

jest.mock('@react-native-async-storage/async-storage', () => {
  let store: Record<string, string> = {};
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async (key: string) => store[key] ?? null),
      setItem: jest.fn(async (key: string, value: string) => {
        store[key] = value;
      }),
      removeItem: jest.fn(async (key: string) => {
        delete store[key];
      }),
      clear: jest.fn(async () => {
        store = {};
      }),
    },
  };
});

const STORAGE_KEY = 'gatepass-gate-storage';
const NOW = 1_700_000_000_000;

describe('useGateStore', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    useGateStore.setState({
      currentWorker: SAMPLE_CURRENT_WORKER,
      attendanceByWorker: {},
      activityLog: [],
      usedPasses: {},
      hasHydrated: false,
      storageError: null,
    });
    jest.mocked(AsyncStorage.getItem).mockClear();
    jest.mocked(AsyncStorage.setItem).mockClear();
    jest.mocked(AsyncStorage.removeItem).mockClear();
  });

  test('starts with clean attendance state and finishes hydration after storage loads', async () => {
    expect(useGateStore.getState()).toMatchObject({
      currentWorker: SAMPLE_CURRENT_WORKER,
      attendanceByWorker: {},
      activityLog: [],
      usedPasses: {},
      hasHydrated: false,
      storageError: null,
    });
    expect(useGateStore.getState().getWorkerStatus('W001')).toBe('CHECKED_OUT');

    await useGateStore.persist.rehydrate();

    expect(useGateStore.getState().hasHydrated).toBe(true);
    expect(useGateStore.getState().storageError).toBeNull();
    expect(AsyncStorage.getItem).toHaveBeenCalledWith(STORAGE_KEY);
  });

  test('records independent worker attendance and keeps newest activity first', () => {
    const first = useGateStore
      .getState()
      .recordAccessScan(
        createQrPassPayload('W001', 'SITE-1', NOW, 30_000),
        NOW + 1_000,
      );
    const second = useGateStore
      .getState()
      .recordAccessScan(
        createQrPassPayload('W002', 'SITE-1', NOW + 1_000, 30_000),
        NOW + 2_000,
      );
    const third = useGateStore
      .getState()
      .recordAccessScan(
        createQrPassPayload('W001', 'SITE-1', NOW + 2_000, 30_000),
        NOW + 3_000,
      );
    const state = useGateStore.getState();

    expect(first).toMatchObject({
      workerId: 'W001',
      workerName: 'Alex Perera (Sample)',
      siteId: 'SITE-1',
      action: 'CHECK_IN',
      timestamp: NOW + 1_000,
      result: 'ALLOWED',
    });
    expect(first.id).toMatch(/^W001-1700000001000-[a-z0-9]*$/u);
    expect(second).toMatchObject({
      workerId: 'W002',
      workerName: 'Maya Silva (Sample)',
      action: 'CHECK_IN',
    });
    expect(third.action).toBe('CHECK_OUT');
    expect(state.attendanceByWorker).toEqual({
      W001: 'CHECKED_OUT',
      W002: 'CHECKED_IN',
    });
    expect(state.getWorkerStatus('W003')).toBe('CHECKED_OUT');
    expect(state.activityLog).toEqual([third, second, first]);
  });

  test('tracks accepted passes and prunes them only after their expiry', () => {
    const pass = createQrPassPayload('W001', 'SITE-1', NOW, 30_000);
    const atExpiry = createQrPassPayload(
      'W002',
      'SITE-1',
      pass.expiresAt,
      30_000,
    );
    const afterExpiry = createQrPassPayload(
      'W003',
      'SITE-1',
      pass.expiresAt + 1,
      30_000,
    );

    expect(useGateStore.getState().isPassAlreadyUsed(pass)).toBe(false);
    useGateStore.getState().recordAccessScan(pass, NOW);
    expect(useGateStore.getState().isPassAlreadyUsed(pass)).toBe(true);

    useGateStore.getState().recordAccessScan(atExpiry, pass.expiresAt);
    expect(useGateStore.getState().isPassAlreadyUsed(pass)).toBe(true);

    useGateStore.getState().recordAccessScan(afterExpiry, pass.expiresAt + 1);
    expect(useGateStore.getState().isPassAlreadyUsed(pass)).toBe(false);
    expect(useGateStore.getState().isPassAlreadyUsed(afterExpiry)).toBe(true);
  });

  test('clearHistory clears attendance, activities, used passes, and storage errors', () => {
    const pass = createQrPassPayload('W001', 'SITE-1', NOW, 30_000);
    useGateStore.getState().recordAccessScan(pass, NOW);
    useGateStore.getState().setStorageError('Read failed');
    useGateStore.getState().clearHistory();

    expect(useGateStore.getState()).toMatchObject({
      attendanceByWorker: {},
      activityLog: [],
      usedPasses: {},
      storageError: null,
    });
    expect(useGateStore.getState().getWorkerStatus('W001')).toBe('CHECKED_OUT');
    expect(useGateStore.getState().isPassAlreadyUsed(pass)).toBe(false);
  });

  test('persists only attendance and activity history, then restores them', async () => {
    const pass = createQrPassPayload('W002', 'SITE-1', NOW, 30_000);
    useGateStore.getState().recordAccessScan(pass, NOW + 500);

    const savedSnapshot = await AsyncStorage.getItem(STORAGE_KEY);
    expect(savedSnapshot).not.toBeNull();
    if (savedSnapshot === null) {
      throw new Error('Expected the gate store snapshot to be saved.');
    }

    const savedState = JSON.parse(savedSnapshot) as {
      state: {
        attendanceByWorker: Record<string, string>;
        activityLog: ReturnType<typeof useGateStore.getState>['activityLog'];
      };
      version: number;
    };
    expect(savedState).toStrictEqual({
      state: {
        attendanceByWorker: { W002: 'CHECKED_IN' },
        activityLog: useGateStore.getState().activityLog,
      },
      version: 0,
    });

    useGateStore.getState().clearHistory();
    await AsyncStorage.setItem(STORAGE_KEY, savedSnapshot);
    await useGateStore.persist.rehydrate();

    expect(useGateStore.getState().attendanceByWorker).toEqual({
      W002: 'CHECKED_IN',
    });
    expect(useGateStore.getState().activityLog).toHaveLength(1);
    expect(useGateStore.getState().activityLog[0]).toMatchObject({
      workerId: 'W002',
      timestamp: NOW + 500,
    });
    expect(useGateStore.getState().usedPasses).toEqual({});
    expect(useGateStore.getState().hasHydrated).toBe(true);
  });

  test('caps history at the configured maximum and retains the newest entries', () => {
    for (let index = 0; index < MAX_ACTIVITY_LOG_ENTRIES + 5; index += 1) {
      const timestamp = NOW + index;
      const pass = createQrPassPayload('W001', 'SITE-1', timestamp, 30_000);
      useGateStore.getState().recordAccessScan(pass, timestamp);
    }

    const activityLog = useGateStore.getState().activityLog;
    expect(activityLog).toHaveLength(MAX_ACTIVITY_LOG_ENTRIES);
    expect(activityLog[0].timestamp).toBe(NOW + MAX_ACTIVITY_LOG_ENTRIES + 4);
    expect(activityLog.at(-1)?.timestamp).toBe(NOW + 5);
  });

  test('records storage read failures and leaves hydration complete', async () => {
    jest
      .mocked(AsyncStorage.getItem)
      .mockRejectedValueOnce(new Error('Disk read failed'));

    await useGateStore.persist.rehydrate();

    expect(useGateStore.getState().hasHydrated).toBe(true);
    expect(useGateStore.getState().storageError).toBe('Disk read failed');
  });
});
