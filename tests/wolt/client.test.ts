import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createWoltClient } from '../../src/wolt/client';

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

  it('search POSTs brand and coords', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fn = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(raw('search.json'));
    }) as unknown as typeof fetch;
    const res = await createWoltClient(fn).search("McDonald's", { lat: 1, lon: 2 });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('https://consumer-api.wolt.com/v1/pages/search');
    expect(calls[0]!.init.method).toBe('POST');
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({ q: "McDonald's", target: null, lat: 1, lon: 2 });
    expect(res.length).toBeGreaterThan(0);
    expect(res.every((c) => c.brand === "McDonald's")).toBe(true);
  });
  it('search rejects with the status on a non-2xx response', async () => {
    const { fn } = stubFetch(429);
    await expect(createWoltClient(fn).search('x', at)).rejects.toThrow(/429/);
  });
});
