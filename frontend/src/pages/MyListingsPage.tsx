import { translate as ui, useLanguage } from '../i18n/locale';
import { useToast } from '../context/ToastContext';
import { DocumentLink } from '../components/DocumentImport';
import { InventoryHeading, ItemNotes } from '../components/InventorySummary';
import { ActionLink } from '../components/Button';
import { obsolete } from '../services/readQueue';
import { useLiveRead } from '../services/live';
import { useAuth } from '../context/AuthContext';
import { useCallback, useState } from 'react';
import { FilterBar, useInventoryQuery } from '../components/FilterBar';
import { Plus, Loader2 } from 'lucide-react';
import {
  Button,
  Card,
  ConfirmDialog,
  InlineAlert,
  PageHeader,
  Pagination,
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
import type { PageResponse } from '../types/api';
import type { ListingResponse } from '../types/trade';
import { formatInr, formatQuantity } from '../utils/format';


type PendingAction =
  | { type: 'publish'; listing: ListingResponse }
  | { type: 'close'; listing: ListingResponse }
  | { type: 'delete'; listing: ListingResponse };

export function MyListingsPage() {
  useLanguage();
  const notify = useToast();
  const {query, page, setPage} = useInventoryQuery();
  const { user } = useAuth();
  const [data, setData] = useState<PageResponse<ListingResponse> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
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
    try {
      await changePublication(listing.id, action);
      notify(action === 'pause' ? 'listingPaused' : 'listingResumed', listing.id);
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
    try {
      if (type === 'publish') {
        await publishListing(listing.id);
        notify('listingPublished', listing.id);
      } else if (type === 'close') {
        await closeListing(listing.id);
        notify('listingClosed', listing.id);
      } else {
        await deleteListingDraft(listing.id);
        notify('listingDeleted', listing.id);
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
        title={ui("My Listings")}
        description={ui("Manage published stock, drafts and listing history.")}
        action={
          <div className="flex flex-wrap gap-2">
            <DocumentLink target="LISTING" />
            <ActionLink to="/listings/new" variant="primary"><Plus className="h-4 w-4" />{ui("Create listing")}</ActionLink>
          </div>
        }
      />

      <FilterBar kind="listing" />
      {error && (
        <InlineAlert
          tone="error"
          action={
            <Button variant="secondary" onClick={() => void refreshView()}>
              {ui("Retry")}
            </Button>
          }
        >
          {ui(error)}
        </InlineAlert>
      )}

      {loading && (
        <div role="status" className="flex items-center gap-2 py-12 text-sm text-secondary">
          <Loader2 className="h-5 w-5 animate-spin text-forest" aria-hidden="true" />
          <span>{ui("Loading your listings…")}</span>
        </div>
      )}

      {!loading && data && data.items.length === 0 && (
        <Card className="flex flex-col items-start gap-3 py-10">
          <h2 className="text-lg font-semibold text-ink">{ui("No listings in this view")}</h2>
          <p className="text-sm text-secondary">{ui("Adjust filters or choose All to review your listings.")}</p>
          <ActionLink to="/listings/new" variant="primary"><Plus className="h-4 w-4" />{ui("Create listing")}</ActionLink>
        </Card>
      )}

      {!loading && data && data.items.length > 0 && (
        <>
          <div className="discovery-grid">
            {data.items.map((listing) => (
              <Card key={listing.id} padded={false} className="material-card flex flex-col overflow-hidden">
                <ListingImage category={listing.category}
                  listingId={listing.id}
                  hasImage={listing.hasImage}
                  alt={listing.material}
                  version={listing.imageVersion ?? listing.updatedAt}
                />
                <div className="flex flex-1 flex-col gap-3 p-4">
                  <InventoryHeading item={listing}/>

                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-border-subtle pt-3 text-sm">
                    <span className="font-medium text-ink">
                      {Number(listing.remainingQuantity) === 0 ? ui('Exhausted')
                        : Number(listing.availableQuantity) === 0 ? ui('Fully reserved')
                        : listing.eligibility.eligible ? ui('Available now') : ui('Unavailable for purchase')}
                    </span>
                    <span className="font-semibold text-forest">
                      {formatInr(listing.pricePerUnit)} / {ui(listing.unit)}
                    </span>
                  </div>

                  <p className="text-sm text-secondary">
                    {ui("Remaining")} {formatQuantity(listing.remainingQuantity, listing.unit)} {ui("· Reserved")} {formatQuantity(listing.reservedQuantity, listing.unit)} {ui("· Available (unreserved)")} {formatQuantity(listing.availableQuantity, listing.unit)}
                  </p>
                  {listing.status === 'DRAFT' && Number(listing.remainingQuantity) === 0 && (
                    <p className="text-xs text-secondary">{ui("Add stock before publishing.")}</p>
                  )}
                  <ItemNotes item={listing}/>
                  <div className="mt-auto flex flex-wrap gap-2 pt-2">
                    <ActionLink to={'/listings/'+listing.id}>{ui("View details")}</ActionLink>
                    {listing.status !== 'CLOSED' && listing.status !== 'REMOVED' && (
                      <ActionLink to={'/listings/'+listing.id+'/edit'}>{ui("Edit")}</ActionLink>
                    )}
                    {listing.status === 'DRAFT' && (
                      <>
                        <Button
                          onClick={() => setPendingAction({ type: 'publish', listing })}
                          disabled={actionBusyId === listing.id || Number(listing.remainingQuantity) === 0}
                        >
                          {ui("Publish")}
                        </Button>
                        <Button
                          variant="ghost"
                          onClick={() => setPendingAction({ type: 'delete', listing })}
                          disabled={actionBusyId === listing.id}
                        >
                          {ui("Delete")}
                        </Button>
                      </>
                    )}
                    {(listing.status === 'ACTIVE' || listing.status === 'PAUSED') && (
                      <Button
                        variant="secondary"
                        isLoading={actionBusyId === listing.id}
                        onClick={() => void handleTogglePause(listing)}
                      >
                        {listing.status === 'ACTIVE' ? ui('Pause') : ui('Resume')}
                      </Button>
                    )}
                    {listing.status !== 'CLOSED' && listing.status !== 'REMOVED' && (
                      <Button
                        variant="ghost"
                        onClick={() => setPendingAction({ type: 'close', listing })}
                        disabled={actionBusyId === listing.id}
                      >
                        {ui("Close")}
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
            ? ui('Publish listing')
            : pendingAction?.type === 'close'
              ? ui('Close listing')
              : ui('Delete draft listing')
        }
        description={
          pendingAction?.type === 'publish'
            ? ui("Publish \"") + pendingAction.listing.material + ui("\" so buyers can discover it?")
            : pendingAction?.type === 'close'
              ? ui("Close \"") + pendingAction.listing.material + ui("\"? Closed listings cannot be reopened.")
              : ui("Permanently delete draft \"") + pendingAction?.listing.material + "\"?"
        }
        confirmLabel={
          pendingAction?.type === 'publish'
            ? ui('Publish')
            : pendingAction?.type === 'close'
              ? ui('Close listing')
              : ui('Delete draft')
        }
        destructive={pendingAction?.type === 'delete'}
        isLoading={Boolean(pendingAction && actionBusyId === pendingAction.listing.id)}
        onConfirm={() => void executePendingAction()}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
}
