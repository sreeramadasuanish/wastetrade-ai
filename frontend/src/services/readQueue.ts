const superseded = new WeakSet<AbortSignal>();
export function obsolete(signal?: AbortSignal) {
  return Boolean(signal && (signal.aborted || superseded.has(signal)));
}

// One queue per mounted query. An invalidation during a read supersedes its result.
export function readQueue(read: (signal: AbortSignal, background: boolean) => Promise<void>) {
  let current: AbortController | undefined;
  let pending: Promise<void> | undefined;
  let dirty = false;
  let disposed = false;
  let waiters: Array<() => void> = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  function run(background = true): Promise<void> {
    clearTimeout(timer);
    timer = undefined;
    const waiting = waiters;
    waiters = [];
    if (disposed) return Promise.resolve();
    dirty = true;
    if (pending) {
      // Drain the network read before issuing its successor. Suppress all result handlers.
      if (current) superseded.add(current.signal);
      return pending;
    }
    pending = Promise.resolve().then(async () => {
      try {
        while (dirty && !disposed) {
          dirty = false;
          current = new AbortController();
          await read(current.signal, background);
          // Leave the XHR loadend dispatch before starting the trailing read.
          // This also collapses a burst arriving while a slow response drains.
          if (dirty && !disposed) await new Promise(resolve => setTimeout(resolve, 90));
          background = true;
        }
      } finally {
        current = undefined;
        pending = undefined;
      }
    });
    if (waiting.length) void pending.finally(() => waiting.forEach(resolve => resolve()));
    return pending;
  }

  function invalidate() {
    if (disposed) return;
    if (pending) { void run(); return; }
    if (timer === undefined) timer = setTimeout(() => { timer = undefined; void run(); }, 90);
  }

  return {
    run, invalidate,
    refresh() {
      if (disposed) return Promise.resolve();
      if (pending) return run();
      // Merge the local mutation response with the corresponding post-commit notification.
      return new Promise<void>(resolve => {
        waiters.push(resolve);
        invalidate();
      });
    },
    dispose() {
      disposed = true;
      waiters.forEach(resolve => resolve());
      waiters = [];
      clearTimeout(timer);
      current?.abort();
    },
  };
}
