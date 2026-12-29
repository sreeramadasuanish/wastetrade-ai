import { translate as ui, useLanguage } from '../i18n/locale';
import { ActionLink } from '../components/Button';
import { obsolete } from '../services/readQueue';
import { useLiveRead } from '../services/live';
import { useCallback, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ArrowLeft, Building2, Loader2, MapPin } from 'lucide-react';
import { Button, Card, InlineAlert, PageHeader } from '../components';
import { useAuth } from '../context/AuthContext';
import { extractErrorMessage } from '../services/api';
import { fetchBusiness } from '../services/businessService';
import type { BusinessResponse } from '../types/auth';

export function BusinessDetailPage() {
  useLanguage();
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();

  const [business, setBusiness] = useState<BusinessResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadBusiness = useCallback(async (signal?: AbortSignal, background = false) => {
    if (!id) return;
    if (!background) setLoading(true);
    setError(null);
    try {
      const data = await fetchBusiness(id, signal);
      if (obsolete(signal)) return;
      setBusiness(data);
      setError(null);
    } catch (err) {
      if (obsolete(signal)) return;
      setError(extractErrorMessage(err));
    } finally {
      if (!obsolete(signal)) setLoading(false);
    }
  }, [id]);

  const refreshView = useLiveRead(id, h => h.type === 'BUSINESS_CHANGED' && h.ids.businessId === id,
    (signal, background) => loadBusiness(signal, background));

  const isOwnBusiness = Boolean(business && user?.businessId === business.id);

  return (
    <div className="space-y-6">
      <PageHeader
        title={business?.name ?? ui('Business profile')}
        description={business ? `${business.city}, ${business.state}` : undefined}
        action={
          <div className="flex flex-wrap gap-2">
            <ActionLink to="/marketplace" variant="secondary"><ArrowLeft className="h-4 w-4" />{ui("Back to Marketplace")}</ActionLink>
            {isOwnBusiness && (
              <ActionLink to="/profile" variant="primary">{ui("Edit profile")}</ActionLink>
            )}
          </div>
        }
      />

      {loading && (
        <div role="status" className="flex items-center gap-2 py-12 text-sm text-secondary">
          <Loader2 className="h-5 w-5 animate-spin text-forest" aria-hidden="true" />
          <span>{ui("Loading business details…")}</span>
        </div>
      )}

      {!loading && error && (
        <InlineAlert
          tone="error"
          title={ui("Could not load business profile")}
          action={
            <Button variant="secondary" onClick={() => void refreshView()}>
              {ui("Retry")}
            </Button>
          }
        >
          {ui(error)}
        </InlineAlert>
      )}

      {!loading && business && (
        <Card className="max-w-2xl space-y-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-mint text-forest">
              <Building2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-ink">{business.name}</h2>
              <p className="text-sm text-secondary">{ui("Registered business")}</p>
            </div>
          </div>

          <dl className="grid grid-cols-1 gap-4 border-t border-border-subtle pt-4 text-sm sm:grid-cols-2">
            <div className="sm:col-span-2">
              <dt className="flex items-center gap-1.5 font-medium text-secondary">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{ui("Address")}</span>
              </dt>
              <dd className="mt-1 text-ink">{business.address}</dd>
            </div>

            <div>
              <dt className="font-medium text-secondary">{ui("City")}</dt>
              <dd className="mt-1 text-ink">{business.city}</dd>
            </div>

            <div>
              <dt className="font-medium text-secondary">{ui("State")}</dt>
              <dd className="mt-1 text-ink">{business.state}</dd>
            </div>

            <div>
              <dt className="font-medium text-secondary">{ui("Postal code")}</dt>
              <dd className="mt-1 text-ink">{business.postalCode}</dd>
            </div>

            {business.latitude && business.longitude && (
              <div>
                <dt className="font-medium text-secondary">{ui("Coordinates")}</dt>
                <dd className="mt-1 text-ink">
                  {business.latitude}, {business.longitude}
                </dd>
              </div>
            )}
          </dl>
        </Card>
      )}
    </div>
  );
}
