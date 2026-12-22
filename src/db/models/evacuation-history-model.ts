import { Model } from '@nozbe/watermelondb';
import { EvacuationEventStatus } from '../../types/gatepass';
import { TABLE_NAMES } from '../schema';
import {
  readRawNumber,
  readRawOptionalNumber,
  readRawOptionalString,
  readRawString,
} from './raw-field-helpers';

export class EvacuationHistoryModel extends Model {
  static table = TABLE_NAMES.evacuationHistory;

  get alarmId(): string {
    return readRawString(this, 'alarm_id');
  }

  set alarmId(value: string) {
    this._setRaw('alarm_id', value);
  }

  get siteId(): string {
    return readRawString(this, 'site_id');
  }

  set siteId(value: string) {
    this._setRaw('site_id', value);
  }

  get message(): string {
    return readRawString(this, 'message');
  }

  set message(value: string) {
    this._setRaw('message', value);
  }

  get status(): EvacuationEventStatus {
    const raw = readRawString(this, 'status');
    return raw === 'CLEARED' ? 'CLEARED' : 'ACTIVE';
  }

  set status(value: EvacuationEventStatus) {
    this._setRaw('status', value);
  }

  get sequence(): number | null {
    return readRawOptionalNumber(this, 'sequence');
  }

  set sequence(value: number | null) {
    this._setRaw('sequence', value);
  }

  get triggeredBy(): string | null {
    return readRawOptionalString(this, 'triggered_by');
  }

  set triggeredBy(value: string | null) {
    this._setRaw('triggered_by', value);
  }

  get issuedAt(): number | null {
    return readRawOptionalNumber(this, 'issued_at');
  }

  set issuedAt(value: number | null) {
    this._setRaw('issued_at', value);
  }

  get receivedAt(): number {
    return readRawNumber(this, 'received_at');
  }

  set receivedAt(value: number) {
    this._setRaw('received_at', value);
  }

  get clearedAt(): number | null {
    return readRawOptionalNumber(this, 'cleared_at');
  }

  set clearedAt(value: number | null) {
    this._setRaw('cleared_at', value);
  }

  get safeWorkersJson(): string | null {
    return readRawOptionalString(this, 'safe_workers_json');
  }

  set safeWorkersJson(value: string | null) {
    this._setRaw('safe_workers_json', value);
  }
}
