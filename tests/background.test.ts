import { beforeEach, describe, expect, it } from 'vitest';
import { compareErrorResponse, handleCompare, isHeadsUpRequest, memoryCache, watchStarPairs, welcomeUrlFor, type WoltCompareRequest, type UberCompareRequest, type CompareDeps } from '../src/background';
import { NoUberAddress } from '../src/ubereats/client';
import { WoltBusy } from '../src/wolt/client';
import { pairStore } from '../src/pairs';
import { syncStarPairs } from '../src/starPairs';
import { STARS_KEY, type Star } from '../src/stars';
import { woltPlusStore } from '../src/membership';
import { HttpError, ParseError, type BranchCandidate, type MenuItem, type Venue } from '../src/model';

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
    if (res.kind === 'error') expect(res.failure).toEqual({ cls: 'data-changed' });
  });

  it('turns a Wolt rate limit into the busy code', async () => {
    woltError = new WoltBusy();
    expect(await handleCompare(req, deps)).toEqual({
      kind: 'error',
      message: 'Wolt request failed: HTTP 429',
      code: 'busy',
      failure: { cls: 'rate-limited', endpoint: 'wolt restaurants', status: 429 },
    });
  });

  it('passes other errors through', async () => {
    woltError = new Error('Uber Eats getStoreV1 failed: HTTP 403');
    expect(await handleCompare(req, deps)).toEqual({ kind: 'error', message: 'Uber Eats getStoreV1 failed: HTTP 403', failure: { cls: 'unknown' } });
  });

  it('attaches the endpoint and status of an HTTP failure', async () => {
    woltError = new HttpError('uber getStoreV1', 403, 'Uber Eats getStoreV1 failed: HTTP 403');
    expect(await handleCompare(req, deps)).toEqual({
      kind: 'error',
      message: 'Uber Eats getStoreV1 failed: HTTP 403',
      failure: { cls: 'http', endpoint: 'uber getStoreV1', status: 403 },
    });
  });

  it('attaches a failure when saving a picked branch fails', async () => {
    deps.pairs = {
      ...deps.pairs!,
      save: async () => {
        throw new Error('Extension context invalidated.');
      },
    };
    expect(await handleCompare({ ...req, pick: 'u2' }, deps)).toEqual({
      kind: 'error',
      message: 'Extension context invalidated.',
      failure: { cls: 'reload' },
    });
  });

  it('gives the listener an error answer with a failure for anything that escapes', () => {
    expect(compareErrorResponse(new TypeError('Failed to fetch'))).toEqual({ kind: 'error', message: 'TypeError: Failed to fetch', failure: { cls: 'network' } });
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

  describe('one lookup per restaurant at a time', () => {
    const venues = () => calls.filter((c) => c.startsWith('wolt.venue'));

    it('one Uber store page load → wolt.venue called once, even when the store is asked again while the first ask runs', async () => {
      // A second tab, a reload or the page asking again before the first answer: all join the running lookup.
      const [a, b, c] = await Promise.all([handleCompare(ureq, deps), handleCompare(ureq, deps), handleCompare(ureq, deps)]);
      expect([a.kind, b.kind, c.kind]).toEqual(['result', 'result', 'result']);
      expect(venues()).toEqual(['wolt.venue near 52.4635 null']);
      expect(calls.filter((x) => x.startsWith('uber.store'))).toHaveLength(1);
      // and the next ask is answered from the cache
      await handleCompare(ureq, deps);
      expect(venues()).toHaveLength(1);
    });

    it('a Wolt venue page asked twice at once reads the venue once, and each answer keeps its own page menu', async () => {
      const [a, b] = await Promise.all([handleCompare(req, deps), handleCompare(req, deps)]);
      expect(a.kind).toBe('result');
      expect(b.kind).toBe('result');
      expect(venues()).toHaveLength(1);
    });

    it('a branch pick never joins a running lookup', async () => {
      await Promise.all([handleCompare(ureq, deps), handleCompare({ ...ureq, pick: 'far' }, deps)]);
      expect(venues()).toEqual(['wolt.venue near 52.4635 null', 'wolt.venue far 52.4635 null']);
    });

    it('a failed lookup is not shared with later asks', async () => {
      woltError = new Error('offline');
      expect((await handleCompare(ureq, deps)).kind).toBe('error');
      woltError = null;
      expect((await handleCompare(ureq, deps)).kind).toBe('result');
      expect(venues()).toHaveLength(2);
    });
  });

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
    expect(await pairs().forHome('uber', 'u')).toBeNull(); // the nearest is never stored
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

  it("Uber home uses remembered Wolt+ and keeps Wolt's quoted fee, flagged as quoted for non-members", async () => {
    await woltPlusStore(area()).set(true, 1);
    const seen: unknown[] = [];
    const venue = deps.wolt.venue;
    const quoted = { feeCents: 129, minOrderCents: null, label: '1,29 €' };
    deps.wolt.venue = async (s, u, a, page) => (seen.push(page), { ...(await venue(s, u, a, page)), deliveryFee: quoted });
    const res = await handleCompare(ureq, deps);
    expect(seen).toEqual([{ hasMembership: true, feeText: null }]);
    expect(res.kind === 'result' && res.comparison.wolt.deliveryFee).toEqual(quoted);
    expect(res.kind === 'result' && res.comparison.wolt.deliveryFeeQuotedForNonMember).toBe(true);
  });

  it('Uber home without remembered Wolt+ does not flag the fee', async () => {
    const venue = deps.wolt.venue;
    // like the real client: membership comes from the page info passed in
    deps.wolt.venue = async (s, u, a, page) => ({ ...(await venue(s, u, a, page)), hasMembership: page.hasMembership });
    const res = await handleCompare(ureq, deps);
    expect(res.kind === 'result' && res.comparison.wolt.deliveryFeeQuotedForNonMember).toBeFalsy();
  });

  it('Uber home with no Wolt+ memory passes hasMembership null', async () => {
    const seen: unknown[] = [];
    const venue = deps.wolt.venue;
    deps.wolt.venue = async (s, u, a, page) => (seen.push(page), venue(s, u, a, page));
    await handleCompare(ureq, deps);
    expect(seen).toEqual([{ hasMembership: null, feeText: null }]);
  });
});

