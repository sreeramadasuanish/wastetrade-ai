import { translate as ui, useLanguage } from '../i18n/locale';
import { SlidersHorizontal, X, Search } from 'lucide-react';
import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from './Button';
import { fieldInputClass } from './FormField';
import type { TradeFiltersQuery } from '../types/negotiation';

export function useTradeQuery() {
  const [params, setParams] = useSearchParams();
  const page = Math.max(0, Math.min(2147483647, Math.trunc(Number(params.get('page'))) || 0));
  const filters: TradeFiltersQuery = {};
  for (const key of ['material','counterparty','unit','sort','createdFrom','createdTo'] as const) {
    const value = params.get(key);
    if (value) filters[key] = value;
  }
  const apply = (values: Record<string,string>, replace = false) => {
    const next = new URLSearchParams(params);
    next.delete('page');
    for (const [key,value] of Object.entries(values)) {
      if (value) next.set(key,value); else next.delete(key);
    }
    setParams(next,{replace});
  };
  const setPage = (value: number, replace = false) => apply({page:value ? String(value) : ''},replace);
  return {page, params, filters, apply, setPage};
}

export function TradeFilters({offers=false}: {offers?:boolean}) {
  useLanguage();
  const {params,apply} = useTradeQuery();
  const [,setParams] = useSearchParams();
  const dialog=useRef<HTMLDialogElement>(null);
  const material=useRef<HTMLInputElement>(null);
  const fields:Record<string,string>={material:'Material',counterparty:'Counterparty business',role:'My role',sort:'Sort by',createdFrom:'Created from',createdTo:'Created through',unit:'Unit',status:'Revision status'};
  const orders:Record<string,string>={'':'Newest',oldest:'Oldest',price_asc:'Unit price ↑',price_desc:'Unit price ↓',quantity_asc:'Quantity ↑',quantity_desc:'Quantity ↓'};
  const [draft,setDraft]=useState<Record<string,string>>({});
  function open(sort=params.get('sort')||''){
    setDraft({...Object.fromEntries(params),sort,material:material.current?.value||''});
    setError(!params.get('unit') && /^(price|quantity)_/.test(sort)?'Choose a unit to compare quantities or prices.':'');
    dialog.current!.showModal();
  }
  const [error,setError] = useState('');
  const control = (key:string) => ({name:key,value:draft[key] || '', className:fieldInputClass+' min-w-0',
    onChange:(event:React.ChangeEvent<HTMLInputElement|HTMLSelectElement>)=>{
      const value=event.target.value;
      setDraft(old=>({...old,[key]:value}));
      setError('');
    }});
  const chips = [...params].filter(([key])=>['material','counterparty','role','sort','createdFrom','createdTo','unit','listingId',...(offers?['status']:[])].includes(key));
  return <div className="filter-surface space-y-3">
    <div className="discovery-tools">
      <form key={params.get('material')||''} className="search-field" onSubmit={e=>{e.preventDefault();apply({material:material.current!.value.trim()});}}>
        <input className={fieldInputClass} ref={material} type="search" defaultValue={params.get('material')||''} placeholder={ui("Search materials…")} aria-label={ui("Search materials")}/>
        <Button type="submit" aria-label={ui("Search")}><Search size={18}/></Button>
      </form>
      <select className={fieldInputClass} aria-label={ui("Sort by")} value={params.get('sort')||''} onChange={e=>{
        const sort=e.target.value;
        if(!params.get('unit') && /^(price|quantity)_/.test(sort)) open(sort);
        else apply({sort,material:material.current?.value.trim()||''});
      }}>{Object.entries(orders).map(([key,label])=><option key={key} value={key}>{ui(label)}</option>)}</select>
      <Button variant="secondary" icon={<SlidersHorizontal size={17}/>} onClick={()=>open()} aria-haspopup="dialog">{ui("Filters")}</Button>
    </div>
    <dialog className="filter-dialog m-auto max-h-[90dvh] w-[min(94vw,42rem)] overflow-y-auto rounded-2xl bg-white p-5 text-ink backdrop:bg-ink/40" ref={dialog} aria-labelledby="trade-filter-title">
      <div className="flex items-center justify-between"><h2 className="font-bold" id="trade-filter-title">{ui("Filter and sort")}</h2>
        <Button variant="ghost" aria-label={ui("Close filters")} onClick={()=>dialog.current?.close()}><X/></Button></div>
      <form className="mt-3 space-y-3 text-sm" onSubmit={event=>{
        event.preventDefault();
        const values: Record<string,string> = {};
        new FormData(event.currentTarget).forEach((v,k)=>values[k]=String(v).trim());
        if(values.createdFrom && values.createdTo && values.createdFrom>values.createdTo)
          return setError('Start date must be on or before the end date.');
        if(!values.unit && /^(price|quantity)_/.test(values.sort))
          return setError('Choose a unit to compare quantities or prices.');
        if(offers && values.status && values.status !== 'PENDING') values.view='history';
        setError('');
        dialog.current?.close();
        apply(values);
      }}>
        <div className="grid gap-3 sm:grid-cols-2 ">
          <label>{ui("My role")}<select {...control('role')}><option value="">{ui("Either")}</option><option value="buyer">{ui("Buyer")}</option><option value="supplier">{ui("Supplier")}</option></select></label>
          <label>{ui("Material")}<input {...control('material')} type="search" /></label>
          <label>{ui("Counterparty business")}<input {...control('counterparty')} type="search" /></label>
          {offers && <label>{ui("Revision status")}<select {...control('status')}><option value="">{ui("Any")}</option>
            {['PENDING','ACCEPTED','SUPERSEDED','REJECTED','WITHDRAWN'].map(s=><option key={s} value={s}>{ui(s)}</option>)}
          </select></label>}
          <label>{ui("Unit")}<select {...control('unit')}><option value="">{ui("Any")}</option><option value="KG">{ui('KG')}</option><option value="TONNE">{ui('TONNE')}</option><option value="PIECE">{ui('PIECE')}</option></select></label>
          <label>{ui("Sort by")}<select {...control('sort')}><option value="">{ui("Newest")}</option><option value="oldest">{ui("Oldest")}</option>
            <option value="price_asc">{ui("Unit price ↑")}</option><option value="price_desc">{ui("Unit price ↓")}</option>
            <option value="quantity_asc">{ui("Quantity ↑")}</option><option value="quantity_desc">{ui("Quantity ↓")}</option>
          </select></label>
          <label>{ui("Created from")}<input {...control('createdFrom')} type="date" /></label>
          <label>{ui("Created through")}<input {...control('createdTo')} type="date" /></label>
        </div>
        <p className="text-secondary">{ui("Dates refer to")} {offers?ui('revision'):ui('agreement')} {ui("creation in Asia/Kolkata. Price and quantity sorts require a unit.")}</p>
        {error && <p role="alert" className="text-error">{ui(error)}</p>}
        <Button type="submit">{ui("Apply filters")}</Button>
      </form>
    </dialog>
    {chips.length>0 && <div className="flex flex-wrap items-center gap-2 text-sm">
      {chips.map(([key,value])=><button key={key} className="max-w-full break-words rounded-xl bg-mint px-3 py-2 text-forest"
        onClick={()=>apply(key==='unit' && /^(price|quantity)_/.test(params.get('sort') || '') ? {unit:'',sort:''}:{[key]:''})}>
        {key==='listingId'?ui('Selected listing'):ui(fields[key])+' · '+(key==='sort'?ui(orders[value]):['material','counterparty'].includes(key)?value:ui(value))} ×
      </button>)}
      <Button variant="ghost" onClick={()=>{if(material.current)material.current.value='';setError('');setParams({});}}>{ui("Clear all")}</Button>
    </div>}
  </div>;
}
