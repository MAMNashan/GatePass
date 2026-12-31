import NetInfo, {
  NetInfoState,
  NetInfoStateType,
} from '@react-native-community/netinfo';
import React from 'react';
import { Text } from 'react-native';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import {
  generateMockSiteLeadWorkers,
  getMockSiteLeadWorkers,
  SITE_LEAD_GENERATED_WORKER_COUNT,
} from '../src/api/mocks/site-lead-workers-mock';
import {
  deduplicateSiteLeadWorkers,
  mergeSiteLeadWorkerDirectory,
  querySiteLeadWorkers,
  SITE_LEAD_SEARCH_DEBOUNCE_MS,
} from '../src/api/services/site-lead-attendance-service';
import {
  getSiteLeadWorkerItemLayout,
  SITE_LEAD_WORKER_ROW_HEIGHT,
  SITE_LEAD_WORKER_ROW_STRIDE,
  SiteLeadWorkerRow,
} from '../src/components/site-lead-worker-row';
import { APP_CONFIG } from '../src/constants/config';
import { ensureDatabaseSeeded, resetDatabaseForTests } from '../src/db';
import {
  RenderProfilerMetrics,
  useRenderProfiler,
} from '../src/hooks/use-render-profiler';
import {
  SITE_LEAD_FLATLIST_TUNING,
  SiteLeadModeScreen,
} from '../src/screens/site-lead-mode-screen';
import { useGateStore } from '../src/store/use-gate-store';
import { useSiteLeadStore } from '../src/store/use-site-lead-store';
import {
  SiteLeadWorkerCandidate,
  SiteLeadWorkerSearchAdapter,
} from '../src/types/site-lead';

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

jest.mock('../src/api/services/attendance-sync-service', () => ({
  shareAttendanceEntry: jest.fn(async () => undefined),
}));

jest.mock('react-native-vision-camera', () => ({
  Camera: {
    getCameraPermissionStatus: () => 'granted',
    requestCameraPermission: jest.fn(async () => 'granted'),
  },
}));

const mockOnlineNetworkState: NetInfoState = {
  type: NetInfoStateType.wifi,
  isConnected: true,
  isInternetReachable: true,
  details: {
    isConnectionExpensive: false,
    ssid: null,
    bssid: null,
    strength: null,
    ipAddress: null,
    subnet: null,
    frequency: null,
    linkSpeed: null,
    rxLinkSpeed: null,
    txLinkSpeed: null,
  },
};

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  NetInfoStateType: {
    none: 'none',
    wifi: 'wifi',
    cellular: 'cellular',
  },
  NetInfoCellularGeneration: {
    '2g': '2g',
    '3g': '3g',
  },
  default: {
    fetch: jest.fn(async () => mockOnlineNetworkState),
    refresh: jest.fn(async () => mockOnlineNetworkState),
    addEventListener: jest.fn(() => jest.fn()),
  },
}));

const mockWindow = { width: 1024, height: 768, scale: 2, fontScale: 1 };

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

