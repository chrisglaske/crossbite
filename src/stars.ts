import type { Comparison } from './compare';
import type { CartDeal, Venue } from './model';
import type { PrefStore } from './panel/prefs';
import { venueSlugFromUrl } from './site/wolt';

export const STARS_KEY = 'stars.v1';
export const MAX_STARS = 50;

/** The deals one app showed for a starred restaurant, as last seen. */
export interface SideDeal {
  /** best usable cart deal */
  cart: { percent: number | null; amountOffCents: number | null; minTotalCents: number } | null;
  /** available items with a usable deal */
  itemDeals: number;
  freeDelivery: boolean;
}

export interface Star {
  wolt: { slug: string; name: string; url: string };
  uber: { id: string; name: string; url: string };
  starredAt: number;
  /** when the deals below were read (the last comparison) */
  seenAt: number;
  deals: { wolt: SideDeal; uber: SideDeal };
}

/** Same rule as pricing: member-only deals count only for a known member. */
const usable = (memberOnly: string | null, hasMembership: boolean | null) => memberOnly == null || hasMembership === true;

function better(a: CartDeal, b: CartDeal): boolean {
  if (a.percent != null || b.percent != null) {
    if ((a.percent ?? -1) !== (b.percent ?? -1)) return (a.percent ?? -1) > (b.percent ?? -1);
  } else if ((a.amountOffCents ?? -1) !== (b.amountOffCents ?? -1)) {
    return (a.amountOffCents ?? -1) > (b.amountOffCents ?? -1);
  }
  return a.minTotalCents < b.minTotalCents;
}

export function sideDeal(v: Venue): SideDeal {
  let best: CartDeal | null = null;
  for (const d of v.cartDeals ?? []) {
    if (!usable(d.memberOnly, v.hasMembership)) continue;
    if (d.percent == null && d.amountOffCents == null) continue;
    if (!best || better(d, best)) best = d;
  }
  return {
    cart: best ? { percent: best.percent, amountOffCents: best.amountOffCents, minTotalCents: best.minTotalCents } : null,
    itemDeals: v.items.filter((i) => i.available && i.deal && usable(i.deal.memberOnly, v.hasMembership)).length,
    freeDelivery: v.deliveryFee?.feeCents === 0,
  };
}

/** origin + pathname: no query or fragment (Uber's ?pl= carries the delivery location). */
function bareLink(url: string): string {
  try {
    const u = new URL(url);
    return u.origin + u.pathname;
  } catch {
    return '';
  }
}

export function starFromComparison(c: Comparison, now: number): Star | null {
  const slug = venueSlugFromUrl(c.wolt.url);
  if (!slug) return null;
  return {
    wolt: { slug, name: c.wolt.name, url: bareLink(c.wolt.url) },
    uber: { id: c.uber.id, name: c.uber.name, url: bareLink(c.uber.url) },
    starredAt: now,
    seenAt: now,
    deals: { wolt: sideDeal(c.wolt), uber: sideDeal(c.uber) },
  };
}

export const starKey = (s: Star): string => `${s.wolt.slug}|${s.uber.id}`;

/**
 * A star is this restaurant when its home-side id matches: the Wolt slug on Wolt pages, the Uber store id on Uber
 * Eats pages. The away side is only the nearest paired store, which sibling branches of a chain can share, so it never
 * decides identity; a new away-side pick updates the star instead.
 */
export function matches(s: Star, c: Comparison): boolean {
  return c.home === 'wolt' ? s.wolt.slug === venueSlugFromUrl(c.wolt.url) : s.uber.id === c.uber.id;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const numOrNull = (v: unknown) => v === null || isNum(v);
const safeLink = (url: unknown, prefix: string) => isStr(url) && url.startsWith(prefix) && !url.includes('checkout');

function isSideDeal(v: unknown): v is SideDeal {
  if (!isObj(v) || !isNum(v.itemDeals) || typeof v.freeDelivery !== 'boolean') return false;
  if (v.cart === null) return true;
  return isObj(v.cart) && numOrNull(v.cart.percent) && numOrNull(v.cart.amountOffCents) && isNum(v.cart.minTotalCents);
}

function isStar(v: unknown): v is Star {
  if (!isObj(v) || !isObj(v.wolt) || !isObj(v.uber) || !isObj(v.deals)) return false;
  const { wolt, uber, deals } = v;
  return (
    isStr(wolt.slug) && wolt.slug !== '' && isStr(wolt.name) && safeLink(wolt.url, 'https://wolt.com/') &&
    isStr(uber.id) && uber.id !== '' && isStr(uber.name) && safeLink(uber.url, 'https://www.ubereats.com/') &&
    isNum(v.starredAt) && isNum(v.seenAt) && isSideDeal(deals.wolt) && isSideDeal(deals.uber)
  );
}

/** Stored stars; malformed entries and entries with foreign or checkout links are dropped. */
export function parseStars(raw: unknown): Star[] {
  return Array.isArray(raw) ? raw.filter(isStar) : [];
}

export interface StarStore {
  list(): Promise<Star[]>;
  isStarred(c: Comparison): Promise<boolean>;
  add(c: Comparison, now: number): Promise<'added' | 'full'>;
  remove(c: Comparison): Promise<void>;
  removeKey(key: string): Promise<void>;
  refresh(c: Comparison, now: number): Promise<void>;
}

/** Replaces every star matching `c` with one snapshot at the first match's position, keeping the earliest starredAt. */
function merge(stars: Star[], c: Comparison, snap: Star): Star[] | null {
  const hits = stars.filter((s) => matches(s, c));
  if (hits.length === 0) return null;
  const merged: Star = { ...snap, starredAt: Math.min(...hits.map((s) => s.starredAt)) };
  const first = stars.indexOf(hits[0]!);
  const out: Star[] = [];
  stars.forEach((s, i) => {
    if (i === first) out.push(merged);
    else if (!hits.includes(s)) out.push(s);
  });
  return out;
}

/** Stars in `area` (chrome.storage.local). Operations of one store run one at a time; storage errors propagate. */
export function starStore(area: PrefStore): StarStore {
  let chain: Promise<unknown> = Promise.resolve();
  const run = <T>(op: () => Promise<T>): Promise<T> => {
    const next = chain.then(op, op);
    chain = next.catch(() => {});
    return next;
  };
  const read = async () => parseStars((await area.get(STARS_KEY))?.[STARS_KEY]);
  const write = (stars: Star[]) => area.set({ [STARS_KEY]: stars });

  return {
    list: () => run(read),
    isStarred: (c) => run(async () => (await read()).some((s) => matches(s, c))),
    add: (c, now) =>
      run(async () => {
        const snap = starFromComparison(c, now);
        if (!snap) return 'added' as const;
        const stars = await read();
        const merged = merge(stars, c, snap);
        if (merged) {
          await write(merged);
          return 'added' as const;
        }
        if (stars.length >= MAX_STARS) return 'full' as const;
        await write([...stars, snap]);
        return 'added' as const;
      }),
    remove: (c) =>
      run(async () => {
        const stars = await read();
        const kept = stars.filter((s) => !matches(s, c));
        if (kept.length !== stars.length) await write(kept);
      }),
    removeKey: (key) =>
      run(async () => {
        const stars = await read();
        const kept = stars.filter((s) => starKey(s) !== key);
        if (kept.length !== stars.length) await write(kept);
      }),
    refresh: (c, now) =>
      run(async () => {
        const snap = starFromComparison(c, now);
        if (!snap) return;
        const merged = merge(await read(), c, snap);
        if (merged) await write(merged);
      }),
  };
}
