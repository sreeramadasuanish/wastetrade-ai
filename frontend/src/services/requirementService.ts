import type { SaveOptions } from '../components/EditorRecovery';
import { apiClient } from './api';
import type { PageResponse } from '../types/api';
import type { RequirementRequest, RequirementResponse } from '../types/trade';

export async function fetchMyRequirements(
  page = 0,
  size = 12,
  status?: RequirementResponse['status'],
  signal?: AbortSignal, filters?: import('../types/marketplace').MarketplaceQuery
): Promise<PageResponse<RequirementResponse>> {
  const { data } = await apiClient.get<PageResponse<RequirementResponse>>('/api/v1/requirements', {
    params: { status, ...filters, page, size },
    signal,
  });
  return data;
}

export async function fetchRequirement(id: string, signal?: AbortSignal): Promise<RequirementResponse> {
  const { data } = await apiClient.get<RequirementResponse>(`/api/v1/requirements/${encodeURIComponent(id)}`, { signal });
  return data;
}

export async function createRequirementDraft(
  payload: RequirementRequest, options?: SaveOptions
): Promise<RequirementResponse> {
  const { data } = await apiClient.post<RequirementResponse>('/api/v1/requirements', payload, {params:options});
  return data;
}

export async function updateRequirement(
  id: string,
  payload: RequirementRequest, options?: SaveOptions
): Promise<RequirementResponse> {
  const { data } = await apiClient.put<RequirementResponse>(`/api/v1/requirements/${id}`, payload, {params:options});
  return data;
}

export async function publishRequirement(id: string): Promise<RequirementResponse> {
  const { data } = await apiClient.post<RequirementResponse>(`/api/v1/requirements/${id}/publish`, {
    confirmed: true,
  });
  return data;
}

export async function closeRequirement(id: string): Promise<RequirementResponse> {
  const { data } = await apiClient.post<RequirementResponse>(`/api/v1/requirements/${id}/close`);
  return data;
}
