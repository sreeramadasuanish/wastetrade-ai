import { apiClient } from './api';
import type { PageResponse } from '../types/api';
import type { ListingSummary, MarketplaceQuery } from '../types/marketplace';

export async function searchMarketplace(
  query: MarketplaceQuery,
  signal?: AbortSignal
): Promise<PageResponse<ListingSummary>> {
  const { data } = await apiClient.get<PageResponse<ListingSummary>>('/api/v1/marketplace', {
    params: query,
    signal,
  });
  return data;
}
