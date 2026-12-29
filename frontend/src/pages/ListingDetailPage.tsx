import { translate as ui, useLanguage } from '../i18n/locale';
import { MaterialTranslation } from '../components/MaterialTranslation';
import { categoryName } from '../utils/categories';
import { useToast } from '../context/ToastContext';
import { ItemNotes, CompanyName } from '../components/InventorySummary';
import { ActionLink } from '../components/Button';
import { obsolete } from '../services/readQueue';
import { useLiveRead } from '../services/live';
import { useCurrentView } from '../services/viewLifecycle';
import { useCallback, useState } from 'react';
import { isAxiosError } from 'axios';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Loader2, MapPin, Pencil } from 'lucide-react';
import {
  Button,
  Card,
  InlineAlert,
  PageHeader,
  StatusBadge,
  type BadgeTone,
} from '../components';
import { ListingImage } from '../components/ListingImage';
import { OfferTermsForm } from '../components/OfferTermsForm';
import { useAuth } from '../context/AuthContext';
import { extractErrorMessage, extractFieldErrors, uncertainMutation } from '../services/api';
import { fetchListing } from '../services/listingService';
import { createOffer, fetchOffers } from '../services/offerService';
import type { ListingStatus } from '../types/api';
import type { ListingResponse } from '../types/trade';
import { formatDateTime, formatInr, formatQuantity } from '../utils/format';

const statusTone: Record<ListingStatus, BadgeTone> = {
  DRAFT: 'neutral',
  ACTIVE: 'success',
  PAUSED: 'warning',
  CLOSED: 'neutral',
  REMOVED: 'error',
};

export function ListingDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [params] = useSearchParams();
  return id ? <ListingDetail key={id + ':' + params.get('requirementId')} id={id} /> : null;
}

