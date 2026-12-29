import { translate as ui } from '../i18n/locale';
import { aiLanguage, useLanguage } from '../i18n/locale';
import { categoryName } from '../utils/categories';
import { useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { Button } from './Button';
import { fieldInputClass } from './FormField';
import { useReading } from '../context/ReadingContext';
import { extractErrorMessage, getStoredToken } from '../services/api';
import { observe } from '../services/live';
import { interpretSearch, type SearchProposal } from '../services/marketplaceService';
import { generateInsights } from '../services/dashboardService';
import type { DashboardInsights, Perspective } from '../types/dashboard';
import { formatDateTime } from '../utils/format';

function useAssistant<T>(identity:string) {
  const active = useRef<AbortController | null>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [result,setResult] = useState<T>();
  function reset() {
    active.current?.abort();
    active.current = null;
    setBusy(false);
    setError('');
    setResult(undefined);
  }
  useLayoutEffect(()=>{
    reset();
    return ()=>active.current?.abort();
  },[identity]);
  async function submit(request:(signal:AbortSignal)=>Promise<T>) {
    if (active.current) return;
    const controller = new AbortController();
    const token = getStoredToken();
    active.current = controller;
    setBusy(true);
    setError('');
    const valid = ()=>!controller.signal.aborted && token===getStoredToken();
    try {
      const value = await request(controller.signal);
      if (valid()) setResult(value);
    } catch (err) {
      if (valid()) setError(extractErrorMessage(err));
    } finally {
      if (active.current===controller) {
        active.current = null;
        setBusy(false);
      }
    }
  }
  return {result,busy,error,submit,reset};
}

const cancelHint = 'Cancelling stops this preview. A submitted request may still finish.';
const chip = 'max-w-full break-words rounded-xl bg-mint px-3 py-2 text-sm text-forest';

export function SearchAssistant({visible,criteria,labels,sorts,edit,apply,identity}: {
  visible:boolean;
  criteria:URLSearchParams; labels:Record<string,string>; sorts:Record<string,string>;
  edit:(filters:URLSearchParams)=>void; apply:(filters:URLSearchParams)=>void; identity:string;
}) {
  useLanguage();
  const language = aiLanguage();
  const [query,setQuery] = useState('');
  const task = useAssistant<SearchProposal>(identity+language+visible);
  const proposal = task.result;
  const changes = Object.entries(proposal?.changes || {});
  const unsupportedDates = !sorts.start && changes.some(([key,value])=>
    ['windowFrom','windowTo','endsWithinDays'].includes(key) || (key==='sort' && ['start','deadline'].includes(value)));
  const retained = [...criteria].filter(([key])=>!['view','scope'].includes(key) &&
    !changes.some(([name])=>name===key));
  const next = new URLSearchParams(criteria);
  for (const [key,value] of changes) next.set(key,value);
  const input = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(()=>observe(h=>{
    if (h?.type==='MARKET_DAY') task.reset();
  }),[]);
  if (!visible) return null;
  return <section aria-label={ui("AI search")} className="min-w-0 space-y-3 rounded-xl border border-border-subtle bg-white p-4">
      <label className="grid gap-1 text-sm">{ui("Describe the material you need")}
        <textarea className={fieldInputClass+' min-h-20 resize-y'} ref={input} maxLength={600} value={query}
          onChange={e=>{task.reset();setQuery(e.target.value);}}
          placeholder={ui("At least 500 kg of grade A copper in Pune, up to ₹450/kg")} />
      </label>
      <p className="text-xs text-secondary">{ui("Sarvam suggests filters from your request. Review them before applying.")}</p>
      <div className="flex flex-wrap gap-2">
        <Button isLoading={task.busy} disabled={!query.trim()} icon={<Sparkles size={16} />}
          onClick={()=>task.submit(signal=>interpretSearch(query.trim(),language||'en-IN',criteria,signal))}>
          {task.busy?ui('Interpreting…'):task.error?ui('Retry interpretation'):ui('Interpret search')}
        </Button>
        {task.busy ? <Button variant="secondary" onClick={task.reset}>{ui("Cancel")}</Button>
          : query && <Button variant="ghost" onClick={()=>{task.reset();setQuery('');input.current?.focus();}}>{ui("Reset AI search")}</Button>}

      </div>
      <div role="status" className="space-y-2 text-sm">
        {task.busy && <p>{ui(cancelHint)}</p>}
        {task.error && <p role="alert" className="text-error">{ui(task.error)} {ui("Manual filters are still available.")}</p>}
        {proposal && <>
          <p className="font-medium">{changes.length?ui('Suggested filters'):ui('No filters suggested. Try a more specific request or edit filters.')}</p>
          {changes.length>0 && <div className="flex flex-wrap gap-2" aria-label={ui("Suggested filters")}>
            {changes.map(([key,value])=><span key={key} className={chip}>
              {ui(labels[key])} · {criteria.has(key) && criteria.get(key)!==value && <>{criteria.get(key)} → </>}
              {key==='sort'?ui(sorts[value]??value):key==='category'?ui(categoryName(value)):key==='unit'?ui(value):value}
            </span>)}
          </div>}
          {!!retained.length && <div className="space-y-1">
            <p className="font-medium">{ui("Keeping your existing filters")}</p>
            <div className="flex flex-wrap gap-2">{retained.map(([key,value])=>
              <span key={key} className={chip}>{ui(labels[key])} · {key==='sort'?ui(sorts[value]??value):key==='category'?ui(categoryName(value)):key==='unit'?ui(value):value}</span>)}</div>
          </div>}
          {[...proposal.unsupported,...proposal.clarifications].map(note=><p key={note}>{note}</p>)}
          {unsupportedDates && <p>{ui("Calendar filters are unavailable. Edit filters to review the remaining suggestions.")}</p>}
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={()=>edit(next)}>{ui("Edit filters")}</Button>
            <Button disabled={unsupportedDates || !changes.length || !!proposal.clarifications.length}
              onClick={()=>{apply(next);task.reset();}}>{ui("Apply suggested filters")}</Button>
          </div>
        </>}
      </div>
  </section>;
}

export function DashboardInsightsPanel({perspective,version}:{perspective:Perspective;version?:string}) {
  const {insights} = useReading();
  useLanguage();
  const language = aiLanguage();
  const task = useAssistant<DashboardInsights>(perspective+language+Boolean(insights));
  const data = task.result;
  const stale = data && data.version!==version;
  if (!insights) return null;
  return <section aria-label={ui("AI dashboard insights")} className="space-y-3 rounded-2xl border border-border-subtle bg-white p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold text-ink">{perspective==='supplier'?ui('Supplier'):ui('Buyer')} {ui("insights")}</h2>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" icon={<Sparkles size={16}/>} isLoading={task.busy}
          onClick={()=>task.submit(signal=>generateInsights(perspective,language||'en-IN',signal))}>
          {task.busy?ui('Generating…'):task.error?ui('Retry insights'):data?ui('Regenerate insights'):ui('Generate AI Insights')}
        </Button>
        {task.busy && <Button variant="ghost" onClick={task.reset}>{ui("Cancel")}</Button>}
      </div>
    </div>
    <div role="status" className="space-y-2 text-sm text-secondary">
      {task.busy && <p>{ui(cancelHint)}</p>}
      {task.error && <p role="alert" className="text-error">{ui(task.error)} {ui("Your dashboard figures are still available below.")}</p>}
      {data && <>
        <p>{ui("As of")} <time dateTime={data.asOf}>{formatDateTime(data.asOf)}</time></p>
        {stale ? <p className="font-medium text-ink">{ui("Outdated insights. Regenerate to see current figures.")}</p>
          : !data.items.length ? <p>{ui("No activity to summarize in this view yet.")}</p>
          : <ul className="grid gap-3 sm:grid-cols-2">
            {data.items.map(item=><li key={item.id} className="min-w-0 break-words rounded-xl bg-mint p-3 text-ink">
              <p>{item.text}</p>
              <Link className="inline-block py-2 font-medium text-forest underline" to={item.path}>{item.nextStep}</Link>
            </li>)}
          </ul>}
      </>}
    </div>
  </section>;
}
