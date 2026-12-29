import { translate as ui, useLanguage } from '../i18n/locale';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeftRight, ClipboardList, Handshake, Package, Sparkles, Store } from 'lucide-react';
import { Card, PageHeader } from '../components';

const workflows = [
  {
    to: '/marketplace',
    title: 'Marketplace',
    description: 'Search and filter active industrial material listings from suppliers.',
    icon: Store,
  },
  {
    to: '/listings',
    title: 'My Listings',
    description: 'Create, edit, upload photos for, and publish your supply listings.',
    icon: Package,
  },
  {
    to: '/requirements',
    title: 'Requirements',
    description: 'Post material requirements with quality grades and INR price ranges.',
    icon: ClipboardList,
  },
  {
    to: '/matches',
    title: 'Matches',
    description: 'Compare eligible supplier listings ranked against your requirements.',
    icon: Sparkles,
  },
  {
    to: '/offers',
    title: 'Offers',
    description: 'Review sent and received offers and negotiate with counteroffers.',
    icon: ArrowLeftRight,
  },
  {
    to: '/deals',
    title: 'Deals',
    description: 'Track confirmed, completed, and cancelled agreements and stock updates.',
    icon: Handshake,
  },
];

const topics = [
  ['intro', 'Getting started', 'Use Dashboard to switch between buying and supplying. Review your business details in Profile before trading.', '/dashboard'],
  ['listing', 'Create a listing', 'Enter your material, quantity, unit, price and availability in My Listings. Review any AI suggestions before publishing.', '/listings/new'],
  ['requirement', 'Create a requirement', 'Describe the material you need, choose a quantity and unit, then check your price range and deadline.', '/requirements/new'],
  ['matches', 'Find matching suppliers', 'Publish a requirement, then open Matches to compare eligible listings. Check stock and dates before making an offer.', '/matches'],
  ['deals', 'Negotiate and complete deals', 'Review terms in Offers. Accepting reserves stock. Open Deals to check the agreement before confirming completion.', '/offers'],
  ['languages', 'Use multilingual assistance', 'In Notes, record or upload speech. Review the text, check the language, and apply only the changes you want. Translation and playback depend on availability.', '/listings/new'],
] as const;

// Import URLs only. An incomplete video/caption pair is never offered for playback.
const assets=import.meta.glob<string>('../tutorials/*/*.{mp4,vtt}',{query:'?url&no-inline',import:'default',eager:true});
const languages = new Intl.DisplayNames(['en'],{type:'language'});
function Tutorials(){
  useLanguage();
  const [topic,select]=useState(0);
  const [choice,choose]=useState('');
  const [failed,setFailed]=useState(false);
  const [id,title,guide,path]=topics[topic];
  const prefix='../tutorials/'+id+'/';
  const available=Object.keys(assets).filter(key=>key.startsWith(prefix) && /^[a-z]{2,3}-IN\.mp4$/.test(key.slice(prefix.length))
    && assets[key.replace(/\.mp4$/,'.vtt')]).map(key=>key.slice(prefix.length,-4)).sort();
  const locale=available.includes(choice)?choice:available[0];
  const source=prefix+locale;
  return <Card>
    <details onToggle={event=>{if(!event.currentTarget.open)event.currentTarget.querySelector('video')?.pause();}}>
      <summary className="cursor-pointer font-semibold text-forest">{ui("Learn how to use WasteTrade AI")}</summary>
      <div className="mt-3 space-y-3 text-sm">
        <div className="flex flex-wrap gap-3">
          <label className="min-w-0">{ui("Topic")}
            <select className="mt-1 block min-h-11 max-w-full rounded-lg border border-border-subtle px-2"
              value={topic} onChange={e=>{select(Number(e.target.value));setFailed(false);}}>
              {topics.map(([key,name],i)=><option key={key} value={i}>{ui(name)}</option>)}
            </select>
          </label>
          {locale && <label>{ui("Video language")}
            <select className="mt-1 block min-h-11 rounded-lg border border-border-subtle px-2" value={locale}
              onChange={e=>{choose(e.target.value);setFailed(false);}}>
              {available.map(code=><option key={code} value={code}>{languages.of(code)}</option>)}
            </select>
          </label>}
        </div>
        <p>{ui(guide)}</p>
        {locale && id==='intro' && <p>{ui("Watch how to find copper in Marketplace and check stock and price before making an offer.")}</p>}
        {locale && <video key={source} className="aspect-[8/5] w-full max-w-2xl rounded-lg bg-black" controls playsInline
          aria-label={ui(title)} preload="none" src={assets[source+'.mp4']} onError={()=>setFailed(true)}>
          <track default kind="captions" srcLang={locale} label={languages.of(locale)} src={assets[source+'.vtt']} onError={()=>setFailed(true)}/>
        </video>}
        {failed && <p role="alert">{ui("Video or captions unavailable. Follow the steps above.")}</p>}
        <Link className="inline-block font-medium text-forest underline" to={path}>{ui("Open")} {ui(path.split('/')[1])}</Link>
      </div>
    </details>
  </Card>;
}

export function HomePage() {
  useLanguage();
  return (
    <div className="space-y-6">
      <div className="welcome"><PageHeader
        title="WasteTrade AI"
        description={ui("Find reusable materials, manage supply and connect with buyers.")}
      /></div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {workflows.map(({ to, title, description, icon: Icon }) => (
          <Link key={to} to={to} className="group block rounded-[12px]">
            <Card className="flex h-full flex-col gap-3 transition-colors group-hover:border-emerald/50">
              <div className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-mint text-forest">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-ink">{ui(title)}</h2>
                <p className="mt-1 text-sm leading-relaxed text-secondary">{ui(description)}</p>
              </div>
            </Card>
          </Link>
        ))}
      </div>
      <Tutorials />
    </div>
  );
}
