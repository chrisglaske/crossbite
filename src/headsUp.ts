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
  /** the saving rests on estimated fees; missing (older entries) = false */
  approx?: boolean;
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
  /** the saving rests on estimated fees */
  approx: boolean;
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
 * The comparison that belongs to this checkout, or null: a matching cart priced less than an hour ago with a usable
 * verdict. `storeName` is the store the checkout page shows: when given (Uber), it must match the remembered store;
 * null (unreadable) means no match. Undefined (Wolt) skips the check. `dismissed` is ignored (it only hides the note).
 */
export function checkoutComparison(entry: HeadsUpEntry | null, checkout: Line[] | null, now: number, storeName?: string | null): HeadsUpEntry | null {
  if (!entry || !checkout) return null;
  if (storeName !== undefined) {
    const shown = normalizeName(storeName ?? '');
    if (!shown || typeof entry.storeName !== 'string' || normalizeName(entry.storeName) !== shown) return null;
  }
  if (entry.home !== 'wolt' && entry.home !== 'uber') return null;
  const v = entry.verdict;
  if (v !== 'uber' && v !== 'wolt' && v !== 'same') return null;
  if (v === 'uber' && !(entry.savingsCents > 0)) return null;
  if (v === 'wolt' && !(entry.savingsCents < 0)) return null;
  if (!(entry.at > now || now - entry.at < HEADS_UP_MAX_AGE_MS)) return null;
  if (!cartsMatch(entry.lines, checkout)) return null;
  return entry;
}

/** The note for this checkout, or null: checkoutComparison's match unless the note was dismissed. */
export function headsUpFor(entry: HeadsUpEntry | null, checkout: Line[] | null, now: number, storeName?: string | null): HeadsUpView | null {
  if (entry?.dismissed) return null;
  const e = checkoutComparison(entry, checkout, now, storeName);
  if (!e) return null;
  const v = e.verdict as HeadsUpView['verdict'];
  return { verdict: v, savingsCents: v === 'same' ? 0 : Math.abs(e.savingsCents), exact: e.exact, basis: e.basis ?? 'all-in', home: e.home, awayUrl: e.awayUrl, approx: e.approx === true };
}

/**
 * Signed saving of ordering on `entry.home`: positive when that was the cheaper app, negative when it was the pricier
 * one, 0 for the same price. (`savingsCents` > 0 means Uber Eats was cheaper.)
 */
export function orderSavingCents(entry: HeadsUpEntry): number {
  if (entry.verdict === 'same' || entry.savingsCents === 0) return 0;
  return entry.home === 'uber' ? entry.savingsCents : -entry.savingsCents;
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
