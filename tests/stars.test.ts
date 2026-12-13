import { describe, expect, it } from 'vitest';
import { buildComparison, type Comparison } from '../src/compare';
import type { CartDeal, Deal, MenuItem, Venue } from '../src/model';
import { MAX_STARS, STARS_KEY, matches, parseStars, sideDeal, starFromComparison, starKey, starStore, type Star } from '../src/stars';

const WOLT_URL = 'https://wolt.com/de/deu/berlin/restaurant/mcdonalds-berlin-schlossstr';
const UBER_URL = 'https://www.ubereats.com/de/store/mcd/u1';

/** In-memory chrome.storage.local stand-in that records every write. */
function memoryStore(initial: Record<string, unknown> = {}) {
  const data: Record<string, unknown> = { ...initial };
  const writes: Record<string, unknown>[] = [];
  return {
    data,
    writes,
    get: async (key: string) => (key in data ? { [key]: structuredClone(data[key]) } : {}),
    set: async (items: Record<string, unknown>) => {
      writes.push(structuredClone(items));
      Object.assign(data, structuredClone(items));
    },
  };
}

const venue = (o: Partial<Venue> = {}): Venue => ({
  platform: 'wolt', id: 'w', name: 'V', brand: 'B', url: WOLT_URL, address: '', lat: 0, lon: 0,
  items: [], promotions: [], deliveryFee: null, hasMembership: null, ...o,
});
const deal = (o: Partial<CartDeal> = {}): CartDeal => ({ label: '', percent: null, amountOffCents: null, minTotalCents: 0, memberOnly: null, ...o });
const item = (o: Partial<MenuItem> = {}): MenuItem => ({ id: 'i', name: 'I', priceCents: 100, available: true, ...o });
const pct: Deal = { kind: 'percent', percent: 20, label: '-20%', memberOnly: null };

const cmp = (o: { woltUrl?: string; uberId?: string; uberUrl?: string; woltName?: string; uberName?: string; woltExtra?: Partial<Venue> } = {}): Comparison =>
  buildComparison(
    venue({ name: o.woltName ?? 'McD', url: o.woltUrl ?? WOLT_URL, ...o.woltExtra }),
    venue({ platform: 'ubereats', id: o.uberId ?? 'u1', name: o.uberName ?? 'McD U', url: o.uberUrl ?? UBER_URL }),
    { distanceKm: 0, ambiguous: false }, null, { lat: 0, lon: 0 },
  );
const woltUrlFor = (slug: string) => `https://wolt.com/de/deu/berlin/restaurant/${slug}`;
const c = cmp();
const withWoltUrl = (url: string) => cmp({ woltUrl: url });

const emptySide = { cart: null, itemDeals: 0, freeDelivery: false };
const validStar: Star = {
  wolt: { slug: 's', name: 'N', url: woltUrlFor('s') },
  uber: { id: 'x', name: 'N U', url: 'https://www.ubereats.com/de/store/n/x' },
  starredAt: 1, seenAt: 2,
  deals: { wolt: emptySide, uber: emptySide },
};

