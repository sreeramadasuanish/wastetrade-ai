import { useDecision } from '../context/DecisionDialog';
import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { useBeforeUnload, useBlocker } from 'react-router-dom';
import { getStoredToken } from './api';

// Async writes cannot safely be replayed or cancelled. Ignore their continuations
// once the request no longer belongs to the mounted session and query.
export function useCurrentView(key: unknown = null) {
  const identity = JSON.stringify(key);
  const token = getStoredToken();
  const generation = useMemo(() => ({ mounted: false }), [identity, token]);
  useLayoutEffect(() => {
    generation.mounted = true;
    return () => { generation.mounted = false; };
  }, [generation]);
  return useCallback(() => generation.mounted && token === getStoredToken(), [generation, token]);
}

export function useDraftGuard(dirty: boolean, options?: {
  message?: string;
  save?: () => Promise<void>;
  discard?: () => Promise<void>;
  busy?: boolean;
  editorState?: string;
}) {
  const ask = useDecision();
  const latest = useRef(options);
  useLayoutEffect(()=>{latest.current=options;});
  const request = useCallback(async () => {
    const current = latest.current;
    if (current?.busy) {
      await ask({title:'Save in progress',message:'Please wait for the save to finish.',confirm:'OK',cancel:'Stay here'});
      return false;
    }
    return ask({
      title:'Leave with unsaved changes?',
      message:current?.message ?? 'Discard your unsaved changes? Nothing will be submitted.',
      confirm:'Discard & leave', danger:true,
      beforeConfirm:current?.discard,
      save:current?.save && (async () => {
        const now=latest.current;
        if (!now?.save || now.editorState!==current.editorState)
          throw new Error('The editor changed. Continue editing and review the latest values first.');
        await now.save();
      })
    });
  },[ask]);
  // Saving permits only the immediate redirect. Private scratch text may still be dirty.
  const redirect = useRef<string | null>(null);
  const shouldAsk = useCallback(() => dirty && Boolean(getStoredToken()), [dirty]);
  useLayoutEffect(() => {
    const confirmLogout = (event: Event) => {
      if (!shouldAsk()) return;
      event.preventDefault();
      const logout = (event as CustomEvent<()=>void>).detail;
      void request().then(ok => { if (ok) logout(); });
    };
    window.addEventListener('wt:before-sign-out', confirmLogout);
    return () => window.removeEventListener('wt:before-sign-out', confirmLogout);
  }, [shouldAsk,request]);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    const allowed = redirect.current === nextLocation.pathname + nextLocation.search;
    redirect.current = null;
    return !allowed && shouldAsk() &&
      (currentLocation.pathname !== nextLocation.pathname ||
        (!options?.editorState && currentLocation.search !== nextLocation.search));
  });
  useLayoutEffect(() => {
    if (blocker.state !== 'blocked') return;
    let cancelled = false;
    void request().then(ok => {
      if (cancelled || !getStoredToken()) return;
      if (ok) blocker.proceed();
      else blocker.reset();
    });
    return () => { cancelled=true; };
  }, [blocker,request]);
  useBeforeUnload(useCallback(event => {
    if (!shouldAsk()) return;
    event.preventDefault();
    event.returnValue = true;
  }, [shouldAsk]));
  return (destination: string) => { redirect.current = destination; };
}
