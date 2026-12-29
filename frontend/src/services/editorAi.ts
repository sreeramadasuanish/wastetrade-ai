import { categories } from '../utils/categories';
import { apiClient } from './api';
import type {MaterialCategory} from '../types/api';

export type Target='LISTING'|'REQUIREMENT';
export interface CheckFields {material:string;category:string;description?:string}
interface Report {
  fingerprint:string;
  findings:{field:'category'|'description';code:string;suggestedCategory?:MaterialCategory|null}[];
}
export interface Receipt {key:number;draftId?:string;error?:string}
export interface ReviewRow {
  key:number;
  fields:Record<string,string>;
  evidence:Record<string,{page?:number;confidence?:number}>;
  warnings:string[];
}
export interface Job {
  id:string;
  target:Target;
  expiresAt:string;
  state:'SUBMITTING'|'PROCESSING'|'REVIEW'|'FAILED'|'READY'|'ABANDONED';
  rows:ReviewRow[];
  receipts:Receipt[];
}
export interface Limits {bytes:number;pages:number;rows:number;minutes:number}

const docs='/api/v1/ai/documents';
export async function checkFields(target:Target,fields:CheckFields,recordId:string|undefined,signal:AbortSignal) {
  const fingerprint=crypto.randomUUID();
  const {material,category,description}=fields;
  const {data}=await apiClient.post<Report>('/api/v1/ai/consistency',
    {target,material,category,description,recordId,fingerprint},{signal,timeout:50000});
  if(data.fingerprint!==fingerprint || !Array.isArray(data.findings) || data.findings.length!==2 ||
    !['category','description'].every(field=>data.findings.some(f=>f.field===field)))throw Error('Invalid check');
  return data.findings.filter(f=>f.code==='INCONSISTENT' && (f.field==='description'
    ? !!description?.trim()
    : !!f.suggestedCategory && categories.includes(f.suggestedCategory)
      && f.suggestedCategory!==category));
}
export async function getLimits(signal:AbortSignal) {
  return (await apiClient.get<Limits>(docs+'/limits',{signal})).data;
}
export async function submitPdf(file:File, target:Target, requestId:string,signal:AbortSignal) {
  const form=new FormData();
  form.append('file',file);
  form.append('requestId',requestId);
  form.append('target',target);
  return (await apiClient.post<Job>(docs,form,{signal,timeout:50000})).data;
}
export async function readJob(requestId:string,signal:AbortSignal,id?:string) {
  return (await apiClient.get<Job>(id?docs+'/'+id:docs,{params:id?undefined:{requestId},signal,timeout:15000})).data;
}
export async function abandon(id:string) {
  await apiClient.delete(docs+'/'+id);
}
export async function saveRows(id:string,requestId:string,rows:ReviewRow[]) {
  return (await apiClient.post<Receipt[]>(docs+'/'+id+'/drafts',{
    requestId,confirmed:true,rows:rows.map(({key,fields})=>({key,fields}))
  },{timeout:50000})).data;
}
