import { MarkSafeMethod } from '../types/evacuation';

const METHOD_LABELS: Record<MarkSafeMethod, string> = {
  qr_scan: 'QR scan by a manager',
  manual_confirmed: 'Confirmed manually by a manager',
};

export function parseMarkSafeMethod(
  value: unknown,
): MarkSafeMethod | undefined {
  return value === 'qr_scan' || value === 'manual_confirmed'
    ? value
    : undefined;
}

export function getMarkSafeMethodLabel(method?: MarkSafeMethod): string {
  return method ? METHOD_LABELS[method] : 'Reported by the worker';
}
