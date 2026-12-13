import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createWoltClient, WOLT_CLIENT_VERSION, WoltBusy } from '../../src/wolt/client';
import { HttpError, ParseError } from '../../src/model';

const raw = (name: string) => readFileSync(resolve(process.cwd(), 'tests/fixtures/wolt', name), 'utf8');

function stubFetch(status = 200) {
  const urls: string[] = [];
  const fn = (async (url: string) => {
    urls.push(url);
    if (status !== 200) return new Response('nope', { status });
    if (url.includes('/static')) return new Response(raw('static-schlossstr.json'));
    if (url.includes('/assortment')) return new Response(raw('assortment-schlossstr.json'));
    if (url.includes('/dynamic/')) return new Response(raw('dynamic-schlossstr-anon.json'));
    return new Response('?', { status: 404 });
  }) as unknown as typeof fetch;
  return { fn, urls };
}

const URL_ = 'https://wolt.com/de/deu/berlin/restaurant/mcdonalds-berlin-schlossstr';
const at = { lat: 52.4635, lon: 13.3265 };
const page = { hasMembership: true, feeText: '0 € - 1,29 €' };

describe('createWoltClient', () => {
  it('loads static, menu and fee for the slug at the delivery address', async () => {
    const { fn, urls } = stubFetch();
    const v = await createWoltClient(fn).venue('mcdonalds-berlin-schlossstr', URL_, at, page);
    expect([...urls].sort()).toEqual([
      'https://consumer-api.wolt.com/consumer-api/consumer-assortment/v1/venues/slug/mcdonalds-berlin-schlossstr/assortment',
      'https://consumer-api.wolt.com/order-xp/web/v1/pages/venue/slug/mcdonalds-berlin-schlossstr/static',
      'https://consumer-api.wolt.com/order-xp/web/v1/venue/slug/mcdonalds-berlin-schlossstr/dynamic/?lat=52.4635&lon=13.3265&selected_delivery_method=homedelivery',
    ]);
    expect(v.name).toBe("McDonald's Berlin Schloßstraße");
    expect(v.url).toBe(URL_);
    expect(v.hasMembership).toBe(true);
    expect(v.deliveryFee?.label).toBe('0 € - 1,29 €');
  });

  it('encodes the slug', async () => {
    const { fn, urls } = stubFetch();
    await createWoltClient(fn).venue('a/b', URL_, at, page).catch(() => {});
    expect(urls.every((u) => u.includes('/slug/a%2Fb/'))).toBe(true);
  });

  it('rejects with the status on a non-2xx response', async () => {
    const { fn } = stubFetch(429);
    await expect(createWoltClient(fn).venue('x', URL_, at, page)).rejects.toThrow(/429/);
  });

  it('search GETs the nearby restaurant list and keeps the brand\'s branches', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const list = JSON.parse(raw('search.json')) as { sections: { items: unknown[] }[] };
    list.sections[0]!.items.push({
      venue: { name: 'Burger Palace Steglitz', slug: 'burger-palace', delivers: true, online: true, location: [13.32, 52.46] },
    });
    const fn = (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(list));
    }) as unknown as typeof fetch;
    const res = await createWoltClient(fn).search("McDonald's", { lat: 1, lon: 2 });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('https://consumer-api.wolt.com/v1/pages/restaurants?lat=1&lon=2');
    expect(calls[0]!.init?.method ?? 'GET').toBe('GET');
    expect(res.length).toBeGreaterThan(0);
    expect(res.every((c) => c.brand === "McDonald's")).toBe(true);
    expect(res.some((c) => c.id === 'burger-palace')).toBe(false);
  });
  it('search rejects with the status on a non-2xx response', async () => {
    const { fn } = stubFetch(429);
    await expect(createWoltClient(fn).search('x', at)).rejects.toThrow(/429/);
  });
  it('rejects with WoltBusy when Wolt rate-limits (HTTP 429), and with a plain error otherwise', async () => {
    await expect(createWoltClient(stubFetch(429).fn).search('x', at)).rejects.toBeInstanceOf(WoltBusy);
    await expect(createWoltClient(stubFetch(429).fn).venue('x', 'u', at, { hasMembership: null, feeText: null })).rejects.toBeInstanceOf(WoltBusy);
    const other = createWoltClient(stubFetch(500).fn).search('x', at);
    await expect(other).rejects.toThrow(/500/);
    await expect(other).rejects.not.toBeInstanceOf(WoltBusy);
  });
  describe('venue cache', () => {
    const SLUG = 'mcdonalds-berlin-schlossstr';
    const reads = (urls: string[]) => urls.filter((u) => u.includes(`/slug/${SLUG}/`)).length;

    it('shares one set of venue requests between concurrent calls', async () => {
      const { fn, urls } = stubFetch();
      const c = createWoltClient(fn, () => 0);
      const [a, b] = await Promise.all([c.venue(SLUG, URL_, at, page), c.venue(SLUG, URL_, at, page)]);
      expect(a.items.length).toBeGreaterThan(0);
      expect(b.items).toEqual(a.items);
      expect(reads(urls)).toBe(3); // static, assortment, dynamic once
    });

    it('answers the same slug at the same rounded address from memory for 60 s, then reads again', async () => {
      const { fn, urls } = stubFetch();
      let t = 0;
      const c = createWoltClient(fn, () => t);
      await c.venue(SLUG, URL_, at, page);
      t = 59_999;
      await c.venue(SLUG, URL_, { lat: at.lat + 0.0001, lon: at.lon - 0.0001 }, page);
      expect(reads(urls)).toBe(3);
      t = 60_000;
      await c.venue(SLUG, URL_, at, page);
      expect(reads(urls)).toBe(6);
    });

    it('reads again for another address or another slug', async () => {
      const { fn, urls } = stubFetch();
      const c = createWoltClient(fn, () => 0);
      await c.venue(SLUG, URL_, at, page);
      await c.venue(SLUG, URL_, { lat: at.lat + 0.01, lon: at.lon }, page);
      expect(reads(urls)).toBe(6);
    });

    it('parses each call with its own url and page facts (only the raw answers are shared)', async () => {
      const { fn } = stubFetch();
      const c = createWoltClient(fn, () => 0);
      const a = await c.venue(SLUG, URL_, at, { hasMembership: true, feeText: '0 € - 1,29 €' });
      const b = await c.venue(SLUG, 'https://wolt.com/en/x', at, { hasMembership: null, feeText: null });
      expect(a.url).toBe(URL_);
      expect(b.url).toBe('https://wolt.com/en/x');
      expect(b.hasMembership).not.toBe(true);
    });

    it('does not keep a failed read', async () => {
      let fail = true;
      const ok = stubFetch();
      const fn = (async (u: string) => (fail ? new Response('nope', { status: 500 }) : ok.fn(u))) as unknown as typeof fetch;
      const c = createWoltClient(fn, () => 0);
      await expect(c.venue(SLUG, URL_, at, page)).rejects.toThrow(/500/);
      fail = false;
      await expect(c.venue(SLUG, URL_, at, page)).resolves.toBeDefined();
    });
  });

  describe('restaurant list cache', () => {
    const listJson = raw('search.json');
    function listFetch(failFirst = false) {
      let n = 0;
      const fn = (async () => {
        n++;
        if (failFirst && n === 1) return new Response('nope', { status: 429 });
        return new Response(listJson);
      }) as unknown as typeof fetch;
      return { fn, count: () => n };
    }
    const MIN = 60_000;

    it('serves different brands at the same rounded location from one fetch', async () => {
      const { fn, count } = listFetch();
      const c = createWoltClient(fn, () => 0);
      await c.search("McDonald's", { lat: 52.46301, lon: 13.32601 });
      await c.search('Burger King', { lat: 52.46349, lon: 13.32649 });
      expect(count()).toBe(1);
    });

    it('refetches after 10 minutes', async () => {
      const { fn, count } = listFetch();
      let t = 0;
      const c = createWoltClient(fn, () => t);
      await c.search("McDonald's", at);
      t = 10 * MIN - 1;
      await c.search("McDonald's", at);
      expect(count()).toBe(1);
      t = 10 * MIN;
      await c.search("McDonald's", at);
      expect(count()).toBe(2);
    });

    it('refetches for a different location', async () => {
      const { fn, count } = listFetch();
      const c = createWoltClient(fn, () => 0);
      await c.search("McDonald's", at);
      await c.search("McDonald's", { lat: 52.4645, lon: 13.3265 });
      expect(count()).toBe(2);
    });

    it('shares one in-flight request between concurrent searches', async () => {
      const { fn, count } = listFetch();
      const c = createWoltClient(fn, () => 0);
      await Promise.all([c.search("McDonald's", at), c.search('Burger King', at)]);
      expect(count()).toBe(1);
    });

    it('list() and search() share one fetch within 10 minutes', async () => {
      const { fn, count } = listFetch();
      let t = 0;
      const c = createWoltClient(fn, () => t);
      const l = await c.list(at);
      expect(l.places.length).toBeGreaterThan(0);
      t = 10 * MIN - 1;
      await c.search("McDonald's", at);
      expect(count()).toBe(1);
    });

    it('list() throws WoltBusy on 429', async () => {
      await expect(createWoltClient(stubFetch(429).fn).list(at)).rejects.toBeInstanceOf(WoltBusy);
    });

    it('does not cache a failed fetch', async () => {
      const { fn, count } = listFetch(true);
      const c = createWoltClient(fn, () => 0);
      await expect(c.search("McDonald's", at)).rejects.toThrow(/429/);
      await expect(c.search("McDonald's", at)).resolves.toBeDefined();
      expect(count()).toBe(2);
    });

    it('does not cache a thrown fetch', async () => {
      let n = 0;
      const fn = (async () => {
        n++;
        if (n === 1) throw new Error('offline');
        return new Response(listJson);
      }) as unknown as typeof fetch;
      const c = createWoltClient(fn, () => 0);
      await expect(c.search("McDonald's", at)).rejects.toThrow(/offline/);
      await c.search("McDonald's", at);
      expect(n).toBe(2);
    });
  });

  describe('health details', () => {
    it('names the endpoint and status of a failed request', async () => {
      const e = await createWoltClient(stubFetch(500).fn).venue('x', 'u', at, page).catch((x) => x);
      expect(e).toBeInstanceOf(HttpError);
      expect(e.status).toBe(500);
      expect(['wolt static', 'wolt assortment', 'wolt dynamic']).toContain(e.endpoint);
      expect(e.message).toBe('Wolt request failed: HTTP 500');
      const busy = await createWoltClient(stubFetch(429).fn).search('x', at).catch((x) => x);
      expect(busy).toBeInstanceOf(WoltBusy);
      expect([busy.endpoint, busy.status]).toEqual(['wolt restaurants', 429]);
    });

    it('tags a venue parse error with the venue endpoint', async () => {
      const fn = (async (url: string) => {
        if (url.includes('/static')) return new Response('{}');
        if (url.includes('/assortment')) return new Response(raw('assortment-schlossstr.json'));
        return new Response(raw('dynamic-schlossstr-anon.json'));
      }) as unknown as typeof fetch;
      const e = await createWoltClient(fn).venue('x', 'u', at, page).catch((x) => x);
      expect(e).toBeInstanceOf(ParseError);
      expect(e.endpoint).toBe('wolt venue');
    });

    it('reads only the assortment for a menu probe', async () => {
      const { fn, urls } = stubFetch();
      const items = await createWoltClient(fn).assortment('mcdonalds-berlin-schlossstr');
      expect(urls).toEqual(['https://consumer-api.wolt.com/consumer-api/consumer-assortment/v1/venues/slug/mcdonalds-berlin-schlossstr/assortment']);
      expect(items.length).toBeGreaterThan(0);
    });

    it('tags an unreadable assortment with the assortment endpoint', async () => {
      const fn = (async () => new Response('{}')) as unknown as typeof fetch;
      const e = await createWoltClient(fn).assortment('x').catch((x) => x);
      expect(e).toBeInstanceOf(ParseError);
      expect(e.endpoint).toBe('wolt assortment');
    });
  });
  describe('web-client headers on the assortment GET', () => {
    function recordingFetch() {
      const calls: { url: string; init?: RequestInit }[] = [];
      const fn = (async (url: string, init?: RequestInit) => {
        calls.push({ url, init });
        if (url.includes('/static')) return new Response(raw('static-schlossstr.json'));
        if (url.includes('/assortment')) return new Response(raw('assortment-schlossstr.json'));
        return new Response(raw('dynamic-schlossstr-anon.json'));
      }) as unknown as typeof fetch;
      return { fn, calls };
    }
    const webHeaders = () => ({ platform: 'Web', 'client-version': WOLT_CLIENT_VERSION });

    it('venue() sends platform Web and the client version on the assortment only, in 3 requests', async () => {
      const { fn, calls } = recordingFetch();
      await createWoltClient(fn).venue('mcdonalds-berlin-schlossstr', URL_, at, page);
      expect(calls).toHaveLength(3);
      const menu = calls.find((c) => c.url.includes('/assortment'))!;
      expect(menu.init?.headers).toEqual(webHeaders());
      for (const c of calls.filter((x) => !x.url.includes('/assortment'))) expect(c.init?.headers).toBeUndefined();
    });

    it('assortment() sends the same headers', async () => {
      const { fn, calls } = recordingFetch();
      await createWoltClient(fn).assortment('mcdonalds-berlin-schlossstr');
      expect(calls).toHaveLength(1);
      expect(calls[0]!.init?.headers).toEqual(webHeaders());
    });

    it('list requests stay without extra headers', async () => {
      const calls: { url: string; init?: RequestInit }[] = [];
      const fn = (async (url: string, init?: RequestInit) => {
        calls.push({ url, init });
        return new Response(raw('search.json'));
      }) as unknown as typeof fetch;
      await createWoltClient(fn).list(at);
      expect(calls[0]!.init?.headers).toBeUndefined();
    });

    it('the client version is a 1.16+ web version', () => {
      expect(WOLT_CLIENT_VERSION).toBe('1.16.166');
    });
  });
});