describe('stars', () => {
  it('uses its own storage key and caps the list at 50', () => {
    expect(STARS_KEY).toBe('stars.v1');
    expect(MAX_STARS).toBe(50);
  });

  it('snapshots both sides from a comparison', () => {
    const s = starFromComparison(c, 1000)!;
    expect(s.wolt).toEqual({ slug: 'mcdonalds-berlin-schlossstr', name: 'McD', url: WOLT_URL });
    expect(s.uber).toEqual({ id: 'u1', name: 'McD U', url: UBER_URL });
    expect(s).toMatchObject({ starredAt: 1000, seenAt: 1000 });
    expect(starKey(s)).toBe('mcdonalds-berlin-schlossstr|u1');
  });

  it('returns null when the Wolt slug cannot be read', () => expect(starFromComparison(withWoltUrl('https://wolt.com/'), 1)).toBeNull());

  it('picks the highest percent cart deal, else the largest amount, ties to the lowest minimum', () => {
    expect(sideDeal(venue({ cartDeals: [deal({ percent: 10, minTotalCents: 1000 }), deal({ percent: 20, minTotalCents: 2500 })] })).cart).toEqual({ percent: 20, amountOffCents: null, minTotalCents: 2500 });
    expect(sideDeal(venue({ cartDeals: [deal({ amountOffCents: 300 }), deal({ amountOffCents: 500, minTotalCents: 2000 })] })).cart).toEqual({ percent: null, amountOffCents: 500, minTotalCents: 2000 });
    expect(sideDeal(venue({ cartDeals: [deal({ percent: 20, minTotalCents: 3000 }), deal({ percent: 20, minTotalCents: 1500 })] })).cart!.minTotalCents).toBe(1500);
    expect(sideDeal(venue({ cartDeals: [deal({ amountOffCents: 900 }), deal({ percent: 5 })] })).cart!.percent).toBe(5);
  });

  it('counts available items with a deal and free delivery', () => {
    expect(sideDeal(venue({ items: [item({ deal: pct }), item({ deal: pct, available: false }), item({})], deliveryFee: { feeCents: 0, minOrderCents: null, label: '' } }))).toEqual({ cart: null, itemDeals: 1, freeDelivery: true });
    expect(sideDeal(venue({ deliveryFee: null })).freeDelivery).toBe(false);
    expect(sideDeal(venue({ deliveryFee: { feeCents: 199, minOrderCents: null, label: '' } })).freeDelivery).toBe(false);
  });

  it('ignores member-only deals unless that side is a known member', () => {
    const v = venue({ hasMembership: null, items: [item({ deal: { ...pct, memberOnly: 'wolt_plus' } })], cartDeals: [deal({ percent: 20, memberOnly: 'wolt_plus' })] });
    expect(sideDeal(v)).toEqual({ cart: null, itemDeals: 0, freeDelivery: false });
    expect(sideDeal({ ...v, hasMembership: true }).itemDeals).toBe(1);
    expect(sideDeal({ ...v, hasMembership: true }).cart!.percent).toBe(20);
  });

  it('on a Wolt page, matches a star by the Wolt slug only', () => {
    const s = starFromComparison(c, 1)!;
    expect(c.home).toBe('wolt');
    expect(matches(s, cmp({ uberId: 'other' }))).toBe(true);
    // a sibling Wolt branch that pairs with the same Uber store is a different restaurant
    expect(matches(s, cmp({ woltUrl: woltUrlFor('other') }))).toBe(false);
  });

  it('on an Uber Eats page, matches a star by the Uber id only', () => {
    const s = starFromComparison(c, 1)!;
    const onUber = (o: Parameters<typeof cmp>[0]) => ({ ...cmp(o), home: 'uber' as const });
    expect(matches(s, onUber({ woltUrl: woltUrlFor('other') }))).toBe(true);
    expect(matches(s, onUber({ uberId: 'u9' }))).toBe(false);
  });

  it('visiting a sibling branch that shares the paired store leaves the starred restaurant alone', async () => {
    const mem = memoryStore();
    const st = starStore(mem);
    await st.add(c, 1);
    const sibling = cmp({ woltUrl: woltUrlFor('mcdonalds-hackescher-markt'), woltName: 'McD HM' });
    expect(await st.isStarred(sibling)).toBe(false);
    await st.refresh(sibling, 5);
    await st.remove(sibling);
    expect((await st.list()).map(starKey)).toEqual(['mcdonalds-berlin-schlossstr|u1']);
    expect((await st.list())[0]!.wolt.name).toBe('McD');
  });

  it('a new branch pick on the home page updates the other side of the star', async () => {
    const st = starStore(memoryStore());
    await st.add(c, 1);
    await st.refresh(cmp({ uberId: 'u2', uberUrl: 'https://www.ubereats.com/de/store/mcd/u2' }), 5);
    expect((await st.list()).map(starKey)).toEqual(['mcdonalds-berlin-schlossstr|u2']);
  });

  it('adds, lists and removes', async () => {
    const st = starStore(memoryStore());
    expect(await st.add(c, 1)).toBe('added');
    expect(await st.isStarred(c)).toBe(true);
    expect((await st.list()).map(starKey)).toEqual(['mcdonalds-berlin-schlossstr|u1']);
    await st.remove(c);
    expect(await st.list()).toEqual([]);
    expect(await st.isStarred(c)).toBe(false);
  });

  it('refuses the 51st star and stores nothing', async () => {
    const many = Array.from({ length: 50 }, (_, i) => ({ ...validStar, wolt: { ...validStar.wolt, slug: `s${i}`, url: woltUrlFor(`s${i}`) }, uber: { ...validStar.uber, id: `x${i}` } }));
    const mem = memoryStore({ [STARS_KEY]: many });
    const st = starStore(mem);
    expect(await st.add(c, 1)).toBe('full');
    expect(mem.writes).toHaveLength(0);
    expect(await st.list()).toHaveLength(50);
  });

  it('adding an already starred restaurant replaces it, never duplicates', async () => {
    const st = starStore(memoryStore());
    await st.add(c, 1);
    expect(await st.add(cmp({ woltName: 'McD new' }), 3)).toBe('added');
    const list = await st.list();
    expect(list).toHaveLength(1);
    expect(list[0]!.wolt.name).toBe('McD new');
    expect(list[0]!.starredAt).toBe(1);
  });

  it('refresh replaces the snapshot of matching stars and keeps starredAt', async () => {
    const st = starStore(memoryStore());
    await st.add(c, 1);
    await st.refresh(cmp({ uberName: 'Renamed', woltExtra: { cartDeals: [deal({ percent: 15, minTotalCents: 2000 })] } }), 5);
    const [s] = await st.list();
    expect(s).toMatchObject({ starredAt: 1, seenAt: 5 });
    expect(s!.uber.name).toBe('Renamed');
    expect(s!.deals.wolt.cart).toEqual({ percent: 15, amountOffCents: null, minTotalCents: 2000 });
  });

  it('refresh writes nothing when no star matches', async () => {
    const mem = memoryStore({ [STARS_KEY]: [validStar] });
    const st = starStore(mem);
    await st.refresh(c, 5);
    expect(mem.writes).toHaveLength(0);
  });

  it('removeKey removes by key', async () => {
    const mem = memoryStore({ [STARS_KEY]: [validStar] });
    const st = starStore(mem);
    await st.add(c, 1);
    await st.removeKey('s|x');
    expect((await st.list()).map(starKey)).toEqual(['mcdonalds-berlin-schlossstr|u1']);
  });

  it('parse drops malformed entries', () => {
    expect(parseStars([{ wolt: 1 }, null, validStar])).toEqual([validStar]);
    expect(parseStars('junk')).toEqual([]);
    expect(parseStars(undefined)).toEqual([]);
  });

  it('stores links without query or fragment', () => {
    const s = starFromComparison(cmp({ uberUrl: 'https://www.ubereats.com/de/store/x/u1?diningMode=DELIVERY&pl=JTdC#a', woltUrl: `${WOLT_URL}?lat=1#x` }), 1)!;
    expect(s.uber.url).toBe('https://www.ubereats.com/de/store/x/u1');
    expect(s.wolt.url).toBe(WOLT_URL);
  });

  it('parse drops foreign and checkout links', () => {
    expect(parseStars([{ ...validStar, wolt: { ...validStar.wolt, url: 'https://evil.example/x' } }])).toEqual([]);
    expect(parseStars([{ ...validStar, uber: { ...validStar.uber, url: 'https://www.ubereats.com/checkout' } }])).toEqual([]);
    expect(parseStars([{ ...validStar, wolt: { ...validStar.wolt, url: `${validStar.wolt.url}/checkout` } }])).toEqual([]);
  });

  it('add and refresh merge several stars of the home restaurant into one', async () => {
    // X|U1 starred on Wolt, X|U2 starred from Uber store U2: on the Wolt page of X both are this restaurant
    const x1 = { ...validStar, wolt: { ...validStar.wolt, slug: 'X', url: woltUrlFor('X') }, uber: { ...validStar.uber, id: 'U1' }, starredAt: 1 };
    const x2 = { ...validStar, wolt: { ...validStar.wolt, slug: 'X', url: woltUrlFor('X') }, uber: { ...validStar.uber, id: 'U2' }, starredAt: 2 };
    const y = { ...validStar, wolt: { ...validStar.wolt, slug: 'Y', url: woltUrlFor('Y') }, uber: { ...validStar.uber, id: 'U3' }, starredAt: 4 };
    const other = { ...validStar, starredAt: 3 };
    for (const op of ['add', 'refresh'] as const) {
      const st = starStore(memoryStore({ [STARS_KEY]: [other, x1, y, x2] }));
      await st[op](cmp({ woltUrl: woltUrlFor('X'), uberId: 'U3' }), 9);
      const list = await st.list();
      expect(list.map(starKey)).toEqual(['s|x', 'X|U3', 'Y|U3']);
      expect(list[1]!.starredAt).toBe(1);
    }
  });

  it('runs operations from one store in order', async () => {
    const mem = memoryStore();
    const st = starStore(mem);
    const a = st.add(c, 1);
    const r = st.refresh(cmp({ woltName: 'Later' }), 2);
    await Promise.all([a, r]);
    const list = await st.list();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ starredAt: 1, seenAt: 2 });
    expect(list[0]!.wolt.name).toBe('Later');
  });

  it('a failed operation does not block the next one', async () => {
    let fail = true;
    const mem = memoryStore();
    const st = starStore({ get: (k) => (fail ? Promise.reject(new Error('gone')) : mem.get(k)), set: mem.set });
    await expect(st.add(c, 1)).rejects.toThrow('gone');
    fail = false;
    expect(await st.add(c, 2)).toBe('added');
  });
});
