import {
  getEvacuationAuditSummary,
  getWorkerEvacuationTokenAudit,
  issueSiteEvacuationQrTokens,
  issueWorkerEvacuationQrToken,
  listEvacuationAuditSummaries,
  recordAccessQrTokenMetadata,
  verifyEvacuationQrForManagerScan,
} from '../src/api/services/evacuation-qr-service';
import {
  createEvacuationQrPayload,
  ensureDatabaseSeeded,
  evacuationHistoryRepository,
  evacuationQrTokenRepository,
  resetDatabaseForTests,
} from '../src/db';
import {
  flushAlarmDatabaseWrites,
  useAlarmStore,
} from '../src/store/use-alarm-store';
import { getDevEvacuationTokenAudit } from '../src/utils/evacuation-dev-tools';
import { createQrPassPayload } from '../src/utils/qr-validator';

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
  },
}));

jest.mock('mqtt', () => ({
  __esModule: true,
  default: {
    connect: jest.fn(),
  },
}));

describe('Step 4: Separate Evacuation QR Token logic', () => {
  beforeEach(async () => {
    await resetDatabaseForTests();
    await ensureDatabaseSeeded();
    useAlarmStore.getState().resetAlarms();
  });

  afterEach(async () => {
    await flushAlarmDatabaseWrites();
    useAlarmStore.getState().resetAlarms();
  });

  test('issues distinct tokens across multiple workers and across morning vs evening evacuations', async () => {
    const morningTime = 1_798_000_000_000;
    const eveningTime = 1_798_030_000_000;

    const morningTokens = await issueSiteEvacuationQrTokens(
      'EVAC-MORNING-01',
      'SITE-1',
      morningTime,
    );
    const eveningTokens = await issueSiteEvacuationQrTokens(
      'EVAC-EVENING-02',
      'SITE-1',
      eveningTime,
    );

    // Distinct tokens for every worker in the same evacuation.
    const morningTokenValues = new Set(morningTokens.map(item => item.token));
    expect(morningTokenValues.size).toBe(morningTokens.length);
    expect(morningTokens.length).toBeGreaterThanOrEqual(8);

    // Same worker (W001) gets a different token in morning vs evening evacuations.
    const alexMorning = await evacuationQrTokenRepository.findEvacuationToken(
      'EVAC-MORNING-01',
      'W001',
    );
    const alexEvening = await evacuationQrTokenRepository.findEvacuationToken(
      'EVAC-EVENING-02',
      'W001',
    );
    const mayaMorning = await evacuationQrTokenRepository.findEvacuationToken(
      'EVAC-MORNING-01',
      'W002',
    );

    expect(alexMorning).not.toBeNull();
    expect(alexEvening).not.toBeNull();
    expect(mayaMorning).not.toBeNull();

    expect(alexMorning?.token).toMatch(/^EVACQR-[A-F0-9]{12}-W001$/u);
    expect(alexEvening?.token).toMatch(/^EVACQR-[A-F0-9]{12}-W001$/u);
    expect(alexMorning?.token).not.toBe(alexEvening?.token);
    expect(alexMorning?.token).not.toBe(mayaMorning?.token);

    // Verify all required metadata is persisted in evacuation_qr_tokens.
    expect(alexMorning).toMatchObject({
      tokenKind: 'evacuation',
      evacuationId: 'EVAC-MORNING-01',
      alarmId: 'EVAC-MORNING-01',
      workerId: 'W001',
      name: 'Alex Perera',
      email: 'alex@example.com',
      siteId: 'SITE-1',
      issuedAt: morningTime,
      status: 'active',
      statusCode: 'ACTIVE',
    });
    expect(eveningTokens.find(item => item.workerId === 'W001')?.token).toBe(
      alexEvening?.token,
    );
  });

  test('rejects cross-event tokens, forged/unknown tokens, replayed tokens, and revoked tokens', async () => {
    const morningTime = 1_798_000_000_000;
    const eveningTime = 1_798_030_000_000;

    const alexMorning = await issueWorkerEvacuationQrToken({
      alarmId: 'EVAC-MORNING-01',
      workerId: 'W001',
      issuedAt: morningTime,
    });
    const alexEvening = await issueWorkerEvacuationQrToken({
      alarmId: 'EVAC-EVENING-02',
      workerId: 'W001',
      issuedAt: eveningTime,
    });
    const mayaEvening = await issueWorkerEvacuationQrToken({
      alarmId: 'EVAC-EVENING-02',
      workerId: 'W002',
      issuedAt: eveningTime,
    });

    // 1. Cross-event rejection: morning QR scanned during evening evacuation.
    const crossEvent = await verifyEvacuationQrForManagerScan(
      alexMorning.payloadJson,
      'EVAC-EVENING-02',
      eveningTime + 1_000,
    );
    expect(crossEvent).toMatchObject({
      valid: false,
      reason: 'WRONG_ALARM',
    });

    // 2. Unknown / forged token rejection even with valid alarmId and workerId.
    const forgedPayload = JSON.stringify(
      createEvacuationQrPayload({
        alarmId: 'EVAC-EVENING-02',
        workerId: 'W001',
        name: 'Alex Perera',
        email: 'alex@example.com',
        siteId: 'SITE-1',
        issuedAt: eveningTime,
        token: 'EVACQR-FORGED000000-W001',
      }),
    );
    const forgedResult = await verifyEvacuationQrForManagerScan(
      forgedPayload,
      'EVAC-EVENING-02',
      eveningTime + 2_000,
    );
    expect(forgedResult).toMatchObject({
      valid: false,
      reason: 'UNKNOWN_TOKEN',
    });

    // 3. Valid scan marks token CONSUMED in WatermelonDB.
    const validResult = await verifyEvacuationQrForManagerScan(
      alexEvening.payloadJson,
      'EVAC-EVENING-02',
      eveningTime + 3_000,
    );
    expect(validResult).toMatchObject({
      valid: true,
      token: alexEvening.token,
      evacuationId: 'EVAC-EVENING-02',
      alarmId: 'EVAC-EVENING-02',
      workerId: 'W001',
      workerName: 'Alex Perera',
      email: 'alex@example.com',
    });

    const consumedInDb = await evacuationQrTokenRepository.findByToken(
      alexEvening.token,
    );
    expect(consumedInDb?.status).toBe('consumed');
    expect(consumedInDb?.statusCode).toBe('CONSUMED');
    expect(consumedInDb?.consumedAt).toBe(eveningTime + 3_000);

    // 4. Replay rejection on second scan of the same token.
    const replayResult = await verifyEvacuationQrForManagerScan(
      alexEvening.payloadJson,
      'EVAC-EVENING-02',
      eveningTime + 4_000,
    );
    expect(replayResult).toMatchObject({
      valid: false,
      reason: 'ALREADY_CONSUMED',
    });

    // 5. Revocation on ending evacuation blocks unconsumed tokens.
    await evacuationQrTokenRepository.revokeEvacuationTokensForAlarm(
      'EVAC-EVENING-02',
    );
    const revokedInDb = await evacuationQrTokenRepository.findByToken(
      mayaEvening.token,
    );
    expect(revokedInDb?.status).toBe('revoked');
    expect(revokedInDb?.statusCode).toBe('REVOKED');

    const revokedResult = await verifyEvacuationQrForManagerScan(
      mayaEvening.payloadJson,
      'EVAC-EVENING-02',
      eveningTime + 5_000,
    );
    expect(revokedResult).toMatchObject({
      valid: false,
      reason: 'REVOKED',
    });
  });

  test('persists safe check-in in evacuation_history after valid Evacuation QR verification', async () => {
    const now = 1_798_050_000_000;
    useAlarmStore.getState().receiveAlarm(
      {
        alarmId: 'EVAC-SCAN-01',
        message: 'Proceed to Assembly Point A',
        issuedAt: now,
      },
      now,
    );
    const token = await issueWorkerEvacuationQrToken({
      alarmId: 'EVAC-SCAN-01',
      workerId: 'W004',
      issuedAt: now,
    });

    const scanResult = await verifyEvacuationQrForManagerScan(
      token.payloadJson,
      'EVAC-SCAN-01',
      now + 2_000,
    );
    expect(scanResult.valid).toBe(true);
    if (scanResult.valid) {
      useAlarmStore.getState().receiveSafeReport({
        alarmId: scanResult.alarmId,
        workerId: scanResult.workerId,
        name: scanResult.workerName,
        timestamp: scanResult.scannedAt,
      });
    }
    await flushAlarmDatabaseWrites();

    const history = await evacuationHistoryRepository.findByAlarmId(
      'EVAC-SCAN-01',
    );
    expect(history?.safeWorkers).toEqual([
      {
        alarmId: 'EVAC-SCAN-01',
        workerId: 'W004',
        workerName: 'Priya Nair',
        time: now + 2_000,
      },
    ]);
  });

  test('preserves multi-evacuation history, isolates Access QR tokens, and revokes only ACTIVE tokens on End Evacuation', async () => {
    const morningTime = 1_798_200_000_000;
    const afternoonAccessTime = 1_798_210_000_000;
    const eveningTime = 1_798_230_000_000;

    // 1. Morning evacuation: start, issue site tokens, consume W001, then End Evacuation.
    useAlarmStore.getState().receiveAlarm(
      {
        alarmId: 'EVAC-MORNING-AUDIT',
        message: 'Morning drill evacuation',
        sequence: 1,
        issuedAt: morningTime,
      },
      morningTime,
    );
    const morningTokens = await issueSiteEvacuationQrTokens(
      'EVAC-MORNING-AUDIT',
      'SITE-1',
      morningTime,
    );
    const w001Morning = morningTokens.find(t => t.workerId === 'W001');
    expect(w001Morning).toBeDefined();

    const morningScan = await verifyEvacuationQrForManagerScan(
      w001Morning?.payloadJson ?? '',
      'EVAC-MORNING-AUDIT',
      morningTime + 1_500,
    );
    expect(morningScan.valid).toBe(true);
    useAlarmStore.getState().receiveSafeReport({
      alarmId: 'EVAC-MORNING-AUDIT',
      workerId: 'W001',
      name: 'Alex Perera',
      timestamp: morningTime + 1_500,
    });
    await flushAlarmDatabaseWrites();

    // End morning evacuation -> revokes remaining ACTIVE tokens while preserving W001 CONSUMED.
    useAlarmStore.getState().clearEvacuation(morningTime + 10_000);
    await flushAlarmDatabaseWrites();

    // 2. Afternoon normal gate activity: generate Access QR tokens for W001 (isolated).
    const accessPass1 = createQrPassPayload(
      'W001',
      'SITE-1',
      afternoonAccessTime,
      30_000,
    );
    const accessPass2 = createQrPassPayload(
      'W001',
      'SITE-1',
      afternoonAccessTime + 30_000,
      30_000,
    );
    const storedAccess1 = await recordAccessQrTokenMetadata(accessPass1);
    await recordAccessQrTokenMetadata(accessPass2);
    await evacuationQrTokenRepository.markTokenExpired(storedAccess1.tokenId);

    // 3. Evening evacuation: start, issue site tokens, consume W001 & W002, then End Evacuation.
    useAlarmStore.getState().receiveAlarm(
      {
        alarmId: 'EVAC-EVENING-AUDIT',
        message: 'Evening real evacuation',
        sequence: 2,
        issuedAt: eveningTime,
      },
      eveningTime,
    );
    const eveningTokens = await issueSiteEvacuationQrTokens(
      'EVAC-EVENING-AUDIT',
      'SITE-1',
      eveningTime,
    );
    const w001Evening = eveningTokens.find(t => t.workerId === 'W001');
    const w002Evening = eveningTokens.find(t => t.workerId === 'W002');
    expect(w001Evening).toBeDefined();
    expect(w002Evening).toBeDefined();

    await verifyEvacuationQrForManagerScan(
      w001Evening?.payloadJson ?? '',
      'EVAC-EVENING-AUDIT',
      eveningTime + 2_000,
    );
    await verifyEvacuationQrForManagerScan(
      w002Evening?.payloadJson ?? '',
      'EVAC-EVENING-AUDIT',
      eveningTime + 3_000,
    );
    useAlarmStore.getState().receiveSafeReport({
      alarmId: 'EVAC-EVENING-AUDIT',
      workerId: 'W001',
      name: 'Alex Perera',
      timestamp: eveningTime + 2_000,
    });
    useAlarmStore.getState().receiveSafeReport({
      alarmId: 'EVAC-EVENING-AUDIT',
      workerId: 'W002',
      name: 'Maya Silva',
      timestamp: eveningTime + 3_000,
    });
    await flushAlarmDatabaseWrites();

    useAlarmStore.getState().clearEvacuation(eveningTime + 10_000);
    await flushAlarmDatabaseWrites();

    // Verify morning tokens were NOT overwritten and retained CONSUMED vs REVOKED statuses.
    const morningByAlarm =
      await evacuationQrTokenRepository.listEvacuationTokensByAlarm(
        'EVAC-MORNING-AUDIT',
      );
    expect(morningByAlarm).toHaveLength(morningTokens.length);
    const morningW001Record = morningByAlarm.find(t => t.workerId === 'W001');
    const morningW002Record = morningByAlarm.find(t => t.workerId === 'W002');
    expect(morningW001Record).toMatchObject({
      status: 'consumed',
      statusCode: 'CONSUMED',
      consumedAt: morningTime + 1_500,
    });
    expect(morningW002Record).toMatchObject({
      status: 'revoked',
      statusCode: 'REVOKED',
      consumedAt: null,
    });

    // Verify per-worker evacuation history returns BOTH morning & evening tokens (newest first)
    // and excludes Access QR tokens.
    const workerAudit = await getWorkerEvacuationTokenAudit('W001');
    expect(workerAudit.evacuationTokens).toHaveLength(2);
    expect(workerAudit.evacuationTokens.map(t => t.alarmId)).toEqual([
      'EVAC-EVENING-AUDIT',
      'EVAC-MORNING-AUDIT',
    ]);
    expect(workerAudit.evacuationTokens[0].token).not.toBe(
      workerAudit.evacuationTokens[1].token,
    );
    expect(workerAudit.accessTokenCount).toBe(2);

    // Verify Access QR tokens remain isolated and untouched by evacuation revocation.
    const accessHistory =
      await evacuationQrTokenRepository.listAccessTokensByWorker('W001');
    expect(accessHistory).toHaveLength(2);
    expect(accessHistory.every(t => t.tokenKind === 'access')).toBe(true);
    expect(accessHistory.map(t => t.statusCode).sort()).toEqual([
      'ACTIVE',
      'EXPIRED',
    ]);

    // Verify read-only audit summaries (service + dev audit helper).
    const morningSummary = await getEvacuationAuditSummary(
      'EVAC-MORNING-AUDIT',
    );
    expect(morningSummary).toMatchObject({
      alarmId: 'EVAC-MORNING-AUDIT',
      status: 'CLEARED',
      safeWorkerCount: 1,
      tokenCounts: {
        total: morningTokens.length,
        active: 0,
        consumed: 1,
        revoked: morningTokens.length - 1,
        expired: 0,
      },
    });

    const summaries = await listEvacuationAuditSummaries(5);
    expect(summaries.map(s => s.alarmId)).toEqual([
      'EVAC-EVENING-AUDIT',
      'EVAC-MORNING-AUDIT',
    ]);
    expect(summaries[0].tokenCounts).toEqual({
      total: eveningTokens.length,
      active: 0,
      consumed: 2,
      revoked: eveningTokens.length - 2,
      expired: 0,
    });

    const devAudit = await getDevEvacuationTokenAudit(5);
    expect(devAudit).toHaveLength(2);
    expect(devAudit[0].alarmId).toBe('EVAC-EVENING-AUDIT');
  });
});
