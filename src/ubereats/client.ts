import type { BranchCandidate, Venue } from '../model';
import { isObj } from '../json';
import { parseUberLocation, parseUberSearch, parseUberStore, uberStoreUrl, UBER_ORIGIN } from './parse';

export const NoUberAddress = Symbol('NoUberAddress');

export type UberLocation = { lat: number; lon: number; address: string };

/** Reads a www.ubereats.com cookie value (chrome.cookies in the extension), null if absent. */
export type GetCookie = (name: string) => Promise<string | null>;

/** Location from the raw (URL-encoded JSON) uev2.loc cookie value, null if absent or unusable. */
export function uberLocFromCookie(raw: string | null): UberLocation | null {
  if (!raw) return null;
  try {
    return parseUberLocation(JSON.parse(decodeURIComponent(raw)));
  } catch {
    return null;
  }
}

export function createUberClient(fetchFn: typeof fetch, getCookie: GetCookie) {
  async function call(name: string, body: unknown): Promise<unknown> {
    const res = await fetchFn(`${UBER_ORIGIN}/_p/api/${name}?localeCode=de`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json', 'x-csrf-token': 'x' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`Uber Eats ${name} failed: HTTP ${res.status}`);
    return res.json();
  }

  return {
    /** Session delivery address from the uev2.loc cookie; NoUberAddress when signed out / not set. */
    async location(): Promise<UberLocation | typeof NoUberAddress> {
      return uberLocFromCookie(await getCookie('uev2.loc')) ?? NoUberAddress;
    },

    /** Stores matching the brand that deliver to the session address (location travels in the cookies). */
    async search(brand: string): Promise<BranchCandidate[]> {
      return parseUberSearch(
        await call('getSearchFeedV1', {
          userQuery: brand,
          date: '',
          startTime: 0,
          endTime: 0,
          sortAndFilters: [],
          vertical: 'ALL',
          searchSource: 'SEARCH_SUGGESTION',
          displayType: 'SEARCH_RESULTS',
          searchType: 'GLOBAL_SEARCH',
          keyName: '',
          cacheKey: '',
          recaptchaToken: '',
        }),
      );
    },

    async store(id: string): Promise<Venue> {
      const json = await call('getStoreV1', {
        storeUuid: id,
        diningMode: 'DELIVERY',
        time: { asap: true },
        cbType: 'EATER_ENDORSED',
      });
      const d = isObj(json) && isObj(json.data) ? json.data : {};
      const url = typeof d.slug === 'string' ? uberStoreUrl(d.slug, id) : `${UBER_ORIGIN}/`;
      return parseUberStore(json, url);
    },
  };
}
