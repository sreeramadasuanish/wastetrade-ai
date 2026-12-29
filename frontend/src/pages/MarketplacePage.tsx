import { translate as ui, useLanguage } from '../i18n/locale';
import { obsolete } from '../services/readQueue';
import { useLiveRead, market } from '../services/live';
import { useCallback, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  Button,
  Card,
  FilterBar,
  InlineAlert,
  MaterialCard,
  PageHeader,
  Pagination,

} from '../components';
import { extractErrorMessage } from '../services/api';
import { searchMarketplace } from '../services/marketplaceService';
import { useInventoryQuery } from '../components/FilterBar';
import type { PageResponse } from '../types/api';
import type { ListingSummary, MarketplaceQuery } from '../types/marketplace';

export function MarketplacePage() {
  useLanguage();
  const { query: appliedQuery, setPage, setParams } = useInventoryQuery();
  const [data, setData] = useState<PageResponse<ListingSummary> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadListings = useCallback(async (query: MarketplaceQuery, signal?: AbortSignal, background = false) => {
    if (!background) setLoading(true);
    setError(null);
    try {
      const response = await searchMarketplace(query, signal);
      if (obsolete(signal)) return;
      const lastPage = Math.max(0, Math.ceil(response.totalElements / response.size) - 1);
      if (response.page > lastPage) {
        if (!background) setData(null);
        setPage(lastPage,true);
        return;
      }
      setData(response);
    } catch (err) {
      if (obsolete(signal)) return;
      if (!background) setData(null);
      setError(extractErrorMessage(err));
    } finally {
      if (!obsolete(signal)) {
        setLoading(false);
      }
    }
  }, [setPage]);

  const refreshView = useLiveRead(appliedQuery, market,
    (signal, background) => loadListings(appliedQuery, signal, background));

  const handlePageChange = (nextPage: number) => {
    setPage(nextPage);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={ui("Marketplace")}
        description={ui("Discover recyclable industrial materials from suppliers.")}
      />

      <FilterBar kind="market" />
      {/* Error state */}
      {error && (
        <InlineAlert
          tone="error"
          title={ui("Unable to load listings")}
          action={
            <Button variant="secondary" onClick={() => void refreshView()}>
              {ui("Retry")}
            </Button>
          }
        >
          {ui(error)}
        </InlineAlert>
      )}

      {/* Loading state */}
      {loading && (
        <div role="status" className="flex items-center gap-2 py-12 text-sm text-secondary">
          <Loader2 className="h-5 w-5 animate-spin text-forest" aria-hidden="true" />
          <span>{ui("Loading marketplace listings…")}</span>
        </div>
      )}

      {/* Empty state */}
      {!loading && !error && data && data.items.length === 0 && (
        <Card className="flex flex-col items-start gap-3 py-10">
          <h2 className="text-lg font-semibold text-ink">{ui("No matching listings found")}</h2>
          <p className="text-sm text-secondary">
            {ui("Try adjusting your search or clearing filters to see all available materials.")}
          </p>
          <Button variant="secondary" onClick={()=>setParams({})}>
            {ui("Reset filters")}
          </Button>
        </Card>
      )}

      {/* Results grid */}
      {!loading && data && data.items.length > 0 && (
        <div className="space-y-6">
          <p className="text-sm text-secondary" aria-live="polite">
            {ui("Showing")} <strong className="font-medium text-ink">{data.items.length}</strong> {ui("of")}{' '}
            <strong className="font-medium text-ink">{data.totalElements}</strong> {ui("available listings")}
          </p>

          <div className="discovery-grid">
            {data.items.map((listing) => (
              <MaterialCard
                key={listing.id}
                listing={listing}
              />
            ))}
          </div>

          <Pagination
            page={data.page}
            size={data.size}
            totalElements={data.totalElements}
            onPageChange={handlePageChange}
          />
        </div>
      )}
    </div>
  );
}
