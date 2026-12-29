import { translate as ui, useLanguage } from '../i18n/locale';
import { useState } from 'react';
import { isAxiosError } from 'axios';
import { useLocation, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Card, Button, InlineAlert } from '../components';
import { ActionLink } from '../components/Button';
import { ItemNotes, RequirementLinks, RequirementOverview } from '../components/InventorySummary';
import { useAuth } from '../context/AuthContext';
import { extractErrorMessage } from '../services/api';
import { useLiveRead } from '../services/live';
import { obsolete } from '../services/readQueue';
import { fetchRequirement } from '../services/requirementService';
import type { RequirementResponse } from '../types/trade';
import { formatDateTime } from '../utils/format';

export function RequirementDetailPage() {
  const { id = '' } = useParams();
  return <RequirementDetail key={id} id={id}/>;
}

function RequirementDetail({id}:{id:string}) {
  useLanguage();
  const {user} = useAuth();
  const {state} = useLocation();
  const search = typeof state?.requirementsSearch === 'string' ? state.requirementsSearch : '';
  const [item,setItem] = useState<RequirementResponse>();
  const [error,setError] = useState('');
  const refresh = useLiveRead(id, hint=>hint.ids.requirementId===id ||
    (hint.type==='BUSINESS_CHANGED' && hint.ids.businessId===user?.businessId), async signal=>{
    try {
      const next = await fetchRequirement(id,signal);
      if (obsolete(signal)) return;
      setItem(next);
      setError('');
    } catch (err) {
      if (obsolete(signal)) return;
      const denied=isAxiosError(err) && [403,404].includes(err.response?.status ?? 0);
      if (denied) setItem(undefined);
      setError(denied?'This requirement is unavailable to your business.':extractErrorMessage(err));
    }
  });

  return <div className="mx-auto max-w-3xl space-y-4">
    <ActionLink to={{pathname:'/requirements',search}}><ArrowLeft size={16} aria-hidden/>{ui("Back to My Requirements")}</ActionLink>
    {!item && !error && <p role="status">{ui("Loading requirement…")}</p>}
    {error && <InlineAlert tone="error" title={ui("Unable to load requirement")}
      action={<Button variant="secondary" onClick={()=>{setError('');void refresh();}}>{ui("Retry")}</Button>}>
      {ui(error)}
    </InlineAlert>}
    {item && <>
      <Card className="min-w-0 space-y-3">
        <RequirementOverview item={item} detail/>
        <p className="text-xs text-secondary">{ui("Updated")} {formatDateTime(item.updatedAt)}</p>
        {!error && item.status!=='CLOSED' && <div className="flex flex-wrap gap-2">
          <RequirementLinks item={item} detail/>
        </div>}
      </Card>
      <Card className="min-w-0 space-y-3">
        <h2 className="text-lg font-semibold text-ink">{ui("Notes")}</h2>
        <ItemNotes item={item} detail/>
      </Card>
    </>}
  </div>;
}
