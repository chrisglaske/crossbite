// Remembers, per restaurant, that the last priced cart was cheaper on Uber Eats,
// so Wolt's checkout page can mention it (also when it was the same price or cheaper on Wolt).
import type { CartPrice } from './deals';
import { normalizeName } from './match/normalize';

export const HEADS_UP_MAX_AGE_MS = 60 * 60_000;
export const HEADS_UP_KEY = 'headsUp.v1';

type Line = { name: string; qty: number };

export interface HeadsUpEntry {
  slug: string;
  at: number;
  lines: Line[];
  verdict: CartPrice['verdict'];
  savingsCents: number;
  exact: boolean;
  basis: 'all-in' | 'items';
  uberUrl: string;
  dismissed: boolean;
}

export interface HeadsUpView {
  verdict: 'uber' | 'wolt' | 'same';
  /** absolute amount, never negative */
  savingsCents: number;
  exact: boolean;
  basis: 'all-in' | 'items';
  uberUrl: string;
}

function totals(lines: Line[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const l of lines) {
    const k = normalizeName(l.name);
    m.set(k, (m.get(k) ?? 0) + l.qty);
  }
  return m;
}

export function cartsMatch(a: Line[], b: Line[]): boolean {
  const ta = totals(a);
  const tb = totals(b);
  if (ta.size !== tb.size) return false;
  for (const [k, qty] of ta) if (tb.get(k) !== qty) return false;
  return true;
}

export function headsUpFor(entry: HeadsUpEntry | null, checkout: Line[] | null, now: number): HeadsUpView | null {
  if (!entry || !checkout) return null;
  if (entry.dismissed) return null;
  const v = entry.verdict;
  if (v !== 'uber' && v !== 'wolt' && v !== 'same') return null;
  if (v === 'uber' && !(entry.savingsCents > 0)) return null;
  if (v === 'wolt' && !(entry.savingsCents < 0)) return null;
  if (!(entry.at > now || now - entry.at < HEADS_UP_MAX_AGE_MS)) return null;
  if (!cartsMatch(entry.lines, checkout)) return null;
  return { verdict: v, savingsCents: v === 'same' ? 0 : Math.abs(entry.savingsCents), exact: entry.exact, basis: entry.basis ?? 'all-in', uberUrl: entry.uberUrl };
}

export interface HeadsUpStore {
  remember(e: Omit<HeadsUpEntry, 'dismissed'>): Promise<void>;
  recall(slug: string): Promise<HeadsUpEntry | null>;
  dismiss(slug: string): Promise<void>;
}

export function headsUpStore(area: Pick<chrome.storage.StorageArea, 'get' | 'set'>): HeadsUpStore {
  // Read on every call so a service-worker restart cannot lose state.
  async function load(): Promise<Record<string, HeadsUpEntry>> {
    const stored = (await area.get(HEADS_UP_KEY))[HEADS_UP_KEY] as unknown;
    return typeof stored === 'object' && stored !== null && !Array.isArray(stored) ? (stored as Record<string, HeadsUpEntry>) : {};
  }
  const save = (all: Record<string, HeadsUpEntry>) => area.set({ [HEADS_UP_KEY]: all });
  return {
    async remember(e) {
      const all = await load();
      const prev = all[e.slug];
      const dismissed = prev != null && cartsMatch(prev.lines, e.lines) && prev.dismissed === true;
      await save({ ...all, [e.slug]: { ...e, dismissed } });
    },
    async recall(slug) {
      return (await load())[slug] ?? null;
    },
    async dismiss(slug) {
      const all = await load();
      if (!all[slug]) return;
      await save({ ...all, [slug]: { ...all[slug], dismissed: true } });
    },
  };
}
