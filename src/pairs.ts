// Remembers which Wolt venue and Uber Eats store the user said are the same restaurant. No expiry.
// Automatic picks (the nearest branch) are never stored: a stored one would drift across sides.
import type { App } from './compare';

export const PAIRS_KEY = 'pairs.v1';

export interface Pair {
  wolt: string;
  uber: string;
  /** true = the user picked it; only such pairs are stored (false: an older version's automatic pick, ignored) */
  chosen: boolean;
}

export interface PairStore {
  forHome(home: App, id: string): Promise<Pair | null>;
  save(p: Pair): Promise<void>;
}

const isPair = (p: unknown): p is Pair =>
  typeof p === 'object' && p !== null && typeof (p as Pair).wolt === 'string' && typeof (p as Pair).uber === 'string' && typeof (p as Pair).chosen === 'boolean';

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
  };
}
