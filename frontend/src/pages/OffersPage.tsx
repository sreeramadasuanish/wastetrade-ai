import { translate as ui, useLanguage } from '../i18n/locale';
import { switchTab } from '../components/keyboard';
import { ActionLink } from '../components/Button';
import { obsolete } from '../services/readQueue';
import { useLiveRead, negotiation } from '../services/live';
import { useCallback, useState } from 'react';
import { TradeFilters, useTradeQuery } from '../components/TradeFilters';
import { Loader2 } from 'lucide-react';
import {
  Button,
  Card,
  InlineAlert,
  PageHeader,
  Pagination,
  StatusBadge,
  type BadgeTone,
} from '../components';
import { useAuth } from '../context/AuthContext';
import { extractErrorMessage } from '../services/api';
import { fetchOffers } from '../services/offerService';
import type { OfferStatus, PageResponse } from '../types/api';
import type { OfferDirection, OfferResponse } from '../types/negotiation';
import { formatDateTime, formatInr, formatQuantity } from '../utils/format';

const statusTone: Record<OfferStatus, BadgeTone> = {
  PENDING: 'warning',
  SUPERSEDED: 'neutral',
  ACCEPTED: 'success',
  REJECTED: 'error',
  WITHDRAWN: 'neutral',
};

const tabs: { value: OfferDirection; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'received', label: 'Received' },
  { value: 'sent', label: 'Sent' },
];

