import { Model } from '@nozbe/watermelondb';
import { TABLE_NAMES } from '../schema';
import {
  readRawNumber,
  readRawOptionalNumber,
  readRawOptionalString,
  readRawString,
} from './raw-field-helpers';

export type QrTokenKind = 'access' | 'evacuation';
export type QrTokenStatus = 'active' | 'consumed' | 'expired' | 'revoked';

export class EvacuationQrTokenModel extends Model {
  static table = TABLE_NAMES.evacuationQrTokens;

  get tokenId(): string {
    return readRawString(this, 'token_id');
  }

  set tokenId(value: string) {
    this._setRaw('token_id', value);
  }

  get tokenKind(): QrTokenKind {
    const raw = readRawString(this, 'token_kind');
    return raw === 'evacuation' ? 'evacuation' : 'access';
  }

  set tokenKind(value: QrTokenKind) {
    this._setRaw('token_kind', value);
  }

  get alarmId(): string | null {
    return readRawOptionalString(this, 'alarm_id');
  }

  set alarmId(value: string | null) {
    this._setRaw('alarm_id', value);
  }

  get workerId(): string {
    return readRawString(this, 'worker_id');
  }

  set workerId(value: string) {
    this._setRaw('worker_id', value);
  }

  get name(): string {
    return readRawString(this, 'name');
  }

  set name(value: string) {
    this._setRaw('name', value);
  }

  get email(): string {
    return readRawString(this, 'email');
  }

  set email(value: string) {
    this._setRaw('email', value);
  }

  get siteId(): string {
    return readRawString(this, 'site_id');
  }

  set siteId(value: string) {
    this._setRaw('site_id', value);
  }

  get payloadJson(): string {
    return readRawString(this, 'payload_json');
  }

  set payloadJson(value: string) {
    this._setRaw('payload_json', value);
  }

  get issuedAt(): number {
    return readRawNumber(this, 'issued_at');
  }

  set issuedAt(value: number) {
    this._setRaw('issued_at', value);
  }

  get expiresAt(): number | null {
    return readRawOptionalNumber(this, 'expires_at');
  }

  set expiresAt(value: number | null) {
    this._setRaw('expires_at', value);
  }

  get consumedAt(): number | null {
    return readRawOptionalNumber(this, 'consumed_at');
  }

  set consumedAt(value: number | null) {
    this._setRaw('consumed_at', value);
  }

  get status(): QrTokenStatus {
    const raw = readRawString(this, 'status').toLowerCase();
    if (raw === 'consumed' || raw === 'expired' || raw === 'revoked') {
      return raw;
    }
    return 'active';
  }

  set status(value: QrTokenStatus) {
    this._setRaw('status', value);
  }
}
