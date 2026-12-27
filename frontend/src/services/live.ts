import { startCalendar } from './calendarActivity';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { API_BASE_URL, getStoredToken } from './api';
import { readQueue } from './readQueue';
import type { UserResponse } from '../types/auth';

export const evaluating = import.meta.env.DEV && import.meta.env.VITE_LIVE_EVALUATION === 'true';
export type Hint = { version: number; type: string; ids: Record<string, string>; occurredAt: string };
type Observer = (hint?: Hint, scheduled?: boolean) => void;
const observers = new Set<Observer>();
export function observe(observer: Observer) {
  observers.add(observer);
  return () => { observers.delete(observer); };
}
const notify = (hint?: Hint, scheduled = false) => observers.forEach(fn => fn(hint, scheduled));

export function useLiveRead(key: unknown, matches: (hint: Hint) => boolean,
  read: (signal: AbortSignal, background: boolean) => Promise<void>, enabled = true, initial = true) {
  const identity = JSON.stringify(key);
  const latest = useRef({ matches, read });
  const queue = useRef<ReturnType<typeof readQueue> | null>(null);
  useLayoutEffect(() => { latest.current = { matches, read }; });
  useEffect(() => {
    if (!enabled) return;
    const q = readQueue((signal, background) => latest.current.read(signal, background));
    queue.current = q;
    const off = observe(h => {
      if (!h) return q.invalidate();
      if (h.type !== 'MARKET_DAY') {
        if (latest.current.matches(h)) q.invalidate();
        return;
      }
      if (location.pathname === '/admin' && !latest.current.matches({...h,type:'LISTING_CHANGED'})) return;
      if (!['/profile','/'].includes(location.pathname) && !location.pathname.startsWith('/businesses/')) q.invalidate();
    });
    // StrictMode can replay layout effects before first paint. Defer network work until mounted.
    const initialTimer = initial ? window.setTimeout(() => void q.run(false), 0) : undefined;
    return () => { if (initialTimer !== undefined) clearTimeout(initialTimer); off(); q.dispose(); queue.current = null; };
  }, [identity, enabled]);
  return () => queue.current?.refresh();
}

export const market = (h: Hint) => ['LISTING_CHANGED', 'BUSINESS_CHANGED'].includes(h.type);
export const demand = (h: Hint) => h.type === 'REQUIREMENT_CHANGED';
export const negotiation = (h: Hint) => ['OFFER_CHANGED', 'OFFER_ACCEPTED', 'DEAL_CHANGED', 'ELIGIBILITY_CHANGED'].includes(h.type);
export const trade = (h: Hint) => ['OFFER_ACCEPTED', 'DEAL_CHANGED'].includes(h.type);

export function startLive(user: UserResponse, expired: () => void, stale: (value: boolean) => void, ready: () => void) {
  const token = getStoredToken();
  if (!evaluating || !token) return;
  let stopped = false, failures = 0, gap = false;
  let stream: AbortController | undefined;
  let retry: number | undefined, poll: number | undefined;
  const valid = () => !stopped && token === getStoredToken();
  function reconcile(scheduled=false) {
    notify(undefined,scheduled);
  }
  const calendar = startCalendar(user, valid, () => {
    notify({version:1,type:'MARKET_DAY',ids:{},occurredAt:new Date().toISOString()});
  });
  const stopCalendar = calendar && observe(calendar.refresh);
  function fallback() {
    if (!valid() || document.hidden || !gap) return;
    calendar?.fallback(true);
    reconcile(true);
    // Matches can require selector, selected demand and ranked results (three REST reads).
    // Other views have at most two scheduled reads. Respect the per-session read budget.
    const period = location.pathname === '/matches' ? (location.search.includes('scope=all') ? 4150 : 6000) + Math.random() * 80 : 4050 + Math.random() * 350;
    poll = window.setTimeout(fallback, period);
  }
  function pause() {
    stream?.abort();
    clearTimeout(retry);
    clearTimeout(poll);
    poll = undefined;
  }
  async function connect() {
    if (!valid() || document.hidden) return;
    const connection = new AbortController();
    stream = connection;
    let timeout = window.setTimeout(() => connection.abort('timeout'), 3500);
    try {
      const response = await fetch(API_BASE_URL + '/api/v1/live', {
        headers: { Authorization: 'Bearer ' + token, Accept: 'text/event-stream' },
        signal: connection.signal, cache: 'no-store',
      });
      if (!valid()) return;
      if (response.status === 401) { expired(); return; }
      if (!response.ok || !response.body || !response.headers.get('content-type')?.includes('text/event-stream'))
        throw Error('Stream unavailable');
      calendar?.sync(response.headers.get("X-Market-Clock") || "");
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = '';
      while (valid()) {
        const { value, done } = await reader.read();
        if (done) throw Error('Stream ended');
        if (!valid() || connection.signal.aborted) return;
        clearTimeout(timeout);
        timeout = window.setTimeout(() => connection.abort('timeout'), 22000);
        buffer = (buffer + value).replaceAll('\r\n', '\n');
        let boundary;
        while ((boundary = buffer.indexOf('\n\n')) >= 0) {
          const event = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          if (event.startsWith(':')) calendar?.heartbeat();
          if (event.startsWith('event:ready')) {
            clearTimeout(poll);
            poll = undefined;
            failures = 0;
            ready();
            stale(false);
            calendar?.fallback(false);
            if (gap) reconcile();
            else calendar?.refresh();
            gap = false;
          } else if (event.startsWith('data:')) {
            const hint: Hint = JSON.parse(event.slice(5));
            if (hint.version !== 1 || !hint.ids) throw Error('Unsupported event');
            if (hint.type !== 'USER_CHANGED' || hint.ids.userId === user.id || user.role === 'ADMIN') notify(hint);
          }
        }
      }
    } catch {
      if (!valid() || document.hidden || stream !== connection ||
          (connection.signal.aborted && connection.signal.reason !== 'timeout')) return;
      gap = true;
      stale(true);
      if (poll === undefined) fallback();
      ready();
      retry = window.setTimeout(connect, Math.min(16000, 600 * 2 ** failures++) + Math.random() * 300);
    } finally {
      clearTimeout(timeout);
      connection.abort();
    }
  }
  function resume() {
    calendar?.visibility();
    pause();
    gap = true;
    if (!document.hidden && valid()) { void connect(); }
  }
  function focus() {
    if (!valid() || document.hidden) return;
    if (gap) resume();
    else reconcile();
  }
  function storage(event: StorageEvent) {
    if (event.key === 'wastetrade_access_token' && !valid()) pause();
  }
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('online', resume);
  window.addEventListener('focus', focus);
  window.addEventListener('storage', storage);
  retry = window.setTimeout(connect, 0);
  return () => {
    stopped = true;
    stopCalendar?.();
    calendar?.stop();
    pause();
    document.removeEventListener('visibilitychange', resume);
    window.removeEventListener('online', resume);
    window.removeEventListener('focus', focus);
    window.removeEventListener('storage', storage);
  };
}
