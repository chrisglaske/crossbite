// Exponential pause after an app answers 429: base, then double each time, capped; a success resets it.

export type BackoffState = { fails: number; until: number };

export interface Backoff {
  /** Milliseconds left in the current pause, 0 when free. */
  blockedFor(): number;
  fail429(): void;
  ok(): void;
  /** For keeping the pause across service-worker restarts. */
  state(): BackoffState;
}

export function createBackoff(o: { now: () => number; baseMs?: number; maxMs?: number; from?: BackoffState | null }): Backoff {
  const base = o.baseMs ?? 60_000;
  const max = o.maxMs ?? 10 * 60_000;
  let fails = o.from?.fails ?? 0;
  let until = o.from?.until ?? 0;
  return {
    state: () => ({ fails, until }),
    blockedFor: () => Math.max(0, until - o.now()),
    fail429() {
      until = o.now() + Math.min(max, base * 2 ** fails);
      fails++;
    },
    ok() {
      fails = 0;
      until = 0;
    },
  };
}
