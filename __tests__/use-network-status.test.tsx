import NetInfo, {
  NetInfoCellularGeneration,
  NetInfoChangeHandler,
  NetInfoState,
  NetInfoStateType,
} from '@react-native-community/netinfo';
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {
  NetworkStatus,
  useNetworkStatus,
} from '../src/hooks/use-network-status';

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
    fetch: jest.fn(),
    refresh: jest.fn(),
    addEventListener: jest.fn(),
  },
}));

const offlineState: NetInfoState = {
  type: NetInfoStateType.none,
  isConnected: false,
  isInternetReachable: false,
  details: null,
};

const onlineState: NetInfoState = {
  type: NetInfoStateType.bluetooth,
  isConnected: true,
  isInternetReachable: true,
  details: { isConnectionExpensive: false },
};

const slowState: NetInfoState = {
  type: NetInfoStateType.cellular,
  isConnected: true,
  isInternetReachable: true,
  details: {
    isConnectionExpensive: true,
    cellularGeneration: NetInfoCellularGeneration['3g'],
    carrier: null,
  },
};

const unsubscribe = jest.fn();
let networkListener: NetInfoChangeHandler | null = null;
let currentStatus!: NetworkStatus;

function NetworkStatusProbe() {
  currentStatus = useNetworkStatus();
  return null;
}

describe('useNetworkStatus', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    networkListener = null;
    jest.mocked(NetInfo.fetch).mockResolvedValue(offlineState);
    jest.mocked(NetInfo.refresh).mockResolvedValue(onlineState);
    jest.mocked(NetInfo.addEventListener).mockImplementation(listener => {
      networkListener = listener;
      return unsubscribe;
    });
  });

  test('tracks connectivity changes and retries the network check', async () => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(<NetworkStatusProbe />);
    });

    expect(currentStatus.isOnline).toBe(false);
    expect(currentStatus.isConnected).toBe(false);
    expect(currentStatus.connectionType).toBe('none');

    await ReactTestRenderer.act(async () => {
      networkListener?.(onlineState);
    });
    expect(currentStatus.isOnline).toBe(true);
    expect(currentStatus.isSlowConnection).toBe(false);

    await ReactTestRenderer.act(async () => {
      networkListener?.(slowState);
    });
    expect(currentStatus.isSlowConnection).toBe(true);

    await ReactTestRenderer.act(async () => {
      await currentStatus.refreshNetworkStatus();
    });
    expect(NetInfo.refresh).toHaveBeenCalledTimes(1);
    expect(currentStatus.isOnline).toBe(true);
    expect(currentStatus.isSlowConnection).toBe(false);

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});
