import { apiClient } from '../src/api/mocks/mock-api';
import {
  issueSiteEvacuationQrTokens,
  issueWorkerEvacuationQrToken,
  lookupAndVerifyEvacuationQr,
  recordAccessQrTokenMetadata,
} from '../src/api/services/evacuation-qr-service';
import { logout, verifyOtp } from '../src/api/services/auth-service';
import {
  authenticationRepository,
  checkInOutHistoryRepository,
  clearProfileCacheForTests,
  ensureDatabaseSeeded,
  evacuationHistoryRepository,
  evacuationQrTokenRepository,
  gatepassSchema,
  profileRepository,
  resetDatabaseForTests,
  seedDatabase,
  TABLE_NAMES,
} from '../src/db';
import {
  flushAlarmDatabaseWrites,
  useAlarmStore,
} from '../src/store/use-alarm-store';
import { useAuthStore } from '../src/store/use-auth-store';
import {
  flushGateDatabaseWrites,
  useGateStore,
} from '../src/store/use-gate-store';
import { VerifyOtpResponse, WorkerResponse } from '../src/types/auth';
import { createQrPassPayload } from '../src/utils/qr-validator';

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
  },
}));

describe('WatermelonDB local database & repositories', () => {
  beforeEach(async () => {
    clearProfileCacheForTests();
    await resetDatabaseForTests();
    useAuthStore.getState().clearSession();
    useAlarmStore.getState().resetAlarms();
    useGateStore.setState({
      attendanceByWorker: {},
      activityLog: [],
      usedPasses: {},
      hasHydrated: true,
      storageError: null,
    });
  });

  test('defines all 5 required tables in the WatermelonDB schema', () => {
    expect(Object.keys(gatepassSchema.tables).sort()).toEqual(
      [
        TABLE_NAMES.authentications,
        TABLE_NAMES.checkInOutHistory,
        TABLE_NAMES.evacuationHistory,
        TABLE_NAMES.evacuationQrTokens,
        TABLE_NAMES.profiles,
      ].sort(),
    );
  });

  test('seeds 2 managers and 8 workers idempotently', async () => {
    const firstSeed = await seedDatabase();
    expect(firstSeed).toEqual({ inserted: 10, existing: 0, total: 10 });

    const secondSeed = await seedDatabase();
    expect(secondSeed).toEqual({ inserted: 0, existing: 10, total: 10 });

    const managers = await profileRepository.listByRole('manager');
    const workers = await profileRepository.listByRole('worker');
    expect(managers).toHaveLength(2);
    expect(workers).toHaveLength(8);

    const siteManager = await profileRepository.findByEmail(
      'SITE.MANAGER@EXAMPLE.COM',
    );
    expect(siteManager).toMatchObject({
      workerId: 'M001',
      email: 'site.manager@example.com',
      role: 'manager',
      siteId: 'SITE-1',
    });

    const alex = await profileRepository.findByWorkerId('W001');
    expect(alex).toMatchObject({
      email: 'alex@example.com',
      name: 'Alex Perera',
      role: 'worker',
    });
  });

  test('wires mock OTP auth, token refresh, /workers/me, and logout through local DB', async () => {
    await ensureDatabaseSeeded();

    await apiClient.post('/auth/request-otp', {
      email: 'site.manager@example.com',
    });
    const login: VerifyOtpResponse = await verifyOtp({
      email: 'site.manager@example.com',
      otp: '123456',
    });

    expect(login.user).toMatchObject({
      id: 'user-site-manager',
      email: 'site.manager@example.com',
      name: 'Nadia Fernando',
      role: 'manager',
    });

    const activeSession = await authenticationRepository.findActiveByEmail(
      'site.manager@example.com',
    );
    expect(activeSession).not.toBeNull();
    expect(activeSession?.accessToken).toBe(login.tokens.accessToken);
    expect(activeSession?.refreshToken).toBe(login.tokens.refreshToken);
    expect(activeSession?.otpRequestId).toMatch(/^otp-/u);

    // /workers/me reads the signed-in profile from local DB.
    const me = await apiClient.get<WorkerResponse>('/workers/me');
    expect(me.data).toMatchObject({
      workerId: 'M001',
      name: 'Nadia Fernando',
      siteId: 'SITE-1',
    });

    // Refresh rotates tokens in the `authentications` table.
    const refreshed = await apiClient.post('/auth/refresh', {
      refreshToken: login.tokens.refreshToken,
    });
    const updatedSession = await authenticationRepository.findActiveByEmail(
      'site.manager@example.com',
    );
    expect(updatedSession?.accessToken).toBe(refreshed.data.accessToken);

    // Logout revokes active sessions in the `authentications` table.
    await logout();
    expect(
      await authenticationRepository.findActiveByEmail(
        'site.manager@example.com',
      ),
    ).toBeNull();
  });

  test('persists check-in/out history and access QR token metadata through repositories and store', async () => {
    await ensureDatabaseSeeded();
    const seededW004Count = (
      await checkInOutHistoryRepository.listByWorker('W004')
    ).length;
    const seededTotalCount = await checkInOutHistoryRepository.count();
    expect(seededW004Count).toBeGreaterThanOrEqual(4);
    expect(seededTotalCount).toBeGreaterThan(seededW004Count);

    const now = 1_797_900_000_000;
    const pass1 = createQrPassPayload('W004', 'SITE-1', now, 30_000);
    const pass2 = createQrPassPayload('W004', 'SITE-1', now + 1_000, 30_000);

    await recordAccessQrTokenMetadata(pass1);
    const issuedAccessToken = await evacuationQrTokenRepository.findAccessToken(
      'W004',
      pass1.issuedAt,
    );
    expect(issuedAccessToken).toMatchObject({
      tokenKind: 'access',
      workerId: 'W004',
      name: 'Priya Nair',
      email: 'priya.nair@example.com',
      status: 'active',
    });

    const entry1 = useGateStore.getState().recordAccessScan(pass1, now + 500);
    const entry2 = useGateStore.getState().recordAccessScan(pass2, now + 1_500);
    await flushGateDatabaseWrites();

    expect(entry1.workerName).toBe('Priya Nair');
    expect(entry2.action).toBe('CHECK_OUT');

    const storedHistory = await checkInOutHistoryRepository.listByWorker(
      'W004',
    );
    expect(storedHistory).toHaveLength(seededW004Count + 2);
    expect(storedHistory[0]).toMatchObject({
      workerId: 'W004',
      workerName: 'Priya Nair',
      action: 'CHECK_OUT',
    });

    const consumedToken = await evacuationQrTokenRepository.findAccessToken(
      'W004',
      pass1.issuedAt,
    );
    expect(consumedToken?.status).toBe('consumed');
    expect(consumedToken?.consumedAt).toBe(now + 500);

    const attendanceMap = await checkInOutHistoryRepository.getAttendanceMap();
    expect(attendanceMap.W004).toBe('CHECKED_OUT');

    // Hydrate store back from WatermelonDB after clearing in-memory state.
    useGateStore.setState({ activityLog: [], attendanceByWorker: {} });
    await useGateStore.getState().hydrateFromDatabase('priya.nair@example.com');
    expect(useGateStore.getState().activityLog).toHaveLength(
      seededTotalCount + 2,
    );
    expect(useGateStore.getState().currentWorker.workerId).toBe('W004');
  });

  test('persists evacuation history, safe reports, and per-evacuation per-worker evacuation QR tokens', async () => {
    await ensureDatabaseSeeded();
    const issuedAt = 1_797_910_000_000;

    // Trigger/receive alarm -> written to `evacuation_history`.
    useAlarmStore.getState().receiveAlarm(
      {
        alarmId: 'EVAC-DB-001',
        message: 'Evacuate North Gate',
        sequence: 1,
        issuedAt,
        triggeredBy: 'site.manager@example.com',
      },
      issuedAt,
    );
    useAlarmStore.getState().receiveSafeReport({
      workerId: 'W002',
      time: issuedAt + 5_000,
    });
    await flushAlarmDatabaseWrites();

    const activeHistory = await evacuationHistoryRepository.findByAlarmId(
      'EVAC-DB-001',
    );
    expect(activeHistory).toMatchObject({
      alarmId: 'EVAC-DB-001',
      status: 'ACTIVE',
      triggeredBy: 'site.manager@example.com',
      safeWorkers: [
        { workerId: 'W002', workerName: 'Maya Silva', time: issuedAt + 5_000 },
      ],
    });

    // Issue site evacuation QR tokens for SITE-1 profiles (2 managers + 7 SITE-1 workers = 9).
    const siteTokens = await issueSiteEvacuationQrTokens(
      'EVAC-DB-001',
      'SITE-1',
      issuedAt,
    );
    expect(siteTokens).toHaveLength(9);

    // Calling issueWorkerEvacuationQrToken again for the same alarm+worker is idempotent.
    const alexToken = await issueWorkerEvacuationQrToken({
      alarmId: 'EVAC-DB-001',
      workerId: 'W001',
      issuedAt,
    });
    expect(alexToken).toMatchObject({
      tokenKind: 'evacuation',
      alarmId: 'EVAC-DB-001',
      workerId: 'W001',
      name: 'Alex Perera',
      email: 'alex@example.com',
      issuedAt,
      status: 'active',
    });

    // Lookup and verify evacuation QR succeeds once, then rejects replay.
    const firstCheck = await lookupAndVerifyEvacuationQr(
      alexToken.payloadJson,
      'EVAC-DB-001',
      issuedAt + 10_000,
    );
    expect(firstCheck.valid).toBe(true);
    if (firstCheck.valid) {
      expect(firstCheck.token.status).toBe('consumed');
      expect(firstCheck.payload).toMatchObject({
        alarmId: 'EVAC-DB-001',
        workerId: 'W001',
        name: 'Alex Perera',
        email: 'alex@example.com',
        issuedAt,
      });
    }

    const replayCheck = await lookupAndVerifyEvacuationQr(
      alexToken.payloadJson,
      'EVAC-DB-001',
      issuedAt + 11_000,
    );
    expect(replayCheck).toMatchObject({
      valid: false,
      reason: 'ALREADY_CONSUMED',
    });

    const wrongAlarmCheck = await lookupAndVerifyEvacuationQr(
      alexToken.payloadJson,
      'EVAC-OTHER',
    );
    expect(wrongAlarmCheck).toMatchObject({
      valid: false,
      reason: 'WRONG_ALARM',
    });

    // Clearing evacuation marks history CLEARED and revokes remaining active evacuation tokens.
    useAlarmStore.getState().clearEvacuation(issuedAt + 20_000);
    await flushAlarmDatabaseWrites();

    const clearedHistory = await evacuationHistoryRepository.findByAlarmId(
      'EVAC-DB-001',
    );
    expect(clearedHistory?.status).toBe('CLEARED');
    expect(clearedHistory?.clearedAt).toBe(issuedAt + 20_000);

    const mayaToken = await evacuationQrTokenRepository.findEvacuationToken(
      'EVAC-DB-001',
      'W002',
    );
    expect(mayaToken?.status).toBe('revoked');

    const revokedCheck = await lookupAndVerifyEvacuationQr(
      mayaToken?.payloadJson ?? '',
      'EVAC-DB-001',
    );
    expect(revokedCheck).toMatchObject({
      valid: false,
      reason: 'REVOKED',
    });
  });
});
