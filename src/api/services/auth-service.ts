import { apiClient } from '../mocks/mock-api';
import {
  authenticationRepository,
  ensureDatabaseSeeded,
  profileRepository,
  toEmployeeProfile,
} from '../../db';
import { useAlarmStore } from '../../store/use-alarm-store';
import { useAuthStore } from '../../store/use-auth-store';
import { useGateStore } from '../../store/use-gate-store';
import { useNotificationStore } from '../../store/use-notification-store';
import {
  RequestOtpRequest,
  RequestOtpResponse,
  VerifyOtpRequest,
  VerifyOtpResponse,
  WorkerResponse,
} from '../../types/auth';

export async function requestOtp(
  request: RequestOtpRequest,
): Promise<RequestOtpResponse> {
  const { data } = await apiClient.post<RequestOtpResponse>(
    '/auth/request-otp',
    request,
  );
  return data;
}

export async function verifyOtp(
  request: VerifyOtpRequest,
): Promise<VerifyOtpResponse> {
  const { data } = await apiClient.post<VerifyOtpResponse>(
    '/auth/verify-otp',
    request,
  );
  useAuthStore.getState().setSession(data.user, data.tokens);
  await ensureDatabaseSeeded();
  const profile = await profileRepository.findByEmail(data.user.email);
  if (profile) {
    useGateStore.getState().setCurrentWorker(toEmployeeProfile(profile));
  }
  return data;
}

export async function getCurrentWorker(): Promise<WorkerResponse> {
  const { data } = await apiClient.get<WorkerResponse>('/workers/me');
  return data;
}

/**
 * Ends the signed-in session: revokes active local DB auth sessions, clears
 * user/tokens, removes the persisted session and resets alarm state.
 * On-device attendance history is kept.
 */
export async function logout(): Promise<void> {
  const signedInEmail = useAuthStore.getState().user?.email;
  useAuthStore.getState().clearSession();
  useAlarmStore.getState().resetAlarms();
  useNotificationStore.getState().dismissForegroundBanner();
  if (signedInEmail) {
    await authenticationRepository
      .revokeByEmail(signedInEmail)
      .catch(() => undefined);
  }
  await useAuthStore.persist.clearStorage();
}
