import { translate as ui, useLanguage } from '../i18n/locale';
import { FilterBar, useInventoryQuery } from '../components/FilterBar';
import { obsolete } from '../services/readQueue';
import { useLiveRead, demand, market, negotiation } from '../services/live';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Loader2, Plus } from 'lucide-react';
import { Button, Card, FormField, InlineAlert, MatchCard, PageHeader, Pagination, fieldInputClass } from '../components';
import { RequirementOverview, ItemNotes } from '../components/InventorySummary';
import { ActionLink } from '../components/Button';
import { extractErrorMessage } from '../services/api';
import { fetchDistinctMatches, fetchMatches } from '../services/matchingService';
import { fetchMyRequirements, fetchRequirement } from '../services/requirementService';
import type { PageResponse } from '../types/api';
import type { DistinctMatchResponse, MatchResponse } from '../types/matching';
import type { RequirementResponse } from '../types/trade';
import { formatQuantity } from '../utils/format';

const selectorSize = 12;

export function MatchesPage() {
  useLanguage();
  const [params, setParams] = useSearchParams();
  const id = params.get('requirementId');
  const allScope = params.get('scope') === 'all';
  const {criteria,page:resultPage} = useInventoryQuery();
  const [selectorPage, setSelectorPage] = useState(0);
  const page = allScope ? resultPage : selectorPage;
  function setPage(value:number) {
    if(!allScope) return setSelectorPage(value);
    const next = new URLSearchParams(params);
    next.set('page',String(value));
    setParams(next);
  }
  const [refresh, setRefresh] = useState(0);
  const [activeSelection, setActiveSelection] = useState<RequirementResponse | null>(null);
  const [options, setOptions] = useState<PageResponse<RequirementResponse> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [allMatches, setAllMatches] = useState<PageResponse<DistinctMatchResponse> | null>(null);

  useLiveRead([page, refresh, allScope, allScope?criteria.toString():''], h => demand(h) || (allScope && (market(h) || negotiation(h))), async (signal, background) => {
    if (!background) setOptions(null);
    setError(null);
    try {
      const [data, dashboard] = await Promise.all([
        fetchMyRequirements(allScope ? 0 : page, selectorSize, 'ACTIVE', signal),
        allScope ? fetchDistinctMatches(page, selectorSize, signal, criteria) : Promise.resolve(null),
      ]);
      if (obsolete(signal)) return;
      setOptions(data);
      setAllMatches(dashboard);
      const pageData = allScope ? dashboard : data;
      if (pageData && !pageData.items.length && page > 0) {
        setPage(Math.max(0, Math.ceil(pageData.totalElements / selectorSize) - 1));
        return;
      }
    } catch (err) { if (!obsolete(signal)) setError(extractErrorMessage(err)); }
  });

  useEffect(() => {
    if (!allScope && id === null && options?.items.length) {
      setParams({ ...Object.fromEntries(params),requirementId: options.items[0].id }, { replace: true });
    }
  }, [allScope, id, options, params, setParams]);

  // Only default when no link was supplied. An explicit selection can be outside the current page.
  const onPage = options?.items.some(req => req.id === id);
  const pinned = !onPage && activeSelection?.id === id ? activeSelection : null;
  const retry = () => {
    setActiveSelection(null);
    setRefresh(value => value + 1);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={ui("Matches")}
        description={ui("Compare eligible supplier listings ranked against your active buyer requirements.")}
        action={<Button variant="secondary" onClick={retry}>{ui("Refresh matches")}</Button>}
      />
      {allScope && <FilterBar kind="match"/>}
      {error && (
        <InlineAlert tone="error" title={ui("Could not load requirements")} action={<Button onClick={retry}>{ui("Retry")}</Button>}>
          {ui(error)}
        </InlineAlert>
      )}
      {!options && !error && <p role="status">{ui("Loading active requirements…")}</p>}
      {options && options.items.length === 0 && (
        <Card className="space-y-3">
          <h2 className="text-lg font-semibold text-ink">{ui("No active requirements")}</h2>
          <p>{ui("Publish a requirement to find matching supply.")}</p>
          <ActionLink to="/requirements/new" variant="primary"><Plus className="h-4 w-4" />{ui("Create requirement")}</ActionLink>
        </Card>
      )}
      {options && allScope && options.items.length > 0 && allMatches && (
        <div className="space-y-4">
          <Card className="space-y-2">
            <h2 className="text-lg font-semibold text-ink">{allMatches.totalElements} {ui("distinct eligible listings")}</h2>
            <p className="text-sm text-secondary">{ui("Across all active requirements. Each listing appears once and is scored against its best matching requirement.")}</p>
          </Card>
          {!allMatches.items.length ? (
            <Card className="space-y-3">
              <h2 className="text-lg font-semibold text-ink">{ui("No eligible listings yet")}</h2>
              <p>{ui("Matching listings will appear here when active supply meets an active requirement.")}</p>
              <ActionLink to="/marketplace" variant="secondary">{ui("Browse marketplace")}</ActionLink>
            </Card>
          ) : allMatches.items.map(row => (
            <div key={row.match.listing.id} className="space-y-2">
              <p className="text-xs text-secondary">
                {ui("Best fit for")} <Link className="font-medium text-forest underline" to={`/matches?requirementId=${row.requirementId}`}>{row.requirementMaterial}</Link>
              </p>
              <MatchCard match={row.match} requirementId={row.requirementId} />
            </div>
          ))}
          {!!allMatches.items.length && (
            <Pagination page={allMatches.page} size={allMatches.size} totalElements={allMatches.totalElements} onPageChange={setPage} />
          )}
        </div>
      )}
      {options && !allScope && options.items.length > 0 && (
        <Card className="space-y-3">
          <FormField id="match-requirement-select" label={ui("Select a requirement")}>
            <select
              id="match-requirement-select"
              value={onPage || pinned ? id ?? '' : ''}
              onChange={event => setParams({ ...Object.fromEntries(criteria), requirementId: event.target.value }, { replace: true })}
              className={fieldInputClass}
            >
              {pinned && (
                <option value={pinned.id}>
                  {pinned.material} — {formatQuantity(pinned.quantity, pinned.unit)} · {pinned.location} {ui("(selected)")}
                </option>
              )}
              {!pinned && !onPage && <option value="" disabled>{ui("Choose an active requirement on this page")}</option>}
              {options.items.map(req => (
                <option key={req.id} value={req.id}>
                  {req.material} — {formatQuantity(req.quantity, req.unit)} · {req.location}
                </option>
              ))}
            </select>
          </FormField>
          {options.totalElements > selectorSize && (
            <nav aria-label={ui("Requirement pages")} className="flex flex-wrap items-center gap-3">
              <Button variant="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>
                {ui("Previous requirements")}
              </Button>
              <span>{ui("Page")} {page + 1} {ui("of")} {Math.ceil(options.totalElements / selectorSize)}</span>
              <Button variant="secondary" disabled={(page + 1) * selectorSize >= options.totalElements}
                onClick={() => setPage(page + 1)}>
                {ui("Next requirements")}
              </Button>
            </nav>
          )}
        </Card>
      )}
      {id === '' && <InlineAlert tone="warning">{ui("Invalid requirement link. Select an active requirement.")}</InlineAlert>}
      {id && !allScope && <SelectedMatches key={id + ':' + refresh} id={id} retry={retry} onSelected={setActiveSelection} />}
    </div>
  );
}

