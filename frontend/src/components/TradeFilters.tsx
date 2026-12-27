import { useState } from 'react';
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
  const {params,apply} = useTradeQuery();
  const [,setParams] = useSearchParams();
  const [error,setError] = useState('');
  const control = (key:string) => ({name:key,defaultValue:params.get(key) || '', className:fieldInputClass+' min-w-0'});
  const chips = [...params].filter(([key])=>['material','counterparty','role','sort','createdFrom','createdTo','unit','listingId',...(offers?['status']:[])].includes(key));
  return <div className="space-y-2">
    <details className="rounded-xl border border-border-subtle bg-white p-4">
      <summary className="cursor-pointer font-medium text-forest">Filter and sort</summary>
      <form key={params.toString()} className="mt-3 space-y-3 text-sm" onSubmit={event=>{
        event.preventDefault();
        const values: Record<string,string> = {};
        new FormData(event.currentTarget).forEach((v,k)=>values[k]=String(v).trim());
        if(values.createdFrom && values.createdTo && values.createdFrom>values.createdTo)
          return setError('Start date must be on or before the end date.');
        if(!values.unit && /^(price|quantity)_/.test(values.sort))
          return setError('Choose a unit to compare quantities or prices.');
        if(offers && values.status && values.status !== 'PENDING') values.view='history';
        setError('');
        apply(values);
      }}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label>My role<select {...control('role')}><option value="">Either</option><option value="buyer">Buyer</option><option value="supplier">Supplier</option></select></label>
          <label>Material<input {...control('material')} type="search" /></label>
          <label>Counterparty business<input {...control('counterparty')} type="search" /></label>
          {offers && <label>Revision status<select {...control('status')}><option value="">Any</option>
            {['PENDING','ACCEPTED','SUPERSEDED','REJECTED','WITHDRAWN'].map(s=><option key={s}>{s}</option>)}
          </select></label>}
          <label>Unit<select {...control('unit')}><option value="">Any</option><option>KG</option><option>TONNE</option><option>PIECE</option></select></label>
          <label>Sort by<select {...control('sort')}><option value="">Newest</option><option value="oldest">Oldest</option>
            <option value="price_asc">Unit price ↑</option><option value="price_desc">Unit price ↓</option>
            <option value="quantity_asc">Quantity ↑</option><option value="quantity_desc">Quantity ↓</option>
          </select></label>
          <label>Created from<input {...control('createdFrom')} type="date" /></label>
          <label>Created through<input {...control('createdTo')} type="date" /></label>
        </div>
        <p className="text-secondary">Dates refer to {offers?'revision':'agreement'} creation in Asia/Kolkata. Price and quantity sorts require a unit.</p>
        {error && <p role="alert" className="text-error">{error}</p>}
        <Button type="submit">Apply filters</Button>
      </form>
    </details>
    {chips.length>0 && <div className="flex flex-wrap items-center gap-2 text-sm">
      {chips.map(([key,value])=><button key={key} className="max-w-full break-words rounded-xl bg-mint px-3 py-2 text-forest"
        onClick={()=>apply(key==='unit' && /^(price|quantity)_/.test(params.get('sort') || '') ? {unit:'',sort:''}:{[key]:''})}>
        {key==='listingId'?'Selected listing':key.replace(/([A-Z])/g,' $1')+' · '+value.replaceAll('_',' ')} ×
      </button>)}
      <Button variant="ghost" onClick={()=>{setError('');setParams({});}}>Reset filters</Button>
    </div>}
  </div>;
}
