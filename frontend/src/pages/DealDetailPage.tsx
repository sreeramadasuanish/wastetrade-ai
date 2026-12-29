import { categoryName } from '../utils/categories';
import { translate as ui, useLanguage } from '../i18n/locale';
import { useToast } from '../context/ToastContext';
import { ActionLink } from '../components/Button';
import { ReadingControls } from '../components/ReadingControls';
import { obsolete } from '../services/readQueue';
import { useLiveRead } from '../services/live';
import { useCallback, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2 } from 'lucide-react';
import {
  Button,
  Card,
  ConfirmDialog,
  InlineAlert,
  PageHeader,
  StatusBadge,
  type BadgeTone,
} from '../components';
import { extractErrorMessage, uncertainMutation } from '../services/api';
import { cancelDeal, completeDeal, fetchDeal } from '../services/dealService';
import type { DealStatus } from '../types/api';
import type { DealResponse } from '../types/negotiation';
import { formatDateTime, formatInr, formatQuantity } from '../utils/format';

const statusTone: Record<DealStatus, BadgeTone> = {
  CONFIRMED: 'warning',
  COMPLETED: 'success',
  CANCELLED: 'neutral',
};

type DealAction = 'complete' | 'cancel' | null;

export function DealDetailPage() {
  const { id } = useParams<{ id: string }>();
  return id ? <Trade key={id} id={id} /> : null;
}

