import { beforeEach, describe, expect, it } from 'vitest';
import { handleCompare, isHeadsUpRequest, memoryCache, welcomeUrlFor, type WoltCompareRequest, type UberCompareRequest, type CompareDeps } from '../src/background';
import { NoUberAddress } from '../src/ubereats/client';
import { pairStore } from '../src/pairs';
import { woltPlusStore } from '../src/membership';
import { ParseError, type BranchCandidate, type MenuItem, type Venue } from '../src/model';

const item = (id: string, name: string, priceCents: number): MenuItem => ({ id, name, priceCents, available: true });

const woltVenue: Venue = {
  platform: 'wolt',
  id: 'w',
  name: "McDonald's Berlin Schloßstraße",
  brand: "McDonald's",
  url: 'https://wolt.com/de/deu/berlin/restaurant/mcdonalds-berlin-schlossstr',
  address: 'Schloßstraße 4-5',
  lat: 52.4618,
  lon: 13.3254,
  items: [item('w1', 'Big Mac', 999)],
  promotions: [],
  deliveryFee: null,
  hasMembership: true,
};
const uberVenue: Venue = { ...woltVenue, platform: 'ubereats', id: 'u', name: "McDonald's Titania Palast", items: [item('u1', 'Big Mac', 949)] };
const titania: BranchCandidate = {
  id: 'u',
  name: "McDonald's Titania Palast",
  brand: '',
  lat: 52.4639,
  lon: 13.327,
  url: 'https://www.ubereats.com/store/x',
};
const uberLoc = { lat: 52.4635, lon: 13.3265, address: 'Schloßstraße 1' };

const req: WoltCompareRequest = {
  type: 'compare',
  home: 'wolt',
  slug: 'mcdonalds-berlin-schlossstr',
  url: woltVenue.url,
  page: { hasMembership: true, feeText: '0 € - 1,29 €' },
  woltAddr: { lat: 52.4636, lon: 13.3266 },
  woltMenu: { items: [], cart: [], cartTotalCents: null, cartDeals: [] },
};

let calls: string[];
let t: number;
let deps: CompareDeps;
let candidates: BranchCandidate[];
let location: typeof uberLoc | typeof NoUberAddress;
let woltError: Error | null;
let woltCandidates: BranchCandidate[];
let storage: Map<string, unknown>;
const area = () =>
  ({
    get: async (k: string) => ({ [k]: storage.get(k) }),
    set: async (o: Record<string, unknown>) => void Object.entries(o).forEach(([k, v]) => storage.set(k, v)),
  }) as never;

beforeEach(() => {
  calls = [];
  t = 1_000_000;
  candidates = [titania];
  location = uberLoc;
  woltError = null;
  storage = new Map();
  woltCandidates = [];
  deps = {
    now: () => t,
    cache: memoryCache(),
    pairs: pairStore(area()),
    woltPlus: woltPlusStore(area()),
    wolt: {
      venue: async (slug, url, at, page) => {
        calls.push(`wolt.venue ${slug} ${at.lat} ${page.feeText}`);
        if (woltError) throw woltError;
        return { ...woltVenue, url };
      },
      search: async (brand, at) => (calls.push(`wolt.search ${brand} ${at.lat}`), woltCandidates),
    },
    uber: {
      location: async () => (calls.push('uber.location'), location),
      search: async (brand) => (calls.push(`uber.search ${brand}`), candidates),
      store: async (id) => (calls.push(`uber.store ${id}`), uberVenue),
    },
  };
});

