// Session-level recency tracker for randomized short-form copy pools
// (cosmic alerts, angel numbers, daily-insight openers, etc.).
//
// Problem: naive Math.random() pool picks produce visible repetition within a
// session — users see the same alert copy twice in a row often enough to break
// immersion. This tracker remembers the last N picks per pool key and prefers
// options the user has not seen recently.
//
// Persistence is in-memory only. A cold app launch resets history, which is
// fine — the complaint surface is *within-session* repetition.

const DEFAULT_MEMORY_SIZE = 4;

const memory = new Map<string, string[]>();

function remember(poolKey: string, value: string, memorySize: number): void {
  const history = memory.get(poolKey) ?? [];
  history.push(value);
  while (history.length > memorySize) history.shift();
  memory.set(poolKey, history);
}

/**
 * Pick a string from `pool` that has not appeared in the last `memorySize`
 * picks for `poolKey`. Falls back to a naive random pick if every option
 * has been seen recently (which only happens when pool.length <= memorySize).
 */
export function pickFresh(
  poolKey: string,
  pool: readonly string[],
  memorySize: number = DEFAULT_MEMORY_SIZE,
): string {
  if (pool.length === 0) {
    throw new Error(`pickFresh: empty pool for "${poolKey}"`);
  }
  if (pool.length === 1) {
    return pool[0];
  }

  const effectiveMemory = Math.min(memorySize, pool.length - 1);
  const history = memory.get(poolKey) ?? [];
  const recentSet = new Set(history.slice(-effectiveMemory));

  const fresh = pool.filter((p) => !recentSet.has(p));
  const candidates = fresh.length > 0 ? fresh : pool;
  const chosen = candidates[Math.floor(Math.random() * candidates.length)];

  remember(poolKey, chosen, effectiveMemory);
  return chosen;
}

/**
 * Reset history for a specific pool, or all pools if no key is given.
 * Useful in tests and when the user explicitly requests fresh copy.
 */
export function resetRandomizer(poolKey?: string): void {
  if (poolKey === undefined) {
    memory.clear();
  } else {
    memory.delete(poolKey);
  }
}

/**
 * Inspect recent history for a pool — primarily for tests.
 */
export function getRecentPicks(poolKey: string): string[] {
  return [...(memory.get(poolKey) ?? [])];
}