describe('pairs across sides', () => {
  // Wolt A = req; on Uber, X is the store nearest A and Y a farther one.
  const X: BranchCandidate = { ...titania, id: 'X', lat: woltVenue.lat + 0.0005 };
  const Y: BranchCandidate = { ...titania, id: 'Y', lat: woltVenue.lat + 0.005 };
  const woltA: BranchCandidate = { id: req.slug, name: woltVenue.name, brand: "McDonald's", lat: woltVenue.lat, lon: woltVenue.lon, url: woltVenue.url };
  const ureqY: UberCompareRequest = { type: 'compare', home: 'uber', storeId: 'Y', url: Y.url };
  const away = (res: Awaited<ReturnType<typeof handleCompare>>) => (res.kind === 'result' ? res.comparison.awayBranchId : res.kind);
  const fresh = () => void (deps.cache = memoryCache());
  beforeEach(() => {
    candidates = [Y, X];
    woltCandidates = [woltA];
  });

  it('opening an Uber store whose nearest Wolt venue is A does not move A off its nearest store', async () => {
    expect(away(await handleCompare(req, deps))).toBe('X');
    expect(away(await handleCompare(ureqY, deps))).toBe(req.slug);
    fresh();
    expect(away(await handleCompare(req, deps))).toBe('X');
  });

  it('a farther store used while the nearest was offline does not stick', async () => {
    candidates = [Y];
    expect(away(await handleCompare(req, deps))).toBe('Y');
    candidates = [Y, X];
    fresh();
    expect(away(await handleCompare(req, deps))).toBe('X');
  });

  it('never stores an automatic pick', async () => {
    await handleCompare(req, deps);
    await handleCompare(ureqY, deps);
    expect(await pairStore(area()).forHome('wolt', req.slug)).toBeNull();
    expect(await pairStore(area()).forHome('uber', 'Y')).toBeNull();
  });

  it('a pick on the Uber side is honoured from the Wolt side', async () => {
    await handleCompare({ ...ureqY, pick: req.slug }, deps);
    fresh();
    const res = await handleCompare(req, deps);
    expect(away(res)).toBe('Y');
    expect(res.kind === 'result' && res.comparison.branchAmbiguous).toBe(false);
  });

  it('a stored pick whose store is not among the candidates falls back to the nearest', async () => {
    await handleCompare({ ...ureqY, pick: req.slug }, deps);
    fresh();
    candidates = [X];
    expect(away(await handleCompare(req, deps))).toBe('X');
  });

  it("a pick drops the other side's cached comparison", async () => {
    expect(away(await handleCompare(req, deps))).toBe('X'); // cached as wolt:<A> → X
    await handleCompare({ ...ureqY, pick: req.slug }, deps);
    expect(away(await handleCompare(req, deps))).toBe('Y');
  });

  it("a new pick drops the cached comparison of the store it replaces", async () => {
    // X's own nearest Wolt venue is far away; the user paired X with A, then moves A to Y.
    woltCandidates = [{ ...woltA, id: 'other-mcd', url: 'https://wolt.com/de/deu/berlin/restaurant/other-mcd' }, { ...woltA, lat: woltA.lat + 0.004 }];
    const ureqX: UberCompareRequest = { ...ureqY, storeId: 'X' };
    await handleCompare({ ...req, pick: 'X' }, deps);
    expect(away(await handleCompare(ureqX, deps))).toBe(req.slug); // cached as uber:X
    await handleCompare({ ...req, pick: 'Y' }, deps);
    expect(away(await handleCompare(ureqX, deps))).toBe('other-mcd');
  });

  it("a Wolt pick drops the Uber store's cached comparison", async () => {
    woltCandidates = [{ ...woltA, id: 'other-mcd', url: 'https://wolt.com/de/deu/berlin/restaurant/other-mcd' }, { ...woltA, lat: woltA.lat + 0.004 }];
    expect(away(await handleCompare(ureqY, deps))).toBe('other-mcd'); // cached as uber:Y
    await handleCompare({ ...req, pick: 'Y' }, deps);
    expect(away(await handleCompare(ureqY, deps))).toBe(req.slug);
  });
});

