import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createUberClient, NoUberAddress } from '../../src/ubereats/client';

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
});
