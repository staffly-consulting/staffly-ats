/**
 * A best-effort, in-memory sliding-window rate limiter.
 *
 * Per server instance: on a serverless host each warm instance keeps its own
 * window, so the effective limit is higher than configured. That is accepted
 * for now — it stops a single script hammering one instance, which is the
 * realistic abuse — and it is the place to swap in a shared store (Redis,
 * Upstash) or a bot check if apply links start attracting spam.
 */
export function createRateLimiter(options: { limit: number; windowMs: number }) {
  const hits = new Map<string, number[]>();

  return function allow(key: string, now: number = Date.now()): boolean {
    const since = now - options.windowMs;
    const recent = (hits.get(key) ?? []).filter((time) => time > since);

    // Opportunistic cleanup so the map cannot grow without bound.
    if (hits.size > 10_000) {
      for (const [k, times] of hits) {
        if (times.every((time) => time <= since)) hits.delete(k);
      }
    }

    if (recent.length >= options.limit) {
      hits.set(key, recent);
      return false;
    }
    recent.push(now);
    hits.set(key, recent);
    return true;
  };
}
