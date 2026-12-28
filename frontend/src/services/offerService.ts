import { apiClient } from './api';
import type { PageResponse } from '../types/api';
import type {
  CounterRequest,
  DealResponse,
  OfferDirection,
  OfferHistoryResponse,
  OfferRequest,
  OfferResponse,
} from '../types/negotiation';

export interface NegotiationSource {
  listingId?:string;
  requirementId?:string|null;
  offerId?:string;
}
export interface AssistantRequest extends NegotiationSource {
  locale:string;
  draft?: {quantity?:string;pricePerUnit?:string};
  respectBudget?:boolean;
}
export interface NegotiationPreview {
  snapshot:string;
  unit:string;
  available:string;
  maximum:string;
  listingPrice?:string;
  earlierRevisions:boolean;
  revisions:{id:string;party:string;quantity:string;pricePerUnit:string;status:string}[];
  explanation:string;
  reason:string;
  nextAction:string;
  terms?:{quantity:string;pricePerUnit:string;total:string};
}
const assistantPath='/api/v1/ai/negotiation/';
export async function previewNegotiation(request:AssistantRequest,summary:boolean,signal:AbortSignal) {
  const {data}=await apiClient.post<NegotiationPreview>(assistantPath+(summary?'summary':'suggest'),
    request,{signal,timeout:50000});
  if (!data.snapshot || !Array.isArray(data.revisions) || !data.explanation || (summary && data.terms))
    throw Error('Invalid negotiation preview');
  return data;
}
export async function verifyPreview(request:AssistantRequest,snapshot:string,summary:boolean,signal:AbortSignal) {
  await apiClient.post(assistantPath+'review',request,{params:{snapshot,summary},signal});
}

export async function createOffer(payload: OfferRequest): Promise<OfferResponse> {
  const { data } = await apiClient.post<OfferResponse>('/api/v1/offers', payload);
  return data;
}

export async function fetchOffers(
  direction: OfferDirection = 'all',
  page = 0,
  size = 12,
  signal?: AbortSignal,
  filters: import('../types/negotiation').TradeFiltersQuery & { status?: string; actionable?: boolean; role?: 'supplier' | 'buyer'; listingId?: string } = {}
): Promise<PageResponse<OfferResponse>> {
  const { data } = await apiClient.get<PageResponse<OfferResponse>>('/api/v1/offers', {
    params: { direction, page, size, ...filters },
    signal,
  });
  return data;
}

export async function fetchOfferHistory(
  offerId: string,
  signal?: AbortSignal
): Promise<OfferHistoryResponse> {
  const { data } = await apiClient.get<OfferHistoryResponse>(`/api/v1/offers/${offerId}`, {
    signal,
  });
  return data;
}

export async function counterOffer(
  offerId: string,
  payload: CounterRequest
): Promise<OfferResponse> {
  const { data } = await apiClient.post<OfferResponse>(
    `/api/v1/offers/${offerId}/counter`,
    payload
  );
  return data;
}

export async function acceptOffer(offerId: string, reviewToken: string | null): Promise<DealResponse> {
  const { data } = await apiClient.post<DealResponse>(`/api/v1/offers/${offerId}/accept`, { reviewToken });
  return data;
}

export async function rejectOffer(offerId: string): Promise<OfferResponse> {
  const { data } = await apiClient.post<OfferResponse>(`/api/v1/offers/${offerId}/reject`);
  return data;
}

export async function withdrawOffer(offerId: string): Promise<OfferResponse> {
  const { data } = await apiClient.post<OfferResponse>(`/api/v1/offers/${offerId}/withdraw`);
  return data;
}