function SelectedMatches({ id, retry, onSelected }: {
  id: string;
  retry: () => void;
  onSelected: (req: RequirementResponse | null) => void;
}) {
  useLanguage();
  const [params,setParams]=useSearchParams();
  const {criteria,page}=useInventoryQuery();
  function setPage(value:number) {
    const next=new URLSearchParams(params);
    next.set('page',String(value));
    setParams(next);
  }
  const [selection, setSelection] = useState<RequirementResponse | null>(null);
  const [data, setData] = useState<PageResponse<MatchResponse> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useLiveRead([id, page, criteria.toString()], h => market(h) || h.ids.requirementId === id,
    async (signal, background) => {
      if (!background) setData(null);
      setError(null);
      try {
        const req = await fetchRequirement(id, signal);
        if (obsolete(signal)) return;
        onSelected(req.status === 'ACTIVE' ? req : null);
        setSelection(req);
        if (!req.eligibility.eligible) { setData(null); return; }
        const result = await fetchMatches(id, page, 12, signal, criteria);
        if (obsolete(signal)) return;
        if (!result.items.length && page > 0) {
          setPage(Math.max(0, Math.ceil(result.totalElements / result.size) - 1));
          return;
        }
        setData(result);
      } catch (err) {
        if (!obsolete(signal)) setError(extractErrorMessage(err));
      }
    });

  if (error) return <><FilterBar kind="match"/>
    <InlineAlert tone="error" title={ui("Could not load matches")} action={<Button onClick={retry}>{ui("Retry")}</Button>}>
      {ui(error)} {ui("Select another active requirement or retry.")}
    </InlineAlert></>;
  if (selection && selection.status !== 'ACTIVE') return (
    <InlineAlert tone="warning" action={<Link to="/requirements" className="underline">{ui("My requirements")}</Link>}>
      {selection.status === 'CLOSED' ? ui('This requirement is closed.') : ui('Publish this draft to find matches.')}
    </InlineAlert>
  );

  const eligible = selection?.eligibility.eligible;
  return (
    <>
      {selection && (
        <Card className="space-y-2">
          <RequirementOverview item={selection}/>
          <div className="flex flex-wrap items-center gap-3">
            <ActionLink to={'/requirements/'+selection.id}>{ui("View requirement details")}</ActionLink>
            <ItemNotes item={selection}/>
          </div>
        </Card>
      )}
      {eligible && <FilterBar kind="match"/>}
      {(!selection || (eligible && !data)) && (
        <div role="status" className="flex items-center gap-2 py-12 text-sm text-secondary">
          <Loader2 className="h-5 w-5 animate-spin text-forest" aria-hidden="true" /> {ui("Finding matching listings…")}
        </div>
      )}
      {data && !data.items.length && (
        <Card className="space-y-3">
          <h2 className="text-lg font-semibold text-ink">{ui("No matching listings found")}</h2>
          <p>{ui("No new listings meet the current outstanding demand and material requirements.")}</p>
          <ActionLink to="/marketplace" variant="secondary">{ui("Browse marketplace")}</ActionLink>
        </Card>
      )}
      {data && data.items.length > 0 && (
        <div className="space-y-4">
          <p className="text-sm text-secondary" aria-live="polite">
            {ui("Found")} {data.totalElements} {ui("eligible")} {data.totalElements === 1 ? ui('listing') : ui('listings')}
          </p>
          {data.items.map(match => (
            <MatchCard key={match.listing.id} requirementVersion={selection?.updatedAt} match={match} requirementId={id} />
          ))}
          <Pagination page={data.page} size={data.size} totalElements={data.totalElements} onPageChange={setPage} />
        </div>
      )}
    </>
  );
}
