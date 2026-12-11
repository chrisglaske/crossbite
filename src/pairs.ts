// Remembers which Wolt venue and Uber Eats store are the same restaurant. No expiry.
import type { App } from './compare';

export const PAIRS_KEY = 'pairs.v1';

export interface Pair {
  wolt: string;
  uber: string;
  /** true = the user picked it; false = picked automatically */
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
    return Array.isArray(stored) ? stored.filter(isPair) : [];
  }
  return {
    async forHome(home, id) {
      return (await load()).find((p) => p[home === 'wolt' ? 'wolt' : 'uber'] === id) ?? null;
    },
    async save(p) {
      const all = await load();
      // an auto pick never displaces a user pick that shares either id
      if (!p.chosen && all.some((x) => x.chosen && (x.wolt === p.wolt || x.uber === p.uber))) return;
      await area.set({ [PAIRS_KEY]: [...all.filter((x) => x.wolt !== p.wolt && x.uber !== p.uber), p] });
    },
  };
}
