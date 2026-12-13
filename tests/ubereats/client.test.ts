import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createUberClient, FEED_PAGE_TIMEOUT_MS, NoUberAddress } from '../../src/ubereats/client';
import { HttpError, ParseError } from '../../src/model';

const raw = (name: string) => readFileSync(resolve(process.cwd(), 'tests/fixtures/ubereats', name), 'utf8');

interface Call {
  url: string;
  init: RequestInit;
}

function stubFetch(body: string, status = 200) {
  const calls: Call[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(body, { status });
  }) as unknown as typeof fetch;
  return { fn, calls };
}

const cookieJar = (value: string | null) => async (name: string) => (name === 'uev2.loc' ? value : null);
const locCookie = encodeURIComponent(raw('location-cookie.json'));

describe('createUberClient', () => {
  it('returns NoUberAddress without location', async () => {
    const { fn } = stubFetch(raw('search-signed-out.json'));
    expect(await createUberClient(fn, cookieJar(null)).location()).toBe(NoUberAddress);
    expect(await createUberClient(fn, cookieJar('not json')).location()).toBe(NoUberAddress);
  });

  it('reads the session location from the uev2.loc cookie', async () => {
    const { fn } = stubFetch('{}');
    expect(await createUberClient(fn, cookieJar(locCookie)).location()).toEqual({
      lat: 52.4635,
      lon: 13.3265,
      address: 'Schloßstraße 1, 12163 Berlin, Deutschland',
    });
  });

  it('search sends the brand with the session cookies', async () => {
    const { fn, calls } = stubFetch(raw('search-mcdonalds.json'));
    const res = await createUberClient(fn, cookieJar(locCookie)).search("McDonald's");
    expect(res.length).toBe(4);
    expect(calls).toHaveLength(1);
    const { url, init } = calls[0]!;
    expect(url).toBe('https://www.ubereats.com/_p/api/getSearchFeedV1?localeCode=de');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('include');
    expect(init.headers).toMatchObject({ 'content-type': 'application/json', 'x-csrf-token': 'x' });
    expect(JSON.parse(init.body as string)).toMatchObject({ userQuery: "McDonald's", vertical: 'ALL' });
  });

  it('store fetches by uuid and links to the store page', async () => {
    const { fn, calls } = stubFetch(raw('store-titania-palast.json'));
    const v = await createUberClient(fn, cookieJar(locCookie)).store('c8b15df2-20a5-51fe-bde0-9579301185f8');
    expect(calls[0]!.url).toBe('https://www.ubereats.com/_p/api/getStoreV1?localeCode=de');
    expect(calls[0]!.init.credentials).toBe('include');
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({
      storeUuid: 'c8b15df2-20a5-51fe-bde0-9579301185f8',
      diningMode: 'DELIVERY',
      time: { asap: true },
      cbType: 'EATER_ENDORSED',
    });
    expect(v.url).toBe('https://www.ubereats.com/store/mcdonalds-titania-palast/yLFd8iClUf694JV5MBGF-A');
  });

  it('rejects with the status on a non-2xx response', async () => {
    const { fn } = stubFetch('Just a moment...', 403);
    await expect(createUberClient(fn, cookieJar(locCookie)).search('x')).rejects.toThrow(/403/);
  });

  it('names the endpoint and status of a failed call', async () => {
    const e = await createUberClient(stubFetch('', 403).fn, cookieJar(locCookie)).store('u').catch((x) => x);
    expect(e).toBeInstanceOf(HttpError);
    expect([e.endpoint, e.status, e.message]).toEqual(['uber getStoreV1', 403, 'Uber Eats getStoreV1 failed: HTTP 403']);
  });

  it('tags a store parse error with its endpoint', async () => {
    const e = await createUberClient(stubFetch('{}').fn, cookieJar(locCookie)).store('u').catch((x) => x);
    expect(e).toBeInstanceOf(ParseError);
    expect(e.endpoint).toBe('uber getStoreV1');
  });

  it('counts drafts with the read-only draft-orders call', async () => {
    const { fn, calls } = stubFetch(raw('draft-orders.json'));
    expect(await createUberClient(fn, cookieJar(locCookie)).draftOrders()).toBe(1);
    expect(calls[0]!.url).toBe('https://www.ubereats.com/_p/api/getDraftOrdersByEaterUuidV1?localeCode=de');
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ removeAdapters: true });
  });

  it('throws a tagged ParseError for an unreadable draft answer', async () => {
    const e = await createUberClient(stubFetch('{"data":{}}').fn, cookieJar(locCookie)).draftOrders().catch((x) => x);
    expect(e).toBeInstanceOf(ParseError);
    expect(e.endpoint).toBe('uber getDraftOrdersByEaterUuidV1');
  });
});

