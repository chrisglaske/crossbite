import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createListService, isListBadgesRequest, type ListBadgesRequest } from '../../src/list/service';
import type { ListPlace, WoltList } from '../../src/list/types';
import { memoryCache, type CompareCache } from '../../src/background';
import { pairStore, type Pair } from '../../src/pairs';
import { HttpError, ParseError, type Venue } from '../../src/model';
import { NoUberAddress, type UberLocation } from '../../src/ubereats/client';
import { parseUberFeed } from '../../src/ubereats/parse';
import { parseWoltList } from '../../src/wolt/parse';
import { WoltBusy } from '../../src/wolt/client';

const fx = (dir: string, name: string) => JSON.parse(readFileSync(resolve(process.cwd(), 'tests/fixtures', dir, name), 'utf8'));
const woltList = (): WoltList => parseWoltList(fx('wolt', 'restaurants-list.json'));
const TITANIA = 'c8b15df2-20a5-51fe-bde0-9579301185f8';
const MECKLENBURGISCHE = '5b0e1c2a-7d3f-4e81-9a6b-0c1d2e3f4a5b';
const PHO = '70cc1311-5dba-4adb-8510-0823dff667ca'; // Pho Bay in the real feed
/** The real feed has one McDonald's; a second (made-up) branch further north tests pairs and the nearest pick. */
const SECOND_MCDONALDS: ListPlace = {
  id: MECKLENBURGISCHE,
  name: "McDonald's Mecklenburgische Straße",
  brand: '',
  lat: 52.478,
  lon: 13.309,
  url: 'https://www.ubereats.com/store/mcdonalds-mecklenburgische-strasse/Ww4cKn0_ToGaawwdLj9KWw',
  delivering: true,
  eta: { minMinutes: 20, maxMinutes: 35 },
  feeCents: 0,
  deal: null,
};
const feedStores = (): ListPlace[] => [...parseUberFeed(fx('ubereats', 'feed.json')).stores, SECOND_MCDONALDS];
const SCHLOSS = 'mcdonalds-berlin-schlossstr';
const UBER_LOC: UberLocation = { lat: 52.4635, lon: 13.3265, address: '' };

function memoryArea() {
  const m = new Map<string, unknown>();
  return {
    get: async (key: string) => ({ [key]: m.get(key) }),
    set: async (items: Record<string, unknown>) => {
      for (const [k, v] of Object.entries(items)) m.set(k, v);
    },
  } as unknown as Pick<chrome.storage.StorageArea, 'get' | 'set'>;
}

interface Setup {
  list?: () => Promise<WoltList>;
  feed?: (lang: 'en' | 'de') => Promise<{ stores: ListPlace[]; complete: boolean; done?: boolean }>;
  location?: UberLocation | typeof NoUberAddress;
  pairs?: Pair[];
  cache?: CompareCache;
  now?: () => number;
}

function setup(o: Setup = {}) {
  const count = { list: 0, feed: 0 };
  const listAt: { lat: number; lon: number }[] = [];
  const feedLangs: string[] = [];
  const pairs = pairStore(memoryArea());
  const ready = Promise.all((o.pairs ?? []).map((p) => pairs.save(p)));
  const svc = createListService({
    wolt: {
      list: async (at) => {
        count.list++;
        listAt.push(at);
        return (o.list ?? (async () => woltList()))();
      },
    },
    uber: {
      location: async () => o.location ?? UBER_LOC,
      feed: async (lang) => {
        count.feed++;
        feedLangs.push(lang);
        return { done: true, ...(await (o.feed ?? (async () => ({ stores: feedStores(), complete: false })))(lang)) };
      },
    },
    pairs,
    cache: o.cache ?? memoryCache(),
    now: o.now ?? (() => 1_000_000),
  });
  return { handle: async (req: ListBadgesRequest) => (await ready, svc.handle(req)), count, listAt, feedLangs };
}

const req = (
  home: 'wolt' | 'uber',
  cards: { id: string; name: string }[],
  woltAddr: { lat: number; lon: number } | null = null,
  lang: 'en' | 'de' = 'de',
): ListBadgesRequest => ({
  type: 'list-badges',
  home,
  cards,
  woltAddr,
  lang,
});

