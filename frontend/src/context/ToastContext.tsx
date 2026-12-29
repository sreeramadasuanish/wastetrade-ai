import { translate as ui, useLanguage } from '../i18n/locale';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { CircleCheck, X } from 'lucide-react';
import { useAuth } from './AuthContext';
import { getStoredToken } from '../services/api';

const messages = {
  listingCreated: 'Listing draft saved.',
  listingUpdated: 'Listing updated.',
  listingPublished: 'Listing published.',
  listingPaused: 'Listing paused.',
  listingResumed: 'Listing resumed.',
  listingClosed: 'Listing closed.',
  listingDeleted: 'Draft listing deleted.',
  photoUploaded: 'Listing photo uploaded.',
  requirementCreated: 'Requirement draft saved.',
  requirementUpdated: 'Requirement updated.',
  requirementPublished: 'Requirement published.',
  requirementClosed: 'Requirement closed.',
  offerSent: 'Offer sent.',
  counterSent: 'Counteroffer submitted.',
  offerAccepted: 'Offer accepted. Stock reserved.',
  offerRejected: 'Offer rejected.',
  offerWithdrawn: 'Offer withdrawn.',
  dealCompleted: 'Deal completed. Stock updated.',
  dealCancelled: 'Deal cancelled. Reserved stock released.',
  profileUpdated: 'Your profile has been updated.',
  businessUpdated: 'Business details have been updated.',
  registered: 'Account created. Sign in to continue.',
  pdfSaved: 'Selected PDF drafts saved.',
  pdfPartial: 'Some PDF drafts saved. Review the remaining rows.',
  accountEnabled: 'Account activated.',
  accountDisabled: 'Account disabled.',
  listingRemoved: 'Listing removed from marketplace discovery.',
};

type Action = keyof typeof messages;
type Notify = (action: Action, record?: string) => void;
type Notice = { id: number; action: Action; record?: string };
const ToastContext = createContext<Notify | null>(null);

export function useToast() {
  const notify = useContext(ToastContext);
  if (!notify) throw new Error('ToastProvider is missing');
  return notify;
}

function Toast({ item, dismiss }: { item: Notice; dismiss: (id: number) => void }) {
  useLanguage();
  useEffect(() => {
    const timer = window.setTimeout(() => dismiss(item.id), 4200);
    return () => window.clearTimeout(timer);
  }, [item.id, dismiss]);
  return (
    <div className="flex items-center gap-2 rounded-xl border border-emerald/30 bg-white py-1 pl-3 pr-1 text-sm font-medium text-ink shadow-lg">
      <CircleCheck aria-hidden className="size-5 shrink-0 text-forest" />
      <span className="min-w-0 flex-1">{ui(messages[item.action])}</span>
      <button type="button" aria-label={ui("Dismiss notification")} onClick={() => dismiss(item.id)}
        className="pointer-events-auto grid size-11 shrink-0 place-items-center rounded-lg hover:bg-mint focus-visible:outline-2 focus-visible:outline-forest">
        <X aria-hidden className="size-4" />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  useLanguage();
  const { user } = useAuth();
  const token = getStoredToken();
  const next = useRef(0);
  const [items, setItems] = useState<Notice[]>([]);
  useEffect(() => { setItems([]); }, [user?.id, user?.businessId, token]);
  const notify = useCallback<Notify>((action, record) => {
    if (token !== getStoredToken()) return;
    const item = { id: ++next.current, action, record };
    setItems(old => old.some(n => n.action === action && n.record === record)
      ? old : [...old.slice(-2), item]);
  }, [token]);
  const dismiss = useCallback((id: number) => setItems(old => old.filter(n => n.id !== id)), []);
  return (
    <ToastContext.Provider value={notify}>
      {children}
      <div role="region" aria-label={ui("Notifications")} aria-live="polite" aria-relevant="additions"
        className="pointer-events-none fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-[100] grid gap-2 sm:left-auto sm:right-5 sm:top-4 sm:w-80">
        {items.map(item => <Toast key={item.id} item={item} dismiss={dismiss} />)}
      </div>
    </ToastContext.Provider>
  );
}
