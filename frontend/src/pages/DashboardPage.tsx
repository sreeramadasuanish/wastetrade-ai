import { translate as ui, useLanguage } from '../i18n/locale';
import { switchTab } from '../components/keyboard';
import { ActionLink } from '../components/Button';
import { ItemNotes } from '../components/InventorySummary';
import { DashboardInsightsPanel } from '../components/Discovery';
import { BusinessReports } from '../components/BusinessReports';
import { obsolete } from '../services/readQueue';
import { useAuth } from '../context/AuthContext';
import { useLiveRead, market, demand, negotiation } from '../services/live';
import { useCallback, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeftRight,
  ClipboardList,
  Handshake,
  Loader2,
  Package,
  Plus,
  Sparkles,
} from 'lucide-react';
import { Button, Card, InlineAlert, PageHeader, StatusBadge } from '../components';
import { extractErrorMessage } from '../services/api';
import { fetchDashboard } from '../services/dashboardService';
import type { DashboardResponse } from '../types/dashboard';
import { formatDateTime, formatInr, formatQuantity } from '../utils/format';

type DashboardView = 'supplier' | 'buyer';

export function DashboardPage() {
  useLanguage();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const view: DashboardView = params.get('view') === 'buyer' ? 'buyer' : 'supplier';
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async (signal?: AbortSignal, background = false) => {
    if (!background) setLoading(true);
    setError(null);
    try {
      const response = await fetchDashboard(signal);
      if (obsolete(signal)) return;
      setData(response);
      // Default to buyer view when the business has buyer activity and no listings yet
      if (
        !background && response.supplier.totalListings === 0 &&
        response.buyer.activeRequirements > 0
      ) {
        setParams(current => {
          if (!current.has('view')) current.set('view', 'buyer');
          return current;
        }, { replace: true });
      }
    } catch (err) {
      if (obsolete(signal)) return;
      setError(extractErrorMessage(err));
    } finally {
      if (!obsolete(signal)) {
        setLoading(false);
      }
    }
  }, [setParams]);

  const refreshView = useLiveRead(null, h => demand(h) || negotiation(h) ||
    (h.ids.businessId === user?.businessId && (market(h) || h.type === 'DRAFT_CHANGED')) ||
    (market(h) && (!data || data.buyer.activeRequirements > 0 || h.type === 'BUSINESS_CHANGED')),
    (signal, background) => loadDashboard(signal, background));

  const primaryAction =
    view === 'supplier' ? (
      <ActionLink to="/listings/new" variant="primary"><Plus className="h-4 w-4" />{ui("Create listing")}</ActionLink>
    ) : (
      <ActionLink to="/requirements/new" variant="primary"><Plus className="h-4 w-4" />{ui("Create requirement")}</ActionLink>
    );

  return (
    <div className="space-y-6">
      <PageHeader
        title={ui("Dashboard")}
        description={ui("Track your business listings, requirements, offers, and deals.")}
        action={primaryAction}
      />

      {/* Supplier / Buyer view switcher */}
      <div
        role="tablist"
        aria-label={ui("Dashboard view")}
        onKeyDown={switchTab}
        className="flex flex-wrap gap-2"
      >
        <button
          type="button"
          role="tab"
          aria-selected={view === 'supplier'} tabIndex={view==='supplier'?0:-1}
          onClick={() => setParams(current => { current.set('view', 'supplier'); return current; })}
          className={`inline-flex min-h-11 items-center rounded-full border px-4 py-1.5 text-sm font-medium transition-colors cursor-pointer ${
            view === 'supplier'
              ? 'border-forest bg-forest text-white'
              : 'border-border-subtle bg-white text-secondary hover:bg-canvas hover:text-ink'
          }`}
        >
          {ui("Supplier view")}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === 'buyer'} tabIndex={view==='buyer'?0:-1}
          onClick={() => setParams(current => { current.set('view', 'buyer'); return current; })}
          className={`inline-flex min-h-11 items-center rounded-full border px-4 py-1.5 text-sm font-medium transition-colors cursor-pointer ${
            view === 'buyer'
              ? 'border-forest bg-forest text-white'
              : 'border-border-subtle bg-white text-secondary hover:bg-canvas hover:text-ink'
          }`}
        >
          {ui("Buyer view")}
        </button>
      </div>

      {error && (
        <InlineAlert
          tone="error"
          title={ui("Could not load dashboard")}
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
          <span>{ui("Loading your dashboard…")}</span>
        </div>
      )}


      {!loading && data && view === 'supplier' && (
        <div className="space-y-6">
          {/* At most 4 summary cards */}
          <div className="metrics grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card className="h-full space-y-2">
              <Link to="/listings?view=all" className="block rounded-[12px]">
                <div className="flex items-center justify-between text-sm text-secondary">
                  <span>{ui("All owned listings")}</span>
                  <Package className="h-4 w-4 text-emerald" aria-hidden="true" />
                </div>
                <p className="mt-2 text-2xl font-semibold text-ink">{data.supplier.totalListings}</p>
              </Link>
              <Link to="/listings?view=active" className="block text-sm text-forest underline">
                {data.supplier.ownerActiveListings} {ui("active · Includes fully reserved")}
              </Link>
              <Link to="/listings?scope=published" className="text-xs text-forest underline">
                {data.supplier.activeListings} {ui("published · Includes zero availability")}
              </Link>
            </Card>

            <div>
              <Card className="h-full transition-colors hover:border-emerald/50">
                <div className="flex items-center justify-between text-sm text-secondary">
                  <Link to="/listings?scope=available" className="underline">{ui("Available stock")}</Link>
                  <Package className="h-4 w-4 text-emerald" aria-hidden="true" />
                </div>
                {data.supplier.availableQuantityByUnit.length === 0 ? (
                  <p className="mt-2 text-2xl font-semibold text-ink">0</p>
                ) : (
                  <ul className="mt-2 space-y-1">
                    {data.supplier.availableQuantityByUnit.map((entry) => (
                      <li key={entry.unit} className="text-base font-semibold text-ink">
                        <Link className="underline" to={`/listings?scope=available&unit=${entry.unit}`}>{formatQuantity(entry.availableQuantity, entry.unit)}</Link>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-1 text-xs text-secondary">{ui("Grouped by unit")}</p>
              </Card>
            </div>

            <Link to="/offers?view=active&direction=received&role=supplier" className="block rounded-[12px]">
              <Card className="h-full transition-colors hover:border-emerald/50">
                <div className="flex items-center justify-between text-sm text-secondary">
                  <span>{ui("Pending offers")}</span>
                  <ArrowLeftRight className="h-4 w-4 text-emerald" aria-hidden="true" />
                </div>
                <p className="mt-2 text-2xl font-semibold text-ink">
                  {data.supplier.receivedPendingOffers}
                </p>
                <p className="mt-1 text-xs text-secondary">{ui("Received and awaiting reply")}</p>
              </Card>
            </Link>

            <Card className="h-full space-y-2">
              <Link to="/deals?status=CONFIRMED&role=supplier" className="block rounded-[12px]">
                <div className="flex items-center justify-between text-sm text-secondary">
                  <span>{ui("Active deals")}</span>
                  <Handshake className="h-4 w-4 text-emerald" aria-hidden="true" />
                </div>
                <p className="mt-2 text-2xl font-semibold text-ink">{data.supplier.confirmedDeals}</p>
              </Link>
              <Link to="/deals?status=COMPLETED&role=supplier" className="text-xs text-forest underline">
                {data.supplier.completedDeals} {ui("completed deals · View history")}
              </Link>
              <Link to="/deals?status=CANCELLED&role=supplier" className="block text-xs text-forest underline">
                {data.supplier.cancelledDeals} {ui("cancelled deals")}
              </Link>
            </Card>
          </div>

          <DashboardInsightsPanel key={view} perspective={view} version={data.insightVersions?.[view]} />
          <BusinessReports key={'reports-'+view} view={view} />
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Recent listings */}
            <Card className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-ink">{ui("Recent listings")}</h2>
                <Link to="/listings?view=all" className="text-sm font-medium text-forest hover:underline">
                  {ui("View all")}
                </Link>
              </div>
              {data.supplier.recentListings.length === 0 ? (
                <div className="space-y-3 py-2">
                  <p className="text-sm text-secondary">{ui("No listings created yet.")}</p>
                  <ActionLink to="/listings/new" variant="secondary"><Plus className="h-4 w-4" />{ui("Create listing")}</ActionLink>
                </div>
              ) : (
                <ul className="divide-y divide-border-subtle">
                  {data.supplier.recentListings.map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <Link
                          to={`/listings/${item.id}`}
                          className="text-sm font-semibold text-ink [overflow-wrap:anywhere] hover:text-forest hover:underline"
                        >
                          {item.material}
                        </Link>
                          <DateRange eligibility={item.eligibility} start={item.availableFrom} end={item.availableUntil} />
                        <p className="text-xs text-secondary">
                          {item.eligibility.eligible ? `${formatQuantity(item.availableQuantity, item.unit)} available` : ui(item.status)} ·{' '}
                          {formatInr(item.pricePerUnit)} / {ui(item.unit)}
                        </p>
                        <ItemNotes item={item}/>
                      </div>
                      <StatusBadge label={ui("Grade")+" "+item.quality} tone="neutral" />
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            {/* Pending received offers */}
            <Card className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-ink">{ui("Pending offers")}</h2>
            <Link to="/offers?view=active&direction=received&role=supplier" className="text-sm font-medium text-forest hover:underline">
                  {ui("View all")}
                </Link>
              </div>
              {data.supplier.recentPendingOffers.length === 0 ? (
                <p className="py-2 text-sm text-secondary">
                  {ui("No pending offers awaiting your response.")}
                </p>
              ) : (
                <ul className="divide-y divide-border-subtle">
                  {data.supplier.recentPendingOffers.map((offer) => (
                    <li key={offer.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <Link
                          to={`/offers/${offer.id}`}
                          className="text-sm font-semibold text-ink [overflow-wrap:anywhere] hover:text-forest hover:underline"
                        >
                          {offer.listingMaterial}
                        </Link>
                        <p className="text-xs text-secondary">
                          {offer.buyerBusinessName} ·{' '}
                          {formatQuantity(offer.quantity, offer.listingUnit)} {ui("at")}{' '}
                          {formatInr(offer.pricePerUnit)}
                        </p>
                      </div>
                      <StatusBadge label={ui("PENDING")} tone="warning" />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          {/* Active deals */}
          <Card className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-ink">{ui("Active deals")}</h2>
              <Link to="/deals?status=CONFIRMED&role=supplier" className="text-sm font-medium text-forest hover:underline">
                {ui("View all")}
              </Link>
            </div>
            {data.supplier.recentActiveDeals.length === 0 ? (
              <p className="py-2 text-sm text-secondary">{ui("No confirmed deals right now.")}</p>
            ) : (
              <ul className="divide-y divide-border-subtle">
                {data.supplier.recentActiveDeals.map((deal) => (
                  <li key={deal.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <Link
                        to={`/deals/${deal.id}`}
                        className="text-sm font-semibold text-ink hover:text-forest hover:underline"
                      >
                        {deal.listingMaterial}
                      </Link>
                      <p className="text-xs text-secondary">
                        {ui("Buyer:")} {deal.buyerBusinessName} ·{' '}
                        {formatQuantity(deal.quantity, deal.listingUnit)} ·{' '}
                        {formatInr(deal.totalValue)} · {formatDateTime(deal.createdAt)}
                      </p>
                    </div>
                    <StatusBadge label={ui(deal.status)} tone="warning" />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {!loading && data && view === 'buyer' && (
        <div className="space-y-6">
          {/* At most 4 summary cards */}
          <div className="metrics grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Link to="/requirements?view=active" className="block rounded-[12px]">
              <Card className="h-full transition-colors hover:border-emerald/50">
                <div className="flex items-center justify-between text-sm text-secondary">
                  <span>{ui("Active requirements")}</span>
                  <ClipboardList className="h-4 w-4 text-emerald" aria-hidden="true" />
                </div>
                <p className="mt-2 text-2xl font-semibold text-ink">
                  {data.buyer.activeRequirements}
                </p>
                <p className="mt-1 text-xs text-secondary">{ui("Open demand with an outstanding balance")}</p>
              </Card>
            </Link>

            <Link to="/matches?scope=all" className="block rounded-[12px]">
              <Card className="h-full transition-colors hover:border-emerald/50">
                <div className="flex items-center justify-between text-sm text-secondary">
                  <span>{ui("Eligible matches")}</span>
                  <Sparkles className="h-4 w-4 text-emerald" aria-hidden="true" />
                </div>
                <p className="mt-2 text-2xl font-semibold text-ink">
                  {data.buyer.distinctEligibleMatches}
                </p>
                <p className="mt-1 text-xs text-secondary">{ui("Distinct supplier listings")}</p>
              </Card>
            </Link>

            <Link to="/offers?view=active&direction=received&role=buyer" className="block rounded-[12px]">
              <Card className="h-full transition-colors hover:border-emerald/50">
                <div className="flex items-center justify-between text-sm text-secondary">
                  <span>{ui("Pending offers")}</span>
                  <ArrowLeftRight className="h-4 w-4 text-emerald" aria-hidden="true" />
                </div>
                <p className="mt-2 text-2xl font-semibold text-ink">
                  {data.buyer.receivedPendingOffers}
                </p>
                <p className="mt-1 text-xs text-secondary">{ui("Received counteroffers")}</p>
              </Card>
            </Link>

            <Card className="h-full space-y-2">
              <Link to="/deals?status=CONFIRMED&role=buyer" className="block rounded-[12px]">
                <div className="flex items-center justify-between text-sm text-secondary">
                  <span>{ui("Active deals")}</span>
                  <Handshake className="h-4 w-4 text-emerald" aria-hidden="true" />
                </div>
                <p className="mt-2 text-2xl font-semibold text-ink">{data.buyer.confirmedDeals}</p>
              </Link>
              <Link to="/deals?status=COMPLETED&role=buyer" className="text-xs text-forest underline">
                {data.buyer.completedDeals} {ui("completed deals · View history")}
              </Link>
              <Link to="/deals?status=CANCELLED&role=buyer" className="block text-xs text-forest underline">
                {data.buyer.cancelledDeals} {ui("cancelled deals")}
              </Link>
            </Card>
          </div>

          <DashboardInsightsPanel key={view} perspective={view} version={data.insightVersions?.[view]} />
          <BusinessReports key={'reports-'+view} view={view} />
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Recent requirements */}
            <Card className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-ink">{ui("Recent requirements")}</h2>
                <Link to="/requirements?view=all" className="text-sm font-medium text-forest hover:underline">
                  {ui("View all")}
                </Link>
              </div>
              {data.buyer.recentRequirements.length === 0 ? (
                <div className="space-y-3 py-2">
                  <p className="text-sm text-secondary">{ui("No requirements posted yet.")}</p>
                  <ActionLink to="/requirements/new" variant="secondary"><Plus className="h-4 w-4" />{ui("Create requirement")}</ActionLink>
                </div>
              ) : (
                <ul className="divide-y divide-border-subtle">
                  {data.buyer.recentRequirements.map((req) => (
                    <li key={req.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <Link
                          to={'/requirements/'+req.id}
                          className="text-sm font-semibold text-ink [overflow-wrap:anywhere] hover:text-forest hover:underline"
                        >
                          {req.material}
                        </Link>
                          <DateRange eligibility={req.eligibility} demand start={req.requiredFrom} end={req.requiredBy} />
                        <p className="text-xs text-secondary">
                          {formatQuantity(req.quantity, req.unit)} · {formatInr(req.minPrice)} –{' '}
                          {formatInr(req.maxPrice)}
                        </p>
                        <div className="flex flex-wrap items-center gap-3">
                          <ItemNotes item={req}/>
                          {req.eligibility.eligible && <Link className="text-sm font-medium text-forest underline" to={'/matches?requirementId='+req.id}>{ui("Find matches")}</Link>}
                        </div>
                      </div>
                      <StatusBadge
                        label={ui(req.status)}
                        tone={req.status === 'ACTIVE' ? 'success' : 'neutral'}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            {/* Pending counteroffers */}
            <Card className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-ink">{ui("Pending offers")}</h2>
                <Link to="/offers?view=active&direction=received&role=buyer" className="text-sm font-medium text-forest hover:underline">
                  {ui("View all")}
                </Link>
              </div>
              {data.buyer.recentPendingOffers.length === 0 ? (
                <p className="py-2 text-sm text-secondary">
                  {ui("No pending offers awaiting your response.")}
                </p>
              ) : (
                <ul className="divide-y divide-border-subtle">
                  {data.buyer.recentPendingOffers.map((offer) => (
                    <li key={offer.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <Link
                          to={`/offers/${offer.id}`}
                          className="text-sm font-semibold text-ink [overflow-wrap:anywhere] hover:text-forest hover:underline"
                        >
                          {offer.listingMaterial}
                        </Link>
                        <p className="text-xs text-secondary">
                          {offer.supplierBusinessName} ·{' '}
                          {formatQuantity(offer.quantity, offer.listingUnit)} {ui("at")}{' '}
                          {formatInr(offer.pricePerUnit)}
                        </p>
                      </div>
                      <StatusBadge label={ui("PENDING")} tone="warning" />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          {/* Active deals */}
          <Card className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-ink">{ui("Active deals")}</h2>
              <Link to="/deals?status=CONFIRMED&role=buyer" className="text-sm font-medium text-forest hover:underline">
                {ui("View all")}
              </Link>
            </div>
            {data.buyer.recentActiveDeals.length === 0 ? (
              <p className="py-2 text-sm text-secondary">{ui("No confirmed deals right now.")}</p>
            ) : (
              <ul className="divide-y divide-border-subtle">
                {data.buyer.recentActiveDeals.map((deal) => (
                  <li key={deal.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <Link
                        to={`/deals/${deal.id}`}
                        className="text-sm font-semibold text-ink hover:text-forest hover:underline"
                      >
                        {deal.listingMaterial}
                      </Link>
                      <p className="text-xs text-secondary">
                        {ui("Supplier:")} {deal.supplierBusinessName} ·{' '}
                        {formatQuantity(deal.quantity, deal.listingUnit)} ·{' '}
                        {formatInr(deal.totalValue)} · {formatDateTime(deal.createdAt)}
                      </p>
                    </div>
                    <StatusBadge label={ui(deal.status)} tone="warning" />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
import { DateRange } from '../components/BusinessDates';
