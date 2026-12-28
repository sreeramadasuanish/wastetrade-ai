import { evaluation } from './evaluation';
import { apiClient } from './api';
import type { UserResponse, UserUpdate } from '../types/auth';

export async function fetchCurrentUser(signal?: AbortSignal) {
  const { data, headers } = await apiClient.get<UserResponse>('/api/v1/users/me', { signal });
  return {user:data,features:evaluation(headers['x-market-evaluation'])};
}

export async function updateCurrentUser(payload: UserUpdate): Promise<UserResponse> {
  const { data } = await apiClient.put<UserResponse>('/api/v1/users/me', payload);
  return data;
}
