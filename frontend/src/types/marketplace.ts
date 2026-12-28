import type { ListingStatus, MaterialCategory, MaterialUnit, QualityGrade } from './api';

export type MarketplaceSort = 'newest' | 'price_asc' | 'price_desc' | 'quantity_desc' | 'quantity_asc' | 'oldest' | 'deadline' | 'start';

export interface ListingSummary {
  eligibility: import('./trade').Eligibility;
  availableFrom?: string | null;
  availableUntil?: string | null;
  id: string;
  status: ListingStatus;
  businessId: string;
  businessName: string;
  category: MaterialCategory;
  material: string;
  unit: MaterialUnit;
  availableQuantity: string;
  pricePerUnit: string;
  quality: QualityGrade;
  location: string;
  hasNotes: boolean;
  hasImage: boolean;
  imageVersion?: string | null;
  imageUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MarketplaceQuery {
  view?: string;
  scope?: 'all' | 'published' | 'available';
  status?: ListingStatus;
  quality?: QualityGrade;
  unit?: MaterialUnit;
  maxQuantity?: string;
  createdFrom?: string;
  createdTo?: string;
  windowFrom?: string;
  windowTo?: string;
  endsWithinDays?: string;
  q?: string;
  category?: MaterialCategory | '';
  minPrice?: string;
  maxPrice?: string;
  minQuantity?: string;
  minQuality?: QualityGrade | '';
  city?: string;
  sort?: MarketplaceSort;
  page?: number;
  size?: number;
}
