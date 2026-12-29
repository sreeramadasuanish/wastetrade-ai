import { apiClient } from './api';
import type { PageResponse } from '../types/api';
import type { MatchResponse } from '../types/matching';
import type { DistinctMatchResponse } from '../types/matching';

export async function fetchMatches(
  requirementId: string,
  page = 0,
  size = 12,
  signal?: AbortSignal,
  filters = new URLSearchParams()
): Promise<PageResponse<MatchResponse>> {
  const { data } = await apiClient.get<PageResponse<MatchResponse>>('/api/v1/matches', {
    params: { ...Object.fromEntries(filters), requirementId, page, size },
    signal,
  });
  return data;
}

export async function fetchDistinctMatches(
  page = 0,
  size = 12,
  signal?: AbortSignal,
  filters = new URLSearchParams()
): Promise<PageResponse<DistinctMatchResponse>> {
  const { data } = await apiClient.get<PageResponse<DistinctMatchResponse>>('/api/v1/matches/eligible', {
    params: { ...Object.fromEntries(filters), page, size },
    signal,
  });
  return data;
}
