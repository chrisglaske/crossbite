import { beforeEach, describe, expect, it } from 'vitest';
import { handleCompare, isHeadsUpRequest, memoryCache, welcomeUrlFor, type CompareRequest, type CompareDeps } from '../src/background';
import { NoUberAddress } from '../src/ubereats/client';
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

const req: CompareRequest = {
  type: 'compare',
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

beforeEach(() => {
  calls = [];
  t = 1_000_000;
  candidates = [titania];
  location = uberLoc;
  woltError = null;
  deps = {
    now: () => t,
    cache: memoryCache(),
    wolt: {
      venue: async (slug, url, at, page) => {
        calls.push(`wolt.venue ${slug} ${at.lat} ${page.feeText}`);
        if (woltError) throw woltError;
        return { ...woltVenue, url };
      },
      search: async () => [],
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
    if (res.kind === 'no-branch') expect(res.wolt.name).toBe(woltVenue.name);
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
    expect(isHeadsUpRequest({ type: 'heads-up-recall', slug: 'x' })).toBe(true);
    expect(isHeadsUpRequest({ type: 'heads-up-dismiss', slug: 'x' })).toBe(true);
  });
  it('rejects everything else', () => {
    expect(isHeadsUpRequest({ type: 'compare' })).toBe(false);
    expect(isHeadsUpRequest({ type: 'heads-up-recall' })).toBe(false);
    expect(isHeadsUpRequest({ type: 'heads-up-dismiss', slug: 1 })).toBe(false);
    expect(isHeadsUpRequest({ type: 'heads-up-remember', entry: null })).toBe(false);
    expect(isHeadsUpRequest({ type: 'heads-up-remember' })).toBe(false);
    expect(isHeadsUpRequest(null)).toBe(false);
    expect(isHeadsUpRequest('heads-up-recall')).toBe(false);
  });
});
