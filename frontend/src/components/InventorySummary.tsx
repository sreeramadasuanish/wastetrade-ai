import { translate as ui, useLanguage } from '../i18n/locale';
import { MaterialTranslation } from './MaterialTranslation';
import { categoryName } from '../utils/categories';
import { Building2, MapPin } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import type { ListingSummary } from '../types/marketplace';
import type { ListingResponse, RequirementResponse } from '../types/trade';
import { formatInr, formatQuantity } from '../utils/format';
import { DateRange } from './BusinessDates';
import { ActionLink } from './Button';
import { Description } from './ReadingControls';
import { RequirementProgress } from './RequirementProgress';
import { StatusBadge, type BadgeTone } from './StatusBadge';

type Item = ListingSummary | ListingResponse | RequirementResponse;
const tones:Record<Item['status'], BadgeTone> = {
  DRAFT:'neutral', ACTIVE:'success', PAUSED:'warning', CLOSED:'neutral', REMOVED:'error',
};

export function CompanyName({name,buyer=false}:{name:string;buyer?:boolean}) {
  useLanguage();
  return <div className="flex min-w-0 items-start gap-2">
    <Building2 size={18} className="mt-1 shrink-0 text-forest" aria-hidden/>
    <div className="min-w-0">
      <p className="text-xs font-medium uppercase tracking-wide text-secondary">{buyer?ui('Buyer'):ui('Supplier')}</p>
      <p className="font-semibold text-forest [overflow-wrap:anywhere]">{name}</p>
    </div>
  </div>;
}

export function InventoryHeading({item,extra,detail=false}:{item:Item;extra?:ReactNode;detail?:boolean}) {
  useLanguage();
  const buyer='minimumQuality' in item;
  const Title=detail?'h1':'h2';
  return <>
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0 flex-1 basis-36">
        <p className="text-xs font-medium uppercase tracking-wide text-secondary">
          {ui(categoryName(item.category))} · {buyer?ui('Min Grade ')+item.minimumQuality:ui('Grade ')+item.quality}
        </p>
        <Title className={`font-semibold text-ink [overflow-wrap:anywhere] ${detail?'text-2xl':'text-lg'}`}>{item.material}</Title>
      </div>
      <div className="flex flex-wrap gap-2">
        <StatusBadge label={!buyer && item.status==='ACTIVE'?ui('Published'):ui(item.status)} tone={tones[item.status]}/>
        {extra}
      </div>
    </div>
    {detail && <MaterialTranslation name={item.material}/>}
    <CompanyName buyer={buyer} name={item.businessName}/>
    <p className="flex items-start gap-2 text-sm text-secondary [overflow-wrap:anywhere]">
      <MapPin size={16} className="mt-0.5 shrink-0" aria-hidden/>{item.location}
    </p>
    <DateRange detail={detail} eligibility={item.eligibility} demand={buyer}
      start={buyer?item.requiredFrom:item.availableFrom} end={buyer?item.requiredBy:item.availableUntil}/>
  </>;
}

export function ItemNotes({item,detail=false}:{item:Item;detail?:boolean}) {
  return <Description business={item.businessName} material={item.material} detail={detail}
    source={{kind:'minimumQuality' in item?'REQUIREMENT':'LISTING',id:item.id,version:item.updatedAt}}
    text={'description' in item?item.description:undefined} hasNotes={'hasNotes' in item && item.hasNotes}/>;
}

export function RequirementOverview({item,detail=false}:{item:RequirementResponse;detail?:boolean}) {
  useLanguage();
  return <>
    <InventoryHeading item={item} detail={detail}/>
    <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-border-subtle pt-3 text-sm">
      <span className="font-medium text-ink">{formatQuantity(item.quantity,item.unit)} {ui("requested")}</span>
      <span className="font-semibold text-forest">{formatInr(item.minPrice)} – {formatInr(item.maxPrice)} / {ui(item.unit)}</span>
    </div>
    {item.status!=='DRAFT' && <RequirementProgress requirement={item}/>}
  </>;
}

export function RequirementLinks({item,detail=false}:{item:RequirementResponse;detail?:boolean}) {
  useLanguage();
  const {search} = useLocation();
  return <>
    {!detail && <ActionLink state={{requirementsSearch:search}} to={'/requirements/'+item.id}>{ui("View details")}</ActionLink>}
    {item.eligibility.eligible && <ActionLink to={'/matches?requirementId='+item.id}>{ui("Find matches")}</ActionLink>}
    {item.status!=='CLOSED' && <ActionLink to={'/requirements/'+item.id+'/edit'}>{ui("Edit")}</ActionLink>}
  </>;
}
