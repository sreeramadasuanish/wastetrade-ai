import type {
  DealStatus,
  ListingStatus,
  MaterialCategory,
  MaterialUnit,
  OfferStatus,
} from './api';

export type TradeFiltersQuery = Partial<Record<'material' | 'counterparty' | 'createdFrom' | 'createdTo' | 'sort' | 'unit',string>>;

export type OfferDirection = 'all' | 'sent' | 'received';

export interface OfferRequest {
  listingId: string;
  requirementId?: string | null;
  quantity: string;
  pricePerUnit: string;
}

export interface CounterRequest {
  reviewToken: string | null;
  quantity: string;
  pricePerUnit: string;
}

export interface OfferResponse {
  listingDiscoverable: boolean;
  reviewToken: string | null;
  availableFrom: string | null;
  availableUntil: string | null;
  requiredFrom: string | null;
  requiredBy: string | null;
  threadId: string;
  canAccept: boolean;
  canCounter: boolean;
  canReject: boolean;
  canWithdraw: boolean;
  actionable: boolean;
  reason: string | null;
  availableQuantity: string;
  maxQuantity: string;
  id: string;
  listingId: string;
  listingMaterial: string;
  listingCategory: MaterialCategory;
  listingUnit: MaterialUnit;
  listingStatus: ListingStatus;
  supplierBusinessId: string;
  supplierBusinessName: string;
  buyerBusinessId: string;
  buyerBusinessName: string;
  requirementId: string | null;
  previousOfferId: string | null;
  createdById: string;
  createdByName: string;
  createdByBusinessId: string;
  createdByBusinessName: string;
  quantity: string;
  pricePerUnit: string;
  totalValue: string;
  status: OfferStatus;
  dealId: string | null;
  createdAt: string;
}

export interface OfferHistoryResponse {
  listingRevision: number;
  dealStatus?: DealStatus | null;
  ownRequirementUpdatedAt?: string | null;
  currentOfferId: string;
  listingId: string;
  listingMaterial: string;
  listingUnit: MaterialUnit;
  listingStatus: ListingStatus;
  supplierBusinessId: string;
  supplierBusinessName: string;
  buyerBusinessId: string;
  buyerBusinessName: string;
  requirementId: string | null;
  revisions: OfferResponse[];
}

export interface DealResponse {
  listingDiscoverable: boolean;
  id: string;
  offerId: string;
  listingId: string;
  listingMaterial: string;
  listingCategory: MaterialCategory;
  listingUnit: MaterialUnit;
  listingStatus: ListingStatus;
  supplierBusinessId: string;
  supplierBusinessName: string;
  buyerBusinessId: string;
  buyerBusinessName: string;
  quantity: string;
  pricePerUnit: string;
  totalValue: string;
  remainingQuantity: string;
  reservedQuantity: string;
  availableQuantity: string;
  status: DealStatus;
  createdAt: string;
  updatedAt: string;
}
