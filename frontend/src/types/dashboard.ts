import type { MaterialUnit } from './api';
import type { ListingSummary } from './marketplace';
import type { DealResponse, OfferResponse } from './negotiation';
import type { RequirementResponse } from './trade';

export interface UnitQuantity {
  unit: MaterialUnit;
  availableQuantity: string;
}

export interface SupplierDashboardSummary {
  totalListings: number;
  activeListings: number;
  ownerActiveListings: number;
  availableQuantityByUnit: UnitQuantity[];
  receivedPendingOffers: number;
  confirmedDeals: number;
  completedDeals: number;
  cancelledDeals: number;
  recentListings: ListingSummary[];
  recentPendingOffers: OfferResponse[];
  recentActiveDeals: DealResponse[];
}

export interface BuyerDashboardSummary {
  activeRequirements: number;
  distinctEligibleMatches: number;
  receivedPendingOffers: number;
  confirmedDeals: number;
  completedDeals: number;
  cancelledDeals: number;
  recentRequirements: RequirementResponse[];
  recentPendingOffers: OfferResponse[];
  recentActiveDeals: DealResponse[];
}

export type Perspective = 'buyer' | 'supplier';

export interface DashboardInsights {
  perspective: Perspective;
  version: string;
  asOf: string;
  items: {id:string; action:string; value:string; text:string; nextStep:string; path:string}[];
}

export interface DashboardResponse {
  insightVersions?: Partial<Record<Perspective,string>>;
  supplier: SupplierDashboardSummary;
  buyer: BuyerDashboardSummary;
}
