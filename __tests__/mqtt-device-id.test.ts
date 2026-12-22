import AsyncStorage from '@react-native-async-storage/async-storage';
import { APP_CONFIG } from '../src/constants/config';
import {
  buildDeviceScopedClientIdSeed,
  getOrCreateMqttDeviceTag,
  resetMqttDeviceTagForTests,
} from '../src/utils/mqtt-device-id';

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
  },
}));

describe('mqtt-device-id', () => {
  let storage: Map<string, string>;

  beforeEach(() => {
    storage = new Map<string, string>();
    resetMqttDeviceTagForTests();
    jest
      .mocked(AsyncStorage.getItem)
      .mockReset()
      .mockImplementation(async key => storage.get(key) ?? null);
    jest
      .mocked(AsyncStorage.setItem)
      .mockReset()
      .mockImplementation(async (key, value) => {
        storage.set(key, value);
      });
  });

  test('persists a 6-char device tag in AsyncStorage and reuses it across restarts', async () => {
    const firstTag = await getOrCreateMqttDeviceTag();
    expect(firstTag).toMatch(/^[a-z0-9]{6}$/u);
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      APP_CONFIG.MQTT_DEVICE_ID_STORAGE_KEY,
      firstTag,
    );

    // Simulate app restart by clearing in-memory cache while AsyncStorage keeps the tag.
    resetMqttDeviceTagForTests();
    const restartedTag = await getOrCreateMqttDeviceTag();
    expect(restartedTag).toBe(firstTag);
  });

  test('produces distinct <=24 char seeds for physical phone vs simulator even with the same account', () => {
    const phoneSeed = buildDeviceScopedClientIdSeed(
      'user-site-manager-very-long-id',
      'a1b2c3',
    );
    const simulatorSeed = buildDeviceScopedClientIdSeed(
      'user-site-manager-very-long-id',
      '9f8e7d',
    );

    expect(phoneSeed).not.toBe(simulatorSeed);
    expect(phoneSeed.length).toBeLessThanOrEqual(24);
    expect(simulatorSeed.length).toBeLessThanOrEqual(24);
    expect(phoneSeed.endsWith('-a1b2c3')).toBe(true);
    expect(simulatorSeed.endsWith('-9f8e7d')).toBe(true);
  });
});
