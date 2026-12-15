import { apiClient } from '../mocks/mock-api';
import { useAuthStore } from '../../store/use-auth-store';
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
  return data;
}

export async function getCurrentWorker(): Promise<WorkerResponse> {
  const { data } = await apiClient.get<WorkerResponse>('/workers/me');
  return data;
}