export function OffersPage() {
  useLanguage();
  const {params, page, setPage, filters, apply} = useTradeQuery();
  const direction = tabs.find(tab => tab.value === params.get('direction'))?.value ?? 'all';
  const rawRole = params.get('role');
  const role = rawRole==='supplier'||rawRole==='buyer' ? rawRole : undefined;
  const listingId = params.get('listingId') || undefined;
  const active = params.get('view') !== 'history';
  const status = params.get('status') || undefined;
  const { user } = useAuth();
  const [data, setData] = useState<PageResponse<OfferResponse> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOffers = useCallback(
    async (dir: OfferDirection, targetPage: number, signal?: AbortSignal, background = false) => {
      if (!background) setLoading(true);
      setError(null);
      try {
        const response = await fetchOffers(dir, targetPage, 12, signal, {
          ...filters, status, actionable: active || undefined, role, listingId,
        });
        if (obsolete(signal)) return;
        const last = Math.max(0, Math.ceil(response.totalElements / response.size) - 1);
        if (targetPage > last) {
          setPage(last,true);
          return;
        }
        setData(response);
      } catch (err) {
        if (obsolete(signal)) return;
        setError(extractErrorMessage(err));
      } finally {
        if (!obsolete(signal)) {
          setLoading(false);
        }
      }
    },
    [active, role, listingId, status, filters, setPage]
  );

  const refreshView = useLiveRead(params.toString(), h => {
    if (listingId && h.ids.listingId && listingId !== h.ids.listingId) return false;
    if (negotiation(h) || (h.type === 'BUSINESS_CHANGED' && filters.counterparty)) return true;
    return Boolean(data?.items.some(row =>
      (h.type === 'LISTING_CHANGED' && row.listingId === h.ids.listingId) ||
      (h.type === 'REQUIREMENT_CHANGED' && row.requirementId === h.ids.requirementId) ||
      (h.type === 'BUSINESS_CHANGED' && [row.supplierBusinessId, row.buyerBusinessId].includes(h.ids.businessId))));
  },
    (signal, background) => loadOffers(direction, page, signal, background));

  const handleTabChange = (next: OfferDirection) => {
    apply({ direction: next });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={ui("Offers")}
        description={ui("Review sent and received proposals and continue active negotiations.")}
      />

      <div
        className="flex flex-wrap gap-2 items-center"
      >
        <Button variant={active ? 'primary' : 'secondary'} aria-pressed={active} onClick={() => apply({view: 'active',status:''})}>{ui("Active negotiations")}</Button>
        <Button variant={!active ? 'primary' : 'secondary'} aria-pressed={!active} onClick={() => apply({view: 'history'})}>{ui("All history")}</Button>

      </div>
      <div
        role="tablist" onKeyDown={switchTab}
        aria-label={ui("Filter offers")}
        className="flex flex-wrap gap-2"
      >
        {tabs.map((tab) => {
          const selected = direction === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={selected} tabIndex={selected?0:-1}
              onClick={() => handleTabChange(tab.value)}
              className={`inline-flex min-h-11 items-center rounded-full border px-4 py-1.5 text-sm font-medium transition-colors cursor-pointer ${
                selected
                  ? 'border-emerald/30 bg-mint text-forest'
                  : 'border-border-subtle bg-white text-secondary hover:bg-canvas hover:text-ink'
              }`}
            >
              {active && tab.value!=='all' ? (tab.value==='received'?ui('Needs my response'):ui('Waiting for reply')) : ui(tab.label)}
            </button>
          );
        })}
      </div>

      <TradeFilters offers />

      {error && (
        <InlineAlert
          tone="error"
          title={ui("Could not load offers")}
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
          <span>{ui("Loading offers…")}</span>
        </div>
      )}

      {!loading && !error && data && data.items.length === 0 && (
        <Card className="flex flex-col items-start gap-3 py-10">
          <h2 className="text-lg font-semibold text-ink">{active ? ui('No active negotiations') : ui('No offers found')}</h2>
          <p className="text-sm text-secondary">
            {active ? ui('See All history for past or unavailable offers.') : ui('Try another direction or browse the marketplace.')}
          </p>
          <ActionLink to="/marketplace" variant="secondary">{ui("Browse marketplace")}</ActionLink>
        </Card>
      )}

      {!loading && !error && data && data.items.length > 0 && (
        <div className="space-y-4">
          {data.items.map((offer) => {
            const isSentByMe = user?.businessId === offer.createdByBusinessId;
            const counterpartyName =
              user?.businessId === offer.buyerBusinessId
                ? offer.supplierBusinessName
                : offer.buyerBusinessName;

            return (
              <Card key={offer.id} className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold text-ink">{offer.listingMaterial}</h2>
                    <StatusBadge label={ui(offer.status)} tone={statusTone[offer.status]} />
                    <StatusBadge label={isSentByMe ? ui('Sent') : ui('Received')} tone="mint" />
                  </div>
                  <p className="text-sm text-secondary">
                    {ui("With")} <strong className="font-medium text-ink">{counterpartyName}</strong> ·{' '}
                    {ui("Revision created")} {formatDateTime(offer.createdAt)}
                  </p>
                  <p className="text-sm text-ink">
                    <span className="font-medium">
                      {formatQuantity(offer.quantity, offer.listingUnit)}
                    </span>{' '}
                    {ui("at")}{' '}
                    <span className="font-semibold text-forest">
                      {formatInr(offer.pricePerUnit)} / {ui(offer.listingUnit)}
                    </span>{' '}
                    <span className="text-secondary">
                      {ui("(Total")} {formatInr(offer.totalValue)})
                    </span>
                  </p>
                  {offer.actionable && <p className="text-sm font-medium text-forest">{isSentByMe?ui('Waiting for reply'):ui('Needs my response')}</p>}
                  {offer.reason && <p className="text-sm text-secondary">{ui(offer.reason)}</p>}
                </div>

                <div className="flex shrink-0 flex-wrap gap-2">
                  {offer.dealId && (
                    <ActionLink to={`/deals/${offer.dealId}`} variant="secondary">{ui("View deal")}</ActionLink>
                  )}
                  <ActionLink state={{returnSearch:params.toString()}} to={`/offers/${offer.id}`} variant="primary">{offer.canAccept || offer.canCounter ? ui('Respond') : ui('View history')}</ActionLink>
                </div>
              </Card>
            );
          })}

          <Pagination
            page={data.page}
            size={data.size}
            totalElements={data.totalElements}
            onPageChange={setPage}
          />
        </div>
      )}
    </div>
  );
}
