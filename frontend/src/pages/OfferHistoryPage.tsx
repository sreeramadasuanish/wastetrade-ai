import { translate as ui, useLanguage } from '../i18n/locale';
import { useToast } from '../context/ToastContext';
import { ActionLink } from '../components/Button';
import { NegotiationPanel } from '../components/NegotiationPanel';
import { ReadingControls } from '../components/ReadingControls';
import { DateRange } from '../components/BusinessDates';
import { obsolete } from '../services/readQueue';
import { useLiveRead, demand } from '../services/live';
import { useCurrentView } from '../services/viewLifecycle';
import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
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
import { OfferTermsForm } from '../components/OfferTermsForm';
import { useAuth } from '../context/AuthContext';
import { extractErrorMessage, extractFieldErrors, uncertainMutation } from '../services/api';
import {
  acceptOffer,
  counterOffer,
  fetchOfferHistory,
  rejectOffer,
  withdrawOffer,
} from '../services/offerService';
import type { OfferStatus } from '../types/api';
import type { OfferHistoryResponse } from '../types/negotiation';
import { formatDateTime, formatInr, formatQuantity } from '../utils/format';

const statusTone: Record<OfferStatus, BadgeTone> = {
  PENDING: 'warning',
  SUPERSEDED: 'neutral',
  ACCEPTED: 'success',
  REJECTED: 'error',
  WITHDRAWN: 'neutral',
};

type PendingAction = 'accept' | 'reject' | 'withdraw' | null;

export function OfferHistoryPage() {
  const { id } = useParams<{ id: string }>();
  return id ? <Negotiation key={id} id={id} /> : null;
}