function Trade({ id }: {id: string}) {
  useLanguage();
  const notify = useToast();
  const {state} = useLocation();
  const [notice, setNotice] = useState<string | null>(null);
  const [deal, setDeal] = useState<DealResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<DealAction>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const loadDeal = useCallback(async (dealId: string, signal?: AbortSignal, background = false) => {
    if (!background) setLoading(true);
    setError(null);
    try {
      const data = await fetchDeal(dealId, signal);
      if (!obsolete(signal)) {
        if (data.status !== 'CONFIRMED') setPendingAction(null);
        setDeal(data);
      }
    } catch (err) {
      if (obsolete(signal)) return;
      setError(extractErrorMessage(err));
    } finally {
      if (!obsolete(signal)) {
        setLoading(false);
      }
    }
  }, []);

  const refreshView = useLiveRead(id, h => h.ids.dealId === id ||
    (h.type === 'LISTING_CHANGED' && h.ids.listingId === deal?.listingId) ||
    (h.type === 'BUSINESS_CHANGED' && [deal?.supplierBusinessId, deal?.buyerBusinessId].includes(h.ids.businessId)),
    (signal, background) => loadDeal(id, signal, background));

  const executeAction = async () => {
    if (!deal || !pendingAction || actionBusy || error || deal.status !== 'CONFIRMED') return;
    setNotice(null);
    setActionBusy(true);
    setError(null);
    try {
      const updated =
        pendingAction === 'complete'
          ? await completeDeal(deal.id)
          : await cancelDeal(deal.id);
      setDeal(updated);
      setPendingAction(null);
      notify(pendingAction === 'complete' ? 'dealCompleted' : 'dealCancelled', deal.id);
    } catch (err) {
      setPendingAction(null);
      setNotice(uncertainMutation(err)
        ? 'Submission not confirmed. Review current deal status before taking another action.'
        : extractErrorMessage(err));
      await refreshView();
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={deal?.listingMaterial ?? ui('Deal details')}
        description={deal ? `${deal.buyerBusinessName} ↔ ${deal.supplierBusinessName}` : undefined}
        action={
          <div className="flex flex-wrap gap-2">
            <ActionLink to={{pathname:"/deals", search:state?.returnSearch || ""}} variant="secondary"><ArrowLeft className="h-4 w-4" />{ui("Back to Deals")}</ActionLink>
            {deal && (
              <ActionLink to={`/offers/${deal.offerId}`} variant="secondary">{ui("Negotiation history")}</ActionLink>
            )}
          </div>
        }
      />

      {notice && <InlineAlert tone="warning">{ui(notice)}</InlineAlert>}

      {loading && (
        <div role="status" className="flex items-center gap-2 py-12 text-sm text-secondary">
          <Loader2 className="h-5 w-5 animate-spin text-forest" aria-hidden="true" />
          <span>{ui("Loading deal details…")}</span>
        </div>
      )}

      {!loading && error && (
        <InlineAlert
          tone="error"
          title={ui("Could not update deal")}
          action={
            id ? (
              <Button variant="secondary" onClick={() => void refreshView()}>
                {ui("Retry")}
              </Button>
            ) : undefined
          }
        >
          {ui(error)}
        </InlineAlert>
      )}

      {!loading && deal && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="space-y-4 lg:col-span-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-ink">{ui("Agreed terms")}</h2>
              <StatusBadge label={ui(deal.status)} tone={statusTone[deal.status]} />
            </div>

            <dl className="grid grid-cols-1 gap-4 border-t border-border-subtle pt-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-secondary">{ui("Material")}</dt>
                <dd className="mt-1 font-medium text-ink">{deal.listingMaterial}</dd>
              </div>
              <div>
                <dt className="text-secondary">{ui("Category")}</dt>
                <dd className="mt-1 font-medium text-ink">{ui(categoryName(deal.listingCategory))}</dd>
              </div>
              <div>
                <dt className="text-secondary">{ui("Agreed quantity")}</dt>
                <dd className="mt-1 font-medium text-ink">
                  {formatQuantity(deal.quantity, deal.listingUnit)}
                </dd>
              </div>
              <div>
                <dt className="text-secondary">{ui("Agreed unit price")}</dt>
                <dd className="mt-1 font-semibold text-forest">
                  {formatInr(deal.pricePerUnit)} / {ui(deal.listingUnit)}
                </dd>
              </div>
              <div>
                <dt className="text-secondary">{ui("Total value")}</dt>
                <dd className="mt-1 text-lg font-semibold text-forest">
                  {formatInr(deal.totalValue)}
                </dd>
              </div>
              <div>
                <dt className="text-secondary">{ui("Listing status")}</dt>
                <dd className="mt-1 font-medium text-ink">{ui(deal.listingStatus)}</dd>
              </div>
              <div>
                <dt className="text-secondary">{ui("Supplier")}</dt>
                <dd className="mt-1">
                  <Link
                    to={`/businesses/${deal.supplierBusinessId}`}
                    className="font-medium text-forest hover:underline"
                  >
                    {deal.supplierBusinessName}
                  </Link>
                </dd>
              </div>
              <div>
                <dt className="text-secondary">{ui("Buyer")}</dt>
                <dd className="mt-1">
                  <Link
                    to={`/businesses/${deal.buyerBusinessId}`}
                    className="font-medium text-forest hover:underline"
                  >
                    {deal.buyerBusinessName}
                  </Link>
                </dd>
              </div>
              <div>
                <dt className="text-secondary">{ui("Confirmed at")}</dt>
                <dd className="mt-1 text-ink">{formatDateTime(deal.createdAt)}</dd>
              </div>
              <div>
                <dt className="text-secondary">{deal.status==='CANCELLED'?ui('Cancelled at'):deal.status==='COMPLETED'?ui('Completed at'):ui('Last updated')}</dt>
                <dd className="mt-1 text-ink">{formatDateTime(deal.updatedAt)}</dd>
              </div>
            </dl>
            <ReadingControls source={{kind:'DEAL',id:deal.id,version:deal.updatedAt+'|'+deal.status}} />

            {!error && deal.status === 'CONFIRMED' && (
              <div className="flex flex-wrap gap-2 border-t border-border-subtle pt-4">
                <Button onClick={() => setPendingAction('complete')}>{ui("Mark completed")}</Button>
                <Button variant="danger" onClick={() => setPendingAction('cancel')}>
                  {ui("Cancel deal")}
                </Button>
              </div>
            )}
          </Card>

          <Card className="space-y-4">
            <h2 className="text-base font-semibold text-ink">{ui("Listing stock summary")}</h2>
            <dl className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-secondary">{ui("Available stock")}</dt>
                <dd className="font-semibold text-forest">
                  {formatQuantity(deal.availableQuantity, deal.listingUnit)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-secondary">{ui("Reserved (confirmed)")}</dt>
                <dd className="font-medium text-ink">
                  {formatQuantity(deal.reservedQuantity, deal.listingUnit)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-secondary">{ui("Remaining stock")}</dt>
                <dd className="font-medium text-ink">
                  {formatQuantity(deal.remainingQuantity, deal.listingUnit)}
                </dd>
              </div>
            </dl>
            {deal.listingDiscoverable && <ActionLink to={`/listings/${deal.listingId}`} variant="secondary" className="w-full">{ui("View listing")}</ActionLink>}
          </Card>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingAction)}
        title={pendingAction === 'complete' ? ui('Complete deal') : ui('Cancel deal')}
        description={
          pendingAction === 'complete' && deal
            ? ui("Confirm completion of ") + formatQuantity(deal.quantity, deal.listingUnit) + ui("? Remaining stock will be reduced permanently.")
            : ui('Cancel this confirmed deal? Reserved stock will be released back to available quantity.')
        }
        confirmLabel={pendingAction === 'complete' ? ui('Complete deal') : ui('Cancel deal')}
        destructive={pendingAction === 'cancel'}
        isLoading={actionBusy}
        onConfirm={() => void executeAction()}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
}
