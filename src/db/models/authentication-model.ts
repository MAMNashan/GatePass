import { Model } from '@nozbe/watermelondb';
import { UserRole } from '../../types/auth';
import { TABLE_NAMES } from '../schema';
import {
  readRawNumber,
  readRawOptionalString,
  readRawString,
} from './raw-field-helpers';

export type AuthRecordStatus = 'active' | 'revoked' | 'expired';

export class AuthenticationModel extends Model {
  static table = TABLE_NAMES.authentications;

  get profileId(): string {
    return readRawString(this, 'profile_id');
  }

  set profileId(value: string) {
    this._setRaw('profile_id', value);
  }

  get email(): string {
    return readRawString(this, 'email');
  }

  set email(value: string) {
    this._setRaw('email', value);
  }

  get role(): UserRole {
    const raw = readRawString(this, 'role');
    return raw === 'manager' ? 'manager' : 'worker';
  }

  set role(value: UserRole) {
    this._setRaw('role', value);
  }

  get accessToken(): string {
    return readRawString(this, 'access_token');
  }

  set accessToken(value: string) {
    this._setRaw('access_token', value);
  }

  get refreshToken(): string {
    return readRawString(this, 'refresh_token');
  }

  set refreshToken(value: string) {
    this._setRaw('refresh_token', value);
  }

  get tokenType(): 'Bearer' {
    return 'Bearer';
  }

  set tokenType(value: 'Bearer') {
    this._setRaw('token_type', value);
  }

  get expiresIn(): number {
    return readRawNumber(this, 'expires_in');
  }

  set expiresIn(value: number) {
    this._setRaw('expires_in', value);
  }

  get otpRequestId(): string | null {
    return readRawOptionalString(this, 'otp_request_id');
  }

  set otpRequestId(value: string | null) {
    this._setRaw('otp_request_id', value);
  }

  get status(): AuthRecordStatus {
    const raw = readRawString(this, 'status');
    if (raw === 'revoked' || raw === 'expired') {
      return raw;
    }
    return 'active';
  }

  set status(value: AuthRecordStatus) {
    this._setRaw('status', value);
  }

  get authenticatedAt(): number {
    return readRawNumber(this, 'authenticated_at');
  }

  set authenticatedAt(value: number) {
    this._setRaw('authenticated_at', value);
  }

  get updatedAt(): number {
    return readRawNumber(this, 'updated_at');
  }

  set updatedAt(value: number) {
    this._setRaw('updated_at', value);
  }
}
