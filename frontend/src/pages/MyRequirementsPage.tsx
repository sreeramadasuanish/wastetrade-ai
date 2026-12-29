import { translate as ui, useLanguage } from '../i18n/locale';
import { useToast } from '../context/ToastContext';
import { ActionLink } from '../components/Button';
import { DocumentLink } from '../components/DocumentImport';
import { ItemNotes, RequirementLinks, RequirementOverview } from '../components/InventorySummary';
import { useAuth } from '../context/AuthContext';
import { obsolete } from '../services/readQueue';
import { useLiveRead, demand } from '../services/live';
import { useCallback, useState } from 'react';
import { FilterBar, useInventoryQuery } from '../components/FilterBar';
import { Loader2, Plus } from 'lucide-react';
import {
  Button,
  Card,
  ConfirmDialog,
  InlineAlert,
  PageHeader,
  Pagination,
} from '../components';
import { extractErrorMessage } from '../services/api';
import {
  closeRequirement,
  fetchMyRequirements,
  publishRequirement,
} from '../services/requirementService';
import type { PageResponse } from '../types/api';
import type { RequirementResponse } from '../types/trade';


type PendingAction =
  | { type: 'publish'; requirement: RequirementResponse }
  | { type: 'close'; requirement: RequirementResponse };

export function MyRequirementsPage() {
  useLanguage();
  const notify = useToast();
  const {user} = useAuth();
  const {query, page, setPage} = useInventoryQuery();
  const [data, setData] = useState<PageResponse<RequirementResponse> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);

  const loadRequirements = useCallback(async (targetPage: number, signal?: AbortSignal, background = false) => {
    if (!background) setLoading(true);
    setError(null);
    try {
      const response = await fetchMyRequirements(targetPage, 12, undefined, signal, query);
      if (obsolete(signal)) return;
      const last = Math.max(0, Math.ceil(response.totalElements / response.size) - 1);
      if (targetPage > last) { setPage(last, true); return; }
      setPendingAction(current => {
        if (!current) return null;
        const next = response.items.find(row => row.id === current.requirement.id);
        return JSON.stringify(next) === JSON.stringify(current.requirement) ? current : null;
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

  const refreshView = useLiveRead(query, h => demand(h) || (h.type === 'BUSINESS_CHANGED' && h.ids.businessId === user?.businessId),
    (signal, background) => loadRequirements(page, signal, background));

  const executePendingAction = async () => {
    if (!pendingAction) return;
    const { type, requirement } = pendingAction;
    setBusyId(requirement.id);
    setError(null);
    try {
      if (type === 'publish') {
        await publishRequirement(requirement.id);
        notify('requirementPublished', requirement.id);
      } else {
        await closeRequirement(requirement.id);
        notify('requirementClosed', requirement.id);
      }
      setPendingAction(null);
      await refreshView();
    } catch (err) {
      setError(extractErrorMessage(err));
      setPendingAction(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={ui("My Requirements")}
        description={ui("Manage the materials your business is looking to buy.")}
        action={
          <div className="flex flex-wrap gap-2">
            <DocumentLink target="REQUIREMENT" />
            <ActionLink to="/requirements/new" variant="primary"><Plus className="h-4 w-4" />{ui("Create requirement")}</ActionLink>
          </div>
        }
      />

      <FilterBar kind="requirement" />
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
          <span>{ui("Loading your requirements…")}</span>
        </div>
      )}

      {!loading && data && data.items.length === 0 && (
        <Card className="flex flex-col items-start gap-3 py-10">
          <h2 className="text-lg font-semibold text-ink">{ui("No requirements in this view")}</h2>
          <p className="text-sm text-secondary">{ui("Adjust filters or choose All to review your requirements.")}</p>
          <ActionLink to="/requirements/new" variant="primary"><Plus className="h-4 w-4" />{ui("Create requirement")}</ActionLink>
        </Card>
      )}

      {!loading && data && data.items.length > 0 && (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {data.items.map((req) => (
              <Card key={req.id} className="flex flex-col gap-3">
                <RequirementOverview item={req}/>
                <ItemNotes item={req}/>
                <div className="mt-auto flex flex-wrap gap-2 pt-2">
                  <RequirementLinks item={req}/>
                  {req.status === 'DRAFT' && (
                    <Button
                      onClick={() => setPendingAction({ type: 'publish', requirement: req })}
                      disabled={busyId === req.id}
                    >
                      {ui("Publish")}
                    </Button>
                  )}
                  {req.status !== 'CLOSED' && (
                    <Button
                      variant="ghost"
                      onClick={() => setPendingAction({ type: 'close', requirement: req })}
                      disabled={busyId === req.id}
                    >
                      {ui("Close")}
                    </Button>
                  )}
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
        title={pendingAction?.type === 'publish' ? ui('Publish requirement') : ui('Close requirement')}
        description={
          pendingAction?.type === 'publish'
            ? ui("Publish your requirement for \"") + pendingAction.requirement.material + "\"?"
            : ui("Close \"") + pendingAction?.requirement.material + ui("\"? Closed requirements cannot be reopened.")
        }
        confirmLabel={pendingAction?.type === 'publish' ? ui('Publish') : ui('Close requirement')}
        isLoading={Boolean(pendingAction && busyId === pendingAction.requirement.id)}
        onConfirm={() => void executePendingAction()}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
}
