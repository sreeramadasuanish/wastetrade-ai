import { apiClient } from './api';
import type { PageResponse } from '../types/api';
import type { DealResponse } from '../types/negotiation';
import type { DealStatus } from '../types/api';

export async function fetchDeals(
  page = 0,
  size = 12,
  signal?: AbortSignal,
  status?: DealStatus,
  role?: 'supplier' | 'buyer',
  filters: import('../types/negotiation').TradeFiltersQuery = {}
): Promise<PageResponse<DealResponse>> {
  const { data } = await apiClient.get<PageResponse<DealResponse>>('/api/v1/deals', {
    params: { page, size, status, role, ...filters },
    signal,
  });
  return data;
}

export async function fetchDeal(
  dealId: string,
  signal?: AbortSignal
): Promise<DealResponse> {
  const { data } = await apiClient.get<DealResponse>(`/api/v1/deals/${dealId}`, {
    signal,
  });
  return data;
}

export async function completeDeal(dealId: string): Promise<DealResponse> {
  const { data } = await apiClient.post<DealResponse>(`/api/v1/deals/${dealId}/complete`);
  return data;
}

export async function cancelDeal(dealId: string): Promise<DealResponse> {
  const { data } = await apiClient.post<DealResponse>(`/api/v1/deals/${dealId}/cancel`);
  return data;
}
