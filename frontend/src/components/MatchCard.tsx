import { translate as ui, useLanguage } from '../i18n/locale';
import { ReadingControls } from '../components/ReadingControls';
import { useEffect, useRef, useState } from 'react';
import { InventoryHeading, ItemNotes } from './InventorySummary';
import { Building2, ChevronDown, ChevronUp, MapPin, Sparkles } from 'lucide-react';
import { ActionLink, Button } from './Button';
import { Card } from './Card';
import { InlineAlert } from './InlineAlert';
import { ListingImage } from './ListingImage';
import { StatusBadge, type BadgeTone } from './StatusBadge';
import { extractErrorMessage } from '../services/api';
import { explainMatch } from '../services/aiService';
import type { MatchResponse } from '../types/matching';
import { formatInr, formatQuantity } from '../utils/format';

export interface MatchCardProps {
  match: MatchResponse;
  requirementId?: string;
  requirementVersion?: string;
}

function getScoreTone(score: number): BadgeTone {
  if (score >= 85) return 'success';
  if (score >= 65) return 'warning';
  return 'neutral';
}

export function MatchCard({ match, requirementId, requirementVersion }: MatchCardProps) {
  useLanguage();
  const [expanded, setExpanded] = useState(false);
  const [explaining, setExplaining] = useState(false);
  const [explanation, setExplanation] = useState<string | null>(null);
  const [explainError, setExplainError] = useState<string | null>(null);
  const { listing, score, distanceKm, distanceKnown, factors } = match;
  const listingPath = `/listings/${listing.id}`;
  const requirementQuery = requirementId ? `requirementId=${encodeURIComponent(requirementId)}` : '';
  const outsideBudget = factors.some(
    (f) => f.key === 'price' && f.detail.toLowerCase().includes('outside budget')
  );

  const request = useRef<AbortController | null>(null);
  const explanationKey = JSON.stringify([requirementId, requirementVersion, match]);
  useEffect(() => {
    setExplanation(null);
    setExplainError(null);
    setExplaining(false);
    return () => request.current?.abort();
  }, [explanationKey]);

  const handleExplain = async () => {
    if (!requirementId) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setExplaining(true);
    setExplanation(null);
    setExplainError(null);
    setExpanded(true);
    try {
      const result = await explainMatch({ requirementId, listingId: listing.id }, controller.signal);
      if (controller.signal.aborted) return;
      if (result.requirementId !== requirementId || result.listingId !== listing.id || result.score !== score || JSON.stringify(result.match) !== JSON.stringify(match)) {
        setExplainError('The match changed. Refresh matches before requesting another explanation.');
        return;
      }
      setExplanation(result.explanation);
    } catch (err) {
      if (!controller.signal.aborted) setExplainError(extractErrorMessage(err));
    } finally {
      if (!controller.signal.aborted) setExplaining(false);
    }
  };

  return (
    <Card padded={false} className="overflow-hidden">
      <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr]">
        <div className="sm:h-full">
          <ListingImage category={listing.category}
            listingId={listing.id}
            hasImage={listing.hasImage}
            alt={listing.material}
            version={listing.imageVersion ?? listing.updatedAt}
            className="sm:h-full sm:aspect-auto"
          />
        </div>

        <div className="flex min-w-0 flex-col gap-3 p-4 sm:p-5">
          <InventoryHeading item={listing} extra={<>
            {outsideBudget && <StatusBadge label={ui("Outside budget")} tone="warning" />}
            <StatusBadge label={`${score}% match`} tone={getScoreTone(score)} />
          </>}/>
          {match.dateFact && <p className="text-sm text-forest">{ui(match.dateFact)}</p>}
          <DateRange demand start={match.requiredFrom} end={match.requiredBy} />
          <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-3">
            <div>
              <p className="text-xs text-secondary">{ui("Available quantity")}</p>
              <p className="font-medium text-ink">
                {formatQuantity(listing.availableQuantity, listing.unit)}
              </p>
            </div>
            <div>
              <p className="text-xs text-secondary">{ui("Price per unit")}</p>
              <p className="font-semibold text-forest">
                {formatInr(listing.pricePerUnit)} / {ui(listing.unit)}
              </p>
            </div>
            <div>
              <p className="text-xs text-secondary">{ui("Distance")}</p>
              <p className="flex items-center gap-1 font-medium text-ink">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-secondary" aria-hidden="true" />
                <span>{distanceKnown && distanceKm ? `${distanceKm} km away` : ui('Distance unknown')}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-3">
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setExpanded((prev) => !prev)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-forest hover:bg-mint/60 cursor-pointer"
              >
                <span>{expanded ? ui('Hide score breakdown') : ui('Show score breakdown')}</span>
                {expanded ? (
                  <ChevronUp className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
              {requirementId && (
                <Button
                  variant="ghost"
                  isLoading={explaining}
                  icon={<Sparkles className="h-4 w-4" />}
                  onClick={() => void handleExplain()}
                >
                  {ui("Explain match")}
                </Button>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <ItemNotes item={listing}/>
              <ActionLink to={'/businesses/'+listing.businessId}>
                <Building2 className="h-4 w-4" aria-hidden/>{ui("View supplier")}
              </ActionLink>
              <ActionLink to={requirementQuery ? `${listingPath}?${requirementQuery}` : listingPath}>{ui("View details")}</ActionLink>
              <ActionLink variant="primary" to={requirementQuery ? `${listingPath}?offer=1&${requirementQuery}` : `${listingPath}?offer=1`}>
                {ui("Express interest")}
              </ActionLink>
            </div>
          </div>

          {expanded && (
            <div className="space-y-3 rounded-[10px] border border-border-subtle bg-canvas p-4">
              {explainError && <InlineAlert tone="error">{ui(explainError)}</InlineAlert>}
              {explanation && (
                <div className="rounded-[10px] border border-emerald/30 bg-mint/50 p-3 text-sm text-ink">
                  <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-forest">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{ui("Match explanation")}</span>
                  </p>
                  <p className="leading-relaxed">{explanation}</p>
                  {requirementId && <ReadingControls source={{kind:'MATCH',id:listing.id,requirementId,
                    version:listing.updatedAt+'|'+match.requirementUpdatedAt,explanation}} />}
                </div>
              )}
              <h3 className="text-xs font-semibold uppercase tracking-wide text-secondary">
                {ui("Score factors")}
              </h3>
              <ul className="mt-3 divide-y divide-border-subtle text-sm">
                {factors.map((factor) => (
                  <li
                    key={factor.key}
                    className="flex flex-col gap-0.5 py-2 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-ink">{ui(factor.label)}</span>
                      <span className="ml-2 text-xs text-secondary">{ui(factor.detail)}</span>
                    </div>
                    <span className="shrink-0 font-medium text-forest">
                      {factor.included ? `${factor.points} / ${factor.maxPoints}` : ui('Omitted')}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
import { DateRange } from '../components/BusinessDates';
