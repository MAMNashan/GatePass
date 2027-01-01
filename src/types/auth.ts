import { EmployeeProfile } from './gatepass';

export interface RequestOtpRequest {
  email: string;
}

export interface RequestOtpResponse {
  requestId: string;
  expiresIn: number;
}

export interface VerifyOtpRequest {
  email: string;
  otp: string;
}

export type UserRole = 'worker' | 'manager';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  /** Optional UTC epoch ms when the session expires (checked on restore). */
  expiresAt?: number;
}

export interface VerifyOtpResponse {
  user: AuthUser;
  tokens: AuthTokens;
}

export interface RefreshTokenRequest {
  refreshToken: string;
}

export type RefreshTokenResponse = AuthTokens;

export interface ApiErrorResponse {
  code:
    | 'validation_error'
    | 'rate_limit_exceeded'
    | 'invalid_otp'
    | 'invalid_refresh_token';
  message: string;
}

export type WorkerResponse = EmployeeProfile;