describe('handleCompare', () => {
  it('returns a comparison on the happy path', async () => {
    const res = await handleCompare(req, deps);
    expect(res.kind).toBe('result');
    if (res.kind !== 'result') return;
    expect(res.comparison.uber).toBe(uberVenue);
    expect(res.comparison.summary).toMatchObject({ cheaperOnUber: 1, same: 0, cheaperOnWolt: 0 });
    expect(res.comparison.addressMismatch).toBe(false);
    expect(res.comparison.awayBranchId).toBe(titania.id);
    expect(calls).toEqual([
      'uber.location',
      'wolt.venue mcdonalds-berlin-schlossstr 52.4636 0 € - 1,29 €',
      "uber.search McDonald's",
      'uber.store u',
    ]);
  });

  it('merges the page menu before comparing', async () => {
    const res = await handleCompare({ ...req, woltMenu: { items: [{ name: 'Big Mac', priceCents: 799 }], cart: [], cartTotalCents: null, cartDeals: [] } }, deps);
    expect(res.kind).toBe('result');
    if (res.kind === 'result') {
      expect(res.comparison.wolt.items[0]!.priceCents).toBe(799);
      expect(res.comparison.summary).toMatchObject({ cheaperOnWolt: 1 });
    }
  });

  it('fetches the Wolt fee at the Uber Eats address when the Wolt address is unknown', async () => {
    await handleCompare({ ...req, woltAddr: null }, deps);
    expect(calls[1]).toBe('wolt.venue mcdonalds-berlin-schlossstr 52.4635 0 € - 1,29 €');
  });

  it('returns no-uber-address without an Uber Eats session address', async () => {
    location = NoUberAddress;
    expect(await handleCompare(req, deps)).toEqual({ kind: 'no-uber-address' });
  });

  it('returns no-branch when no same-brand branch is near', async () => {
    candidates = [{ ...titania, lat: titania.lat + 0.05 }];
    const res = await handleCompare(req, deps);
    expect(res.kind).toBe('no-branch');
    if (res.kind === 'no-branch') expect(res.venue.name).toBe(woltVenue.name);
  });

  it('turns ParseError into an update hint', async () => {
    woltError = new ParseError('Wolt: expected array at assortment.items');
    const res = await handleCompare(req, deps);
    expect(res.kind).toBe('error');
    if (res.kind === 'error') expect(res.message).toContain('may need an update');
  });

  it('passes other errors through', async () => {
    woltError = new Error('Uber Eats getStoreV1 failed: HTTP 403');
    expect(await handleCompare(req, deps)).toEqual({ kind: 'error', message: 'Uber Eats getStoreV1 failed: HTTP 403' });
  });

  it('caches per slug for 10 minutes', async () => {
    const first = await handleCompare(req, deps);
    calls = [];
    t += 10 * 60_000;
    expect(await handleCompare(req, deps)).toEqual(first);
    expect(calls).toEqual([]);
    t += 1;
    await handleCompare(req, deps);
    expect(calls.length).toBeGreaterThan(0);
  });

  it('uses the current page menu even when the lookups are cached', async () => {
    // Live 2026-12-08: a cached comparison kept the page menu of the first visit, so new page items never showed.
    await handleCompare(req, deps);
    calls = [];
    const later = { ...req, woltMenu: { ...req.woltMenu, items: [{ name: 'Big Rösti', priceCents: 1199 }] } };
    const res = await handleCompare(later, deps);
    expect(calls).toEqual([]);
    expect(res.kind === 'result' && res.comparison.wolt.items.map((i) => i.name)).toContain('Big Rösti');
  });

  it('does not cache errors or missing address', async () => {
    location = NoUberAddress;
    await handleCompare(req, deps);
    location = uberLoc;
    expect((await handleCompare(req, deps)).kind).toBe('result');
  });
});