function venue(platform: 'wolt' | 'ubereats', id: string, extra: Partial<Venue> = {}): Venue {
  return {
    platform,
    id,
    name: 'x',
    brand: '',
    url: 'https://example.com/',
    address: '',
    lat: 52.46,
    lon: 13.32,
    items: [],
    promotions: [],
    deliveryFee: null,
    hasMembership: null,
    ...extra,
  };
}

function cacheWith(key: string, at: number, awayId: string, wolt: Venue, uber: Venue): CompareCache {
  const cache = memoryCache();
  cache.set(key, {
    at,
    lookup: { kind: 'found', wolt, uber, branch: { distanceKm: 0.1, ambiguous: false }, uberLoc: UBER_LOC, awayId, candidates: [] },
  });
  return cache;
}

describe('isListBadgesRequest', () => {
  it('accepts a well-formed request and rejects compare requests, missing cards, bad woltAddr', () => {
    expect(isListBadgesRequest(req('wolt', [{ id: 'a', name: 'A' }], { lat: 52.4, lon: 13.3 }))).toBe(true);
    expect(isListBadgesRequest(req('uber', []))).toBe(true);
    expect(isListBadgesRequest({ type: 'compare', home: 'wolt', slug: 'x' })).toBe(false);
    expect(isListBadgesRequest({ type: 'list-badges', home: 'wolt', woltAddr: null })).toBe(false);
    expect(isListBadgesRequest({ type: 'list-badges', home: 'lieferando', cards: [], woltAddr: null })).toBe(false);
    expect(isListBadgesRequest({ type: 'list-badges', home: 'wolt', cards: [{ id: 1, name: 'A' }], woltAddr: null })).toBe(false);
    expect(isListBadgesRequest({ type: 'list-badges', home: 'wolt', cards: [], woltAddr: { lat: 'x', lon: 1 } })).toBe(false);
    expect(isListBadgesRequest({ type: 'list-badges', home: 'wolt', cards: [], woltAddr: { lat: Number.NaN, lon: 1 } })).toBe(false);
    expect(isListBadgesRequest({ type: 'list-badges', home: 'wolt', cards: [] })).toBe(false);
    expect(isListBadgesRequest(null)).toBe(false);
    expect(isListBadgesRequest({ type: 'list-badges', home: 'wolt', cards: [], woltAddr: null })).toBe(false); // no lang
    expect(isListBadgesRequest({ type: 'list-badges', home: 'wolt', cards: [], woltAddr: null, lang: 'fr' })).toBe(false);
  });
});