describe('star pairs', () => {
  const side = { cart: null, itemDeals: 0, freeDelivery: false };
  const star = (slug: string, id: string): Star => ({
    wolt: { slug, name: slug, url: `https://wolt.com/de/deu/berlin/restaurant/${slug}` },
    uber: { id, name: id, url: `https://www.ubereats.com/de/store/x/${id}` },
    starredAt: 1,
    seenAt: 1,
    deals: { wolt: side, uber: side },
  });
  const wBranch = (slug: string, dLat: number): BranchCandidate => ({
    id: slug, name: `McDonald's ${slug}`, brand: "McDonald's", lat: uberVenue.lat + dLat, lon: uberVenue.lon,
    url: `https://wolt.com/de/deu/berlin/restaurant/${slug}`,
  });
  const away = (res: Awaited<ReturnType<typeof handleCompare>>) => (res.kind === 'result' ? res.comparison.awayBranchId : res.kind);

  it('uber page with a star pair compares the starred Wolt branch, not the nearest', async () => {
    woltCandidates = [wBranch('near', 0.002), wBranch('starred', 0.01)];
    await syncStarPairs([star('starred', 'u')], deps.pairs!, () => {});
    const res = await handleCompare({ type: 'compare', home: 'uber', storeId: 'u', url: uberVenue.url }, deps);
    expect(away(res)).toBe('starred');
  });

  it('wolt page with a star pair compares the starred Uber branch', async () => {
    const far: BranchCandidate = { ...titania, id: 'u-starred', lat: titania.lat + 0.004 };
    candidates = [titania, far];
    await syncStarPairs([star(req.slug, 'u-starred')], deps.pairs!, () => {});
    expect(away(await handleCompare(req, deps))).toBe('u-starred');
  });

  it('a star synced while a compare is running: the running lookup does not cache the old pairing', async () => {
    woltCandidates = [wBranch('near', 0.002), wBranch('starred', 0.01)];
    const cache = memoryCache();
    deps.cache = cache;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const venue = deps.wolt.venue;
    deps.wolt.venue = async (...a) => (await gate, venue(...a)); // choose() has read the pairs; the venue is still loading
    const ureqU: UberCompareRequest = { type: 'compare', home: 'uber', storeId: 'u', url: uberVenue.url };
    const first = handleCompare(ureqU, deps);
    await new Promise((r) => setTimeout(r, 0));
    const local = new Map<string, unknown>([[STARS_KEY, [star('starred', 'u')]]]);
    await watchStarPairs({
      local: { get: async (k: string) => ({ [k]: local.get(k) }) } as never,
      onChanged: { addListener: () => {} } as never,
      pairs: deps.pairs!,
      cache: async () => cache,
    });
    release();
    expect(away(await first)).toBe('near'); // that ask was already on its way
    deps.wolt.venue = venue;
    expect(away(await handleCompare(ureqU, deps))).toBe('starred');
  });

  it('a hand pick replaces the star-made pair for those ids', async () => {
    woltCandidates = [wBranch('near', 0.002), wBranch('starred', 0.01)];
    await syncStarPairs([star('starred', 'u')], deps.pairs!, () => {});
    await handleCompare({ type: 'compare', home: 'uber', storeId: 'u', url: uberVenue.url, pick: 'near' }, deps);
    expect(await deps.pairs!.all()).toEqual([{ wolt: 'near', uber: 'u', chosen: true }]);
  });

  it('syncs at start and on star changes, dropping both cached comparisons of a changed pair', async () => {
    const local = new Map<string, unknown>([[STARS_KEY, [star('w1', 'u1')]]]);
    const listeners: ((ch: Record<string, unknown>, area: string) => void)[] = [];
    const cache = memoryCache();
    const lookup = { kind: 'no-branch', venue: woltVenue } as const;
    for (const k of ['wolt:w1', 'uber:u1', 'wolt:w2', 'uber:u2', 'wolt:other']) cache.set(k, { at: 1, lookup });
    const pairs = deps.pairs!;
    await watchStarPairs({
      local: { get: async (k: string) => ({ [k]: local.get(k) }) } as never,
      onChanged: { addListener: (f: (ch: Record<string, unknown>, area: string) => void) => void listeners.push(f) } as never,
      pairs,
      cache: async () => cache,
    });
    expect(await pairs.all()).toEqual([{ wolt: 'w1', uber: 'u1', chosen: true, source: 'star' }]);
    expect(cache.get('wolt:w1')).toBeUndefined();
    expect(cache.get('uber:u1')).toBeUndefined();

    local.set(STARS_KEY, [star('w2', 'u2')]);
    listeners.forEach((f) => f({ 'settings.v1': {} }, 'local')); // not a star change
    listeners.forEach((f) => f({ [STARS_KEY]: {} }, 'session')); // other area
    await new Promise((r) => setTimeout(r, 0));
    expect(cache.get('wolt:w2')).toBeDefined();
    listeners.forEach((f) => f({ [STARS_KEY]: {} }, 'local'));
    await new Promise((r) => setTimeout(r, 0));
    expect(await pairs.all()).toEqual([{ wolt: 'w2', uber: 'u2', chosen: true, source: 'star' }]);
    expect(cache.get('wolt:w2')).toBeUndefined();
    expect(cache.get('uber:u2')).toBeUndefined();
    expect(cache.get('wolt:other')).toBeDefined();
  });
});

describe('welcomeUrlFor', () => {
  it('opens the welcome page only on a fresh install', () => {
    expect(welcomeUrlFor('install', '0.3.0')).toBe('options.html?welcome=1');
    expect(welcomeUrlFor('chrome_update', '0.3.0', '0.3.0')).toBeNull();
  });
  it('opens the settings page with the new version after an update', () => {
    expect(welcomeUrlFor('update', '0.3.0', '0.2.0')).toBe('options.html?updated=0.3.0');
  });
  it('stays quiet when a reload did not change the version', () => {
    expect(welcomeUrlFor('update', '0.2.0', '0.2.0')).toBeNull();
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
