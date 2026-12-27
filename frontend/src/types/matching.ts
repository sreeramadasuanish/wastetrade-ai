import type { ListingSummary } from './marketplace';

export interface ScoreFactor {
  key: string;
  label: string;
  points: number;
  maxPoints: number;
  included: boolean;
  detail: string;
}

export interface MatchResponse {
  dateFact: string | null;
  requiredFrom: string | null;
  requiredBy: string | null;
  requirementUpdatedAt: string;
  listing: ListingSummary;
  score: number;
  distanceKm: string | null;
  distanceKnown: boolean;
  factors: ScoreFactor[];
}

export interface DistinctMatchResponse {
  requirementId: string;
  requirementMaterial: string;
  match: MatchResponse;
}
