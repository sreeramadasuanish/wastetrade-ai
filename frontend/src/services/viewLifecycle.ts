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

export function useDraftGuard(dirty: boolean) {
  const saved = useRef(false);
  useLayoutEffect(() => {
    if (!dirty) saved.current = false;
  }, [dirty]);
  const shouldAsk = useCallback(() => dirty && !saved.current && Boolean(getStoredToken()), [dirty]);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => shouldAsk() &&
    (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search));
  useLayoutEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (window.confirm('Leave this page and discard unsaved changes?')) blocker.proceed();
    else blocker.reset();
  }, [blocker]);
  useBeforeUnload(useCallback(event => {
    if (!shouldAsk()) return;
    event.preventDefault();
    event.returnValue = true;
  }, [shouldAsk]));
  return () => { saved.current = true; };
}
