import { useRef, useState } from 'react';
import { SearchAssistant } from './Discovery';
import { useReading } from '../context/ReadingContext';
import { useLocation, useSearchParams } from 'react-router-dom';
import { SlidersHorizontal, X } from 'lucide-react';
import { Button } from './Button';
import { fieldInputClass } from './FormField';
import type { MarketplaceQuery } from '../types/marketplace';
import { useAuth } from '../context/AuthContext';
import { trapTab } from './keyboard';

const keys = ['q','category','quality','minQuality','unit','city','minQuantity','maxQuantity','minPrice',
  'maxPrice','createdFrom','createdTo','windowFrom','windowTo','endsWithinDays','sort','status','scope','view'];
type Kind = 'market' | 'listing' | 'requirement';

export function useInventoryQuery() {
  const [params, setParams] = useSearchParams();
  const {features:{calendar}}=useAuth();
  const page = Math.max(0, Math.min(2147483647, Math.trunc(Number(params.get('page'))) || 0));
  const criteria = new URLSearchParams();
  for (const key of keys) if (params.get(key)) criteria.set(key, params.get(key)!);
  const unavailableDates = !calendar && (
    ['windowFrom','windowTo','endsWithinDays'].some(key=>criteria.has(key)) ||
    ['start','deadline'].includes(criteria.get('sort') || '') ||
    ['upcoming','expired'].includes(criteria.get('view') || ''));
  if (unavailableDates) {
    for (const key of ['windowFrom','windowTo','endsWithinDays']) criteria.delete(key);
    if (['start','deadline'].includes(criteria.get('sort') || '')) criteria.delete('sort');
    if (['upcoming','expired'].includes(criteria.get('view') || '')) criteria.delete('view');
  }
  if (!criteria.has('view')) criteria.set('view', criteria.has('scope') || criteria.has('status') ? 'all' : 'active');
  const query: MarketplaceQuery = { ...Object.fromEntries(criteria), page, size: 12 };
  function setPage(next: number, replace = false) {
    const url = new URLSearchParams(criteria);
    if (next) url.set('page', String(next));
    setParams(url, { replace });
  }
  return { query, page, setPage, criteria, setParams, calendar, unavailableDates };
}

