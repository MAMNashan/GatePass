import {
  sanitizePasscodeInput,
  validateEvacuationPasscode,
} from '../src/hooks/use-evacuation-confirm';

describe('use-evacuation-confirm helpers', () => {
  test('sanitizes input to at most 4 numeric digits', () => {
    expect(sanitizePasscodeInput('12ab3456')).toBe('1234');
    expect(sanitizePasscodeInput('!@#9')).toBe('9');
    expect(sanitizePasscodeInput('')).toBe('');
  });

  test('rejects incomplete passcodes', () => {
    expect(validateEvacuationPasscode('', '1234')).toEqual({
      valid: false,
      message: 'Enter all 4 digits to confirm evacuation.',
    });
    expect(validateEvacuationPasscode('123', '1234')).toEqual({
      valid: false,
      message: 'Enter all 4 digits to confirm evacuation.',
    });
  });

  test('rejects mismatched passcodes and accepts the expected 4-digit passcode', () => {
    expect(validateEvacuationPasscode('0000', '1234')).toEqual({
      valid: false,
      message: 'Incorrect passcode. Please try again.',
    });
    expect(validateEvacuationPasscode('1234', '1234')).toEqual({
      valid: true,
    });
  });
});
