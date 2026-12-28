import { apiClient } from './api';
import type { DashboardResponse, DashboardInsights, Perspective } from '../types/dashboard';

export async function fetchDashboard(signal?: AbortSignal): Promise<DashboardResponse> {
  const { data } = await apiClient.get<DashboardResponse>('/api/v1/dashboard', { signal });
  return data;
}

export async function generateInsights(perspective: Perspective, locale: string, signal: AbortSignal) {
  const {data} = await apiClient.post<DashboardInsights>('/api/v1/ai/dashboard/insights',
    {perspective, locale}, {signal, timeout:50000});
  if (data.perspective!==perspective || !data.version || !Array.isArray(data.items) ||
      data.items.some(item=>!/^\/(listings|requirements|offers|matches|deals)\?/.test(item.path)))
    throw new Error('Invalid insight response');
  return data;
}