describe('W3-05 1,000+ worker dataset & pagination', () => {
  test('generates a deterministic 1,000+ worker dataset with unique IDs and preserves W001.. records', () => {
    const firstRun = generateMockSiteLeadWorkers();
    const secondRun = generateMockSiteLeadWorkers();

    expect(firstRun.length).toBeGreaterThanOrEqual(1_000);
    expect(firstRun.length).toBe(SITE_LEAD_GENERATED_WORKER_COUNT);
    expect(firstRun).toEqual(secondRun);
    expect(getMockSiteLeadWorkers()).toBe(getMockSiteLeadWorkers());

    const rosterSample: SiteLeadWorkerCandidate[] = [
      {
        workerId: 'W001',
        badgeId: 'BADGE-W001',
        name: 'Alex Perera',
        role: 'Field Engineer',
        siteId: APP_CONFIG.CURRENT_SITE_ID,
        attendanceStatus: 'IN',
        lastEventAt: 100_000,
      },
    ];

    const merged = mergeSiteLeadWorkerDirectory(rosterSample, {
      W001: 'CHECKED_IN',
      W1001: 'CHECKED_IN',
    });

    expect(merged.length).toBe(1 + SITE_LEAD_GENERATED_WORKER_COUNT);
    expect(merged[0].workerId).toBe('W001');
    expect(merged.find(w => w.workerId === 'W1001')?.attendanceStatus).toBe(
      'IN',
    );

    const uniqueIds = new Set(merged.map(worker => worker.workerId));
    expect(uniqueIds.size).toBe(merged.length);
  });

  test('paginates 1,000+ records without duplicate keys and deduplicates overlapping inputs', () => {
    const directory = getMockSiteLeadWorkers();
    const page1 = querySiteLeadWorkers(directory, {
      query: '',
      page: 1,
      pageSize: 25,
    });
    const page2 = querySiteLeadWorkers(directory, {
      query: '',
      page: 2,
      pageSize: 25,
    });

    expect(page1.items).toHaveLength(25);
    expect(page1.hasMore).toBe(true);
    expect(page2.items).toHaveLength(50);
    expect(page2.total).toBe(SITE_LEAD_GENERATED_WORKER_COUNT);

    const page2Ids = new Set(page2.items.map(item => item.workerId));
    expect(page2Ids.size).toBe(50);

    const duplicated = deduplicateSiteLeadWorkers([
      directory[0],
      directory[1],
      directory[0],
      directory[2],
    ]);
    expect(duplicated.map(item => item.workerId)).toEqual([
      'W1001',
      'W1002',
      'W1003',
    ]);
  });

  test('computes exact fixed-height getItemLayout metrics for FlatList', () => {
    expect(getSiteLeadWorkerItemLayout(null, 0)).toEqual({
      length: SITE_LEAD_WORKER_ROW_HEIGHT,
      offset: 0,
      index: 0,
    });
    expect(getSiteLeadWorkerItemLayout(null, 10)).toEqual({
      length: SITE_LEAD_WORKER_ROW_HEIGHT,
      offset: SITE_LEAD_WORKER_ROW_STRIDE * 10,
      index: 10,
    });
  });
});