describe('Uber Eats home', () => {
  const ureq: UberCompareRequest = { type: 'compare', home: 'uber', storeId: 'u', url: uberVenue.url };
  const branch = (slug: string, dLat: number): BranchCandidate => ({
    id: slug,
    name: `McDonald's ${slug}`,
    brand: "McDonald's",
    lat: uberVenue.lat + dLat,
    lon: uberVenue.lon,
    url: `https://wolt.com/de/deu/berlin/restaurant/${slug}`,
  });
  beforeEach(() => {
    woltCandidates = [branch('far', 0.01), branch('near', 0.002)];
  });
  const pairs = () => pairStore(area());

  it('finds the nearest Wolt branch and compares', async () => {
    const res = await handleCompare(ureq, deps);
    expect(res.kind).toBe('result');
    if (res.kind !== 'result') return;
    expect(res.comparison.home).toBe('uber');
    expect(res.comparison.candidates.map((c) => c.id)).toEqual(['near', 'far']);
    expect(res.comparison.awayBranchId).toBe('near');
    expect(calls).toEqual([
      'uber.location',
      'uber.store u',
      "wolt.search McDonald's 52.4635",
      'wolt.venue near 52.4635 null',
    ]);
    expect(await pairs().forHome('uber', 'u')).toEqual({ wolt: 'near', uber: 'u', chosen: false });
  });

  it('no Wolt branch gives no-branch with the Uber venue', async () => {
    woltCandidates = [];
    expect(await handleCompare(ureq, deps)).toEqual({ kind: 'no-branch', home: 'uber', venue: uberVenue });
  });

  it('searches Wolt by the store title when the Uber chain name is an internal key', async () => {
    const dominos: Venue = { ...uberVenue, name: "Domino's Berlin Steglitz", brand: 'germany_dominos' };
    deps.uber.store = async (id) => (calls.push(`uber.store ${id}`), dominos);
    woltCandidates = [{ ...branch('dominos-steglitz', 0.002), name: "Domino's Pizza Berlin Steglitz", brand: "Domino's Berlin Steglitz" }];
    const res = await handleCompare(ureq, deps);
    expect(calls).toContain("wolt.search Domino's Berlin Steglitz 52.4635");
    expect(res.kind === 'result' && res.comparison.awayBranchId).toBe('dominos-steglitz');
  });

  it('an independent Uber store with no Wolt venue gives no-branch named after the store', async () => {
    const indie: Venue = { ...uberVenue, name: 'Samakki Talad Thai', brand: '' };
    deps.uber.store = async (id) => (calls.push(`uber.store ${id}`), indie);
    woltCandidates = [];
    expect(await handleCompare(ureq, deps)).toEqual({ kind: 'no-branch', home: 'uber', venue: { ...indie, brand: 'Samakki Talad Thai' } });
    expect(calls).toContain('wolt.search Samakki Talad Thai 52.4635');
  });

  it('stored pair wins over nearest', async () => {
    await pairs().save({ wolt: 'far', uber: 'u', chosen: true });
    const res = await handleCompare(ureq, deps);
    expect(res.kind === 'result' && res.comparison.branchAmbiguous).toBe(false);
    expect(calls.at(-1)).toContain('wolt.venue far');
  });

  it('stored pair whose branch is gone falls back to nearest', async () => {
    await pairs().save({ wolt: 'closed', uber: 'u', chosen: true });
    await handleCompare(ureq, deps);
    expect(calls.at(-1)).toContain('wolt.venue near');
  });

  it('pick is saved as chosen and used', async () => {
    await handleCompare(ureq, deps);
    calls = [];
    await handleCompare({ ...ureq, pick: 'far' }, deps);
    expect(calls.at(-1)).toContain('wolt.venue far');
    expect(await pairs().forHome('uber', 'u')).toEqual({ wolt: 'far', uber: 'u', chosen: true });
  });

  it('Wolt home saves a picked Uber store as chosen', async () => {
    candidates = [titania, { ...titania, id: 'u2' }];
    await handleCompare({ ...req, pick: 'u2' }, deps);
    expect(calls.at(-1)).toBe('uber.store u2');
    expect(await pairs().forHome('wolt', req.slug)).toEqual({ wolt: req.slug, uber: 'u2', chosen: true });
  });

  it('Wolt home saves Wolt+ state', async () => {
    await handleCompare(req, deps);
    expect(await woltPlusStore(area()).get()).toBe(true);
  });

  it('Uber home uses remembered Wolt+ and drops the Wolt fee for members', async () => {
    await woltPlusStore(area()).set(true, 1);
    const seen: unknown[] = [];
    const venue = deps.wolt.venue;
    deps.wolt.venue = async (s, u, a, page) => (seen.push(page), { ...(await venue(s, u, a, page)), deliveryFee: { minCents: 0, maxCents: 129 } as never });
    const res = await handleCompare(ureq, deps);
    expect(seen).toEqual([{ hasMembership: true, feeText: null }]);
    expect(res.kind === 'result' && res.comparison.wolt.deliveryFee).toBeNull();
  });

  it('Uber home with no Wolt+ memory passes hasMembership null', async () => {
    const seen: unknown[] = [];
    const venue = deps.wolt.venue;
    deps.wolt.venue = async (s, u, a, page) => (seen.push(page), venue(s, u, a, page));
    await handleCompare(ureq, deps);
    expect(seen).toEqual([{ hasMembership: null, feeText: null }]);
  });
});

describe('welcomeUrlFor', () => {
  it('opens the welcome page only on a fresh install', () => {
    expect(welcomeUrlFor('install')).toBe('options.html?welcome=1');
    expect(welcomeUrlFor('update')).toBeNull();
    expect(welcomeUrlFor('chrome_update')).toBeNull();
  });
});

describe('isHeadsUpRequest', () => {
  it('accepts the three message shapes', () => {
    expect(isHeadsUpRequest({ type: 'heads-up-remember', entry: { slug: 'x' } })).toBe(true);
    expect(isHeadsUpRequest({ type: 'heads-up-recall', key: 'wolt:x' })).toBe(true);
    expect(isHeadsUpRequest({ type: 'heads-up-dismiss', key: 'uber:x' })).toBe(true);
  });
  it('rejects everything else', () => {
    expect(isHeadsUpRequest({ type: 'compare' })).toBe(false);
    expect(isHeadsUpRequest({ type: 'heads-up-recall' })).toBe(false);
    expect(isHeadsUpRequest({ type: 'heads-up-recall', slug: 'x' })).toBe(false);
    expect(isHeadsUpRequest({ type: 'heads-up-dismiss', key: 1 })).toBe(false);
    expect(isHeadsUpRequest({ type: 'heads-up-remember', entry: null })).toBe(false);
    expect(isHeadsUpRequest({ type: 'heads-up-remember' })).toBe(false);
    expect(isHeadsUpRequest(null)).toBe(false);
    expect(isHeadsUpRequest('heads-up-recall')).toBe(false);
  });
});
