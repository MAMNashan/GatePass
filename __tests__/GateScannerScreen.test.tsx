import React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';
import { issueWorkerEvacuationQrToken } from '../src/api/services/evacuation-qr-service';
import { APP_CONFIG, MQTT_TOPICS } from '../src/constants/config';
import {
  ensureDatabaseSeeded,
  evacuationHistoryRepository,
  evacuationQrTokenRepository,
  resetDatabaseForTests,
} from '../src/db';
import { GateScannerScreen } from '../src/screens/gate-scanner-screen';
import {
  flushAlarmDatabaseWrites,
  useAlarmStore,
} from '../src/store/use-alarm-store';
import { useGateStore } from '../src/store/use-gate-store';
import { formatDateTime, formatTime } from '../src/utils/date-formatter';
import { createQrPassPayload } from '../src/utils/qr-validator';

const mockRequestPermission = jest.fn(async () => false);
let mockHasPermission = true;
let mockDevice: { id: string } | null = { id: 'back-camera' };
let capturedOnCodeScanned: ((codes: Array<{ value?: string }>) => void) | null =
  null;
let lastCameraProps: Record<string, unknown> = {};
let mockSystemPermissionStatus = 'not-determined';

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

jest.mock('mqtt', () => ({
  __esModule: true,
  default: { connect: jest.fn() },
}));

const mockShareAttendanceEntry = jest.fn(async () => undefined);
jest.mock('../src/api/services/attendance-sync-service', () => ({
  shareAttendanceEntry: (...args: []) => mockShareAttendanceEntry(...args),
}));

const mockShareSafeConfirmation = jest.fn(async () => undefined);
jest.mock('../src/api/services/safe-confirmation-service', () => ({
  shareSafeConfirmation: (...args: []) => mockShareSafeConfirmation(...args),
}));

jest.mock('../src/components/bottom-sheet', () => {
  const ReactLib = require('react');
  const { Text, View } = require('react-native');

  return {
    BottomSheet: ({
      visible,
      title,
      children,
      testID,
    }: {
      visible: boolean;
      title?: string;
      children: React.ReactNode;
      testID?: string;
    }) =>
      visible
        ? ReactLib.createElement(
            View,
            { testID },
            title
              ? ReactLib.createElement(
                  Text,
                  { accessibilityRole: 'header' },
                  title,
                )
              : null,
            children,
          )
        : null,
  };
});

jest.mock('react-native-vision-camera', () => {
  const ReactLib = require('react');
  const { View } = require('react-native');

  const MockCamera = (props: Record<string, unknown>) => {
    lastCameraProps = props;
    return ReactLib.createElement(View, { testID: 'vision-camera' });
  };
  MockCamera.getCameraPermissionStatus = () => mockSystemPermissionStatus;

  return {
    Camera: MockCamera,
    useCameraDevice: () => mockDevice,
    useCameraPermission: () => ({
      hasPermission: mockHasPermission,
      requestPermission: mockRequestPermission,
    }),
    useCodeScanner: (config: {
      onCodeScanned: (codes: Array<{ value?: string }>) => void;
    }) => {
      capturedOnCodeScanned = config.onCodeScanned;
      return config;
    },
  };
});

