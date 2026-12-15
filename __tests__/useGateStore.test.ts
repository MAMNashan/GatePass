import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  MAX_ACTIVITY_LOG_ENTRIES,
  useGateStore,
} from '../src/store/use-gate-store';
import { createQrPassPayload, validateQrCode } from '../src/utils/qr-validator';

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

describe('useGateStore attendance and persistence', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    useGateStore.getState().clearHistory();
  });

  test('alternates CHECK_IN -> CHECK_OUT -> CHECK_IN across valid scans', () => {
    const now = 1_700_000_000_000;
    const payload = createQrPassPayload('W001', 'SITE-1', now, 30_000);

    const first = useGateStore
      .getState()
      .recordAccessScan(payload, now + 1_000);
    expect(first.action).toBe('CHECK_IN');
    expect(useGateStore.getState().getWorkerStatus('W001')).toBe('CHECKED_IN');

    const second = useGateStore
      .getState()
      .recordAccessScan(payload, now + 2_000);
    expect(second.action).toBe('CHECK_OUT');
    expect(useGateStore.getState().getWorkerStatus('W001')).toBe('CHECKED_OUT');

    const third = useGateStore
      .getState()
      .recordAccessScan(payload, now + 3_000);
    expect(third.action).toBe('CHECK_IN');
    expect(useGateStore.getState().getWorkerStatus('W001')).toBe('CHECKED_IN');

    // Latest entry first
    const log = useGateStore.getState().activityLog;
    expect(log).toHaveLength(3);
    expect(log[0].action).toBe('CHECK_IN');
    expect(log[1].action).toBe('CHECK_OUT');
    expect(log[2].action).toBe('CHECK_IN');
  });

  test('denied QR validation never updates attendance or activity log', () => {
    const now = 1_700_000_000_000;
    const expiredPayload = createQrPassPayload(
      'W001',
      'SITE-1',
      now - 60_000,
      30_000,
    );
    const result = validateQrCode(
      JSON.stringify(expiredPayload),
      'SITE-1',
      now,
    );

    expect(result.valid).toBe(false);
    if (result.valid) {
      useGateStore.getState().recordAccessScan(result.payload, now);
    }

    expect(useGateStore.getState().getWorkerStatus('W001')).toBe('CHECKED_OUT');
    expect(useGateStore.getState().activityLog).toHaveLength(0);
  });

  test('persists attendance history to AsyncStorage and rehydrates it', async () => {
    const now = 1_700_000_000_000;
    const payload = createQrPassPayload('W002', 'SITE-1', now, 30_000);

    useGateStore.getState().recordAccessScan(payload, now + 500);
    // Wait for async storage write to flush
    await Promise.resolve();

    const savedSnapshot = await AsyncStorage.getItem('gatepass-gate-storage');
    expect(savedSnapshot).not.toBeNull();

    // Clear store in memory, restore saved snapshot to storage, then rehydrate
    useGateStore.getState().clearHistory();
    expect(useGateStore.getState().activityLog).toHaveLength(0);

    await AsyncStorage.setItem(
      'gatepass-gate-storage',
      savedSnapshot as string,
    );
    await useGateStore.persist.rehydrate();

    expect(useGateStore.getState().getWorkerStatus('W002')).toBe('CHECKED_IN');
    expect(useGateStore.getState().activityLog).toHaveLength(1);
    expect(useGateStore.getState().activityLog[0].workerId).toBe('W002');
  });

  test('remembers accepted passes and forgets them once expired', () => {
    const now = 1_700_000_000_000;
    const pass = createQrPassPayload('W001', 'SITE-1', now, 30_000);
    const store = useGateStore.getState();

    expect(store.isPassAlreadyUsed(pass)).toBe(false);
    store.recordAccessScan(pass, now + 1_000);
    expect(useGateStore.getState().isPassAlreadyUsed(pass)).toBe(true);

    // A later scan (after pass expiry) prunes the old entry
    const later = createQrPassPayload('W002', 'SITE-1', now + 60_000, 30_000);
    useGateStore.getState().recordAccessScan(later, now + 60_000);
    expect(useGateStore.getState().isPassAlreadyUsed(pass)).toBe(false);
  });

  test('caps the saved activity log size', () => {
    const now = 1_700_000_000_000;
    for (let i = 0; i < MAX_ACTIVITY_LOG_ENTRIES + 5; i++) {
      const pass = createQrPassPayload('W001', 'SITE-1', now + i, 30_000);
      useGateStore.getState().recordAccessScan(pass, now + i);
    }
    expect(useGateStore.getState().activityLog).toHaveLength(
      MAX_ACTIVITY_LOG_ENTRIES,
    );
  });

  test('stops the loading state even when saved data cannot be read', async () => {
    (AsyncStorage.getItem as jest.Mock).mockRejectedValueOnce(
      new Error('Disk read failed'),
    );
    useGateStore.setState({ hasHydrated: false, storageError: null });

    await useGateStore.persist.rehydrate();

    expect(useGateStore.getState().hasHydrated).toBe(true);
    expect(useGateStore.getState().storageError).toBe('Disk read failed');
  });
});
