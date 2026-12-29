import axios from 'axios';
import { apiClient, extractErrorMessage } from './api';

export interface Source {
  kind: 'LISTING' | 'REQUIREMENT' | 'OFFER' | 'DEAL' | 'MATCH';
  id: string;
  version: string;
  requirementId?: string;
  explanation?: string;
}

export interface Translation {
  translationId: string;
  sourceLanguageCode: string;
  targetLanguageCode: string;
  version: string;
  translatedText: string;
}

export interface Capabilities { descriptions: boolean; speech: boolean; search?: boolean; insights?: boolean; check?: boolean; documents?: boolean; negotiation?: boolean; chat?: boolean; dictate?: boolean; voice?: boolean }

export const capabilityLabels = {
  descriptions: 'Note translation', speech: 'Text to speech', search: 'AI marketplace search',
  insights: 'Dashboard insights', check: 'Consistency checks', documents: 'PDF import',
  negotiation: 'Negotiation assistant', chat: 'Text assistant', voice: 'Voice assistant', dictate: 'Smart dictation',
} satisfies Record<keyof Capabilities, string>;

export async function capabilities(signal: AbortSignal) {
  const {data} = await apiClient.get<Capabilities>('/api/v1/ai/capabilities', {signal});
  if (typeof data?.descriptions !== 'boolean' || typeof data?.speech !== 'boolean') {
    throw new Error('Invalid AI availability response');
  }
  const result: Capabilities = {descriptions:data.descriptions, speech:data.speech};
  for (const key of Object.keys(capabilityLabels) as (keyof Capabilities)[]) {
    const flag = data[key];
    if (flag !== undefined && typeof flag !== 'boolean') throw new Error('Invalid AI availability flag');
    if (flag !== undefined) result[key] = flag;
  }
  return result;
}

interface Reading extends Source {
  sourceLanguageCode: string;
  targetLanguageCode: string;
  viaEnglish: boolean;
  translationId?: string;
}

export async function translateDescription(payload: Reading, signal: AbortSignal) {
  const {data} = await apiClient.post<Translation>('/api/v1/ai/descriptions/translate', payload, {signal, timeout: 50000});
  if (data.version !== payload.version || !data.translatedText?.trim() || !data.translationId ||
      data.targetLanguageCode !== payload.targetLanguageCode || data.sourceLanguageCode !== payload.sourceLanguageCode)
    throw Error('Invalid translation');
  return data;
}

export type NoteInput={text:string;sourceLanguageCode:string;targetLanguageCode:string;viaEnglish:boolean};

export async function translateNote(input:NoteInput, signal:AbortSignal) {
  const {data}=await apiClient.post<{translatedText:string;targetLanguageCode:string}>('/api/v1/ai/notes/translate',input,{signal,timeout:50000});
  if (!data.translatedText?.trim() || data.targetLanguageCode!==input.targetLanguageCode) throw Error('Invalid translation');
  return data.translatedText;
}

export async function synthesize(payload: Reading | NoteInput, signal: AbortSignal) {
  try {
    const {data} = await apiClient.post<Blob>('text' in payload?'/api/v1/ai/notes/speech':'/api/v1/ai/speech', payload, {responseType:'blob', signal, timeout:50000});
    if (data.type !== 'audio/wav' || data.size <= 44) throw Error('Invalid audio');
    return data;
  } catch (error) {
    // Axios also returns a Blob for the normal JSON error envelope.
    if (axios.isAxiosError(error) && error.response?.data instanceof Blob && error.response.data.size < 8192) {
      try { error.response.data = JSON.parse(await error.response.data.text()); } catch { /* generic error */ }
    }
    throw error;
  }
}

export function readingError(error: unknown) {
  return axios.isAxiosError(error) ? extractErrorMessage(error) : 'Reading assistance failed. You can still use the original text.';
}
