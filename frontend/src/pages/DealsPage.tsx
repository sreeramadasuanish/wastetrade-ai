import { obsolete } from '../services/readQueue';
import { useLiveRead, trade } from '../services/live';
import { useCallback, useState } from 'react';
import { TradeFilters, useTradeQuery } from '../components/TradeFilters';
import { Link } from 'react-router-dom';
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
import { fetchDeals } from '../services/dealService';
import type { DealStatus, PageResponse } from '../types/api';
import type { DealResponse } from '../types/negotiation';
import { formatDateTime, formatInr, formatQuantity } from '../utils/format';

const statusTone: Record<DealStatus, BadgeTone> = {
  CONFIRMED: 'warning',
  COMPLETED: 'success',
  CANCELLED: 'neutral',
};

export function DealsPage() {
  const {params, page, setPage, filters, apply} = useTradeQuery();
  const rawStatus = params.get('status') ?? 'CONFIRMED';
  const status = rawStatus === 'CONFIRMED' || rawStatus === 'COMPLETED' || rawStatus === 'CANCELLED' ? rawStatus : undefined;
  const rawRole = params.get('role');
  const role = rawRole === 'supplier' || rawRole === 'buyer' ? rawRole : undefined;
  const { user } = useAuth();
  const [data, setData] = useState<PageResponse<DealResponse> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDeals = useCallback(async (targetPage: number, signal?: AbortSignal, background = false) => {
    if (!background) setLoading(true);
    setError(null);
    try {
      const response = await fetchDeals(targetPage, 12, signal, status, role, filters);
      if (obsolete(signal)) return;
      const last = Math.max(0, Math.ceil(response.totalElements / response.size) - 1);
      if (targetPage > last) { setPage(last,true); return; }
      setData(response);
    } catch (err) {
      if (obsolete(signal)) return;
      setError(extractErrorMessage(err));
    } finally {
      if (!obsolete(signal)) {
        setLoading(false);
      }
    }
  }, [role, status, filters, setPage]);

  const refreshView = useLiveRead(params.toString(), h => trade(h) || (h.type==='BUSINESS_CHANGED' && !!filters.counterparty) || Boolean(data?.items.some(deal =>
    (h.type === 'LISTING_CHANGED' && deal.listingId === h.ids.listingId) ||
    (h.type === 'BUSINESS_CHANGED' && [deal.supplierBusinessId, deal.buyerBusinessId].includes(h.ids.businessId)))),
    (signal, background) => loadDeals(page, signal, background));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Deals"
        description="Track confirmed, completed, and cancelled agreements."
      />

      <div className="flex flex-wrap gap-2" aria-label="Filter deals">
        {([
          [undefined, 'All history'], ['CONFIRMED', 'Confirmed'], ['COMPLETED', 'Completed'], ['CANCELLED', 'Cancelled'],
        ] as const).map(([value, label]) => (
          <Button key={label} variant={status === value ? 'primary' : 'secondary'}
            aria-pressed={status === value} onClick={() => {
              apply({status:value || 'ALL'});
            }}>{label}</Button>
        ))}
      </div>

      <TradeFilters />

      {error && (
        <InlineAlert
          tone="error"
          title="Could not load deals"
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
          <span>Loading deals…</span>
        </div>
      )}

      {!loading && !error && data && data.items.length === 0 && (
        <Card className="flex flex-col items-start gap-3 py-10">
          <h2 className="text-lg font-semibold text-ink">No deals in this view</h2>
          <p className="text-sm text-secondary">
            Try another status or clear your filters.
          </p>
          <Link to="/offers">
            <Button variant="secondary">View offers</Button>
          </Link>
        </Card>
      )}

      {!loading && !error && data && data.items.length > 0 && (
        <div className="space-y-4">
          {data.items.map((deal) => {
            const roleLabel =
              user?.businessId === deal.buyerBusinessId ? 'Buyer' : 'Supplier';
            const counterpartyName =
              user?.businessId === deal.buyerBusinessId
                ? deal.supplierBusinessName
                : deal.buyerBusinessName;

            return (
              <Card
                key={deal.id}
                className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold text-ink">{deal.listingMaterial}</h2>
                    <StatusBadge label={deal.status} tone={statusTone[deal.status]} />
                    <StatusBadge label={roleLabel} tone="mint" />
                  </div>
                  <p className="text-sm text-secondary">
                    With <strong className="font-medium text-ink">{counterpartyName}</strong> ·
                    Confirmed {formatDateTime(deal.createdAt)}
                    {deal.status !== 'CONFIRMED' && <span className="block">{deal.status==='CANCELLED'?'Cancelled':'Completed'} {formatDateTime(deal.updatedAt)}</span>}
                  </p>
                  <p className="text-sm text-ink">
                    <span className="font-medium">
                      {formatQuantity(deal.quantity, deal.listingUnit)}
                    </span>{' '}
                    at{' '}
                    <span className="font-semibold text-forest">
                      {formatInr(deal.pricePerUnit)} / {deal.listingUnit}
                    </span>{' '}
                    <span className="text-secondary">
                      (Total {formatInr(deal.totalValue)})
                    </span>
                  </p>
                </div>

                <Link state={{returnSearch:params.toString()}} to={`/deals/${deal.id}`} className="shrink-0">
                  <Button variant={deal.status === 'CONFIRMED' ? 'primary' : 'secondary'}>
                    View deal
                  </Button>
                </Link>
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
