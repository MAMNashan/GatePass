import { Model } from '@nozbe/watermelondb';
import { UserRole } from '../../types/auth';
import { TABLE_NAMES } from '../schema';
import {
  readRawBoolean,
  readRawNumber,
  readRawString,
} from './raw-field-helpers';

export class ProfileModel extends Model {
  static table = TABLE_NAMES.profiles;

  get profileId(): string {
    return readRawString(this, 'profile_id');
  }

  set profileId(value: string) {
    this._setRaw('profile_id', value);
  }

  get workerId(): string {
    return readRawString(this, 'worker_id');
  }

  set workerId(value: string) {
    this._setRaw('worker_id', value);
  }

  get email(): string {
    return readRawString(this, 'email');
  }

  set email(value: string) {
    this._setRaw('email', value);
  }

  get name(): string {
    return readRawString(this, 'name');
  }

  set name(value: string) {
    this._setRaw('name', value);
  }

  get role(): UserRole {
    const raw = readRawString(this, 'role');
    return raw === 'manager' ? 'manager' : 'worker';
  }

  set role(value: UserRole) {
    this._setRaw('role', value);
  }

  get jobTitle(): string {
    return readRawString(this, 'job_title');
  }

  set jobTitle(value: string) {
    this._setRaw('job_title', value);
  }

  get department(): string {
    return readRawString(this, 'department');
  }

  set department(value: string) {
    this._setRaw('department', value);
  }

  get siteId(): string {
    return readRawString(this, 'site_id');
  }

  set siteId(value: string) {
    this._setRaw('site_id', value);
  }

  get active(): boolean {
    return readRawBoolean(this, 'active');
  }

  set active(value: boolean) {
    this._setRaw('active', value);
  }

  get createdAt(): number {
    return readRawNumber(this, 'created_at');
  }

  set createdAt(value: number) {
    this._setRaw('created_at', value);
  }

  get updatedAt(): number {
    return readRawNumber(this, 'updated_at');
  }

  set updatedAt(value: number) {
    this._setRaw('updated_at', value);
  }
}