describe('feed', () => {
  /** A fake fetch answering one feed page per call; `more` decides the paging flag. */
  function feedFetch(more: (call: number) => boolean, status = 200) {
    const calls: Call[] = [];
    const fn = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      const n = calls.length;
      const body = {
        data: {
          feedItems: [
            {
              type: 'REGULAR_STORE',
              store: {
                storeUuid: `aaaaaaaa-0000-4000-8000-00000000000${n}`,
                title: { text: `Store ${n}` },
                actionUrl: `/store/s${n}/x`,
                mapMarker: { latitude: 52.46, longitude: 13.32 },
              },
            },
          ],
          meta: { offset: n * 10, hasMore: more(n) },
        },
      };
      return new Response(JSON.stringify(body), { status });
    }) as unknown as typeof fetch;
    return { fn, calls };
  }

  /** Lets the background page reads run (each page is a fetch and a parse). */
  const drain = async () => {
    for (let i = 0; i < 50; i++) await new Promise((r) => setTimeout(r, 0));
  };

  it('answers after page 1 (one request), then reads pages 2..6 in the background; a later call returns them without asking again', async () => {
    const { fn: inner, calls } = feedFetch(() => true);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const fn = (async (url: string, init: RequestInit) => {
      if (calls.length >= 1) await gate; // pages after the first wait
      return inner(url, init);
    }) as unknown as typeof fetch;
    const c = createUberClient(fn, cookieJar(locCookie));
    const first = await c.feed();
    expect(calls).toHaveLength(1);
    expect(first.stores.map((s) => s.name)).toEqual(['Store 1']);
    expect(first.done).toBe(false);
    release();
    await drain();
    expect(calls).toHaveLength(6);
    expect(calls.map((c) => c.url)).toEqual(Array(6).fill('https://www.ubereats.com/_p/api/getFeedV1?localeCode=de'));
    expect(calls[0]!.init.credentials).toBe('include');
    expect(JSON.parse(calls[1]!.init.body as string).pageInfo.offset).toBe(10);
    expect(JSON.parse(calls[5]!.init.body as string).pageInfo.offset).toBe(50);
    const later = await c.feed();
    expect(calls).toHaveLength(6);
    expect(later.stores.map((s) => s.name)).toEqual(['Store 1', 'Store 2', 'Store 3', 'Store 4', 'Store 5', 'Store 6']);
  });

  it('stops reading at hasMore: false, done and complete', async () => {
    const { fn, calls } = feedFetch((n) => n < 3);
    const c = createUberClient(fn, cookieJar(locCookie));
    await c.feed();
    await drain();
    expect(calls).toHaveLength(3);
    expect(await c.feed()).toMatchObject({ done: true, complete: true });
    expect((await c.feed()).stores).toHaveLength(3);
  });

  it('max pages reached with hasMore still true: done, but not complete', async () => {
    const { fn, calls } = feedFetch(() => true);
    const c = createUberClient(fn, cookieJar(locCookie));
    await c.feed();
    await drain();
    expect(calls).toHaveLength(6);
    expect(await c.feed()).toMatchObject({ done: true, complete: false });
  });

  it('a failed later page ends the read: done, not complete, the pages read so far are kept', async () => {
    let n = 0;
    const fn = (async () => {
      n++;
      if (n === 2) return new Response('{}', { status: 500 });
      const body = {
        data: {
          feedItems: [{ type: 'REGULAR_STORE', store: { storeUuid: 'aaaaaaaa-0000-4000-8000-000000000001', title: { text: 'Store 1' }, actionUrl: '/store/s1/x', mapMarker: { latitude: 52.46, longitude: 13.32 } } }],
          meta: { offset: 10, hasMore: true },
        },
      };
      return new Response(JSON.stringify(body), { status: 200 });
    }) as unknown as typeof fetch;
    const c = createUberClient(fn, cookieJar(locCookie));
    await c.feed();
    await drain();
    expect(n).toBe(2);
    const res = await c.feed();
    expect(res).toMatchObject({ done: true, complete: false });
    expect(res.stores).toHaveLength(1);
  });

  it('a later page that hangs ends the read after FEED_PAGE_TIMEOUT_MS: done, not complete, and the request is aborted', async () => {
    vi.useFakeTimers();
    try {
      const { fn: inner, calls } = feedFetch(() => true);
      let signal: AbortSignal | null | undefined;
      const fn = ((url: string, init: RequestInit) => {
        if (calls.length >= 1) {
          calls.push({ url, init });
          signal = init.signal;
          return new Promise(() => {}); // never answers, and ignores the abort
        }
        return inner(url, init);
      }) as unknown as typeof fetch;
      const c = createUberClient(fn, cookieJar(locCookie));
      await c.feed();
      await vi.advanceTimersByTimeAsync(FEED_PAGE_TIMEOUT_MS - 1);
      expect((await c.feed()).done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      const res = await c.feed();
      expect(res).toMatchObject({ done: true, complete: false });
      expect(res.stores).toHaveLength(1);
      expect(signal?.aborted).toBe(true);
      expect(calls).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('asks for the feed in the page language; other calls stay German (matching needs German names)', async () => {
    const { fn, calls } = feedFetch(() => false);
    const c = createUberClient(fn, cookieJar(locCookie));
    await c.feed('en');
    expect(calls[0]!.url).toBe('https://www.ubereats.com/_p/api/getFeedV1?localeCode=en');
    await c.feed('de');
    expect(calls[1]!.url).toBe('https://www.ubereats.com/_p/api/getFeedV1?localeCode=de');
    expect(calls).toHaveLength(2); // cached per location and language
    await c.feed('en');
    expect(calls).toHaveLength(2);
  });

  it('asks for the first page with the body Uber accepts (offset 0, 80 per page; seen live 2026-12-13)', async () => {
    const { fn, calls } = feedFetch(() => false);
    await createUberClient(fn, cookieJar(locCookie)).feed();
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({ pageInfo: { offset: 0, pageSize: 80 } });
  });

  it('stops when a page says there is no more, and is then complete (the feed lists closed stores too)', async () => {
    const { fn, calls } = feedFetch(() => false);
    const res = await createUberClient(fn, cookieJar(locCookie)).feed();
    expect(calls).toHaveLength(1);
    expect(res.complete).toBe(true);
  });

  it('an empty last page or one without a paging flag is not complete', async () => {
    const page = (meta: unknown) =>
      (async () => new Response(JSON.stringify({ data: { feedItems: [], meta } }), { status: 200 })) as unknown as typeof fetch;
    expect((await createUberClient(page({ offset: 0, hasMore: false }), cookieJar(locCookie)).feed()).complete).toBe(false);
    expect((await createUberClient(page(undefined), cookieJar(locCookie)).feed()).complete).toBe(false);
  });

  it('is cached for 10 minutes and shares an in-flight call', async () => {
    let t = 1_000;
    const { fn, calls } = feedFetch(() => false);
    const c = createUberClient(fn, cookieJar(locCookie), () => t);
    await Promise.all([c.feed(), c.feed()]);
    expect(calls).toHaveLength(1);
    t += 10 * 60_000;
    await c.feed();
    expect(calls).toHaveLength(1);
    t += 1;
    await c.feed();
    expect(calls).toHaveLength(2);
  });

  it('marks a store as a shop on every page once the shops carousel listed it', async () => {
    const store = (id: string) => ({ storeUuid: id, title: { text: id }, actionUrl: `/store/x/${id}`, mapMarker: { latitude: 52.46, longitude: 13.32 } });
    const shopRow = (id: string) => ({ type: 'REGULAR_CAROUSEL', carousel: { stores: [{ ...store(id), tracking: { metaInfo: { analyticsLabel: 'FEATURED_STORES' } } }] } });
    const pages = [
      { feedItems: [{ type: 'REGULAR_STORE', store: store('aaaaaaaa-0000-4000-8000-000000000001') }], meta: { offset: 1, hasMore: true } },
      { feedItems: [shopRow('aaaaaaaa-0000-4000-8000-000000000001'), { type: 'REGULAR_STORE', store: store('aaaaaaaa-0000-4000-8000-000000000002') }], meta: { offset: 2, hasMore: false } },
    ];
    let n = 0;
    const fn = (async () => new Response(JSON.stringify({ data: pages[n++] }), { status: 200 })) as unknown as typeof fetch;
    const c = createUberClient(fn, cookieJar(locCookie));
    await c.feed();
    await drain();
    const res = await c.feed();
    expect(res.stores.map((s) => [s.id.slice(-1), s.shop === true])).toEqual([['1', true], ['2', false]]);
  });

  it('does not cache a failed feed', async () => {
    let fail = true;
    const calls: string[] = [];
    const fn = (async (url: string) => {
      calls.push(url);
      return fail ? new Response('{}', { status: 500 }) : new Response(JSON.stringify({ data: { feedItems: [] } }), { status: 200 });
    }) as unknown as typeof fetch;
    const c = createUberClient(fn, cookieJar(locCookie));
    await expect(c.feed()).rejects.toBeInstanceOf(HttpError);
    fail = false;
    await expect(c.feed()).resolves.toEqual({ stores: [], complete: false, done: true });
    expect(calls).toHaveLength(2);
  });

  it('throws an HttpError with status 429 when Uber is busy', async () => {
    const { fn } = feedFetch(() => false, 429);
    const err = await createUberClient(fn, cookieJar(locCookie)).feed().catch((e) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect(err).toMatchObject({ status: 429, endpoint: 'uber getFeedV1' });
  });

  it('tags a parse failure with the feed endpoint', async () => {
    const { fn } = stubFetch('{"data":{}}');
    const err = await createUberClient(fn, cookieJar(locCookie)).feed().catch((e) => e);
    expect(err).toBeInstanceOf(ParseError);
    expect(err.endpoint).toBe('uber getFeedV1');
  });
});
