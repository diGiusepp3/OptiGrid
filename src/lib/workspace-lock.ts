type LeaseRecord = { owner: string; expires_at: number };

/** A short localStorage lease serializes write actions across same-origin workspace windows. */
export async function acquireWorkspaceLease(key: string, ttlMs = 15 * 60_000): Promise<(() => void) | null> {
  if (typeof window === 'undefined') return null;
  const storageKey = `optigrid:workspace-lease:${key}`;
  if (typeof navigator !== 'undefined' && navigator.locks) {
    let releaseLock!: () => void;
    const held = new Promise<void>((resolve) => { releaseLock = resolve; });
    return new Promise((resolve) => {
      void navigator.locks.request(storageKey, { ifAvailable: true }, async (lock) => {
        if (!lock) { resolve(null); return; }
        resolve(releaseLock);
        await held;
      }).catch(() => resolve(null));
    });
  }
  const owner = crypto.randomUUID();
  const read = (): LeaseRecord | null => {
    try {
      const value = localStorage.getItem(storageKey);
      if (!value) return null;
      const parsed = JSON.parse(value) as LeaseRecord;
      return typeof parsed.owner === 'string' && Number.isFinite(parsed.expires_at) ? parsed : null;
    } catch { return null; }
  };
  try {
    const current = read();
    if (current && current.expires_at > Date.now()) return null;
    const write = () => localStorage.setItem(storageKey, JSON.stringify({ owner, expires_at: Date.now() + ttlMs } satisfies LeaseRecord));
    write();
    await new Promise((resolve) => window.setTimeout(resolve, 80));
    if (read()?.owner !== owner) return null;
    const heartbeat = window.setInterval(() => {
      if (read()?.owner === owner) write();
    }, 10_000);
    return () => {
      window.clearInterval(heartbeat);
      if (read()?.owner === owner) localStorage.removeItem(storageKey);
    };
  } catch {
    // Fail closed: without cross-window coordination a duplicate write may be destructive.
    return null;
  }
}
