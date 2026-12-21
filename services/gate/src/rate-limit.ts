/** Counts failed sign-ins per client address in a fixed window. */
export interface RateLimiter {
  blocked(key: string, nowMs: number): boolean;
  fail(key: string, nowMs: number): void;
  reset(key: string): void;
}

export function createRateLimiter(maxFailures = 10, windowMs = 15 * 60 * 1000): RateLimiter {
  const entries = new Map<string, { count: number; start: number }>();
  const live = (key: string, nowMs: number) => {
    const e = entries.get(key);
    if (e && nowMs - e.start >= windowMs) {
      entries.delete(key);
      return undefined;
    }
    return e;
  };
  return {
    blocked: (key, nowMs) => (live(key, nowMs)?.count ?? 0) >= maxFailures,
    fail(key, nowMs) {
      const e = live(key, nowMs);
      if (e) e.count += 1;
      else entries.set(key, { count: 1, start: nowMs });
      if (entries.size > 10_000) entries.clear();
    },
    reset: (key) => void entries.delete(key),
  };
}
