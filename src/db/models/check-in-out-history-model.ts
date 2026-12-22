import { Model } from '@nozbe/watermelondb';
import { AttendanceAction } from '../../types/gatepass';
import { TABLE_NAMES } from '../schema';
import {
  readRawNumber,
  readRawOptionalString,
  readRawString,
} from './raw-field-helpers';

export class CheckInOutHistoryModel extends Model {
  static table = TABLE_NAMES.checkInOutHistory;

  get entryId(): string {
    return readRawString(this, 'entry_id');
  }

  set entryId(value: string) {
    this._setRaw('entry_id', value);
  }

  get workerId(): string {
    return readRawString(this, 'worker_id');
  }

  set workerId(value: string) {
    this._setRaw('worker_id', value);
  }

  get workerName(): string | null {
    return readRawOptionalString(this, 'worker_name');
  }

  set workerName(value: string | null) {
    this._setRaw('worker_name', value);
  }

  get siteId(): string {
    return readRawString(this, 'site_id');
  }

  set siteId(value: string) {
    this._setRaw('site_id', value);
  }

  get action(): AttendanceAction {
    const raw = readRawString(this, 'action');
    return raw === 'CHECK_OUT' ? 'CHECK_OUT' : 'CHECK_IN';
  }

  set action(value: AttendanceAction) {
    this._setRaw('action', value);
  }

  get result(): 'ALLOWED' {
    return 'ALLOWED';
  }

  set result(value: 'ALLOWED') {
    this._setRaw('result', value);
  }

  get scannedAt(): number {
    return readRawNumber(this, 'scanned_at');
  }

  set scannedAt(value: number) {
    this._setRaw('scanned_at', value);
  }
}
