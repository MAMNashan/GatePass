import { Model } from '@nozbe/watermelondb';

export function readRawString(model: Model, column: string): string {
  const value = model._getRaw(column);
  return typeof value === 'string' ? value : '';
}

export function readRawOptionalString(
  model: Model,
  column: string,
): string | null {
  const value = model._getRaw(column);
  return typeof value === 'string' ? value : null;
}

export function readRawNumber(model: Model, column: string): number {
  const value = model._getRaw(column);
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

export function readRawOptionalNumber(
  model: Model,
  column: string,
): number | null {
  const value = model._getRaw(column);
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function readRawBoolean(model: Model, column: string): boolean {
  const value = model._getRaw(column);
  return value === true || value === 1;
}
