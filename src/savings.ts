// Placed orders counted after a Crossbite comparison: a pending order kept while a matching checkout is open, turned
// into a saved order when that app's order tracking page shows up. Lives in chrome.storage.local, capped and pruned.
import type { App } from './compare';
import { isObj } from './json';
import type { PrefStore } from './panel/prefs';

export const SAVINGS_KEY = 'savings.v1';
export const PENDING_KEY = 'savings.pending.v1';
export const PENDING_MAX_AGE_MS = 45 * 60_000;
export const MAX_ORDERS = 400;
export const MAX_AGE_MONTHS = 24;
const MAX_NAME = 120;
const BARS = 12;

export interface PendingOrder {
  app: App;
  restaurant: string;
  paidCents: number;
  /** positive = ordered on the cheaper app, negative = on the pricier one */
  savingCents: number;
  basis: 'all-in' | 'items';
  exact: boolean;
  approx: boolean;
  at: number;
}

export interface SavedOrder extends Omit<PendingOrder, 'at'> {
  /** `${app}:${first 16 hex of SHA-256("<app>:<order id>")}`: de-duplicates without keeping the id */
  key: string;
  /** when the tracking page was seen (epoch ms) */
  at: number;
  /** the other app's cost for the same cart: paidCents + savingCents */
  otherCents: number;
}

export interface SavingsSummary {
  /** may be negative: orders on the pricier app count against */
  totalCents: number;
  orders: number;
  onCheaperApp: number;
  /** epoch ms of the first counted order */
  since: number;
}

export interface MonthTotal {
  /** 'YYYY-MM' */
  key: string;
  /** the first day of the month, local time */
  month: Date;
  cents: number;
  orders: number;
  current: boolean;
}

/** The shape of chrome.storage.local the store needs. */
export interface SavingsArea extends PrefStore {
  remove(keys: string | string[]): Promise<void>;
}

