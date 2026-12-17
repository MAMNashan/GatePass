import { APP_CONFIG } from '../src/constants/config';
import { createQrPassPayload, validateQrCode } from '../src/utils/qr-validator';
import { QrPassPayload } from '../src/types/gatepass';

describe('QR pass validation', () => {
  const now = 1_700_000_000_000;
  const siteId = 'SITE-1';

  const payload = createQrPassPayload('W001', siteId, now, 30_000);

  test('creates the configured validity window and accepts the matching pass', () => {
    const defaultPayload = createQrPassPayload('W001', siteId, now);

    expect(defaultPayload).toEqual({
      workerId: 'W001',
      siteId,
      issuedAt: now,
      expiresAt: now + APP_CONFIG.QR_VALIDITY_MS,
    });
    expect(
      validateQrCode(JSON.stringify(payload), siteId, now + 10_000),
    ).toStrictEqual({ valid: true, payload });
  });

  test('accepts JSON whitespace and trims worker and site identifiers', () => {
    const raw = ` \n${JSON.stringify({
      ...payload,
      workerId: '  W001 ',
      siteId: ' SITE-1  ',
    })}\t `;

    expect(validateQrCode(raw, siteId, now)).toStrictEqual({
      valid: true,
      payload,
    });
  });

  test('accepts a pass exactly at its expiry boundary and expires it one millisecond later', () => {
    const raw = JSON.stringify(payload);

    expect(validateQrCode(raw, siteId, payload.expiresAt)).toStrictEqual({
      valid: true,
      payload,
    });
    expect(validateQrCode(raw, siteId, payload.expiresAt + 1)).toStrictEqual({
      valid: false,
      reason: 'EXPIRED',
      message: 'QR code expired.',
      payload,
    });
  });

  test('accepts the maximum clock-skew tolerance but rejects a later issue time', () => {
    const withinTolerance: QrPassPayload = {
      ...payload,
      issuedAt: now + 5_000,
      expiresAt: now + 35_000,
    };
    const beyondTolerance: QrPassPayload = {
      ...withinTolerance,
      issuedAt: now + 5_001,
    };

    expect(
      validateQrCode(JSON.stringify(withinTolerance), siteId, now),
    ).toStrictEqual({ valid: true, payload: withinTolerance });
    expect(
      validateQrCode(JSON.stringify(beyondTolerance), siteId, now),
    ).toStrictEqual({
      valid: false,
      reason: 'INVALID_TIMESTAMP',
      message: 'Invalid QR timestamp.',
      payload: {
        workerId: 'W001',
        siteId,
      },
    });
  });

  test.each([
    ['empty input', ''],
    ['whitespace-only input', ' \n\t '],
    ['malformed JSON', '{"workerId":'],
    ['a wrong QR prefix', 'GATEPASS:{"workerId":"W001"}'],
    ['a JSON string', '"W001"'],
    ['JSON null', 'null'],
    ['a JSON array', '["W001","SITE-1"]'],
  ])('returns the exact invalid-format result for %s', (_case, raw) => {
    expect(validateQrCode(raw, siteId, now)).toStrictEqual({
      valid: false,
      reason: 'INVALID_FORMAT',
      message: 'Invalid QR format.',
    });
  });

  test.each([
    [
      'missing worker id',
      {
        siteId,
        issuedAt: now,
        expiresAt: now + 30_000,
      },
      { workerId: undefined, siteId },
    ],
    [
      'blank worker id',
      {
        workerId: '  ',
        siteId,
        issuedAt: now,
        expiresAt: now + 30_000,
      },
      { workerId: '  ', siteId },
    ],
    [
      'missing site id',
      {
        workerId: 'W001',
        issuedAt: now,
        expiresAt: now + 30_000,
      },
      { workerId: 'W001', siteId: undefined },
    ],
    [
      'null issue time',
      {
        workerId: 'W001',
        siteId,
        issuedAt: null,
        expiresAt: now + 30_000,
      },
      { workerId: 'W001', siteId },
    ],
    [
      'missing expiry time',
      {
        workerId: 'W001',
        siteId,
        issuedAt: now,
      },
      { workerId: 'W001', siteId },
    ],
  ])('returns exact missing-info details for %s', (_case, value, info) => {
    expect(validateQrCode(JSON.stringify(value), siteId, now)).toStrictEqual({
      valid: false,
      reason: 'MISSING_INFO',
      message: 'Required information missing.',
      payload: info,
    });
  });

  test.each([
    [
      'non-numeric issue time',
      {
        workerId: 'W001',
        siteId,
        issuedAt: 'now',
        expiresAt: now + 30_000,
      },
    ],
    [
      'expiry equal to issue time',
      {
        workerId: 'W001',
        siteId,
        issuedAt: now,
        expiresAt: now,
      },
    ],
    [
      'non-positive issue time',
      {
        workerId: 'W001',
        siteId,
        issuedAt: 0,
        expiresAt: now + 30_000,
      },
    ],
  ])('rejects %s with the exact invalid-timestamp result', (_case, value) => {
    expect(validateQrCode(JSON.stringify(value), siteId, now)).toStrictEqual({
      valid: false,
      reason: 'INVALID_TIMESTAMP',
      message: 'Invalid QR timestamp.',
      payload: {
        workerId: 'W001',
        siteId,
      },
    });
  });

  test.each([
    [
      'issue time',
      `{"workerId":"W001","siteId":"SITE-1","issuedAt":1e309,"expiresAt":${
        now + 30_000
      }}`,
    ],
    [
      'expiry time',
      `{"workerId":"W001","siteId":"SITE-1","issuedAt":${now},"expiresAt":1e309}`,
    ],
  ])('rejects a non-finite %s parsed from JSON', (_case, raw) => {
    expect(validateQrCode(raw, siteId, now)).toStrictEqual({
      valid: false,
      reason: 'INVALID_TIMESTAMP',
      message: 'Invalid QR timestamp.',
      payload: {
        workerId: 'W001',
        siteId,
      },
    });
  });

  test('rejects another site with the exact unauthorized result', () => {
    const otherSitePayload = { ...payload, siteId: 'SITE-2' };

    expect(
      validateQrCode(JSON.stringify(otherSitePayload), siteId, now),
    ).toStrictEqual({
      valid: false,
      reason: 'WRONG_SITE',
      message: 'Wrong site. Expected SITE-1, got SITE-2.',
      payload: otherSitePayload,
    });
  });
});
