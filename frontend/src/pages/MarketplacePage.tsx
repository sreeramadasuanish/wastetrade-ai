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
import { useAuth } from '../context/AuthContext';
import { extractErrorMessage } from '../services/api';
import { searchMarketplace } from '../services/marketplaceService';
import { useInventoryQuery } from '../components/FilterBar';
import type { PageResponse } from '../types/api';
import type { ListingSummary, MarketplaceQuery } from '../types/marketplace';

export function MarketplacePage() {
  const { user } = useAuth();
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
        title="Marketplace"
        description="Discover recyclable industrial materials from suppliers."
      />

      <FilterBar kind="market" />
      {/* Error state */}
      {error && (
        <InlineAlert
          tone="error"
          title="Unable to load listings"
          action={
            <Button variant="secondary" onClick={() => void refreshView()}>
              Retry
            </Button>
          }
        >
          {error}
        </InlineAlert>
      )}

      {/* Loading state */}
      {loading && (
        <div role="status" className="flex items-center gap-2 py-12 text-sm text-secondary">
          <Loader2 className="h-5 w-5 animate-spin text-forest" aria-hidden="true" />
          <span>Loading marketplace listings…</span>
        </div>
      )}

      {/* Empty state */}
      {!loading && !error && data && data.items.length === 0 && (
        <Card className="flex flex-col items-start gap-3 py-10">
          <h2 className="text-lg font-semibold text-ink">No matching listings found</h2>
          <p className="text-sm text-secondary">
            Try adjusting your search or clearing filters to see all available materials.
          </p>
          <Button variant="secondary" onClick={()=>setParams({})}>
            Reset filters
          </Button>
        </Card>
      )}

      {/* Results grid */}
      {!loading && data && data.items.length > 0 && (
        <div className="space-y-6">
          <p className="text-sm text-secondary" aria-live="polite">
            Showing <strong className="font-medium text-ink">{data.items.length}</strong> of{' '}
            <strong className="font-medium text-ink">{data.totalElements}</strong> available listings
          </p>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {data.items.map((listing) => (
              <MaterialCard
                key={listing.id}
                listing={listing}
                isOwnBusiness={user?.businessId === listing.businessId}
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