export async function orderKey(app: App, orderId: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${app}:${orderId}`));
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return `${app}:${hex.slice(0, 16)}`;
}

const isApp = (v: unknown): v is App => v === 'wolt' || v === 'uber';
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isName = (v: unknown): v is string => typeof v === 'string' && v !== '' && v.length <= MAX_NAME;

function isOrderBody(v: Record<string, unknown>): boolean {
  return (
    isApp(v.app) && isName(v.restaurant) && isInt(v.paidCents) && isInt(v.savingCents) &&
    (v.basis === 'all-in' || v.basis === 'items') && typeof v.exact === 'boolean' && typeof v.approx === 'boolean' && isTime(v.at)
  );
}

function isSaved(v: unknown): v is SavedOrder {
  return isObj(v) && isOrderBody(v) && isInt(v.otherCents) && typeof v.key === 'string' && /^(wolt|uber):[0-9a-f]{16}$/.test(v.key) && v.key.startsWith(`${v.app}:`);
}

const isPending = (v: unknown): v is PendingOrder => isObj(v) && isOrderBody(v);

/** Stored orders, newest first; malformed entries are dropped. Never throws. */
export function parseSavings(raw: unknown): SavedOrder[] {
  if (!isObj(raw) || !Array.isArray(raw.orders)) return [];
  return raw.orders.filter(isSaved).sort((a, b) => b.at - a.at);
}

/** Stored pending orders per app; an entry whose app doesn't match its slot is dropped. Never throws. */
export function parsePending(raw: unknown): Partial<Record<App, PendingOrder>> {
  const out: Partial<Record<App, PendingOrder>> = {};
  if (!isObj(raw)) return out;
  for (const app of ['wolt', 'uber'] as const) {
    const p = raw[app];
    if (isPending(p) && p.app === app) out[app] = p;
  }
  return out;
}

/** Drops orders before the calendar month 24 months back from `now`, then keeps the newest 400. */
export function prune(orders: SavedOrder[], now: number): SavedOrder[] {
  const d = new Date(now);
  const cutoff = new Date(d.getFullYear(), d.getMonth() - MAX_AGE_MONTHS, 1).getTime();
  return orders.filter((o) => o.at >= cutoff).sort((a, b) => b.at - a.at).slice(0, MAX_ORDERS);
}

export function summarize(orders: SavedOrder[]): SavingsSummary | null {
  if (orders.length === 0) return null;
  return {
    totalCents: orders.reduce((s, o) => s + o.savingCents, 0),
    orders: orders.length,
    onCheaperApp: orders.filter((o) => o.savingCents > 0).length,
    since: Math.min(...orders.map((o) => o.at)),
  };
}

const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/** The last 12 calendar months up to `now` (local time), starting at the first month with an order. */
export function monthTotals(orders: SavedOrder[], now: number): MonthTotal[] {
  if (orders.length === 0) return [];
  const n = new Date(now);
  const first = new Date(Math.min(...orders.map((o) => o.at)));
  const span = (n.getFullYear() - first.getFullYear()) * 12 + (n.getMonth() - first.getMonth()) + 1;
  const count = Math.max(1, Math.min(BARS, span));
  const months: MonthTotal[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const month = new Date(n.getFullYear(), n.getMonth() - i, 1);
    months.push({ key: monthKey(month), month, cents: 0, orders: 0, current: i === 0 });
  }
  const byKey = new Map(months.map((m) => [m.key, m]));
  for (const o of orders) {
    const m = byKey.get(monthKey(new Date(o.at)));
    if (m) {
      m.cents += o.savingCents;
      m.orders += 1;
    }
  }
  return months;
}

export interface SavingsStore {
  setPending(p: PendingOrder): Promise<void>;
  dropPending(app: App): Promise<void>;
  confirm(app: App, orderId: string, now: number): Promise<'saved' | 'duplicate' | 'none'>;
  list(): Promise<SavedOrder[]>;
  remove(key: string): Promise<void>;
  forget(): Promise<void>;
  summary(): Promise<SavingsSummary | null>;
}

/** Savings in `area` (chrome.storage.local). Re-reads on every call; operations of one store run one at a time. */
export function savingsStore(area: SavingsArea): SavingsStore {
  let chain: Promise<unknown> = Promise.resolve();
  const run = <T>(op: () => Promise<T>): Promise<T> => {
    const next = chain.then(op, op);
    chain = next.catch(() => {});
    return next;
  };
  const readOrders = async () => parseSavings((await area.get(SAVINGS_KEY))?.[SAVINGS_KEY]);
  const readPending = async () => parsePending((await area.get(PENDING_KEY))?.[PENDING_KEY]);

  return {
    setPending: (p) =>
      run(async () => {
        const all = await readPending();
        all[p.app] = { ...p, restaurant: p.restaurant.slice(0, MAX_NAME) };
        await area.set({ [PENDING_KEY]: all });
      }),
    dropPending: (app) =>
      run(async () => {
        const all = await readPending();
        if (!all[app]) return;
        delete all[app];
        await area.set({ [PENDING_KEY]: all });
      }),
    confirm: (app, orderId, now) =>
      run(async () => {
        const key = await orderKey(app, orderId);
        const orders = await readOrders();
        if (orders.some((o) => o.key === key)) return 'duplicate' as const;
        const all = await readPending();
        const p = all[app];
        if (!p) return 'none' as const;
        delete all[app];
        if (now - p.at > PENDING_MAX_AGE_MS) {
          await area.set({ [PENDING_KEY]: all });
          return 'none' as const;
        }
        const order: SavedOrder = {
          key, app, restaurant: p.restaurant, paidCents: p.paidCents, savingCents: p.savingCents,
          otherCents: p.paidCents + p.savingCents, basis: p.basis, exact: p.exact, approx: p.approx, at: now,
        };
        await area.set({ [SAVINGS_KEY]: { orders: prune([order, ...orders], now) }, [PENDING_KEY]: all });
        return 'saved' as const;
      }),
    list: () => run(readOrders),
    remove: (key) =>
      run(async () => {
        const orders = await readOrders();
        const kept = orders.filter((o) => o.key !== key);
        if (kept.length !== orders.length) await area.set({ [SAVINGS_KEY]: { orders: kept } });
      }),
    forget: () => run(() => area.remove([SAVINGS_KEY, PENDING_KEY])),
    summary: () => run(async () => summarize(await readOrders())),
  };
}
