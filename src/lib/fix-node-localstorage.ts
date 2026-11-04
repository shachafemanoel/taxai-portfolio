/**
 * Node 20+ may set a broken global `localStorage` when NODE_OPTIONS includes
 * `--localstorage-file` without a valid path (getItem is not a function).
 * Next.js touches localStorage during SSR and crashes. Replace with a safe stub on the server only.
 */
function patchBrokenNodeLocalStorage(): void {
  if (typeof window !== 'undefined') return;

  const g = globalThis as typeof globalThis & { localStorage?: unknown };
  try {
    const ls = g.localStorage as Storage | null | undefined;
    if (ls == null) return;
    if (typeof ls.getItem === 'function') return;

    const stub: Storage = {
      get length() {
        return 0;
      },
      clear() {},
      getItem() {
        return null;
      },
      key() {
        return null;
      },
      removeItem() {},
      setItem() {},
    };

    try {
      delete (g as { localStorage?: unknown }).localStorage;
    } catch {
      /* ignore */
    }
    Object.defineProperty(g, 'localStorage', {
      value: stub,
      writable: true,
      configurable: true,
    });
  } catch {
    /* ignore */
  }
}

patchBrokenNodeLocalStorage();

export {};
