import { obsolete } from '../services/readQueue';
import { useLiveRead } from '../services/live';
import { useAuth } from '../context/AuthContext';
import { useCallback, useState } from 'react';
import { FilterBar, useInventoryQuery } from '../components/FilterBar';
import { Link } from 'react-router-dom';
import { Plus, Loader2 } from 'lucide-react';
import {
  Button,
  Card,
  ConfirmDialog,
  InlineAlert,
  PageHeader,
  Pagination,
  StatusBadge,
  type BadgeTone,
} from '../components';
import { ListingImage } from '../components/ListingImage';
import { extractErrorMessage } from '../services/api';
import {
  closeListing,
  deleteListingDraft,
  fetchMyListings,
  publishListing,
  changePublication,
} from '../services/listingService';
import type { ListingStatus, PageResponse } from '../types/api';
import type { ListingResponse } from '../types/trade';
import { formatInr, formatQuantity } from '../utils/format';

const statusTone: Record<ListingStatus, BadgeTone> = {
  DRAFT: 'neutral',
  ACTIVE: 'success',
  PAUSED: 'warning',
  CLOSED: 'neutral',
  REMOVED: 'error',
};

type PendingAction =
  | { type: 'publish'; listing: ListingResponse }
  | { type: 'close'; listing: ListingResponse }
  | { type: 'delete'; listing: ListingResponse };

