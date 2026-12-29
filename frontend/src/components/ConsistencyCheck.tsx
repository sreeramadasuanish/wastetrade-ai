import { translate as ui, useLanguage } from '../i18n/locale';
import { categoryName } from '../utils/categories';
import { useLayoutEffect, useRef, useState } from 'react';
import { checkFields, type Target } from '../services/editorAi';
import { getStoredToken } from '../services/api';
import { useReading } from '../context/ReadingContext';
import { useAuth } from '../context/AuthContext';
import type { MaterialCategory } from '../types/api';
import { Button } from './Button';

type Findings=Awaited<ReturnType<typeof checkFields>>;
type Values={material?:string|null;category?:string|null;description?:string|null};

type Source='form'|'preview';
type Sample={key:string; material:string; category:string; description?:string; delay:number};
const pair=(material:string,category:string)=>JSON.stringify([material.trim().toLowerCase(),category]);

// Only user edits, generation or selecting a PDF row enqueue work. Hydration never does.
export function useConsistency(target:Target,recordId?:string,revision?:string|number){
  const {check}=useReading();
  const {user}=useAuth();
  const token=getStoredToken();
  const [sample,setSample]=useState<Sample>();
  const [source,setSource]=useState<Source>('preview');
  const [findings,setFindings]=useState<Findings>([]);
  const [pending,setPending]=useState(false);
  const active=useRef<{key:string;source:Source}|undefined>(undefined);
  const kept=useRef(new Set<string>());
  const ignoreNotes=useRef(false);

  function clear(field?:string){
    if(field==='description'){
      ignoreNotes.current=true;
      setFindings(old=>old.filter(f=>f.field!=='description'));
      return;
    }
    if(field && field!=='material' && field!=='category')return;
    active.current=undefined;
    setSample(undefined);
    setPending(false);
    setFindings([]);
  }
  function clearPreview(){
    if(active.current?.source==='preview')clear();
  }
  useLayoutEffect(()=>{
    kept.current.clear();
    clear();
  },[target,recordId,revision,token,user?.id,user?.businessId]);

  function inspect(values:Values,where:Source='preview',delay=0){
    const material=values.material?.trim();
    const category=values.category;
    if(!material || material.length>100 || !/\p{L}.*\p{L}/u.test(material) || !category){
      clear();
      return;
    }
    const key=pair(material,category);
    setSource(where);
    // A preview can be applied before its request has finished. Transfer the result in place.
    const description=where==='preview'?values.description?.trim() || undefined:undefined;
    if(active.current?.key===key && !(description && active.current.source==='form')){
      active.current.source=where;
      return;
    }
    clear();
    active.current={key,source:where};
    ignoreNotes.current=false;
    if(!kept.current.has(key) || description)setSample({key,material,category,description,delay});
  }

  useLayoutEffect(()=>{
    if(!check || !sample || !token || active.current?.key!==sample.key)return;
    const controller=new AbortController();
    const current=()=>!controller.signal.aborted && token===getStoredToken() && active.current?.key===sample.key;
    const timer=window.setTimeout(async()=>{
      if(!current())return;
      setPending(true);
      try{
        const result=await checkFields(target,sample,recordId,controller.signal);
        if(current())setFindings(result.filter(f=>f.field==='category'?!kept.current.has(sample.key):!ignoreNotes.current));
      }catch{
        // Provider errors are advisory. The user can still edit and submit the form.
      }finally{
        if(current())setPending(false);
      }
    },sample.delay);
    return ()=>{controller.abort();window.clearTimeout(timer);};
  },[sample,check,token,target,recordId,revision]);

  function keep(field:string){
    if(field==='category' && active.current)kept.current.add(active.current.key);
    if(field==='description')ignoreNotes.current=true;
    setFindings(old=>old.filter(f=>f.field!==field));
  }
  function correct(material:string,category:MaterialCategory){
    if(active.current)active.current.key=pair(material,category);
    setFindings(old=>old.filter(f=>f.field!=='category'));
  }
  return {inspect,clear,clearPreview,keep,correct,source,findings,pending};
}

export function ConsistencyHint({review,field,material,change,source='preview'}:{
  review:ReturnType<typeof useConsistency>;field:string;material:string;change:(value:MaterialCategory)=>void;source?:Source;
}){
  useLanguage();
  if(review.source!==source)return null;
  if(review.pending && field==='category')return <span className="text-xs text-secondary" role="status">{ui("Checking category…")}</span>;
  const finding=review.findings.find(f=>f.field===field);
  if(!finding)return null;
  const category=finding.suggestedCategory;
  const label=category && categoryName(category);
  return <div role="status" className="mt-1 rounded-lg bg-amber-50 px-3 pt-2 text-sm text-ink [overflow-wrap:anywhere]">
    <strong>{category?ui('Suggested correction'):ui('Review notes')}</strong>
    <p>{category?material+ui(' normally belongs to the ')+ui(label)+ui(' category.'):ui('These notes may describe a different material. Review them against ')+material+'.'}</p>
    <div className="flex flex-wrap gap-2">
      {category && <Button variant="ghost" onClick={()=>{review.correct(material,category);change(category);}}>{ui("Change to")} {ui(label)}</Button>}
      <Button variant="ghost" onClick={()=>review.keep(field)}>{ui("Keep original")}</Button>
    </div>
  </div>;
}
