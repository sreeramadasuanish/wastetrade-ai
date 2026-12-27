import { apiClient } from './api';
import type { PageResponse } from '../types/api';
import type { MatchResponse } from '../types/matching';
import type { DistinctMatchResponse } from '../types/matching';

export async function fetchMatches(
  requirementId: string,
  page = 0,
  size = 12,
  signal?: AbortSignal
): Promise<PageResponse<MatchResponse>> {
  const { data } = await apiClient.get<PageResponse<MatchResponse>>('/api/v1/matches', {
    params: { requirementId, page, size },
    signal,
  });
  return data;
}

export async function fetchDistinctMatches(
  page = 0,
  size = 12,
  signal?: AbortSignal
): Promise<PageResponse<DistinctMatchResponse>> {
  const { data } = await apiClient.get<PageResponse<DistinctMatchResponse>>('/api/v1/matches/eligible', {
    params: { page, size },
    signal,
  });
  return data;
}
