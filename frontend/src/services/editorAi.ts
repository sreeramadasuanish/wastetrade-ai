import { categories } from '../utils/categories';
import { apiClient } from './api';
import type {MaterialCategory} from '../types/api';

export type Target='LISTING'|'REQUIREMENT';
export interface CheckFields {material:string;category:string;description?:string}
interface Report {
  fingerprint:string;
  findings:{field:'category'|'description';code:string;suggestedCategory?:MaterialCategory|null}[];
}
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
