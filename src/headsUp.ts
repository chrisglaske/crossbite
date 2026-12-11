// Remembers, per home app and restaurant, how the last priced cart compared on the other app,
// so that app's checkout page can mention it (cheaper away, the same, or cheaper at home).
import type { App } from './compare';
import type { CartPrice } from './deals';
import { normalizeName } from './match/normalize';

export const HEADS_UP_MAX_AGE_MS = 60 * 60_000;
/** v2 keys entries by home ("wolt:<slug>" / "uber:<uuid>"); v1 entries are ignored. */
export const HEADS_UP_KEY = 'headsUp.v2';

type Line = { name: string; qty: number };

export interface HeadsUpEntry {
  /** "<home>:<id>": "wolt:<slug>" or "uber:<store uuid>" */
  key: string;
  /** the app whose menu the cart was priced on (and whose checkout shows the note) */
  home: App;
  at: number;
  lines: Line[];
  verdict: CartPrice['verdict'];
  savingsCents: number;
  exact: boolean;
  basis: 'all-in' | 'items';
  /** the other app's store page */
  awayUrl: string;
  /** the home store's display name, so a checkout that shows its store name can be checked against it */
  storeName?: string;
  dismissed: boolean;
}

export interface HeadsUpView {
  verdict: 'uber' | 'wolt' | 'same';
  /** absolute amount, never negative */
  savingsCents: number;
  exact: boolean;
  basis: 'all-in' | 'items';
  home: App;
  awayUrl: string;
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

/**
 * The note for this checkout, or null. `storeName` is the store the checkout page shows: when given (Uber), it must
 * match the remembered store; null (unreadable) means no note. Undefined (Wolt) skips the check.
 */
export function headsUpFor(entry: HeadsUpEntry | null, checkout: Line[] | null, now: number, storeName?: string | null): HeadsUpView | null {
  if (!entry || !checkout) return null;
  if (storeName !== undefined) {
    const shown = normalizeName(storeName ?? '');
    if (!shown || typeof entry.storeName !== 'string' || normalizeName(entry.storeName) !== shown) return null;
  }
  if (entry.dismissed) return null;
  if (entry.home !== 'wolt' && entry.home !== 'uber') return null;
  const v = entry.verdict;
  if (v !== 'uber' && v !== 'wolt' && v !== 'same') return null;
  if (v === 'uber' && !(entry.savingsCents > 0)) return null;
  if (v === 'wolt' && !(entry.savingsCents < 0)) return null;
  if (!(entry.at > now || now - entry.at < HEADS_UP_MAX_AGE_MS)) return null;
  if (!cartsMatch(entry.lines, checkout)) return null;
  return { verdict: v, savingsCents: v === 'same' ? 0 : Math.abs(entry.savingsCents), exact: entry.exact, basis: entry.basis ?? 'all-in', home: entry.home, awayUrl: entry.awayUrl };
}

export interface HeadsUpStore {
  remember(e: Omit<HeadsUpEntry, 'dismissed'>): Promise<void>;
  recall(key: string): Promise<HeadsUpEntry | null>;
  dismiss(key: string): Promise<void>;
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
      const prev = all[e.key];
      const dismissed = prev != null && cartsMatch(prev.lines, e.lines) && prev.dismissed === true;
      await save({ ...all, [e.key]: { ...e, dismissed } });
    },
    async recall(key) {
      return (await load())[key] ?? null;
    },
    async dismiss(key) {
      const all = await load();
      if (!all[key]) return;
      await save({ ...all, [key]: { ...all[key], dismissed: true } });
    },
  };
}