describe('W3-05 / W3-06 SiteLeadModeScreen FlatList tuning, debounced search & profiling', () => {
  beforeEach(async () => {
    await resetDatabaseForTests();
    await ensureDatabaseSeeded();
    jest.mocked(NetInfo.fetch).mockResolvedValue(mockOnlineNetworkState);
    useGateStore.setState({
      attendanceByWorker: {},
      activityLog: [],
      usedPasses: {},
      hasHydrated: true,
      storageError: null,
    });
    useSiteLeadStore.getState().resetSiteLeadQueue();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('configures FlatList performance tuning props and loads 1,000+ records incrementally via onEndReached without duplicates', async () => {
    render(<SiteLeadModeScreen pageSize={20} searchDebounceMs={0} />);

    await waitFor(() => {
      expect(screen.getByText(/WORKER SEARCH \(1008\)/u)).toBeTruthy();
    });

    const list = screen.getByTestId('site-lead-worker-list');
    expect(list.props.initialNumToRender).toBe(
      SITE_LEAD_FLATLIST_TUNING.initialNumToRender,
    );
    expect(list.props.maxToRenderPerBatch).toBe(
      SITE_LEAD_FLATLIST_TUNING.maxToRenderPerBatch,
    );
    expect(list.props.windowSize).toBe(SITE_LEAD_FLATLIST_TUNING.windowSize);
    expect(list.props.removeClippedSubviews).toBe(
      SITE_LEAD_FLATLIST_TUNING.removeClippedSubviews,
    );
    expect(list.props.onEndReachedThreshold).toBe(
      SITE_LEAD_FLATLIST_TUNING.onEndReachedThreshold,
    );
    expect(typeof list.props.getItemLayout).toBe('function');
    expect(typeof list.props.keyExtractor).toBe('function');

    const initialData = list.props.data as SiteLeadWorkerCandidate[];
    expect(initialData).toHaveLength(20);
    expect(initialData[0].workerId).toBe('W001');

    // Trigger FlatList onEndReached pagination.
    act(() => {
      list.props.onEndReached();
    });

    await waitFor(() => {
      const nextData = screen.getByTestId('site-lead-worker-list').props
        .data as SiteLeadWorkerCandidate[];
      expect(nextData).toHaveLength(40);
      const uniqueIds = new Set(nextData.map(item => item.workerId));
      expect(uniqueIds.size).toBe(40);
    });
  });

  test('debounces rapid search keystrokes by 250ms before querying 1,000+ workers', async () => {
    jest.useFakeTimers();
    const adapter: jest.MockedFunction<SiteLeadWorkerSearchAdapter> = jest.fn(
      params => querySiteLeadWorkers(getMockSiteLeadWorkers(), params),
    );

    render(
      <SiteLeadModeScreen
        pageSize={25}
        searchDebounceMs={SITE_LEAD_SEARCH_DEBOUNCE_MS}
        searchAdapter={adapter}
      />,
    );

    // Flush initial page 1 fetch.
    await act(async () => {
      await Promise.resolve();
    });
    const callsAfterMount = adapter.mock.calls.length;

    const searchInput = screen.getByTestId('site-lead-search-input');
    fireEvent.changeText(searchInput, 'W1');
    act(() => {
      jest.advanceTimersByTime(100);
    });
    fireEvent.changeText(searchInput, 'W15');
    act(() => {
      jest.advanceTimersByTime(100);
    });
    fireEvent.changeText(searchInput, 'W1501');

    // Before 250ms settles, no intermediate search calls fire.
    expect(adapter.mock.calls.length).toBe(callsAfterMount);

    await act(async () => {
      jest.advanceTimersByTime(SITE_LEAD_SEARCH_DEBOUNCE_MS);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(adapter.mock.calls.length).toBe(callsAfterMount + 1);
    expect(adapter).toHaveBeenLastCalledWith(
      expect.objectContaining({
        query: 'W1501',
        page: 1,
        pageSize: 25,
      }),
    );

    const listData = screen.getByTestId('site-lead-worker-list').props
      .data as SiteLeadWorkerCandidate[];
    expect(listData.map(item => item.workerId)).toEqual(['W1501']);
  });

  test('deduplicates overlapping pages returned by a remote searchAdapter', async () => {
    const sample = getMockSiteLeadWorkers();
    const overlappingAdapter: SiteLeadWorkerSearchAdapter = jest.fn(
      ({ page }) => {
        if (page === 1) {
          return {
            items: [sample[0], sample[1]],
            total: 3,
            page: 1,
            pageSize: 2,
            hasMore: true,
          };
        }
        // Page 2 intentionally repeats sample[1] to verify deduplication.
        return {
          items: [sample[1], sample[2]],
          total: 3,
          page: 2,
          pageSize: 2,
          hasMore: false,
        };
      },
    );

    render(
      <SiteLeadModeScreen
        pageSize={2}
        searchDebounceMs={0}
        searchAdapter={overlappingAdapter}
      />,
    );

    await waitFor(() => {
      const data = screen.getByTestId('site-lead-worker-list').props
        .data as SiteLeadWorkerCandidate[];
      expect(data.map(w => w.workerId)).toEqual(['W1001', 'W1002']);
    });

    fireEvent.press(screen.getByRole('button', { name: 'Load more workers' }));

    await waitFor(() => {
      const data = screen.getByTestId('site-lead-worker-list').props
        .data as SiteLeadWorkerCandidate[];
      expect(data.map(w => w.workerId)).toEqual(['W1001', 'W1002', 'W1003']);
    });
  });

  test('memoizes SiteLeadWorkerRow and tracks dev render counts via useRenderProfiler', () => {
    const workers = getMockSiteLeadWorkers().slice(0, 2);
    const onSelect = jest.fn();

    const { rerender } = render(
      <SiteLeadWorkerRow
        worker={workers[0]}
        isSelected={false}
        onSelect={onSelect}
      />,
    );
    expect(
      screen.getByRole('button', { name: /Select .*W1001/u }),
    ).toBeTruthy();

    // Passing a new worker object with identical field values should keep memo hit cleanly.
    rerender(
      <SiteLeadWorkerRow
        worker={{ ...workers[0] }}
        isSelected={false}
        onSelect={onSelect}
      />,
    );
    fireEvent.press(screen.getByRole('button', { name: /Select .*W1001/u }));
    expect(onSelect).toHaveBeenCalledWith(workers[0]);

    const metricsBox: { current: RenderProfilerMetrics | null } = {
      current: null,
    };
    function ProfilerProbe({ tick }: { tick: number }) {
      metricsBox.current = useRenderProfiler('ProfilerProbe');
      return <Text>{tick}</Text>;
    }

    const probe = render(<ProfilerProbe tick={1} />);
    expect(metricsBox.current?.renderCount).toBe(1);
    probe.rerender(<ProfilerProbe tick={2} />);
    expect(metricsBox.current?.renderCount).toBe(2);
    expect(metricsBox.current?.componentName).toBe('ProfilerProbe');
  });
});