describe('GateScannerScreen', () => {
  beforeEach(() => {
    mockHasPermission = true;
    mockDevice = { id: 'back-camera' };
    mockSystemPermissionStatus = 'not-determined';
    capturedOnCodeScanned = null;
    lastCameraProps = {};
    mockShareAttendanceEntry.mockClear();
    mockShareSafeConfirmation.mockClear();
    mockRequestPermission.mockReset();
    mockRequestPermission.mockResolvedValue(false);
    useGateStore.setState({
      attendanceByWorker: {},
      activityLog: [],
      usedPasses: {},
      hasHydrated: true,
      storageError: null,
    });
    useAlarmStore.getState().resetAlarms();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('requests camera access and moves to blocked guidance when permission is denied', async () => {
    mockHasPermission = false;
    await render(
      <GateScannerScreen isActiveTab onOpenActivityLog={jest.fn()} />,
    );

    expect(screen.getByText('Allow Camera Access to Scan Passes')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Enable Camera Access' }),
    ).toBeTruthy();

    await act(async () => {
      fireEvent.press(
        screen.getByRole('button', { name: 'Enable Camera Access' }),
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(mockRequestPermission).toHaveBeenCalledTimes(1);
      expect(
        screen.getByRole('button', { name: 'Open iPhone Settings' }),
      ).toBeTruthy();
    });
    expect(
      screen.getByText(/Open Settings and switch on Camera/u),
    ).toBeTruthy();
  });

  test('shows unavailable-camera guidance when permission is granted without a device', async () => {
    mockDevice = null;
    const onOpenActivityLog = jest.fn();
    await render(
      <GateScannerScreen isActiveTab onOpenActivityLog={onOpenActivityLog} />,
    );

    expect(screen.getByText('No Back Camera Found')).toBeTruthy();
    expect(screen.getByText(/Simulator has no camera/u)).toBeTruthy();
    expect(screen.queryByTestId('vision-camera')).toBeNull();
    expect(capturedOnCodeScanned).not.toBeNull();
  });

  test('activates the camera and records an allowed valid pass', async () => {
    await render(
      <GateScannerScreen isActiveTab onOpenActivityLog={jest.fn()} />,
    );

    expect(screen.getByTestId('vision-camera')).toBeTruthy();
    expect(lastCameraProps.isActive).toBe(true);

    const validPass = JSON.stringify(
      createQrPassPayload('W001', APP_CONFIG.CURRENT_SITE_ID),
    );
    await scanCode(validPass);

    expect(screen.getByText('CHECKED IN')).toBeTruthy();
    expect(useGateStore.getState().activityLog).toHaveLength(1);
    expect(useGateStore.getState().activityLog[0]).toMatchObject({
      workerId: 'W001',
      siteId: APP_CONFIG.CURRENT_SITE_ID,
      action: 'CHECK_IN',
      result: 'ALLOWED',
    });
  });

  test('displays denied feedback for a malformed QR code', async () => {
    await render(
      <GateScannerScreen isActiveTab onOpenActivityLog={jest.fn()} />,
    );

    await scanCode('INVALID-QR-STRING');

    expect(screen.getByText('DENIED')).toBeTruthy();
    expect(screen.getByText('Invalid QR format.')).toBeTruthy();
    expect(useGateStore.getState().activityLog).toHaveLength(0);
  });

  test('displays denied feedback for an expired QR code', async () => {
    await render(
      <GateScannerScreen isActiveTab onOpenActivityLog={jest.fn()} />,
    );
    const expiredPass = JSON.stringify(
      createQrPassPayload(
        'W001',
        APP_CONFIG.CURRENT_SITE_ID,
        Date.now() - 60_000,
        30_000,
      ),
    );

    await scanCode(expiredPass);

    expect(screen.getByText('DENIED')).toBeTruthy();
    expect(screen.getByText('QR code expired.')).toBeTruthy();
    expect(useGateStore.getState().activityLog).toHaveLength(0);
  });

  test('ignores a repeated camera callback while locked and denies a used pass on retry', async () => {
    await render(
      <GateScannerScreen isActiveTab onOpenActivityLog={jest.fn()} />,
    );
    const validPass = JSON.stringify(
      createQrPassPayload('W001', APP_CONFIG.CURRENT_SITE_ID),
    );
    const callback = getScannerCallback();

    await act(async () => {
      callback([{ value: validPass }]);
      callback([{ value: validPass }]);
    });
    expect(useGateStore.getState().activityLog).toHaveLength(1);
    expect(screen.getByText('CHECKED IN')).toBeTruthy();

    await fireEvent.press(
      screen.getByRole('button', { name: 'Scan next pass' }),
    );
    await scanCode(validPass);
    expect(
      screen.getByText('Pass already used. Wait for the QR to refresh.'),
    ).toBeTruthy();
    expect(useGateStore.getState().activityLog).toHaveLength(1);
  });

  test('opens the Activity Log from the See all action', async () => {
    const onOpenActivityLog = jest.fn();
    await render(
      <GateScannerScreen isActiveTab onOpenActivityLog={onOpenActivityLog} />,
    );

    await fireEvent.press(screen.getByText('See all'));
    expect(onOpenActivityLog).toHaveBeenCalledTimes(1);
  });

  describe('scan result pop-up', () => {
    const passFor = (workerId: string, now = Date.now()) =>
      JSON.stringify(
        createQrPassPayload(workerId, APP_CONFIG.CURRENT_SITE_ID, now),
      );
    const popup = () => within(screen.getByTestId('scan-result-popup'));
    const renderScanner = () =>
      render(<GateScannerScreen isActiveTab onOpenActivityLog={jest.fn()} />);

    test('shows who was scanned, where and when', async () => {
      await renderScanner();
      await scanCode(passFor('W002'));

      const [entry] = useGateStore.getState().activityLog;
      expect(popup().getByText('CHECKED IN')).toBeTruthy();
      expect(popup().getByText('Maya Silva')).toBeTruthy();
      expect(popup().getByText('W002 · SITE-1')).toBeTruthy();
      expect(popup().getByText(formatTime(entry.timestamp))).toBeTruthy();
      expect(
        popup().getByText('MS', { includeHiddenElements: true }),
      ).toBeTruthy();
    });

    test('a different pass replaces the result at once', async () => {
      await renderScanner();
      await scanCode(passFor('W001'));
      expect(popup().getByText('Alex Perera')).toBeTruthy();

      await scanCode(passFor('W002'));
      expect(popup().getByText('Maya Silva')).toBeTruthy();
      expect(popup().queryByText('Alex Perera')).toBeNull();

      await scanCode('INVALID-QR-STRING');
      expect(popup().getByText('DENIED')).toBeTruthy();
      expect(popup().getByText('Unknown worker')).toBeTruthy();
      expect(lastCameraProps.isActive).toBe(true);
      expect(useGateStore.getState().activityLog).toHaveLength(2);
    });

    test('names the worker on a denied pass', async () => {
      await renderScanner();
      await scanCode(JSON.stringify(createQrPassPayload('W003', 'SITE-2')));
      expect(popup().getByText('Liam Fernando')).toBeTruthy();
      expect(
        popup().getByText('Wrong site. Expected SITE-1, got SITE-2.'),
      ).toBeTruthy();
    });

    test('a phone held in view is not checked out when its QR refreshes', async () => {
      const clock = jest.spyOn(Date, 'now');
      const start = 1_798_000_000_000;
      const at = async (offset: number, value: string) => {
        clock.mockReturnValue(start + offset);
        await scanCode(value);
      };
      try {
        clock.mockReturnValue(start);
        await renderScanner();
        const first = passFor('W001', start - 29_000);
        const refreshed = passFor('W001', start + 1_000);
        await at(0, first);
        await at(1_000, refreshed);
        await at(3_000, refreshed);
        await at(5_000, refreshed);
        expect(useGateStore.getState().activityLog).toHaveLength(1);

        // Out of view for longer than the cooldown: a deliberate check-out.
        await at(8_000, refreshed);
        expect(useGateStore.getState().activityLog).toHaveLength(2);
        expect(popup().getByText('CHECKED OUT')).toBeTruthy();
      } finally {
        clock.mockRestore();
      }
    });

    test('two codes in view are each handled once', async () => {
      await renderScanner();
      const codes = [{ value: passFor('W001') }, { value: passFor('W002') }];
      for (let frame = 0; frame < 5; frame += 1) {
        await act(async () => {
          getScannerCallback()(codes);
        });
      }
      expect(useGateStore.getState().activityLog).toHaveLength(2);
      expect(screen.queryByText('DENIED')).toBeNull();
    });

    test('closes by itself, restarting the countdown on each scan', async () => {
      await renderScanner();
      jest.useFakeTimers();
      const wait = (ms: number) =>
        act(async () => {
          jest.advanceTimersByTime(ms);
        });
      await scanCode(passFor('W001'));
      await wait(APP_CONFIG.SCAN_RESULT_VISIBLE_MS - 1_000);
      await scanCode(passFor('W002'));
      await wait(APP_CONFIG.SCAN_RESULT_VISIBLE_MS - 1_000);
      expect(popup().getByText('Maya Silva')).toBeTruthy();
      await wait(1_000);
      expect(screen.queryByTestId('scan-result-popup')).toBeNull();
    });

    test('can be dismissed', async () => {
      await renderScanner();
      await scanCode(passFor('W001'));
      await fireEvent.press(
        screen.getByRole('button', { name: 'Dismiss scan result' }),
      );
      expect(screen.queryByTestId('scan-result-popup')).toBeNull();
    });
  });

  test('Today active follows check-ins and check-outs from any phone', async () => {
    await render(
      <GateScannerScreen isActiveTab onOpenActivityLog={jest.fn()} />,
    );
    const card = activityCard;
    await fireEvent.press(card().getByRole('tab', { name: 'Today active, 0' }));
    expect(card().getByText(/Nobody is on site/u)).toBeTruthy();

    const now = Date.now();
    const received = (
      id: string,
      workerId: string,
      action: 'CHECK_IN' | 'CHECK_OUT',
      timestamp: number,
    ) => ({
      id,
      workerId,
      workerName: workerId === 'W001' ? 'Alex Perera' : 'Maya Silva',
      siteId: 'SITE-1',
      action,
      timestamp,
      result: 'ALLOWED' as const,
    });
    const receive = (...entries: ReturnType<typeof received>[]) =>
      act(async () => {
        useGateStore.getState().receiveAttendanceEntries(entries);
      });

    await receive(
      received('a', 'W001', 'CHECK_IN', now - 2),
      received('b', 'W002', 'CHECK_IN', now - 1),
    );
    expect(card().getByRole('tab', { name: 'Today active, 2' })).toBeTruthy();
    expect(card().getByText('W001')).toBeTruthy();
    expect(card().getAllByText(`In ${formatTime(now)}`).length).toBeGreaterThan(
      0,
    );
    // Latest arrival first.
    expect(
      card()
        .getAllByRole('button', { name: /attendance$/u })
        .map(row => row.props.accessibilityLabel),
    ).toEqual(['View Maya Silva attendance', 'View Alex Perera attendance']);

    await fireEvent.press(
      card().getByRole('button', { name: 'View Maya Silva attendance' }),
    );
    expect(screen.getByText('Today’s timeline')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));

    await receive(received('c', 'W002', 'CHECK_OUT', now));
    expect(card().getByRole('tab', { name: 'Today active, 1' })).toBeTruthy();
    expect(card().queryByText('Maya Silva')).toBeNull();
  });

  test('switches between recent scans and who is on site', async () => {
    await render(
      <GateScannerScreen isActiveTab onOpenActivityLog={jest.fn()} />,
    );
    const isSelected = (name: string) =>
      activityCard().getByRole('tab', { name }).props.accessibilityState
        .selected;
    const rows = () =>
      activityCard()
        .queryAllByRole('button', { name: /^View / })
        .map(row => row.props.accessibilityLabel);
    expect(isSelected('Recent')).toBe(true);
    expect(activityCard().getByText(/No scans yet/u)).toBeTruthy();

    // The count is live even while the other tab is open.
    for (const [workerId, count] of [
      ['W001', 1],
      ['W002', 2],
    ] as const) {
      await scanCode(
        JSON.stringify(
          createQrPassPayload(workerId, APP_CONFIG.CURRENT_SITE_ID),
        ),
      );
      expect(isSelected(`Today active, ${count}`)).toBe(false);
    }
    await act(async () => {
      useGateStore
        .getState()
        .recordAccessScan(createQrPassPayload('W001', 'SITE-1'));
    });
    expect(rows()).toEqual([
      'View Alex Perera details',
      'View Maya Silva details',
      'View Alex Perera details',
    ]);

    await fireEvent.press(
      activityCard().getByRole('tab', { name: 'Today active, 1' }),
    );
    expect(isSelected('Today active, 1')).toBe(true);
    expect(rows()).toEqual(['View Maya Silva attendance']);

    await fireEvent.press(activityCard().getByRole('tab', { name: 'Recent' }));
    expect(rows()).toHaveLength(3);
  });

  test('a recent row leads to the event, then the worker attendance', async () => {
    await render(
      <GateScannerScreen isActiveTab onOpenActivityLog={jest.fn()} />,
    );
    await act(async () => {
      useGateStore
        .getState()
        .recordAccessScan(createQrPassPayload('W002', 'SITE-1'));
    });
    await fireEvent.press(
      screen.getByRole('button', { name: 'View Maya Silva details' }),
    );
    expect(screen.getByText('Pass verified at the gate')).toBeTruthy();

    await fireEvent.press(screen.getByText('View worker attendance'));
    expect(screen.getByText('Today’s timeline')).toBeTruthy();
    expect(screen.queryByText('Pass verified at the gate')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByText('Today’s timeline')).toBeNull();
    expect(screen.queryByText('Pass verified at the gate')).toBeNull();
  });

  test('both tabs show 20 rows and count the rest', async () => {
    await render(
      <GateScannerScreen isActiveTab onOpenActivityLog={jest.fn()} />,
    );
    const now = Date.now();
    await act(async () => {
      useGateStore.getState().receiveAttendanceEntries(
        Array.from({ length: 23 }, (_, index) => ({
          id: `visitor-${index}`,
          workerId: `V${index}`,
          siteId: 'SITE-1',
          action: 'CHECK_IN' as const,
          timestamp: now - index,
          result: 'ALLOWED' as const,
        })),
      );
    });
    const countRows = () =>
      activityCard().getAllByRole('button', { name: /^View / }).length;

    expect(countRows()).toBe(20);
    expect(activityCard().getByText('And 3 more')).toBeTruthy();
    await fireEvent.press(
      activityCard().getByRole('tab', { name: 'Today active, 23' }),
    );
    expect(countRows()).toBe(20);
    expect(activityCard().getByText('And 3 more')).toBeTruthy();
  });

  describe('manual check-in', () => {
    const openSheet = async () => {
      await render(
        <GateScannerScreen isActiveTab onOpenActivityLog={jest.fn()} />,
      );
      await fireEvent.press(
        screen.getByRole('button', { name: 'Manual check-in' }),
      );
      // The roster loads from the database.
      await waitFor(() => {
        expect(
          screen.getByRole('button', { name: 'Check in Priya Nair' }),
        ).toBeTruthy();
      });
    };
    const search = (text: string) =>
      fireEvent.changeText(
        screen.getByLabelText('Find a worker or visitor'),
        text,
      );

    test('finds a worker, checks them in and out, and shows the result', async () => {
      await openSheet();
      expect(lastCameraProps.isActive).toBe(false);
      await search('priya');
      expect(
        screen.queryByRole('button', { name: 'Check in Maya Silva' }),
      ).toBeNull();
      await fireEvent.press(
        screen.getByRole('button', { name: 'Check in Priya Nair' }),
      );

      expect(screen.queryByTestId('manual-check-in-sheet')).toBeNull();
      expect(lastCameraProps.isActive).toBe(true);
      expect(screen.getByText('CHECKED IN')).toBeTruthy();
      expect(screen.getByRole('tab', { name: 'Today active, 1' })).toBeTruthy();
      expect(mockShareAttendanceEntry).toHaveBeenCalledWith(
        useGateStore.getState().activityLog[0],
      );

      await fireEvent.press(
        screen.getByRole('button', { name: 'Manual check-in' }),
      );
      await search('w004');
      await fireEvent.press(
        screen.getByRole('button', { name: 'Check out Priya Nair' }),
      );
      expect(screen.getByText('CHECKED OUT')).toBeTruthy();
      expect(screen.getByRole('tab', { name: 'Today active, 0' })).toBeTruthy();
      expect(
        useGateStore.getState().activityLog.map(entry => entry.action),
      ).toEqual(['CHECK_OUT', 'CHECK_IN']);
      expect(mockShareAttendanceEntry).toHaveBeenCalledTimes(2);
    });

    test('applies the same site rule as a QR scan', async () => {
      await openSheet();
      await search('liam');
      await fireEvent.press(
        screen.getByRole('button', { name: 'Check in Liam Fernando' }),
      );
      expect(screen.getByText('DENIED')).toBeTruthy();
      expect(
        screen.getByText('Wrong site. Expected SITE-1, got SITE-2.'),
      ).toBeTruthy();
      expect(useGateStore.getState().activityLog).toHaveLength(0);
    });

    test('never records the opposite action if another phone was first', async () => {
      await openSheet();
      const staleButton = screen.getByRole('button', {
        name: 'Check in Priya Nair',
      });
      // Both land before the button can redraw as "Check out".
      await act(async () => {
        useGateStore
          .getState()
          .recordAccessScan(createQrPassPayload('W004', 'SITE-1'));
        staleButton.props.onClick({ stopPropagation: jest.fn() });
      });
      expect(useGateStore.getState().activityLog).toHaveLength(1);
      expect(screen.getByText('Already checked in.')).toBeTruthy();
    });

    test('is not offered during an evacuation', async () => {
      await render(
        <GateScannerScreen
          isActiveTab
          onOpenActivityLog={jest.fn()}
          isEvacuationActive
        />,
      );
      expect(screen.queryByText('Manual check-in')).toBeNull();
    });
  });

  test('practice triggers stay collapsed until opened', async () => {
    await render(
      <GateScannerScreen isActiveTab onOpenActivityLog={jest.fn()} />,
    );
    const header = () =>
      screen.getByRole('button', { name: 'Practice triggers, dev only' });
    expect(screen.queryByText('Valid pass')).toBeNull();
    expect(header().props.accessibilityState.expanded).toBe(false);

    await fireEvent.press(header());
    await fireEvent.press(
      screen.getByRole('button', { name: 'Simulate valid pass' }),
    );
    expect(screen.getByText('CHECKED IN')).toBeTruthy();

    await fireEvent.press(header());
    expect(screen.queryByText('Valid pass')).toBeNull();
  });

  test('renders Evacuation Scanner mode with live Marked as Safe list and End Evacuation confirmation', async () => {
    const onEndEvacuation = jest.fn(async () => undefined);
    const safeTimestamp = 1_797_855_000_000;

    await render(
      <GateScannerScreen
        isActiveTab
        onOpenActivityLog={jest.fn()}
        isEvacuationActive
        onEndEvacuation={onEndEvacuation}
      />,
    );

    expect(screen.getByText('Evacuation Scanner')).toBeTruthy();
    expect(screen.getByText('Evacuation active')).toBeTruthy();
    expect(screen.getByText('Evacuation in progress')).toBeTruthy();
    expect(screen.getByText('Marked as Safe')).toBeTruthy();
    expect(screen.getByText(`Live topic · ${MQTT_TOPICS.safe}`)).toBeTruthy();
    expect(screen.getByText('0 safe')).toBeTruthy();
    // Activity navigation link is hidden while locked in evacuation mode.
    expect(screen.queryByText('See all')).toBeNull();

    // Live MQTT safe report populates worker name, ID, and formatted timestamp.
    await act(async () => {
      useAlarmStore.getState().receiveSafeReport({
        workerId: 'W001',
        time: safeTimestamp,
      });
    });

    expect(screen.getByText('1 safe')).toBeTruthy();
    expect(screen.getByText('Alex Perera')).toBeTruthy();
    expect(
      screen.getByText(`W001 · ${formatTime(safeTimestamp)}`),
    ).toBeTruthy();

    // Tapping End Evacuation opens confirmation before calling onEndEvacuation.
    await fireEvent.press(
      screen.getByRole('button', { name: 'End Evacuation' }),
    );
    expect(screen.getByText('End Evacuation?')).toBeTruthy();
    expect(onEndEvacuation).not.toHaveBeenCalled();

    // Cancelling keeps evacuation active.
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(onEndEvacuation).not.toHaveBeenCalled();
    expect(screen.queryByText('End Evacuation?')).toBeNull();

    // Confirming End Evacuation invokes onEndEvacuation.
    await fireEvent.press(
      screen.getByRole('button', { name: 'End Evacuation' }),
    );
    await act(async () => {
      fireEvent.press(
        screen.getByRole('button', { name: 'Confirm end evacuation' }),
      );
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(onEndEvacuation).toHaveBeenCalledTimes(1);
  });

  test('shows MARKED SAFE for each evacuation pass, replacing the last one', async () => {
    await resetDatabaseForTests();
    await ensureDatabaseSeeded();
    const alarmId = 'EVAC-UI-02';
    useAlarmStore.getState().receiveAlarm({ alarmId });
    const [maya, priya] = await Promise.all(
      ['W002', 'W004'].map(workerId =>
        issueWorkerEvacuationQrToken({ alarmId, workerId }),
      ),
    );
    await render(
      <GateScannerScreen
        isActiveTab
        onOpenActivityLog={jest.fn()}
        isEvacuationActive
        onEndEvacuation={jest.fn()}
      />,
    );
    const popup = () => within(screen.getByTestId('scan-result-popup'));

    await scanCode(maya.payloadJson);
    await waitFor(() => expect(popup().getByText('MARKED SAFE')).toBeTruthy());
    const [safe] = useAlarmStore.getState().markedSafeWorkers;
    expect(popup().getByText('Maya Silva')).toBeTruthy();
    expect(popup().getByText('W002 · SITE-1')).toBeTruthy();
    expect(popup().getByText(formatTime(safe.time))).toBeTruthy();
    expect(
      popup().getByTestId('worker-avatar', { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(screen.getByText('1 safe')).toBeTruthy();

    await scanCode(priya.payloadJson);
    await waitFor(() => expect(popup().getByText('Priya Nair')).toBeTruthy());
    expect(popup().getByText('MARKED SAFE')).toBeTruthy();
    expect(popup().queryByText('Maya Silva')).toBeNull();
    expect(screen.getByText('2 safe')).toBeTruthy();
    // Each worker's own phone is told, so its alarm stops.
    expect(mockShareSafeConfirmation.mock.calls).toEqual([
      [{ alarmId, workerId: 'W002', time: safe.time, method: 'qr_scan' }],
      [
        {
          alarmId,
          workerId: 'W004',
          time: expect.any(Number),
          method: 'qr_scan',
        },
      ],
    ]);
    await flushAlarmDatabaseWrites();
  });

  describe('evacuation headcount and manual mark safe', () => {
    const alarmId = 'EVAC-UI-03';
    const markButton = (name: string) =>
      screen.queryByRole('button', { name: `Mark ${name} safe` });
    const headcount = () => within(screen.getByTestId('evacuation-headcount'));
    const confirmSheet = () =>
      within(screen.getByTestId('mark-safe-confirm-sheet'));
    const pressConfirm = () =>
      fireEvent.press(
        screen.getByRole('button', { name: 'Confirm Mark Safe' }),
      );
    const expectCounts = (remaining: number, safe: number) => {
      expect(
        headcount().getByLabelText(`Remaining on site: ${remaining}`),
      ).toBeTruthy();
      expect(headcount().getByLabelText(`Marked safe: ${safe}`)).toBeTruthy();
    };

    beforeEach(async () => {
      await resetDatabaseForTests();
      await ensureDatabaseSeeded();
      const { recordAccessScan } = useGateStore.getState();
      for (const workerId of ['W001', 'W002', 'W004']) {
        recordAccessScan(createQrPassPayload(workerId, 'SITE-1'));
      }
    });
    afterEach(flushAlarmDatabaseWrites);

    const renderEvacuation = async (hasAlarm = true) => {
      if (hasAlarm) {
        useAlarmStore.getState().receiveAlarm({ alarmId });
      }
      await render(
        <GateScannerScreen
          isActiveTab
          onOpenActivityLog={jest.fn()}
          isEvacuationActive
        />,
      );
      await waitFor(() => expect(markButton('Priya Nair')).toBeTruthy());
    };

    test('counts down on QR scans, quick marking and synced reports', async () => {
      await renderEvacuation();
      expectCounts(3, 0);

      const { payloadJson } = await issueWorkerEvacuationQrToken({
        alarmId,
        workerId: 'W002',
      });
      await scanCode(payloadJson);
      await waitFor(() => expectCounts(2, 1));

      await act(async () => {
        useAlarmStore
          .getState()
          .receiveSafeReport({ alarmId, workerId: 'W001' });
      });
      expectCounts(1, 2);
      expect(markButton('Alex Perera')).toBeNull();

      // One tap only asks, and cancelling changes nothing.
      await fireEvent.press(
        screen.getByRole('button', { name: 'Mark Priya Nair safe' }),
      );
      expect(lastCameraProps.isActive).toBe(false);
      for (const text of [
        'Priya Nair',
        'W004',
        'SITE-1',
        'Structural Technician · Civil Works',
        'On site',
        'Not marked safe',
      ]) {
        expect(confirmSheet().getByText(text)).toBeTruthy();
      }
      expect(
        confirmSheet().getByTestId('worker-avatar', {
          includeHiddenElements: true,
        }),
      ).toBeTruthy();
      await fireEvent.press(
        confirmSheet().getByRole('button', { name: 'Cancel' }),
      );
      expect(screen.queryByTestId('mark-safe-confirm-sheet')).toBeNull();
      expect(lastCameraProps.isActive).toBe(true);
      expectCounts(1, 2);

      // A double tap still ends on MARKED SAFE.
      await fireEvent.press(
        screen.getByRole('button', { name: 'Mark Priya Nair safe' }),
      );
      const button = screen.getByRole('button', { name: 'Confirm Mark Safe' });
      await act(async () => {
        button.props.onClick({ stopPropagation: jest.fn() });
        button.props.onClick({ stopPropagation: jest.fn() });
      });
      await waitFor(() => expectCounts(0, 3));
      const popup = within(screen.getByTestId('scan-result-popup'));
      expect(popup.getByText('MARKED SAFE')).toBeTruthy();
      expect(popup.getByText('Priya Nair')).toBeTruthy();
      expect(headcount().getAllByText('Safe')).toHaveLength(3);
      expect(
        screen.getByText('Everyone checked in on site is marked safe.'),
      ).toBeTruthy();
      expect(mockShareSafeConfirmation).toHaveBeenCalledTimes(2);
      expect(mockShareSafeConfirmation).toHaveBeenLastCalledWith({
        alarmId,
        workerId: 'W004',
        time: expect.any(Number),
        method: 'manual_confirmed',
      });
    });

    test('finds someone without a pass, whose QR is then used up', async () => {
      await renderEvacuation();
      await fireEvent.press(
        screen.getByRole('button', { name: 'Manual mark safe' }),
      );
      const sheet = within(screen.getByTestId('manual-mark-safe-sheet'));
      expect(lastCameraProps.isActive).toBe(false);
      await fireEvent.changeText(
        screen.getByLabelText('Find a worker or visitor'),
        'w004',
      );
      expect(sheet.queryByText('Maya Silva')).toBeNull();
      await fireEvent.press(
        sheet.getByRole('button', { name: 'Mark Priya Nair safe' }),
      );
      // Cancelling returns to the same search.
      await fireEvent.press(
        confirmSheet().getByRole('button', { name: 'Cancel' }),
      );
      expect(
        screen.getByLabelText('Find a worker or visitor').props.value,
      ).toBe('w004');
      await fireEvent.press(
        within(screen.getByTestId('manual-mark-safe-sheet')).getByRole(
          'button',
          { name: 'Mark Priya Nair safe' },
        ),
      );
      await pressConfirm();

      await waitFor(() => expect(screen.getByText('MARKED SAFE')).toBeTruthy());
      expect(screen.queryByTestId('manual-mark-safe-sheet')).toBeNull();
      expect(lastCameraProps.isActive).toBe(true);
      expectCounts(2, 1);
      await flushAlarmDatabaseWrites();
      const history = await evacuationHistoryRepository.findByAlarmId(alarmId);
      expect(history?.safeWorkers).toEqual([
        expect.objectContaining({
          workerId: 'W004',
          method: 'manual_confirmed',
        }),
      ]);

      const token = await evacuationQrTokenRepository.findEvacuationToken(
        alarmId,
        'W004',
      );
      expect(token?.status).toBe('consumed');
      await scanCode(token?.payloadJson ?? '');
      await waitFor(() => expect(screen.getByText('DENIED')).toBeTruthy());
      expectCounts(2, 1);
    });

    test('applies the site rule and refuses someone already safe', async () => {
      await renderEvacuation();
      await fireEvent.press(
        screen.getByRole('button', { name: 'Manual mark safe' }),
      );
      await fireEvent.press(
        screen.getByRole('button', { name: 'Mark Liam Fernando safe' }),
      );
      await pressConfirm();
      expect(
        screen.getByText('Wrong site. Expected SITE-1, got SITE-2.'),
      ).toBeTruthy();
      expectCounts(3, 0);

      // Another phone reports Priya safe before the button can redraw.
      await fireEvent.press(
        screen.getByRole('button', { name: 'Mark Priya Nair safe' }),
      );
      const staleButton = screen.getByRole('button', {
        name: 'Confirm Mark Safe',
      });
      await act(async () => {
        useAlarmStore
          .getState()
          .receiveSafeReport({ alarmId, workerId: 'W004' });
        staleButton.props.onClick({ stopPropagation: jest.fn() });
      });
      expect(screen.getByText('Already marked safe.')).toBeTruthy();
      expectCounts(2, 1);
    });

    test('marks a visitor without a profile, even if no alarm was sent', async () => {
      useGateStore
        .getState()
        .recordAccessScan(createQrPassPayload('VISITOR-9', 'SITE-1'));
      await renderEvacuation(false);
      await fireEvent.press(
        screen.getByRole('button', { name: 'Mark VISITOR-9 safe' }),
      );
      await pressConfirm();
      await waitFor(() => expectCounts(3, 1));

      await act(async () => {
        useAlarmStore.getState().receiveAlarm({ alarmId });
      });
      expectCounts(3, 1);
      useGateStore
        .getState()
        .recordAccessScan(createQrPassPayload('VISITOR-8', 'SITE-1'));
      await fireEvent.press(
        await screen.findByRole('button', { name: 'Mark VISITOR-8 safe' }),
      );
      await pressConfirm();
      await waitFor(() => expectCounts(3, 2));
    });

    test('opens the details of anyone on the safe list', async () => {
      await renderEvacuation();
      const { payloadJson } = await issueWorkerEvacuationQrToken({
        alarmId,
        workerId: 'W002',
      });
      await scanCode(payloadJson);
      await waitFor(() => expectCounts(2, 1));
      await act(async () => {
        useAlarmStore
          .getState()
          .receiveSafeReport({ alarmId, workerId: 'W005' });
      });
      const list = within(screen.getByTestId('marked-safe-list'));
      const sheet = () => within(screen.getByTestId('safe-worker-sheet'));
      expect(
        list.getAllByTestId('worker-avatar', { includeHiddenElements: true }),
      ).toHaveLength(2);

      await fireEvent.press(list.getByText('Maya Silva'));
      const safeAt = useAlarmStore
        .getState()
        .markedSafeWorkers.find(entry => entry.workerId === 'W002')?.time;
      for (const text of [
        'Maya Silva',
        'W002',
        'SITE-1',
        'Safety Officer · Electrical Safety',
        'QR scan by a manager',
      ]) {
        expect(sheet().getByText(text)).toBeTruthy();
      }
      expect(
        sheet().getAllByText(formatDateTime(safeAt ?? 0)).length,
      ).toBeGreaterThan(0);
      expect(sheet().queryByText('No check-in recorded today')).toBeNull();
      await fireEvent.press(sheet().getByRole('button', { name: 'Done' }));
      expect(screen.queryByTestId('safe-worker-sheet')).toBeNull();

      await fireEvent.press(list.getByText('Daniel Chen'));
      expect(sheet().getByText('Reported by the worker')).toBeTruthy();
      expect(sheet().getByText('No check-in recorded today')).toBeTruthy();
    });

    test('works without a camera', async () => {
      mockDevice = null;
      await renderEvacuation();
      expect(screen.getByText('No Back Camera Found')).toBeTruthy();
      await fireEvent.press(
        screen.getByRole('button', { name: 'Mark Alex Perera safe' }),
      );
      await pressConfirm();
      await waitFor(() => expectCounts(2, 1));
    });
  });

  test('verifies Evacuation QR scan against WatermelonDB, marks worker safe, and rejects replay', async () => {
    await resetDatabaseForTests();
    await ensureDatabaseSeeded();
    const now = 1_798_100_000_000;

    useAlarmStore
      .getState()
      .receiveAlarm(
        { alarmId: 'EVAC-UI-01', message: 'Evacuate now', issuedAt: now },
        now,
      );
    const token = await issueWorkerEvacuationQrToken({
      alarmId: 'EVAC-UI-01',
      workerId: 'W002',
      issuedAt: now,
    });

    await render(
      <GateScannerScreen
        isActiveTab
        onOpenActivityLog={jest.fn()}
        isEvacuationActive
        onEndEvacuation={jest.fn()}
      />,
    );

    // First scan succeeds -> worker marked safe & token consumed in DB.
    await scanCode(token.payloadJson);
    await waitFor(() => {
      expect(screen.getByText('MARKED SAFE')).toBeTruthy();
      expect(screen.getByText('1 safe')).toBeTruthy();
    });
    await flushAlarmDatabaseWrites();

    const dbToken = await evacuationQrTokenRepository.findByToken(token.token);
    expect(dbToken?.status).toBe('consumed');

    const dbHistory = await evacuationHistoryRepository.findByAlarmId(
      'EVAC-UI-01',
    );
    expect(dbHistory?.safeWorkers[0]).toMatchObject({
      alarmId: 'EVAC-UI-01',
      workerId: 'W002',
      workerName: 'Maya Silva',
    });

    // Scanning the same Evacuation QR again is rejected as replay.
    await fireEvent.press(
      screen.getByRole('button', { name: 'Scan next pass' }),
    );
    await scanCode(token.payloadJson);
    await waitFor(() => {
      expect(screen.getByText('DENIED')).toBeTruthy();
      expect(
        screen.getByText(
          'Evacuation QR already used. Worker is already marked safe.',
        ),
      ).toBeTruthy();
    });
  });
});

function activityCard() {
  return within(screen.getByTestId('scanner-activity-card'));
}

async function scanCode(value: string): Promise<void> {
  const callback = getScannerCallback();
  await act(async () => {
    callback([{ value }]);
  });
}

function getScannerCallback(): (codes: Array<{ value?: string }>) => void {
  if (!capturedOnCodeScanned) {
    throw new Error('The camera code scanner has not mounted.');
  }
  return capturedOnCodeScanned;
}
