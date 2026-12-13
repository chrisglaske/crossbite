// What the content script last saw, per app: the last menu comparison, the last checkout read and the last list badges.
// Kept in chrome.storage.local for the "Is Crossbite working?" check. Read tolerantly: a bad record is ignored.
import type { App } from '../compare';
import { isObj } from '../json';
import { failure } from './classify';
import { isErrorClass, type Failure } from './types';

export const HEALTH_KEYS = {
  compare: { wolt: 'health.compare.wolt.v1', uber: 'health.compare.uber.v1' },
  checkout: { wolt: 'health.checkout.wolt.v1', uber: 'health.checkout.uber.v1' },
  list: { wolt: 'health.list.wolt.v1', uber: 'health.list.uber.v1' },
} as const;

export interface CompareRecord {
  at: number;
  outcome: 'ok' | 'no-branch' | 'no-uber-address' | 'error';
  failure?: Failure;
  /** local only (screen detail); never in the report: the home restaurant's display name */
  restaurant?: string;
  /** local only (Wolt probe target); never in the report: the Wolt side of a found comparison */
  woltVenue?: { slug: string; name: string };
}

export interface CheckoutRecord {
  at: number;
  cart: boolean;
  fees: boolean;
}

/** How the list badges went last time on a page of this app. No restaurant names. */
export interface ListRecord {
  at: number;
  outcome: 'ok' | 'error';
  /** badges shown on the page at that moment */
  badges: number;
  failure?: Failure;
}

export interface HealthStatus {
  compare: Partial<Record<App, CompareRecord>>;
  checkout: Partial<Record<App, CheckoutRecord>>;
  list: Partial<Record<App, ListRecord>>;
}

const OUTCOMES: readonly CompareRecord['outcome'][] = ['ok', 'no-branch', 'no-uber-address', 'error'];
const NAME_MAX = 120;
// keeps a hand-edited record from steering the Wolt probe URL
const SLUG = /^[A-Za-z0-9_-]+$/;

const isAt = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const name = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.slice(0, NAME_MAX) : undefined);

function parseFailure(raw: unknown): Failure {
  if (!isObj(raw)) return { cls: 'unknown' };
  return failure(isErrorClass(raw.cls) ? raw.cls : 'unknown', raw.endpoint, raw.status);
}

export function parseCompareRecord(raw: unknown): CompareRecord | undefined {
  if (!isObj(raw) || !isAt(raw.at)) return undefined;
  const outcome = OUTCOMES.find((o) => o === raw.outcome);
  if (!outcome) return undefined;
  const rec: CompareRecord = { at: raw.at, outcome };
  if (raw.failure !== undefined) rec.failure = parseFailure(raw.failure);
  const restaurant = name(raw.restaurant);
  if (restaurant) rec.restaurant = restaurant;
  const wv = raw.woltVenue;
  if (isObj(wv) && typeof wv.slug === 'string' && SLUG.test(wv.slug)) {
    const venueName = name(wv.name);
    if (venueName) rec.woltVenue = { slug: wv.slug, name: venueName };
  }
  return rec;
}

export function parseCheckoutRecord(raw: unknown): CheckoutRecord | undefined {
  if (!isObj(raw) || !isAt(raw.at) || typeof raw.cart !== 'boolean' || typeof raw.fees !== 'boolean') return undefined;
  return { at: raw.at, cart: raw.cart, fees: raw.fees };
}

export function parseListRecord(raw: unknown): ListRecord | undefined {
  if (!isObj(raw) || !isAt(raw.at) || (raw.outcome !== 'ok' && raw.outcome !== 'error') || !isAt(raw.badges)) return undefined;
  const rec: ListRecord = { at: raw.at, outcome: raw.outcome, badges: Math.max(0, Math.floor(raw.badges)) };
  if (raw.failure !== undefined) rec.failure = parseFailure(raw.failure);
  return rec;
}

const APPS: readonly App[] = ['wolt', 'uber'];

export function healthStatusStore(area: Pick<chrome.storage.StorageArea, 'get' | 'set'>) {
  return {
    /** One key per app, one `set`: two tabs never overwrite each other's app. */
    async recordCompare(app: App, r: CompareRecord): Promise<void> {
      await area.set({ [HEALTH_KEYS.compare[app]]: r });
    },
    async recordCheckout(app: App, r: CheckoutRecord): Promise<void> {
      await area.set({ [HEALTH_KEYS.checkout[app]]: r });
    },
    async recordList(app: App, r: ListRecord): Promise<void> {
      await area.set({ [HEALTH_KEYS.list[app]]: r });
    },
    /** Everything recorded so far; empty when storage can't be read. */
    async load(): Promise<HealthStatus> {
      const status: HealthStatus = { compare: {}, checkout: {}, list: {} };
      try {
        const keys = APPS.flatMap((a) => [HEALTH_KEYS.compare[a], HEALTH_KEYS.checkout[a], HEALTH_KEYS.list[a]]);
        const got = (await area.get(keys)) as Record<string, unknown>;
        for (const app of APPS) {
          const c = parseCompareRecord(got[HEALTH_KEYS.compare[app]]);
          if (c) status.compare[app] = c;
          const k = parseCheckoutRecord(got[HEALTH_KEYS.checkout[app]]);
          if (k) status.checkout[app] = k;
          const l = parseListRecord(got[HEALTH_KEYS.list[app]]);
          if (l) status.list[app] = l;
        }
      } catch {
        return { compare: {}, checkout: {}, list: {} };
      }
      return status;
    },
  };
}
