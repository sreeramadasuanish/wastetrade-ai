import type {
  ListingStatus,
  MaterialCategory,
  MaterialUnit,
  QualityGrade,
  RequirementStatus,
} from './api';

export interface Eligibility {
  window: 'CURRENT' | 'UPCOMING' | 'EXPIRED' | 'UNASSESSED';
  eligible: boolean;
  reason: string | null;
}

export interface ListingRequest {
  availableFrom?: string | null;
  availableUntil?: string | null;
  category: MaterialCategory;
  material: string;
  unit: MaterialUnit;
  quantity: string;
  pricePerUnit: string;
  quality: QualityGrade;
  description?: string | null;
  location: string;
  latitude?: string | null;
  longitude?: string | null;
  status?: ListingStatus;
}

export interface ListingResponse {
  eligibility: Eligibility;
  availableFrom?: string | null;
  availableUntil?: string | null;
  maxOfferQuantity: string;
  linkedVersion?: string | null;
  offerRestriction: string | null;
  id: string;
  revision: number;
  businessId: string;
  businessName: string;
  createdBy: string;
  category: MaterialCategory;
  material: string;
  unit: MaterialUnit;
  remainingQuantity: string;
  reservedQuantity: string;
  availableQuantity: string;
  pricePerUnit: string;
  quality: QualityGrade;
  description: string;
  location: string;
  latitude: string | null;
  longitude: string | null;
  hasImage: boolean;
  imageVersion?: string | null;
  imageUrl: string | null;
  status: ListingStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ImageResponse {
  listingId: string;
  imageUrl: string;
  contentType: string;
  sizeBytes: number;
}

export interface RequirementRequest {
  requiredFrom?: string | null;
  requiredBy?: string | null;
  expectedUpdatedAt?: string;
  category: MaterialCategory;
  material: string;
  unit: MaterialUnit;
  quantity: string;
  minimumQuality: QualityGrade;
  minPrice: string;
  maxPrice: string;
  location: string;
  latitude?: string | null;
  longitude?: string | null;
  description?: string | null;
}

export interface RequirementResponse {
  eligibility: Eligibility;
  requiredFrom?: string | null;
  requiredBy?: string | null;
  id: string;
  businessId: string;
  businessName: string;
  createdBy: string;
  category: MaterialCategory;
  material: string;
  unit: MaterialUnit;
  quantity: string;
  minimumQuality: QualityGrade;
  minPrice: string;
  maxPrice: string;
  location: string;
  latitude: string | null;
  longitude: string | null;
  description: string | null;
  status: RequirementStatus;
  outstandingQuantity: string;
  confirmedQuantity: string;
  completedQuantity: string;
  termsLocked: boolean;
  reviewRequired: boolean;
  pendingOfferIds: string[];
  createdAt: string;
  updatedAt: string;
}
