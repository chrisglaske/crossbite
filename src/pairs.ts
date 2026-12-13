// Remembers which Wolt venue and Uber Eats store the user said are the same restaurant. No expiry.
// Automatic picks (the nearest branch) are never stored: a stored one would drift across sides.
import type { App } from './compare';

export const PAIRS_KEY = 'pairs.v1';

export interface Pair {
  wolt: string;
  uber: string;
  /** true = the user picked it; only such pairs are stored (false: an older version's automatic pick, ignored) */
  chosen: boolean;
  /** 'star': made by starring the restaurant (removed again on unstar); absent: hand-picked, never removed */
  source?: 'star';
}

export interface PairStore {
  forHome(home: App, id: string): Promise<Pair | null>;
  save(p: Pair): Promise<void>;
  /** every stored pick */
  all(): Promise<Pair[]>;
  /** drops exactly this pair (same ids and source) */
  remove(p: Pair): Promise<void>;
}

const isPair = (p: unknown): p is Pair =>
  typeof p === 'object' && p !== null && typeof (p as Pair).wolt === 'string' && typeof (p as Pair).uber === 'string' && typeof (p as Pair).chosen === 'boolean' &&
  ((p as Pair).source === undefined || (p as Pair).source === 'star');

const same = (a: Pair, b: Pair) => a.wolt === b.wolt && a.uber === b.uber && a.source === b.source;

export function pairStore(area: Pick<chrome.storage.StorageArea, 'get' | 'set'>): PairStore {
  async function load(): Promise<Pair[]> {
    const stored = (await area.get(PAIRS_KEY))[PAIRS_KEY] as unknown;
    return Array.isArray(stored) ? stored.filter(isPair).filter((p) => p.chosen) : [];
  }
  return {
    async forHome(home, id) {
      return (await load()).find((p) => p[home === 'wolt' ? 'wolt' : 'uber'] === id) ?? null;
    },
    async save(p) {
      if (!p.chosen) return;
      const all = await load();
      await area.set({ [PAIRS_KEY]: [...all.filter((x) => x.wolt !== p.wolt && x.uber !== p.uber), p] });
    },
    all: load,
    async remove(p) {
      const all = await load();
      const kept = all.filter((x) => !same(x, p));
      if (kept.length !== all.length) await area.set({ [PAIRS_KEY]: kept });
    },
  };
}