function Negotiation({ id }: {id: string}) {
  useLanguage();
  const notify = useToast();
  const { user } = useAuth();
  const navigate = useNavigate();
  const {state} = useLocation();

  const currentView = useCurrentView(id);
  const [history, setHistory] = useState<OfferHistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [counterId, setCounterId] = useState<string | null>(null);
  const [counterSubmitting, setCounterSubmitting] = useState(false);
  const [counterFieldErrors, setCounterFieldErrors] = useState<Record<string, string>>({});

  const [confirmation, setConfirmation] = useState<{action: PendingAction; snapshot: string} | null>(null);
  const pendingAction = confirmation?.action;
  const [actionLoading, setActionLoading] = useState(false);

  const loadHistory = useCallback(async (offerId: string, signal?: AbortSignal, background = false) => {
    if (!background) setConfirmation(null);
    setError(null);
    try {
      const data = await fetchOfferHistory(offerId, signal);
      if (!obsolete(signal)) setHistory(data);
    } catch (err) {
      if (obsolete(signal)) return;
      setError(extractErrorMessage(err));
    } finally {
      if (!obsolete(signal)) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadHistory(id, controller.signal);
    return () => controller.abort();
  }, [id, loadHistory]);

  const refreshView = useLiveRead(id, h => !history || (demand(h) && h.ids.requirementId === history.requirementId)
    || (h.type === 'BUSINESS_CHANGED' && [history.supplierBusinessId, history.buyerBusinessId].includes(h.ids.businessId))
    || h.ids.listingId === history.listingId,
    (signal, background) => loadHistory(id, signal, background), true, false);

  const latest = history?.revisions.find(revision => revision.id === history.currentOfferId);
  useEffect(() => {
    if (!confirmation) return;
    const permitted = latest && (confirmation.action === 'accept' ? latest.canAccept
      : confirmation.action === 'reject' ? latest.canReject : latest.canWithdraw);
    if (!permitted || confirmation.snapshot !== JSON.stringify(latest) || error) setConfirmation(null);
  }, [latest, confirmation, error]);
  const canRespond = Boolean(latest?.canAccept || latest?.canCounter || latest?.canReject);
  const showCounterForm = counterId !== null;
  const previewVersion = JSON.stringify([history?.listingRevision, history?.dealStatus, history?.ownRequirementUpdatedAt,
    latest?.id, latest?.status, latest?.availableQuantity, latest?.maxQuantity, latest?.reason, latest?.canCounter,
    latest?.requiredFrom, latest?.requiredBy]);
  const enabledCounter = latest?.canCounter && counterId === latest.reviewToken && !error;
  const warnAndRefresh = async (err: unknown) => {
    setConfirmation(null);
    setNotice(uncertainMutation(err)
      ? 'Submission not confirmed. Review the latest negotiation before trying again.'
      : extractErrorMessage(err));
    await refreshView();
  };

  const handleCounterSubmit = async (values: { quantity: string; pricePerUnit: string }, markCounterSaved: (path:string) => void) => {
    if (!latest || !enabledCounter || counterSubmitting) return;
    setCounterSubmitting(true);
    setCounterFieldErrors({});
    setNotice(null);
    const routeAtSubmit = window.location.pathname;
    try {
      const created = await counterOffer(latest.id, { ...values, reviewToken: latest.reviewToken });
      if (!currentView() || window.location.pathname !== routeAtSubmit) return;
      const destination = `/offers/${created.id}`;
      markCounterSaved(destination);
      setCounterId(null);
      notify('counterSent', created.id);
      navigate(destination, { replace: true, state });
    } catch (err) {
      if (!currentView()) return;
      setCounterFieldErrors(extractFieldErrors(err));
      await warnAndRefresh(err);
    } finally {
      if (currentView()) setCounterSubmitting(false);
    }
  };

  const executeAction = async () => {
    if (!latest || !pendingAction || actionLoading || error) return;
    if (confirmation?.snapshot !== JSON.stringify(latest)) {
      setConfirmation(null);
      setNotice('Terms changed. Review the latest revision.');
      return;
    }
    setActionLoading(true);
    setError(null);
    setNotice(null);
    try {
      if (pendingAction === 'accept') {
        const routeAtSubmit = window.location.pathname;
        const deal = await acceptOffer(latest.id, latest.reviewToken);
        if (!currentView() || window.location.pathname !== routeAtSubmit) return;
        setConfirmation(null);
        notify('offerAccepted', deal.id);
        navigate(`/deals/${deal.id}`, { replace: true });
        return;
      }
      if (pendingAction === 'reject') {
        await rejectOffer(latest.id);
        notify('offerRejected', latest.id);
      } else {
        await withdrawOffer(latest.id);
        notify('offerWithdrawn', latest.id);
      }
      setConfirmation(null);
      await refreshView();
    } catch (err) {
      await warnAndRefresh(err);
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={history?.listingMaterial ?? ui('Offer negotiation')}
        description={
          history
            ? `${history.buyerBusinessName} ↔ ${history.supplierBusinessName}`
            : undefined
        }
        action={
          <div className="flex flex-wrap gap-2">
            <ActionLink to={{pathname:"/offers", search:state?.returnSearch || ""}} variant="secondary"><ArrowLeft className="h-4 w-4" />{ui("Back to Offers")}</ActionLink>
            {history && (latest?.listingDiscoverable || history.supplierBusinessId === user?.businessId) && (
              <ActionLink to={`/listings/${history.listingId}`} variant="secondary">{ui("View listing")}</ActionLink>
            )}
          </div>
        }
      />

      {notice && <InlineAlert tone="warning">{ui(notice)}</InlineAlert>}

      {loading && (
        <div role="status" className="flex items-center gap-2 py-12 text-sm text-secondary">
          <Loader2 className="h-5 w-5 animate-spin text-forest" aria-hidden="true" />
          <span>{ui("Loading negotiation history…")}</span>
        </div>
      )}

      {!loading && error && (
        <InlineAlert
          tone="error"
          title={ui("Could not update offer")}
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

      {!loading && history && latest && (
        <div className="space-y-6">
          {!error && <NegotiationPanel context={{source:{offerId:latest.id}, version:previewVersion,
            refresh:refreshView}} />}
          {/* Chronological revision list */}
          <Card className="space-y-4">
            <h2 className="text-lg font-semibold text-ink">{ui("Negotiation history")}</h2>
            <ol className="space-y-3">
              {history.revisions.map((rev, index) => {
                const isMine = user?.businessId === rev.createdByBusinessId;
                const isLatest = index === history.revisions.length - 1;
                return (
                  <li
                    key={rev.id}
                    className={`rounded-[10px] border p-4 ${
                      isLatest
                        ? 'border-emerald/40 bg-mint/30'
                        : 'border-border-subtle bg-canvas'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-ink">
                          {ui("Revision")} {index + 1} · {rev.createdByBusinessName}
                        </span>
                        <span className="text-xs text-secondary">
                          ({isMine ? ui('You') : ui('Counterparty')} — {rev.createdByName})
                        </span>
                      </div>
                      <StatusBadge label={ui(rev.status)} tone={statusTone[rev.status]} />
                    </div>

                    <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2 text-sm">
                      <p className="text-ink">
                        <strong className="font-semibold">
                          {formatQuantity(rev.quantity, rev.listingUnit)}
                        </strong>{' '}
                        {ui("at")}{' '}
                        <strong className="font-semibold text-forest">
                          {formatInr(rev.pricePerUnit)} / {ui(rev.listingUnit)}
                        </strong>{' '}
                        <span className="text-secondary">
                          {ui("(Total")} {formatInr(rev.totalValue)})
                        </span>
                      </p>
                      <span className="text-xs text-secondary">
                        {ui("Revision created")} {formatDateTime(rev.createdAt)}
                      </span>
                    </div>

                    <ReadingControls source={{kind:'OFFER',id:rev.id,version:rev.createdAt+'|'+rev.status}} />
                    {rev.dealId && (
                      <div className="mt-3">
                        <ActionLink to={`/deals/${rev.dealId}`} variant="secondary">{ui("Open deal")}</ActionLink>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </Card>

          {/* Actions for latest pending offer */}
          {(latest.status === 'PENDING' || showCounterForm) && (
            <Card className="space-y-4">
              <h2 className="text-lg font-semibold text-ink">
                {canRespond ? ui('Respond to latest terms') : ui('Offer status')}
              </h2>
              <DateRange start={latest.availableFrom} end={latest.availableUntil} />
              {latest.requirementId && <DateRange demand start={latest.requiredFrom} end={latest.requiredBy} />}
              {latest.canCounter && <p className="text-sm text-secondary">{ui("Review the current dates (Asia/Kolkata) before responding.")}</p>}
              {showCounterForm && latest.canCounter && !enabledCounter && !error &&
                <Button variant="secondary" onClick={() => setCounterId(latest.reviewToken)}>{ui("Use reviewed dates and keep my counter")}</Button>}
              <p>{ui("Available:")} {formatQuantity(latest.availableQuantity, latest.listingUnit)}</p>
              {latest.reason && <InlineAlert tone="warning">{ui(latest.reason)}</InlineAlert>}
              {!showCounterForm && !error && (
                <div className="flex flex-wrap gap-2">
                  {latest.canAccept && <Button disabled={actionLoading} onClick={() => setConfirmation({action:'accept',snapshot:JSON.stringify(latest)})}>{ui("Accept offer")}</Button>}
                  {latest.canCounter && <Button disabled={actionLoading} variant="secondary" onClick={() => setCounterId(latest.reviewToken)}>{ui("Counteroffer")}</Button>}
                  {latest.canReject && <Button disabled={actionLoading} variant="danger" onClick={() => setConfirmation({action:'reject',snapshot:JSON.stringify(latest)})}>{ui("Reject")}</Button>}
                  {latest.canWithdraw && <Button disabled={actionLoading} variant="secondary" onClick={() => setConfirmation({action:'withdraw',snapshot:JSON.stringify(latest)})}>{ui("Withdraw offer")}</Button>}
                </div>
              )}

              {showCounterForm && (
                <div className="border-t border-border-subtle pt-4">
                  <h3 className="mb-3 text-sm font-semibold text-ink">{ui("Propose counteroffer terms")}</h3>
                  <OfferTermsForm
                    assistant={{source:{offerId:latest.id},version:previewVersion,
                      canCheckBudget:Boolean(history.requirementId && user?.businessId===history.buyerBusinessId),refresh:refreshView}}
                    unit={history.listingUnit}
                    disabled={!enabledCounter}
                    maxQuantity={latest.maxQuantity}
                    initialQuantity={latest.quantity}
                    initialPrice={latest.pricePerUnit}
                    submitLabel="Send counteroffer"
                    isLoading={counterSubmitting}
                    error={!enabledCounter ? 'Review the latest revision before proposing new terms.' : undefined}
                    fieldErrors={counterFieldErrors}
                    onSubmit={handleCounterSubmit}
                    onCancel={() => {
                      setCounterId(null);
                                        setCounterFieldErrors({});
                    }}
                  />
                </div>
              )}

            </Card>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingAction)}
        title={
          pendingAction === 'accept'
            ? ui('Accept offer and create deal')
            : pendingAction === 'reject'
              ? ui('Reject offer')
              : ui('Withdraw offer')
        }
        description={
          pendingAction === 'accept' && latest
            ? ui("Accept ") + formatQuantity(latest.quantity, latest.listingUnit) + ui(" at ") + formatInr(latest.pricePerUnit) + " / " + ui(latest.listingUnit) + ui(" (Total ") + formatInr(latest.totalValue) + ui(")? This reserves the stock and creates a confirmed deal.")
            : pendingAction === 'reject'
              ? ui('Reject this pending offer? This negotiation thread cannot be reopened.')
              : ui('Withdraw your pending offer?')
        }
        confirmLabel={
          pendingAction === 'accept'
            ? ui('Accept & reserve')
            : pendingAction === 'reject'
              ? ui('Reject offer')
              : ui('Withdraw')
        }
        destructive={pendingAction === 'reject'}
        isLoading={actionLoading}
        onConfirm={() => void executeAction()}
        onCancel={() => setConfirmation(null)}
      />
    </div>
  );
}
