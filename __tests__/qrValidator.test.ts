import { createQrPassPayload, validateQrCode } from '../src/utils/qr-validator';

describe('qrValidator', () => {
  const now = 1_700_000_000_000;
  const siteId = 'SITE-1';

  test('accepts a valid QR payload within the 30-second window', () => {
    const payload = createQrPassPayload('W001', siteId, now, 30_000);
    const result = validateQrCode(
      JSON.stringify(payload),
      siteId,
      now + 10_000,
    );

    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.payload).toEqual(payload);
    }
  });

  test('denies an expired QR code', () => {
    const payload = createQrPassPayload('W001', siteId, now, 30_000);
    const result = validateQrCode(
      JSON.stringify(payload),
      siteId,
      now + 30_001,
    );

    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.reason).toBe('EXPIRED');
      expect(result.message).toBe('QR code expired.');
    }
  });

  test('denies a QR code for the wrong site', () => {
    const payload = createQrPassPayload('W001', 'SITE-2', now, 30_000);
    const result = validateQrCode(JSON.stringify(payload), siteId, now + 1_000);

    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.reason).toBe('WRONG_SITE');
      expect(result.message).toContain('Wrong site');
    }
  });

  test('denies invalid JSON format', () => {
    const result = validateQrCode('not-json-qr', siteId, now);

    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.reason).toBe('INVALID_FORMAT');
    }
  });

  test('denies non-object JSON such as an array', () => {
    const result = validateQrCode('["W001","SITE-1"]', siteId, now);

    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.reason).toBe('INVALID_FORMAT');
    }
  });

  test('denies missing workerId', () => {
    const raw = JSON.stringify({
      workerId: '',
      siteId,
      issuedAt: now,
      expiresAt: now + 30_000,
    });
    const result = validateQrCode(raw, siteId, now);

    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.reason).toBe('MISSING_INFO');
    }
  });

  test('denies missing siteId', () => {
    const raw = JSON.stringify({
      workerId: 'W001',
      issuedAt: now,
      expiresAt: now + 30_000,
    });
    const result = validateQrCode(raw, siteId, now);

    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.reason).toBe('MISSING_INFO');
    }
  });

  test('denies invalid timestamps (expiresAt <= issuedAt or non-numeric)', () => {
    const badRange = JSON.stringify({
      workerId: 'W001',
      siteId,
      issuedAt: now,
      expiresAt: now,
    });
    const nonNumeric = JSON.stringify({
      workerId: 'W001',
      siteId,
      issuedAt: 'now',
      expiresAt: now + 30_000,
    });

    const r1 = validateQrCode(badRange, siteId, now);
    const r2 = validateQrCode(nonNumeric, siteId, now);

    expect(r1.valid).toBe(false);
    expect(r2.valid).toBe(false);
    if (!r1.valid) {
      expect(r1.reason).toBe('INVALID_TIMESTAMP');
    }
    if (!r2.valid) {
      expect(r2.reason).toBe('INVALID_TIMESTAMP');
    }
  });
});
