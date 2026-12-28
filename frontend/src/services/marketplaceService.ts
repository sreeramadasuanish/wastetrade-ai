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

export type FilterChanges = Partial<Record<Exclude<keyof MarketplaceQuery,
  'status' | 'scope' | 'view' | 'page' | 'size'>,string>>;
export interface SearchProposal {
  changes: FilterChanges;
  recognized: string[];
  unsupported: string[];
  clarifications: string[];
}

export async function interpretSearch(query:string, locale:string, current:URLSearchParams, signal:AbortSignal) {
  const filters = Object.fromEntries([...current].filter(([k])=>!['status','scope','view','page','size'].includes(k)));
  const {data} = await apiClient.post<SearchProposal>('/api/v1/ai/marketplace/interpret',
    {query, locale, filters}, {signal, timeout:50000});
  return data;
}