function ListingDetail({ id }: { id: string }) {
  useLanguage();
  const notify = useToast();
  const [searchParams] = useSearchParams();
  const requirementId = searchParams.get('requirementId');
  const { user } = useAuth();
  const navigate = useNavigate();

  const currentView = useCurrentView([id, requirementId]);
  const [listing, setListing] = useState<ListingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showOfferForm, setShowOfferForm] = useState(searchParams.get('offer') === '1');
  const [offerSubmitting, setOfferSubmitting] = useState(false);
  const [attemptedTerms, setAttemptedTerms] = useState<{ quantity: string; pricePerUnit: string; unit: string } | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const [offerError, setOfferError] = useState<string | null>(null);
  const [offerFieldErrors, setOfferFieldErrors] = useState<Record<string, string>>({});

  const loadListing = useCallback(async (signal?: AbortSignal, background = false) => {
    try {
      const data = await fetchListing(id, signal, requirementId);
      if (!obsolete(signal)) { setListing(data); setError(null); }
    } catch (err) {
      if (obsolete(signal)) return;
      const unavailable = isAxiosError(err) && [403, 404].includes(err.response?.status ?? 0);
      if (unavailable && !background) setListing(null);
      setError(unavailable ? 'This listing is no longer available.' : extractErrorMessage(err));
    } finally {
      if (!obsolete(signal)) setLoading(false);
    }
  }, [id, requirementId]);

  const refreshView = useLiveRead([id, requirementId], h => h.ids.listingId === id || (!!requirementId && h.ids.requirementId === requirementId) || (h.type === 'BUSINESS_CHANGED' && h.ids.businessId === listing?.businessId),
    (signal, background) => loadListing(signal, background));

  const unavailable = error === 'This listing is no longer available.';
  const isOwner = Boolean(listing && user?.businessId === listing.businessId);
  const canMakeOffer = Boolean(listing && !error && !isOwner && listing.status === 'ACTIVE'
    && Number(listing.maxOfferQuantity) > 0 && !listing.offerRestriction);
  const backPath = isOwner ? '/listings' : '/marketplace';
  const backLabel = isOwner ? 'Back to My Listings' : 'Back to Marketplace';

  const handleOfferSubmit = async (values: { quantity: string; pricePerUnit: string }, markSaved: (path:string) => void) => {
    if (!listing || !canMakeOffer || uncertain || offerSubmitting) return;
    setAttemptedTerms({ ...values, unit: listing.unit });
    setOfferSubmitting(true);
    setOfferError(null);
    setOfferFieldErrors({});
    const routeAtSubmit = window.location.pathname + window.location.search;
    try {
      const created = await createOffer({
        listingId: listing.id,
        requirementId: requirementId || null,
        quantity: values.quantity,
        pricePerUnit: values.pricePerUnit,
      });
      if (!currentView() || window.location.pathname + window.location.search !== routeAtSubmit) return;
      const destination = `/offers/${created.id}`;
      markSaved(destination);
      notify('offerSent', created.id);
      navigate(destination);
    } catch (err) {
      if (!currentView()) return;
      setOfferFieldErrors(extractFieldErrors(err));
      setOfferError(extractErrorMessage(err));
      if (uncertainMutation(err)) {
        setUncertain(true);
        await refreshView();
        try {
          const sent = await fetchOffers('sent', 0, 12, undefined, { listingId: id });
          setOfferError(sent.items.length ? 'Check your recent submissions before making another offer.' : 'No sent offers found yet. Check again before starting a new offer.');
        } catch {
          setOfferError('Unable to verify your submission. Check your sent offers when reconnected.');
        }
      } else if (isAxiosError(err) && [403, 404, 409].includes(err.response?.status ?? 0)) {
        await refreshView();
      }
    } finally {
      if (currentView()) setOfferSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={unavailable ? ui('Listing unavailable') : listing?.material ?? ui('Listing details')}
        description={
          listing && !unavailable ? `${ui(categoryName(listing.category))} · ${ui("Grade")} ${listing.quality}` : undefined
        }
        action={
          <div className="flex flex-wrap gap-2">
            <ActionLink to={backPath}><ArrowLeft size={16} aria-hidden/>{ui(backLabel)}</ActionLink>
            {!error && isOwner &&
              listing &&
              listing.status !== 'CLOSED' &&
              listing.status !== 'REMOVED' && (
                <ActionLink variant="primary" to={'/listings/'+listing.id+'/edit'}><Pencil size={16} aria-hidden/>{ui("Edit listing")}</ActionLink>
              )}
          </div>
        }
      />

      {loading && (
        <div role="status" className="flex items-center gap-2 py-12 text-sm text-secondary">
          <Loader2 className="h-5 w-5 animate-spin text-forest" aria-hidden="true" />
          <span>{ui("Loading listing details…")}</span>
        </div>
      )}

      {!loading && error && (
        <InlineAlert
          tone="error"
          title={ui("Could not load listing")}
          action={
            <Button variant="secondary" onClick={() => void refreshView()}>
              {ui("Retry")}
            </Button>
          }
        >
          {ui(error)}
        </InlineAlert>
      )}

      {uncertain && (
        <InlineAlert tone="warning" title={ui("Submission not confirmed")}>
          {ui(offerError)} <Link className="underline" to={'/offers?view=history&direction=sent&listingId=' + id}>{ui("Review sent offers")}</Link>
        </InlineAlert>
      )}
      {attemptedTerms && !canMakeOffer && (
        <InlineAlert tone="warning" title={ui("Entered offer terms")}>
          {ui("Your attempted terms were")} {attemptedTerms.quantity} {ui(attemptedTerms.unit)} {ui("at")} {formatInr(attemptedTerms.pricePerUnit)} {ui("per")} {ui(attemptedTerms.unit)}.
        </InlineAlert>
      )}

      {!loading && listing && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div hidden={unavailable} className="min-w-0 space-y-6 lg:col-span-2">
            <Card padded={false} className="overflow-hidden">
              <ListingImage
                listingId={listing.id}
                hasImage={listing.hasImage}
                alt={listing.material}
                version={listing.imageVersion ?? listing.updatedAt}
              />
            </Card>

            <Card className="space-y-3">
              <h2 className="text-lg font-semibold text-ink">{ui("Notes")}</h2>
              {!unavailable && <MaterialTranslation name={listing.material}/>}
              {!unavailable && <ItemNotes item={listing} detail/>}
            </Card>
          </div>

          <div className="min-w-0 space-y-6 [overflow-wrap:anywhere]">
            <div hidden={unavailable} className="space-y-6">
            <Card className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-secondary">{ui("Status")}</span>
                <StatusBadge label={listing.status === 'ACTIVE' ? ui('Published') : ui(listing.status)} tone={statusTone[listing.status]} />
              </div>

              <div className="border-t border-border-subtle pt-4">
                <p className="text-xs font-medium uppercase tracking-wide text-secondary">
                  {ui("Price per unit")}
                </p>
                <p className="mt-1 text-2xl font-semibold text-forest">
                  {formatInr(listing.pricePerUnit)}{' '}
                  <span className="text-sm font-normal text-secondary">
                    / {ui(listing.unit)}
                  </span>
                </p>
              </div>

              <dl className="space-y-2.5 border-t border-border-subtle pt-4 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-secondary">{listing.eligibility.eligible ? ui('Available quantity') : ui('Unreserved stock')}</dt>
                  <dd className="font-medium text-ink">
                    {formatQuantity(listing.availableQuantity, listing.unit)}
                  </dd>
                </div>
                {!error && isOwner && (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-secondary">{ui("Reserved quantity")}</dt>
                      <dd className="font-medium text-ink">
                        {formatQuantity(listing.reservedQuantity, listing.unit)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-secondary">{ui("Remaining stock")}</dt>
                      <dd className="font-medium text-ink">
                        {formatQuantity(listing.remainingQuantity, listing.unit)}
                      </dd>
                    </div>
                  </>
                )}
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-secondary">{ui("Quality grade")}</dt>
                  <dd className="font-medium text-ink">{ui("Grade")} {listing.quality}</dd>
                </div>
                <div className="flex items-start justify-between gap-2">
                  <dt className="flex items-center gap-1 text-secondary">
                    <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{ui("Location")}</span>
                  </dt>
                  <dd className="text-right font-medium text-ink">{listing.location}</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-secondary">{ui("Last updated")}</dt>
                  <dd className="text-ink">{formatDateTime(listing.updatedAt)}</dd>
                </div>
              </dl>
              <DateRange detail eligibility={listing.eligibility} start={listing.availableFrom} end={listing.availableUntil} />
            </Card>

            <Card className="space-y-3">
              <CompanyName name={listing.businessName}/>
              <ActionLink to={'/businesses/'+listing.businessId} className="w-full">{ui("View supplier")}</ActionLink>
              {listing.status === 'ACTIVE' && Number(listing.availableQuantity) === 0 && (
                <InlineAlert tone="warning">
                  {Number(listing.remainingQuantity) === 0
                    ? ui('Stock exhausted. No new offers can be made.')
                    : ui('All stock is currently reserved. No new offers can be made.')}
                </InlineAlert>
              )}
              {listing.offerRestriction && !isOwner && Number(listing.availableQuantity) > 0 &&
                <InlineAlert tone="warning">{ui(listing.offerRestriction)}</InlineAlert>}
              {canMakeOffer && !uncertain && !showOfferForm && (
                <Button className="w-full" onClick={() => setShowOfferForm(true)}>
                  {ui("Express interest")}
                </Button>
              )}
            </Card>

            </div>
            {showOfferForm && !isOwner && (
              <Card className="space-y-3">
                <h2 className="text-base font-semibold text-ink">{ui("Make an offer")}</h2>
                <p className="text-xs text-secondary">
                  {ui("Propose your quantity and unit price in INR.")}
                </p>
                <OfferTermsForm
                  assistant={{source:{listingId:listing.id,requirementId}, version:JSON.stringify([listing.revision,listing.linkedVersion,
                    listing.availableQuantity,listing.maxOfferQuantity,listing.pricePerUnit,listing.offerRestriction]),
                    canCheckBudget:Boolean(requirementId),refresh:refreshView}}
                  unit={listing.unit}
                  disabled={uncertain || !canMakeOffer}
                  maxQuantity={listing.maxOfferQuantity}
                  initialPrice={attemptedTerms?.pricePerUnit ?? listing.pricePerUnit}
                  initialQuantity={attemptedTerms?.quantity}
                  submitLabel="Send offer"
                  isLoading={offerSubmitting}
                  error={uncertain ? null : offerError}
                  fieldErrors={offerFieldErrors}
                  onSubmit={handleOfferSubmit}
                  onCancel={() => {
                    setShowOfferForm(false);
                    setAttemptedTerms(null);
                    setOfferError(null);
                    setOfferFieldErrors({});
                  }}
                />
              </Card>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
import { DateRange } from '../components/BusinessDates';
