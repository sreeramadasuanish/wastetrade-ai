import { translate as ui, useLanguage } from '../i18n/locale';
import { categories, categoryName } from '../utils/categories';
import { Search, Sparkles, SlidersHorizontal, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { SearchAssistant } from './Discovery';
import { useReading } from '../context/ReadingContext';
import { useLocation, useSearchParams } from 'react-router-dom';
import { Button } from './Button';
import { fieldInputClass } from './FormField';
import type { MarketplaceQuery } from '../types/marketplace';
import { useAuth } from '../context/AuthContext';
import { trapTab } from './keyboard';

const keys = ['q','category','quality','minQuality','unit','city','minQuantity','maxQuantity','minPrice',
  'maxPrice','createdFrom','createdTo','windowFrom','windowTo','endsWithinDays','sort','status','scope','view'];
type Kind = 'market' | 'match' | 'listing' | 'requirement';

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
  useLanguage();
  const {criteria, setParams: update, calendar, unavailableDates} = useInventoryQuery();
  const [params] = useSearchParams();
  const keyword = useRef<HTMLInputElement>(null);
  const matching=kind==='match';
  const owned=kind==='listing'||kind==='requirement';
  function setParams(next:URLSearchParams) {
    if(matching){
      next.delete('scope');
      next.delete('view');
      if(params.has('requirementId')) next.set('requirementId',params.get('requirementId')!);
      if(params.get('scope')==='all') next.set('scope','all');
    }
    update(next);
  }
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
  const defaultSort = matching ? 'score' : 'newest';
  if (matching) sorts.score='Best match';
  function quick(key:string,value:string) {
    const next = new URLSearchParams(criteria);
    if(!assisted && keyword.current) next.set('q',keyword.current.value);
    next.set(key,value);
    if(key==='sort' && /^(price|quantity)_/.test(value) && !next.has('unit')){
      openFilters(next);
      setMessage('Select a unit for price or quantity comparisons.');
      dialog.current?.querySelector<HTMLSelectElement>('[name="unit"]')?.focus();
      return;
    }
    apply(next);
  }
  const chips = [...criteria].filter(([k])=>k!=='view' && k!=='scope');
  function apply(next: URLSearchParams) {
    for (const [key,value] of [...next]) {
      if (!value.trim() || (key==='sort' && value===defaultSort)) next.delete(key);
      else next.set(key,value.trim());
    }
    const normalized = (filters:URLSearchParams) => {
      const values = new URLSearchParams(filters);
      if (values.get('view')==='active') values.delete('view');
      if (values.get('sort')===defaultSort) values.delete('sort');
      values.sort();
      return values.toString();
    };
    if (normalized(criteria)!==normalized(next) || params.has('page')) setParams(next);
    dialog.current?.close();
  }
  const [draft,setDraft]=useState<Record<string,string>>({});
  function openFilters(preview?:URLSearchParams) {
    setMessage('');
    const next = new URLSearchParams(preview ?? criteria);
    if (!preview && keyword.current && !assisted) next.set('q',keyword.current.value);
    setDraft(Object.fromEntries(next));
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
    const props={name, value:draft[name] ?? (name==='sort'?defaultSort:''), className:fieldInputClass+' min-w-0',
      onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLSelectElement>)=>{
        const value=e.target.value;
        setDraft(previous=>({...previous,[name]:value}));
        setMessage('');
      }};
    return <label key={name} className="grid min-w-0 gap-1 text-sm">{ui(labels[name])}
      {options ? <select {...props}>
        {name!=='sort' && <option value="">{ui("Any")}</option>}
        {options.map(o=><option key={o} value={o}>{name==='sort'?ui(sorts[o]):name==='category'?ui(categoryName(o)):ui(o)}</option>)}
      </select> : <input {...props} type={type} min={type==='number'?0:undefined} step={name==='endsWithinDays'?1:'any'} />}
    </label>;
  }
  return <div className="space-y-3">
    {unavailableDates && <p role="status" className="text-sm text-secondary">{ui("Calendar filters are unavailable. Results use the other selected filters.")}</p>}
    {owned && <nav aria-label={ui("Inventory filters")} className="flex flex-wrap gap-2">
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
          }}>{v==='awaiting'?ui('Awaiting completion'):ui(v[0].toUpperCase()+v.slice(1))}</button>)}
    </nav>}
    <div className="filter-surface space-y-3">
    {kind==='market' && <div className="flex flex-wrap items-center gap-3">
      <div className="search-mode flex flex-wrap gap-1" role="group" aria-label={ui("Marketplace search mode")}>
        <Button variant={assisted?'secondary':'primary'} aria-pressed={!assisted}
          onClick={()=>setAiMode(false)}>{ui("Keyword search")}</Button>
        {smart && <Button icon={<Sparkles size={16}/>} variant={assisted?'primary':'secondary'} aria-pressed={assisted}
          onClick={()=>setAiMode(true)}>{ui("Search with AI")}</Button>}
      </div>
      {!assisted && <p className={smart?'sr-only':'text-xs text-secondary'} id="keyword-help">
        {ui("Match a word or exact phrase in the material name or notes.")}{' '}
        {smart ? ui('Use Search with AI for requests with location, price or quantity.')
          : availability==='loading' ? ui('Checking AI search availability…')
          : availability==='failed' ? ui('AI search availability is unknown. Retry above.')
          : availability==='expired' ? ui('Sign in again to check AI search.')
          : ui('AI search is disabled in this environment.')}
      </p>}
    </div>}
    {smart && <SearchAssistant visible={!!assisted} criteria={criteria} labels={labels} sorts={sorts} identity={location.key}
      edit={openFilters} apply={apply} />}
    <div className="discovery-tools">
      <form className={assisted?'hidden':'search-field'} key={criteria.get('q')||''} onSubmit={event=>{
        event.preventDefault(); quick('q',keyword.current?.value||'');
      }}>
        <input ref={keyword} className={fieldInputClass} type="search" name="q" defaultValue={criteria.get('q')||''}
          aria-describedby={kind==='market'?'keyword-help':undefined} placeholder={ui("Search materials…")} aria-label={ui("Search materials")} />
        <Button type="submit" aria-label={ui("Search")}><Search size={19}/></Button>
      </form>
      <select className={fieldInputClass} aria-label={ui("Filter by material category")} value={criteria.get('category')||''}
        onChange={e=>quick('category',e.target.value)}>
        <option value="">{ui("All categories")}</option>
        {categories.map(code=><option key={code} value={code}>{ui(categoryName(code))}</option>)}
      </select>
      <select className={fieldInputClass} aria-label={ui("Sort by")} value={criteria.get('sort')||defaultSort}
        onChange={e=>quick('sort',e.target.value)}>
        {Object.entries(sorts).map(([key,label])=><option key={key} value={key}>{ui(label)}</option>)}
      </select>
      <Button variant="secondary" aria-label={ui("Filters")} aria-haspopup="dialog" icon={<SlidersHorizontal size={17}/>}
        onClick={()=>openFilters()}>{ui("Filters")}{!!chips.length && <span aria-hidden className="filter-count">{chips.length}</span>}</Button>
    </div>
    {!!chips.length && <div className="flex flex-wrap items-center gap-2">
      {chips.map(([key,value])=><button key={key} onClick={()=>remove(key)} aria-label={ui('Remove ')+ui(labels[key])}
        className="min-h-11 max-w-full break-words rounded-xl bg-mint px-3 py-2 text-sm text-forest">{ui(labels[key])} · {key==='sort'?ui(sorts[value]):key==='category'?ui(categoryName(value)):['unit','status'].includes(key)?ui(value):value} ×</button>)}
      <Button variant="ghost" onClick={()=>{if(keyword.current)keyword.current.value=''; apply(new URLSearchParams());}}>{ui("Clear all")}</Button>
    </div>}
    </div>
    <dialog ref={dialog} onKeyDown={trapTab} aria-labelledby="filters-title" className="filter-dialog m-auto max-h-[90dvh] w-[min(94vw,42rem)] overflow-y-auto rounded-2xl bg-white text-ink backdrop:bg-ink/40">
      <form className="space-y-4 p-5" onSubmit={event=>{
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
        <div className="flex items-center justify-between"><h2 id="filters-title" className="text-lg font-semibold">{ui("Filters")}</h2>
          <Button variant="ghost" aria-label={ui("Close filters")} onClick={()=>dialog.current?.close()}><X/></Button></div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {field('q')}
          {field('category',categories)}{field('city')}
          {field('quality',['A','B','C'])}{field('minQuality',['A','B','C'])}
          {owned && field('status', demand?['ACTIVE','DRAFT','CLOSED']:['ACTIVE','DRAFT','PAUSED','CLOSED','REMOVED'])}
          {field('unit',['KG','TONNE','PIECE'])}{field('sort',Object.keys(sorts))}
        </div>
        <p className="text-sm text-secondary">{ui("Choose a unit to compare amounts or prices.")} {demand && ui('Budgets match overlapping ranges.')} {ui("Dates use Asia/Kolkata.")}</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {['minQuantity','maxQuantity','minPrice','maxPrice'].map(k=>field(k,undefined,'number'))}
          {['createdFrom','createdTo',...(calendar?['windowFrom','windowTo']:[])].map(k=>field(k,undefined,'date'))}
          {calendar && field('endsWithinDays',undefined,'number')}
        </div>
        {message && <p role="alert" className="text-sm text-red-700">{ui(message)}</p>}
        <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 bg-white py-2">
          <Button variant="secondary" onClick={()=>{if(keyword.current)keyword.current.value='';apply(new URLSearchParams());}}>{ui("Reset")}</Button>
          <Button type="submit">{ui("Apply filters")}</Button>
        </div>
      </form>
    </dialog>
  </div>;
}