export function FilterBar({ kind }: {kind: Kind}) {
  const {criteria, setParams, calendar, unavailableDates} = useInventoryQuery();
  const {search,availability} = useReading();
  const location = useLocation();
  const [aiMode,setAiMode] = useState(false);
  const smart = kind==='market' && search;
  const assisted = smart && aiMode;
  const dialog = useRef<HTMLDialogElement>(null);
  const [message, setMessage] = useState('');
  const demand = kind === 'requirement';
  const views = demand ? ['active','drafts','upcoming','fulfilled','awaiting','completed','expired','closed','all']
    : ['active','drafts','paused','upcoming','history','all','published','available'];
  const selected = criteria.get('scope') === 'all' ? criteria.get('view') : criteria.get('scope') || criteria.get('view');
  const amount = demand ? 'Outstanding / unmet' : kind==='listing' ? 'Available (unreserved)' : 'Available';
  const price = demand ? 'Budget' : 'Price';
  const dates = demand ? 'Demand' : 'Supply';
  const labels: Record<string,string> = {
    q:'Search', category:'Category', city:'Location or city', unit:'Unit', quality:demand?'Requested grade':'Grade',
    minQuality:'Minimum grade', status:'Status across all views', sort:'Sort', minQuantity:amount+' minimum', maxQuantity:amount+' maximum',
    minPrice:price+' minimum (INR)', maxPrice:price+' maximum (INR)', createdFrom:'Created from', createdTo:'Created through',
    windowFrom:dates+' overlaps from', windowTo:dates+' overlaps through', endsWithinDays:'Ends within days'
  };
  const sorts: Record<string,string> = { newest:'Newest', oldest:'Oldest', price_asc:price+(demand?' ceiling':'')+' ↑',
    price_desc:price+(demand?' ceiling':'')+' ↓', quantity_asc:amount+' ↑', quantity_desc:amount+' ↓',
    ...(calendar ? {start:'Next start',deadline:'Nearest deadline'} : {}) };
  const chips = [...criteria].filter(([k])=>k!=='view' && k!=='scope');
  function apply(next: URLSearchParams) {
    for (const [key,value] of [...next]) {
      if (!value.trim() || (key==='sort' && value==='newest')) next.delete(key);
      else next.set(key,value.trim());
    }
    const normalized = (filters:URLSearchParams) => {
      const values = new URLSearchParams(filters);
      if (values.get('view')==='active') values.delete('view');
      if (values.get('sort')==='newest') values.delete('sort');
      values.sort();
      return values.toString();
    };
    if (!smart || normalized(criteria)!==normalized(next)) setParams(next);
    dialog.current?.close();
  }
  function openFilters(preview?:URLSearchParams) {
    setMessage('');
    const form=dialog.current?.querySelector('form');
    form?.reset();
    preview?.forEach((value,key)=>{
      const input=form?.elements.namedItem(key);
      if (input instanceof HTMLInputElement || input instanceof HTMLSelectElement) input.value=value;
    });
    dialog.current?.showModal();
  }
  function remove(key: string) {
    const next = new URLSearchParams(criteria);
    next.delete(key);
    if (key==='unit') {
      for (const k of ['minQuantity','maxQuantity','minPrice','maxPrice']) next.delete(k);
      if (/^(quantity|price)_/.test(next.get('sort') || '')) next.delete('sort');
    }
    apply(next);
  }
  function field(name:string, options?:string[], type='text') {
    const props={name, defaultValue:criteria.get(name) || '', className:fieldInputClass+' min-w-0'};
    return <label key={name} className="grid min-w-0 gap-1 text-sm">{labels[name]}
      {options ? <select {...props}>
        {name!=='sort' && <option value="">Any</option>}
        {options.map(o=><option key={o} value={o}>{name==='sort'?sorts[o]:o}</option>)}
      </select> : <input {...props} type={type} min={type==='number'?0:undefined} step={name==='endsWithinDays'?1:'any'} />}
    </label>;
  }
  return <div className="space-y-3">
    {unavailableDates && <p role="status" className="text-sm text-secondary">Calendar filters are unavailable. Results use the other selected filters.</p>}
    {kind!=='market' && <nav aria-label="Inventory filters" className="flex flex-wrap gap-2">
      {views.filter(v=>calendar || !['upcoming','expired'].includes(v)).map(v=>
        <button key={v} type="button" aria-pressed={selected===v}
          className="min-h-11 rounded-full border border-border-subtle bg-white px-3 text-sm text-forest aria-pressed:bg-forest aria-pressed:text-white"
          onClick={()=>{
            const next=new URLSearchParams(criteria);
            next.delete('scope');
            next.delete('status');
            const scoped=['published','available'].includes(v);
            next.set('view',scoped?'all':v);
            if(scoped)next.set('scope',v);
            apply(next);
          }}>{v==='awaiting'?'Awaiting completion':v[0].toUpperCase()+v.slice(1)}</button>)}
    </nav>}
    {kind==='market' && <div className="space-y-2">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Marketplace search mode">
        <Button variant={assisted?'secondary':'primary'} aria-pressed={!assisted}
          onClick={()=>setAiMode(false)}>Keyword search</Button>
        {smart && <Button variant={assisted?'primary':'secondary'} aria-pressed={assisted}
          onClick={()=>setAiMode(true)}>Search with AI</Button>}
      </div>
      {!assisted && <p className="text-sm text-secondary" id="keyword-help">
        Match a word or exact phrase in the material name or notes.{' '}
        {smart ? 'Use Search with AI for requests with location, price or quantity.'
          : availability==='loading' ? 'Checking AI search availability…'
          : availability==='failed' ? 'AI search availability is unknown. Retry above.'
          : availability==='expired' ? 'Sign in again to check AI search.'
          : 'AI search is disabled in this environment.'}
      </p>}
    </div>}
    <form key={criteria.toString()} className={assisted?'hidden':'flex flex-wrap gap-2'} onSubmit={event=>{
      event.preventDefault();
      const next=new URLSearchParams(criteria);
      next.set('q', String(new FormData(event.currentTarget).get('q')||''));
      apply(next);
    }}>
      <input className={fieldInputClass+' min-w-0 flex-1 basis-48'} type="search" name="q" defaultValue={criteria.get('q')||''}
        aria-describedby={kind==='market'?'keyword-help':undefined} placeholder="Search materials…" aria-label="Search materials" />
      <Button type="submit">Search</Button>
      <Button variant="secondary" icon={<SlidersHorizontal className="h-4 w-4"/>}
        onClick={()=>openFilters()}>Filters</Button>
    </form>
    {smart && <SearchAssistant visible={!!assisted} criteria={criteria} labels={labels} sorts={sorts} identity={location.key}
      edit={openFilters} apply={apply} />}
    {kind==='market' && <div role="group" aria-label="Filter by material category" className="flex flex-wrap gap-2">
      {['All','Metal','Plastic','Textile','Paper'].map(label=>{
        const category=label==='All'?'':label.toUpperCase();
        return <button key={label} aria-pressed={(criteria.get('category')||'')===category}
          className="min-h-11 rounded-full border border-border-subtle px-4 text-sm aria-pressed:bg-mint"
          onClick={()=>{const next=new URLSearchParams(criteria);next.set('category',category);apply(next);}}>{label}</button>;
      })}
    </div>}
    {!!chips.length && <div className="flex flex-wrap items-center gap-2">
      {chips.map(([key,value])=><button key={key} onClick={()=>remove(key)} aria-label={'Remove '+labels[key]}
        className="min-h-11 max-w-full break-words rounded-xl bg-mint px-3 py-2 text-sm text-forest">{labels[key]} · {key==='sort'?sorts[value]:value} ×</button>)}
      <Button variant="ghost" onClick={()=>apply(new URLSearchParams())}>Clear all</Button>
    </div>}
    <dialog ref={dialog} onKeyDown={trapTab} aria-labelledby="filters-title" className="m-auto max-h-[90dvh] w-[min(94vw,42rem)] overflow-y-auto rounded-2xl bg-white text-ink backdrop:bg-ink/40">
      <form key={criteria.toString()} className="space-y-4 p-5" onSubmit={event=>{
        event.preventDefault();
        const next = new URLSearchParams(criteria);
        new FormData(event.currentTarget).forEach((v,k)=>next.set(k,String(v)));
        if (next.get('status') && next.get('status') !== criteria.get('status')) {
          next.delete('scope');
          next.set('view','all');
        }
        if(!next.get('unit') && (['minPrice','maxPrice','minQuantity','maxQuantity'].some(k=>next.get(k)) || /^(price|quantity)_/.test(next.get('sort')||'')))
          return setMessage('Select a unit for price or quantity comparisons.');
        for(const [low,high] of [['minPrice','maxPrice'],['minQuantity','maxQuantity'],['createdFrom','createdTo'],['windowFrom','windowTo']]){
          const a=next.get(low), b=next.get(high);
          if(a && b && (low.startsWith('min') ? Number(a)>Number(b) : a>b)) return setMessage(labels[low]+' must not exceed '+labels[high]+'.');
        }
        apply(next);
      }}>
        <div className="flex items-center justify-between"><h2 id="filters-title" className="text-lg font-semibold">Filters</h2>
          <Button variant="ghost" aria-label="Close filters" onClick={()=>dialog.current?.close()}><X/></Button></div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {smart && field('q')}
          {field('category',['METAL','PLASTIC','TEXTILE','PAPER'])}{field('city')}
          {field('quality',['A','B','C'])}{field('minQuality',['A','B','C'])}
          {kind!=='market' && field('status', demand?['ACTIVE','DRAFT','CLOSED']:['ACTIVE','DRAFT','PAUSED','CLOSED','REMOVED'])}
          {field('unit',['KG','TONNE','PIECE'])}{field('sort',Object.keys(sorts))}
        </div>
        <p className="text-sm text-secondary">Choose a unit to compare amounts or prices. {demand && 'Budgets match overlapping ranges.'} Dates use Asia/Kolkata.</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {['minQuantity','maxQuantity','minPrice','maxPrice'].map(k=>field(k,undefined,'number'))}
          {['createdFrom','createdTo',...(calendar?['windowFrom','windowTo']:[])].map(k=>field(k,undefined,'date'))}
          {calendar && field('endsWithinDays',undefined,'number')}
        </div>
        {message && <p role="alert" className="text-sm text-red-700">{message}</p>}
        <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 bg-white py-2">
          <Button variant="secondary" onClick={()=>{apply(new URLSearchParams());dialog.current?.querySelector("form")?.reset();}}>Reset</Button>
          <Button type="submit">Apply filters</Button>
        </div>
      </form>
    </dialog>
  </div>;
}
