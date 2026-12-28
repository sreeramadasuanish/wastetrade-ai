import type { SaveOptions } from '../components/EditorRecovery';
import { apiClient } from './api';
import type { PageResponse } from '../types/api';
import type { ImageResponse, ListingRequest, ListingResponse } from '../types/trade';

export async function fetchMyListings(page = 0, size = 12, scope?: 'published' | 'available', signal?: AbortSignal, filters?: import('../types/marketplace').MarketplaceQuery): Promise<PageResponse<ListingResponse>> {
  const { data } = await apiClient.get<PageResponse<ListingResponse>>('/api/v1/listings/mine', {
    params: { scope, ...filters, page, size }, signal,
  });
  return data;
}

export async function fetchListing(id: string, signal?: AbortSignal, requirementId?: string | null): Promise<ListingResponse> {
  const { data } = await apiClient.get<ListingResponse>(`/api/v1/listings/${id}`, { signal, params: { requirementId } });
  return data;
}

export async function createListingDraft(payload: ListingRequest, options?: SaveOptions): Promise<ListingResponse> {
  const { data } = await apiClient.post<ListingResponse>('/api/v1/listings', payload, {params:options});
  return data;
}

export async function updateListing(id: string, payload: ListingRequest & { revision: number }, options?: SaveOptions): Promise<ListingResponse> {
  const { data } = await apiClient.put<ListingResponse>(`/api/v1/listings/${id}`, payload, {params:options});
  return data;
}

export async function changePublication(id: string, action: 'pause' | 'resume'): Promise<ListingResponse> {
  const { data } = await apiClient.post<ListingResponse>(`/api/v1/listings/${id}/${action}`);
  return data;
}

export async function publishListing(id: string): Promise<ListingResponse> {
  const { data } = await apiClient.post<ListingResponse>(`/api/v1/listings/${id}/publish`, {
    confirmed: true,
  });
  return data;
}

export async function closeListing(id: string): Promise<ListingResponse> {
  const { data } = await apiClient.post<ListingResponse>(`/api/v1/listings/${id}/close`);
  return data;
}

export async function deleteListingDraft(id: string): Promise<void> {
  await apiClient.delete(`/api/v1/listings/${id}`);
}

export async function uploadListingImage(
  id: string,
  file: File,
  onProgress?: (percent: number) => void
): Promise<ImageResponse> {
  const formData = new FormData();
  formData.append('file', file);
  const { data } = await apiClient.post<ImageResponse>(`/api/v1/listings/${id}/image`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: (event) => {
      if (onProgress && event.total) {
        onProgress(Math.round((event.loaded * 100) / event.total));
      }
    },
  });
  return data;
}

export async function fetchListingImageBlob(id: string, signal?: AbortSignal): Promise<Blob> {
  const { data } = await apiClient.get<Blob>(`/api/v1/listings/${id}/image`, {
    // Each version uses the same private URL. Revalidate when the image component requests new bytes.
    headers: { 'Cache-Control': 'no-cache' },
    responseType: 'blob',
    signal,
  });
  return data;
}