describe('createListService', () => {
  it("wolt home: McDonald's Schloßstraße matches Titania Palast with the feed's facts", async () => {
    const { handle, listAt } = setup();
    const res = await handle(req('wolt', [{ id: SCHLOSS, name: "McDonald's Berlin Schloßstraße" }], { lat: 52.46, lon: 13.32 }));
    expect(res.kind).toBe('ok');
    if (res.kind !== 'ok') return;
    expect(res.awayComplete).toBe(false);
    expect(res.results[SCHLOSS]).toEqual({
      kind: 'match',
      away: {
        id: TITANIA,
        name: "McDonald's Titania Palast",
        url: 'https://www.ubereats.com/store/mcdonalds-titania-palast/yLFd8iClUf694JV5MBGF-A',
        delivering: true,
        eta: { minMinutes: 59, maxMinutes: 88 },
        feeCents: null, // Uber One member line: free only above a basket size
        deal: '2 für 1 Deal',
      },
      home: { delivering: true, eta: { minMinutes: 35, maxMinutes: 45 }, feeCents: null, deal: undefined },
    });
    expect(listAt).toEqual([{ lat: 52.46, lon: 13.32 }]);
  });

  it('asks Wolt at the Uber address when the Wolt address is unknown', async () => {
    const { handle, listAt } = setup();
    await handle(req('wolt', [{ id: SCHLOSS, name: 'x' }]));
    expect(listAt).toEqual([{ lat: UBER_LOC.lat, lon: UBER_LOC.lon }]);
  });

  it('a user-picked pair wins over the nearest branch', async () => {
    const { handle } = setup({ pairs: [{ wolt: SCHLOSS, uber: MECKLENBURGISCHE, chosen: true }] });
    const res = await handle(req('wolt', [{ id: SCHLOSS, name: 'x' }]));
    expect(res.kind === 'ok' && res.results[SCHLOSS]).toMatchObject({ kind: 'match', away: { id: MECKLENBURGISCHE } });
  });

  it('a star-made pair wins over the nearest branch too', async () => {
    const { handle } = setup({ pairs: [{ wolt: SCHLOSS, uber: MECKLENBURGISCHE, chosen: true, source: 'star' }] });
    const res = await handle(req('wolt', [{ id: SCHLOSS, name: 'x' }]));
    expect(res.kind === 'ok' && res.results[SCHLOSS]).toMatchObject({ kind: 'match', away: { id: MECKLENBURGISCHE } });
  });

  it('uber home: the Wolt list is complete, so no same-brand venue gives none', async () => {
    const { handle } = setup();
    const res = await handle(req('uber', [{ id: PHO, name: 'Pho Bay' }]));
    expect(res).toMatchObject({ kind: 'ok', awayComplete: true, results: { [PHO]: { kind: 'none' } } });
  });

  it("uber home: Titania Palast matches the Wolt McDonald's Schloßstraße, closed or open as Wolt says", async () => {
    const { handle } = setup();
    const res = await handle(req('uber', [{ id: TITANIA, name: "McDonald's Titania Palast" }]));
    expect(res.kind === 'ok' && res.results[TITANIA]).toMatchObject({
      kind: 'match',
      away: { id: SCHLOSS, delivering: true, eta: { minMinutes: 35, maxMinutes: 45 }, feeCents: null, deal: undefined },
      home: { feeCents: null, deal: '2 für 1 Deal' },
    });
  });

  it('uber home: a grid store named like a shop is never "Only on Uber Eats"', async () => {
    const edeka = 'aaaaaaaa-0000-4000-8000-0000000000e1';
    const page = {
      data: {
        feedItems: [
          {
            type: 'REGULAR_STORE',
            store: { storeUuid: edeka, title: { text: 'Edeka Center' }, actionUrl: '/store/edeka/x', mapMarker: { latitude: 52.46, longitude: 13.32 } },
          },
        ],
        meta: { hasMore: false },
      },
    };
    const { handle } = setup({ feed: async () => ({ stores: parseUberFeed(page).stores, complete: true }) });
    const res = await handle(req('uber', [{ id: edeka, name: 'Edeka Center' }]));
    expect(res.kind === 'ok' && res.results[edeka]).toEqual({ kind: 'unknown' });
  });

  it('asks for the feed in the page language, one snapshot per language', async () => {
    const { handle, feedLangs } = setup();
    await handle(req('uber', [{ id: PHO, name: 'Pho Bay' }], null, 'de'));
    await handle(req('uber', [{ id: PHO, name: 'Pho Bay' }], null, 'en'));
    await handle(req('uber', [{ id: PHO, name: 'Pho Bay' }], null, 'en'));
    expect(feedLangs).toEqual(['de', 'en']);
  });

  it("English pages never get a deal from the German store read; German pages still do", async () => {
    const feedNoDeal = async () => ({ stores: feedStores().map((p) => (p.id === TITANIA ? { ...p, deal: undefined } : p)), complete: false });
    const uber = venue('ubereats', TITANIA, { promotions: [{ title: '2 für 1 Deal', memberOnly: null }] });
    const card = [{ id: SCHLOSS, name: "McDonald's Berlin Schloßstraße" }];
    const ask = async (lang: 'en' | 'de') => {
      const res = await setup({ feed: feedNoDeal, cache: cacheWith(`wolt:${SCHLOSS}`, 1_000_000, TITANIA, venue('wolt', SCHLOSS), uber) }).handle(
        req('wolt', card, { lat: 52.46, lon: 13.32 }, lang),
      );
      return res.kind === 'ok' && res.results[SCHLOSS]!.kind === 'match' ? res.results[SCHLOSS].away : null;
    };
    expect((await ask('en'))!.deal).toBeUndefined();
    expect((await ask('de'))!.deal).toBe('2 für 1 Deal');
  });

  it('incomplete away snapshot gives unknown, not none', async () => {
    const { handle } = setup();
    const res = await handle(req('wolt', [{ id: 'falafel-baba', name: 'Falafel Baba' }]));
    expect(res.kind === 'ok' && res.results['falafel-baba']).toEqual({ kind: 'unknown' });
  });

  it('a complete away snapshot without a match gives none', async () => {
    const { handle } = setup({ feed: async () => ({ stores: feedStores(), complete: true }) });
    const res = await handle(req('wolt', [{ id: 'falafel-baba', name: 'Falafel Baba' }]));
    expect(res).toMatchObject({ kind: 'ok', awayComplete: true, results: { 'falafel-baba': { kind: 'none' } } });
  });

  describe('while the feed is still loading (not done)', () => {
    it('matches come back as they are; none and unknown become pending; the answer is not final', async () => {
      const { handle } = setup({ feed: async () => ({ stores: feedStores(), complete: false, done: false }) });
      const w = await handle(req('wolt', [{ id: SCHLOSS, name: "McDonald's Berlin Schloßstraße" }, { id: 'falafel-baba', name: 'Falafel Baba' }], { lat: 52.46, lon: 13.32 }));
      expect(w).toMatchObject({ kind: 'ok', final: false, results: { [SCHLOSS]: { kind: 'match' }, 'falafel-baba': { kind: 'pending' } } });
      // on Uber pages the Wolt list is complete, but the page's own feed isn't read to its end yet
      const u = await handle(req('uber', [{ id: PHO, name: 'Pho Bay' }]));
      expect(u).toMatchObject({ kind: 'ok', final: false, results: { [PHO]: { kind: 'pending' } } });
    });

    it('once done, none and unknown are answered as usual and the answer is final', async () => {
      const { handle } = setup({ feed: async () => ({ stores: feedStores(), complete: true, done: true }) });
      const res = await handle(req('uber', [{ id: PHO, name: 'Pho Bay' }, { id: 'nope', name: 'Nope' }]));
      expect(res).toMatchObject({ kind: 'ok', final: true, results: { [PHO]: { kind: 'none' }, nope: { kind: 'unknown' } } });
    });

    it('an unfinished feed snapshot is read again from the client (which answers from memory), a done one is reused', async () => {
      let done = false;
      const { handle, count } = setup({ feed: async () => ({ stores: feedStores(), complete: done, done }) });
      const r = req('uber', [{ id: PHO, name: 'Pho Bay' }]);
      expect(await handle(r)).toMatchObject({ final: false });
      expect(await handle(r)).toMatchObject({ final: false });
      expect(count.feed).toBe(2);
      done = true;
      expect(await handle(r)).toMatchObject({ final: true, results: { [PHO]: { kind: 'none' } } });
      await handle(r);
      expect(count.feed).toBe(3);
    });
  });

  it('home missing from its snapshot matches the nearest same-brand place to the delivery address', async () => {
    const { handle } = setup();
    // near McDonald's Mecklenburgische Straße, more than 3 km from no one in particular: no 3 km rule applies
    const res = await handle(req('wolt', [{ id: 'mcdonalds-elsewhere', name: "McDonald's Berlin Elsewhere" }], { lat: 52.4775, lon: 13.308 }));
    expect(res.kind === 'ok' && res.results['mcdonalds-elsewhere']).toMatchObject({ kind: 'match', away: { id: MECKLENBURGISCHE }, home: null });
  });

  it('uber home missing from the feed uses the card name as brand', async () => {
    const { handle } = setup();
    const id = 'aaaaaaaa-0000-4000-8000-00000000abcd';
    const res = await handle(req('uber', [{ id, name: "McDonald's Titania Palast" }]));
    expect(res.kind === 'ok' && res.results[id]).toMatchObject({ kind: 'match', away: { id: SCHLOSS }, home: null });
  });

  it('a loose name match gives unknown, not none', async () => {
    const id = 'bbbbbbbb-0000-4000-8000-00000000abcd';
    const { handle } = setup({
      feed: async () => ({
        stores: [{ id, name: 'Burgermeister - Steglitz', brand: '', lat: 52.46, lon: 13.32, url: 'u', delivering: true, eta: null, feeCents: null, deal: null }],
        complete: false,
      }),
    });
    const res = await handle(req('uber', [{ id, name: 'Burgermeister - Steglitz' }]));
    expect(res.kind === 'ok' && res.results[id]).toEqual({ kind: 'unknown' });
  });

  it('compare-cache facts are used only when awayId equals the match', async () => {
    const wolt = venue('wolt', SCHLOSS, {
      deliveryFee: { feeCents: 129, minOrderCents: null, label: '1,29 €' },
      eta: { minMinutes: 20, maxMinutes: 30 },
      promotions: [],
    });
    const uber = venue('ubereats', TITANIA);
    const card = [{ id: TITANIA, name: "McDonald's Titania Palast" }];

    let res = await setup({ cache: cacheWith(`uber:${TITANIA}`, 1_000_000 - 60_000, SCHLOSS, wolt, uber) }).handle(req('uber', card));
    expect(res.kind === 'ok' && res.results[TITANIA]).toMatchObject({
      kind: 'match',
      // eta stays the list's (snapshot wins), fee and "no deal" come from the cached venue
      away: { id: SCHLOSS, feeCents: 129, eta: { minMinutes: 35, maxMinutes: 45 }, deal: null },
    });

    res = await setup({ cache: cacheWith(`uber:${TITANIA}`, 1_000_000 - 60_000, 'mcdonalds-clayallee', wolt, uber) }).handle(req('uber', card));
    expect(res.kind === 'ok' && res.results[TITANIA]).toMatchObject({ away: { feeCents: null, deal: undefined } });

    res = await setup({ cache: cacheWith(`uber:${TITANIA}`, 1_000_000 - 10 * 60_000 - 1, SCHLOSS, wolt, uber) }).handle(req('uber', card));
    expect(res.kind === 'ok' && res.results[TITANIA]).toMatchObject({ away: { feeCents: null } });
  });

  it('compare-cache facts only fill empty fields', async () => {
    const wolt = venue('wolt', SCHLOSS, { deliveryFee: { feeCents: 129, minOrderCents: null, label: '1,29 €' } });
    const uber = venue('ubereats', TITANIA, {
      deliveryFee: { feeCents: 199, minOrderCents: null, label: '1,99 €' },
      promotions: [{ title: 'Other deal', memberOnly: null }],
    });
    const { handle } = setup({ cache: cacheWith(`uber:${TITANIA}`, 1_000_000, SCHLOSS, wolt, uber) });
    const res = await handle(req('uber', [{ id: TITANIA, name: "McDonald's Titania Palast" }]));
    // home (Uber) facts: the feed's deal stays; its fee is unknown (member line), so the cached plain one fills it
    expect(res.kind === 'ok' && res.results[TITANIA]).toMatchObject({ home: { feeCents: 199, deal: '2 für 1 Deal' }, away: { feeCents: 129 } });
  });

  it('a 429 answers busy and does not fetch again while blocked', async () => {
    let t = 1_000_000;
    const { handle, count } = setup({
      now: () => t,
      list: async () => {
        throw new WoltBusy();
      },
    });
    expect(await handle(req('wolt', [{ id: SCHLOSS, name: 'x' }]))).toEqual({ kind: 'busy', retryInMs: 60_000, endpoint: 'wolt restaurants' });
    const before = { ...count };
    t += 10_000;
    expect(await handle(req('wolt', [{ id: SCHLOSS, name: 'x' }]))).toEqual({ kind: 'busy', retryInMs: 50_000, endpoint: 'wolt restaurants' });
    expect(count).toEqual(before);
  });

  it('a feed 429 names the Uber endpoint', async () => {
    const { handle } = setup({
      feed: async () => {
        throw new HttpError('uber getFeedV1', 429, 'busy');
      },
    });
    expect(await handle(req('uber', [{ id: TITANIA, name: 'x' }]))).toEqual({ kind: 'busy', retryInMs: 60_000, endpoint: 'uber getFeedV1' });
  });

  it('no uber address answers no-uber-address', async () => {
    const { handle, count } = setup({ location: NoUberAddress });
    expect(await handle(req('wolt', [{ id: SCHLOSS, name: 'x' }]))).toEqual({ kind: 'no-uber-address' });
    expect(count).toEqual({ list: 0, feed: 0 });
  });

  it('a parse error answers error with data-changed failure', async () => {
    const { handle } = setup({
      feed: async () => {
        const e = new ParseError('bad');
        e.endpoint = 'uber getFeedV1';
        throw e;
      },
    });
    expect(await handle(req('wolt', [{ id: SCHLOSS, name: 'x' }]))).toEqual({
      kind: 'error',
      failure: { cls: 'data-changed', endpoint: 'uber getFeedV1' },
    });
  });

  describe('compare-cache facts are as careful as the snapshots', () => {
    const card = [{ id: TITANIA, name: "McDonald's Titania Palast" }];
    const at = 1_000_000 - 60_000;
    const away = async (wolt: Venue) => {
      const res = await setup({ cache: cacheWith(`uber:${TITANIA}`, at, SCHLOSS, wolt, venue('ubereats', TITANIA)) }).handle(req('uber', card));
      return res.kind === 'ok' && res.results[TITANIA]!.kind === 'match' ? res.results[TITANIA].away : null;
    };
    const uberHome = async (uber: Venue) => {
      const res = await setup({ cache: cacheWith(`wolt:${SCHLOSS}`, at, TITANIA, venue('wolt', SCHLOSS), uber) }).handle(
        req('wolt', [{ id: SCHLOSS, name: "McDonald's Berlin Schloßstraße" }], { lat: 52.46, lon: 13.32 }),
      );
      return res.kind === 'ok' && res.results[SCHLOSS]!.kind === 'match' ? res.results[SCHLOSS].away : null;
    };

    it('a conditional fee label ("0 € Liefergebühr für 15 € oder mehr") stays unknown', async () => {
      const label = '0 € Liefergebühr für 15 € oder mehr';
      expect((await uberHome(venue('ubereats', TITANIA, { deliveryFee: { feeCents: 0, minOrderCents: null, label } })))!.feeCents).toBeNull();
      expect((await uberHome(venue('ubereats', TITANIA, { deliveryFee: { feeCents: 199, minOrderCents: null, label: '1,99 €' } })))!.feeCents).toBe(199);
    });

    it("a member's fee stays unknown (member delivery depends on the basket)", async () => {
      const fee = { feeCents: 0, minOrderCents: null, label: '0,00 €' };
      expect((await uberHome(venue('ubereats', TITANIA, { deliveryFee: fee, hasMembership: true })))!.feeCents).toBeNull();
      expect((await away(venue('wolt', SCHLOSS, { deliveryFee: fee, hasMembership: true })))!.feeCents).toBeNull();
    });

    it('member-only promotions are no deal unless the user is a member; only member-only ones leave it unknown', async () => {
      const plus = { title: '-20% mit Wolt+', memberOnly: 'wolt_plus' as const };
      expect((await away(venue('wolt', SCHLOSS, { promotions: [plus] })))!.deal).toBeUndefined();
      expect((await away(venue('wolt', SCHLOSS, { promotions: [plus], hasMembership: false })))!.deal).toBeNull();
      expect((await away(venue('wolt', SCHLOSS, { promotions: [plus], hasMembership: true })))!.deal).toBe('-20% mit Wolt+');
      expect((await away(venue('wolt', SCHLOSS, { promotions: [plus, { title: '2 für 1', memberOnly: null }] })))!.deal).toBe('2 für 1');
      expect((await away(venue('wolt', SCHLOSS, { promotions: [] })))!.deal).toBeNull();
    });
  });

  it('an open branch wins over a nearer closed one; all closed gives the nearest closed one', async () => {
    // Schloßstraße closed; a made-up open branch of the same venue brand 1 km further away
    const closedSchloss = () => {
      const l = woltList();
      const schloss = l.places.find((p) => p.id === SCHLOSS)!;
      const open = { ...schloss, id: 'mcdonalds-open-further', lat: schloss.lat + 0.009 };
      return { ...l, places: [...l.places.map((p) => (p.id === SCHLOSS ? { ...p, delivering: false } : p)), open] };
    };
    const card = [{ id: TITANIA, name: "McDonald's Titania Palast" }];
    let res = await setup({ list: async () => closedSchloss() }).handle(req('uber', card));
    expect(res.kind === 'ok' && res.results[TITANIA]).toMatchObject({ kind: 'match', away: { id: 'mcdonalds-open-further', delivering: true } });

    const allClosed = () => {
      const l = woltList();
      return { ...l, places: l.places.map((p) => ({ ...p, delivering: false })) };
    };
    res = await setup({ list: async () => allClosed() }).handle(req('uber', card));
    expect(res.kind === 'ok' && res.results[TITANIA]).toMatchObject({ kind: 'match', away: { id: SCHLOSS, delivering: false } });
  });

  it('home missing from its snapshot: an open branch wins over a nearer closed one', async () => {
    const closedNear: ListPlace = { ...SECOND_MCDONALDS, id: 'cccccccc-0000-4000-8000-00000000abcd', lat: 52.4776, lon: 13.3081, delivering: false };
    const { handle } = setup({ feed: async () => ({ stores: [...feedStores(), closedNear], complete: false }) });
    const res = await handle(req('wolt', [{ id: 'mcdonalds-elsewhere', name: "McDonald's Berlin Elsewhere" }], { lat: 52.4776, lon: 13.3081 }));
    expect(res.kind === 'ok' && res.results['mcdonalds-elsewhere']).toMatchObject({ kind: 'match', away: { id: MECKLENBURGISCHE } });
  });

  it("a user-picked pair whose branch isn't in the snapshot gives unknown, never another branch", async () => {
    const { handle } = setup({ pairs: [{ wolt: SCHLOSS, uber: 'dddddddd-0000-4000-8000-00000000abcd', chosen: true }] });
    const res = await handle(req('wolt', [{ id: SCHLOSS, name: "McDonald's Berlin Schloßstraße" }]));
    expect(res.kind === 'ok' && res.results[SCHLOSS]).toEqual({ kind: 'unknown' });
  });

  it('wolt home: a complete feed read at an Uber address far from the Wolt one proves nothing', async () => {
    const { handle } = setup({ feed: async () => ({ stores: feedStores(), complete: true }) });
    // Wolt address about 5 km north of the Uber address
    const res = await handle(req('wolt', [{ id: 'falafel-baba', name: 'Falafel Baba' }], { lat: 52.5085, lon: 13.3265 }));
    expect(res).toMatchObject({ kind: 'ok', awayComplete: false, results: { 'falafel-baba': { kind: 'unknown' } } });
  });

  it('uber home: only a feed restaurant gets none; a possible shop or a store the feed lacks gives unknown', async () => {
    const DIANA = '81ebb8cc-435c-58a4-8d6c-015121c9124a';
    const feed = async () => ({ stores: feedStores().map((s) => (s.id === DIANA ? { ...s, shop: true } : s)), complete: false });
    const { handle } = setup({ feed });
    const lacking = 'eeeeeeee-0000-4000-8000-00000000abcd';
    const res = await handle(req('uber', [{ id: DIANA, name: 'Diana Apotheke' }, { id: lacking, name: 'Rossmann' }, { id: PHO, name: 'Pho Bay' }]));
    expect(res.kind === 'ok' && res.results).toEqual({ [DIANA]: { kind: 'unknown' }, [lacking]: { kind: 'unknown' }, [PHO]: { kind: 'none' } });
  });

  describe('one run per key', () => {
    it('two concurrent list requests for the same key → one wolt.list and one feed run', async () => {
      const { handle, count } = setup();
      const [a, b] = await Promise.all([
        handle(req('wolt', [{ id: SCHLOSS, name: "McDonald's Berlin Schloßstraße" }])),
        handle(req('wolt', [{ id: 'falafel-baba', name: 'Falafel Baba' }])),
      ]);
      expect(a.kind).toBe('ok');
      expect(b.kind).toBe('ok');
      expect(count).toEqual({ list: 1, feed: 1 });
    });

    it('a failed shared read is not kept: the next request reads again', async () => {
      let fail = true;
      const { handle, count } = setup({
        list: async () => {
          if (fail) throw new Error('offline');
          return woltList();
        },
      });
      const [a, b] = await Promise.all([handle(req('wolt', [{ id: SCHLOSS, name: 'x' }])), handle(req('wolt', [{ id: SCHLOSS, name: 'x' }]))]);
      expect(a.kind).toBe('error');
      expect(b.kind).toBe('error');
      expect(count.list).toBe(1);
      fail = false;
      expect((await handle(req('wolt', [{ id: SCHLOSS, name: 'x' }]))).kind).toBe('ok');
      expect(count.list).toBe(2);
    });

    it('list request with 40 cards → pairs read once', async () => {
      const store = pairStore(memoryArea());
      await store.save({ wolt: SCHLOSS, uber: MECKLENBURGISCHE, chosen: true });
      let reads = 0;
      const counted = {
        ...store,
        forHome: (...a: Parameters<typeof store.forHome>) => (reads++, store.forHome(...a)),
        all: () => (reads++, store.all()),
      };
      const svc = createListService({
        wolt: { list: async () => woltList() },
        uber: { location: async () => UBER_LOC, feed: async () => ({ stores: feedStores(), complete: false, done: true }) },
        pairs: counted,
        cache: memoryCache(),
        now: () => 1_000_000,
      });
      const cards = [{ id: SCHLOSS, name: "McDonald's Berlin Schloßstraße" }, ...Array.from({ length: 39 }, (_, i) => ({ id: `venue-${i}`, name: `Place ${i}` }))];
      const res = await svc.handle(req('wolt', cards));
      expect(reads).toBe(1);
      // the stored pick still wins
      expect(res.kind === 'ok' && res.results[SCHLOSS]).toMatchObject({ kind: 'match', away: { id: MECKLENBURGISCHE } });
    });
  });

  describe('state kept across service-worker restarts', () => {
    function memoryPersist() {
      let saved: unknown = null;
      return { load: async () => saved, save: (s: unknown) => void (saved = structuredClone(s)) };
    }
    const build = (persist: ReturnType<typeof memoryPersist>, o: { now: () => number; list: () => Promise<WoltList>; count: { list: number; feed: number } }) =>
      createListService({
        wolt: { list: async () => (o.count.list++, o.list()) },
        uber: { location: async () => UBER_LOC, feed: async () => (o.count.feed++, { stores: feedStores(), complete: false, done: true }) },
        pairs: pairStore(memoryArea()),
        cache: memoryCache(),
        now: o.now,
        persist,
      });

    it('the 429 pause keeps growing in a new worker (60 s, then 120 s)', async () => {
      let t = 1_000_000;
      const persist = memoryPersist();
      const count = { list: 0, feed: 0 };
      const busy = async (): Promise<WoltList> => {
        throw new WoltBusy();
      };
      const r = req('wolt', [{ id: SCHLOSS, name: 'x' }]);
      expect(await build(persist, { now: () => t, list: busy, count }).handle(r)).toMatchObject({ kind: 'busy', retryInMs: 60_000 });
      t += 30_000;
      // a fresh worker still knows the pause and does not ask
      expect(await build(persist, { now: () => t, list: busy, count }).handle(r)).toMatchObject({ kind: 'busy', retryInMs: 30_000 });
      expect(count.list).toBe(1);
      t += 30_000;
      expect(await build(persist, { now: () => t, list: busy, count }).handle(r)).toMatchObject({ kind: 'busy', retryInMs: 120_000 });
    });

    it('snapshots are reused by a new worker for 10 minutes', async () => {
      let t = 1_000_000;
      const persist = memoryPersist();
      const count = { list: 0, feed: 0 };
      const r = req('wolt', [{ id: SCHLOSS, name: "McDonald's Berlin Schloßstraße" }], { lat: 52.46, lon: 13.32 });
      const first = await build(persist, { now: () => t, list: async () => woltList(), count }).handle(r);
      t += 5 * 60_000;
      const second = await build(persist, { now: () => t, list: async () => woltList(), count }).handle(r);
      expect(second).toEqual(first);
      expect(count).toEqual({ list: 1, feed: 1 });
      t += 6 * 60_000;
      await build(persist, { now: () => t, list: async () => woltList(), count }).handle(r);
      expect(count).toEqual({ list: 2, feed: 2 });
    });
  });

  it('more than 40 cards are cut to 40', async () => {
    const { handle } = setup();
    const cards = Array.from({ length: 45 }, (_, i) => ({ id: `v${i}`, name: `Venue ${i}` }));
    const res = await handle(req('wolt', cards));
    expect(res.kind === 'ok' && Object.keys(res.results)).toHaveLength(40);
  });
});