export function MyListingsPage() {
  const {query, page, setPage} = useInventoryQuery();
  const { user } = useAuth();
  const [data, setData] = useState<PageResponse<ListingResponse> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);

  const loadListings = useCallback(async (targetPage: number, signal?: AbortSignal, background = false) => {
    if (!background) setLoading(true);
    setError(null);
    try {
      const response = await fetchMyListings(targetPage, 12, undefined, signal, query);
      if (obsolete(signal)) return;
      const lastPage = Math.max(0, Math.ceil(response.totalElements / response.size) - 1);
      if (targetPage > lastPage) {
        if (!background) setData(null);
        setPage(lastPage, true);
        return;
      }
      setPendingAction(current => {
        if (!current) return null;
        const next = response.items.find(row => row.id === current.listing.id);
        return JSON.stringify(next) === JSON.stringify(current.listing) ? current : null;
      });
      setData(response);
    } catch (err) {
      if (obsolete(signal)) return;
      if (!background) setData(null);
      setError(extractErrorMessage(err));
    } finally {
      if (!obsolete(signal)) setLoading(false);
    }
  }, [query, setPage]);

  const refreshView = useLiveRead(query, h => h.ids.businessId === user?.businessId && ['LISTING_CHANGED','DRAFT_CHANGED','BUSINESS_CHANGED'].includes(h.type),
    (signal, background) => loadListings(page, signal, background));

  const handleTogglePause = async (listing: ListingResponse) => {
    const action = listing.status === 'ACTIVE' ? 'pause' : 'resume';
    setActionBusyId(listing.id);
    setError(null);
    setFeedback(null);
    try {
      await changePublication(listing.id, action);
      setFeedback(action === 'pause' ? 'Listing paused.' : 'Listing resumed.');
      await refreshView();
    } catch (err) {
      await refreshView();
      setError(extractErrorMessage(err));
    } finally {
      setActionBusyId(null);
    }
  };

  const executePendingAction = async () => {
    if (!pendingAction) return;
    const { type, listing } = pendingAction;
    setActionBusyId(listing.id);
    setError(null);
    setFeedback(null);
    try {
      if (type === 'publish') {
        await publishListing(listing.id);
        setFeedback('Listing published.');
      } else if (type === 'close') {
        await closeListing(listing.id);
        setFeedback('Listing closed.');
      } else {
        await deleteListingDraft(listing.id);
        setFeedback('Draft listing deleted.');
      }
      setPendingAction(null);
      await refreshView();
    } catch (err) {
      setPendingAction(null);
      await refreshView();
      setError(extractErrorMessage(err));
    } finally {
      setActionBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Listings"
        description="Manage published stock, drafts and listing history."
        action={
          <Link to="/listings/new">
            <Button icon={<Plus className="h-4 w-4" />}>Create listing</Button>
          </Link>
        }
      />

      <FilterBar kind="listing" />
      {feedback && <InlineAlert tone="success">{feedback}</InlineAlert>}
      {error && (
        <InlineAlert
          tone="error"
          action={
            <Button variant="secondary" onClick={() => void refreshView()}>
              Retry
            </Button>
          }
        >
          {error}
        </InlineAlert>
      )}

      {loading && (
        <div role="status" className="flex items-center gap-2 py-12 text-sm text-secondary">
          <Loader2 className="h-5 w-5 animate-spin text-forest" aria-hidden="true" />
          <span>Loading your listings…</span>
        </div>
      )}

      {!loading && data && data.items.length === 0 && (
        <Card className="flex flex-col items-start gap-3 py-10">
          <h2 className="text-lg font-semibold text-ink">No listings in this view</h2>
          <p className="text-sm text-secondary">Adjust filters or choose All to review your listings.</p>
          <Link to="/listings/new">
            <Button icon={<Plus className="h-4 w-4" />}>Create listing</Button>
          </Link>
        </Card>
      )}

      {!loading && data && data.items.length > 0 && (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {data.items.map((listing) => (
              <Card key={listing.id} padded={false} className="flex flex-col overflow-hidden">
                <ListingImage
                  listingId={listing.id}
                  hasImage={listing.hasImage}
                  alt={listing.material}
                  version={listing.imageVersion ?? listing.updatedAt}
                />
                <div className="flex flex-1 flex-col gap-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-medium uppercase tracking-wide text-secondary">
                        {listing.category} · Grade {listing.quality}
                      </p>
                      <h2 className="truncate text-base font-semibold text-ink">
                        {listing.material}
                      </h2>
                    </div>
                    <StatusBadge label={listing.status === 'ACTIVE' ? 'Published' : listing.status} tone={statusTone[listing.status]} />
                  </div>

                  <p className="truncate text-sm text-secondary">{listing.location}</p>
                  <DateRange eligibility={listing.eligibility} start={listing.availableFrom} end={listing.availableUntil} />

                  <div className="flex items-baseline justify-between gap-2 border-t border-border-subtle pt-3 text-sm">
                    <span className="font-medium text-ink">
                      {Number(listing.remainingQuantity) === 0 ? 'Exhausted'
                        : Number(listing.availableQuantity) === 0 ? 'Fully reserved'
                        : listing.eligibility.eligible ? 'Available now' : 'Unavailable for purchase'}
                    </span>
                    <span className="font-semibold text-forest">
                      {formatInr(listing.pricePerUnit)} / {listing.unit}
                    </span>
                  </div>

                  <p className="text-sm text-secondary">
                    Remaining {formatQuantity(listing.remainingQuantity, listing.unit)} · Reserved {formatQuantity(listing.reservedQuantity, listing.unit)} · Available (unreserved) {formatQuantity(listing.availableQuantity, listing.unit)}
                  </p>
                  {listing.status === 'DRAFT' && Number(listing.remainingQuantity) === 0 && (
                    <p className="text-xs text-secondary">Add stock before publishing.</p>
                  )}
                  <div className="mt-auto flex flex-wrap gap-2 pt-2">
                    <Link to={`/listings/${listing.id}`}>
                      <Button variant="secondary">View</Button>
                    </Link>
                    {listing.status !== 'CLOSED' && listing.status !== 'REMOVED' && (
                      <Link to={`/listings/${listing.id}/edit`}>
                        <Button variant="secondary">Edit</Button>
                      </Link>
                    )}
                    {listing.status === 'DRAFT' && (
                      <>
                        <Button
                          onClick={() => setPendingAction({ type: 'publish', listing })}
                          disabled={actionBusyId === listing.id || Number(listing.remainingQuantity) === 0}
                        >
                          Publish
                        </Button>
                        <Button
                          variant="ghost"
                          onClick={() => setPendingAction({ type: 'delete', listing })}
                          disabled={actionBusyId === listing.id}
                        >
                          Delete
                        </Button>
                      </>
                    )}
                    {(listing.status === 'ACTIVE' || listing.status === 'PAUSED') && (
                      <Button
                        variant="secondary"
                        isLoading={actionBusyId === listing.id}
                        onClick={() => void handleTogglePause(listing)}
                      >
                        {listing.status === 'ACTIVE' ? 'Pause' : 'Resume'}
                      </Button>
                    )}
                    {listing.status !== 'CLOSED' && listing.status !== 'REMOVED' && (
                      <Button
                        variant="ghost"
                        onClick={() => setPendingAction({ type: 'close', listing })}
                        disabled={actionBusyId === listing.id}
                      >
                        Close
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            ))}
          </div>

          <Pagination
            page={data.page}
            size={data.size}
            totalElements={data.totalElements}
            onPageChange={setPage}
          />
        </>
      )}

      <ConfirmDialog
        open={Boolean(pendingAction)}
        title={
          pendingAction?.type === 'publish'
            ? 'Publish listing'
            : pendingAction?.type === 'close'
              ? 'Close listing'
              : 'Delete draft listing'
        }
        description={
          pendingAction?.type === 'publish'
            ? `Publish "${pendingAction.listing.material}" so buyers can discover it?`
            : pendingAction?.type === 'close'
              ? `Close "${pendingAction.listing.material}"? Closed listings cannot be reopened.`
              : `Permanently delete draft "${pendingAction?.listing.material}"?`
        }
        confirmLabel={
          pendingAction?.type === 'publish'
            ? 'Publish'
            : pendingAction?.type === 'close'
              ? 'Close listing'
              : 'Delete draft'
        }
        destructive={pendingAction?.type === 'delete'}
        isLoading={Boolean(pendingAction && actionBusyId === pendingAction.listing.id)}
        onConfirm={() => void executePendingAction()}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
}
import { DateRange } from '../components/BusinessDates';
