import { HttpError, ParseError, tagParse, type BranchCandidate, type Venue } from '../model';
import type { Endpoint } from '../health/types';
import { isObj } from '../json';
import { countDrafts } from './cart';
import { parseUberFeed, parseUberLocation, parseUberSearch, parseUberStore, uberStoreUrl, UBER_ORIGIN } from './parse';
import type { ListPlace } from '../list/types';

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

const FEED_TTL_MS = 10 * 60_000;
/** Feed pages read one after another per snapshot (one logical read, at most this many requests). */
export const FEED_MAX_PAGES = 3;
const FEED_PAGE_SIZE = 80;
/**
 * The feed lists closed stores too (seen live 2026-12-13: closed, too far, no couriers and "currently unavailable"
 * stores come with isOrderable false, the unavailable ones on the last pages), so a feed read to its end is complete.
 */

export type UberFeed = { stores: ListPlace[]; complete: boolean };

export function createUberClient(fetchFn: typeof fetch, getCookie: GetCookie, now: () => number = () => Date.now()) {
  // Only read-only endpoints belong here; never a cart, order or checkout call.
  async function call(name: 'getSearchFeedV1' | 'getStoreV1' | 'getDraftOrdersByEaterUuidV1' | 'getFeedV1', body: unknown): Promise<unknown> {
    const res = await fetchFn(`${UBER_ORIGIN}/_p/api/${name}?localeCode=de`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json', 'x-csrf-token': 'x' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new HttpError(`uber ${name}` satisfies Endpoint, res.status, `Uber Eats ${name} failed: HTTP ${res.status}`);
    return res.json();
  }

  async function location(): Promise<UberLocation | typeof NoUberAddress> {
    return uberLocFromCookie(await getCookie('uev2.loc')) ?? NoUberAddress;
  }

  async function readFeed(): Promise<UberFeed> {
    const stores = new Map<string, ListPlace>();
    const shops = new Set<string>();
    let offset: unknown = 0;
    let more = true;
    let end = false;
    for (let page = 0; page < FEED_MAX_PAGES && more; page++) {
      const json = await call('getFeedV1', { pageInfo: { offset, pageSize: FEED_PAGE_SIZE } });
      const res = tagParse('uber getFeedV1', () => parseUberFeed(json));
      for (const id of res.shops) shops.add(id);
      for (const s of res.stores) if (!stores.has(s.id)) stores.set(s.id, s);
      more = res.more;
      end = res.end;
      offset = res.next;
    }
    // Complete only when Uber said so (hasMore: false) and listed something: an empty or unflagged feed proves nothing.
    // a store seen in the shops carousel on any page may be a shop, wherever else it is listed
    for (const id of shops) {
      const s = stores.get(id);
      if (s) stores.set(id, { ...s, shop: true });
    }
    return { stores: [...stores.values()], complete: end && stores.size > 0 };
  }

  // One snapshot per rounded delivery location, shared by every caller (in flight too); failures are not kept.
  const feeds = new Map<string, { at: number; feed: Promise<UberFeed> }>();

  return {
    /** Session delivery address from the uev2.loc cookie; NoUberAddress when signed out / not set. */
    location,

    /** Restaurants of the session's home feed (up to FEED_MAX_PAGES pages, cached 10 minutes). */
    async feed(): Promise<UberFeed> {
      const loc = await location();
      const key = loc === NoUberAddress ? 'none' : `${loc.lat.toFixed(3)},${loc.lon.toFixed(3)}`;
      const hit = feeds.get(key);
      if (hit && now() - hit.at <= FEED_TTL_MS) return hit.feed;
      const entry = { at: now(), feed: readFeed() };
      feeds.set(key, entry);
      entry.feed.catch(() => {
        if (feeds.get(key) === entry) feeds.delete(key);
      });
      return entry.feed;
    },

    /** Stores matching the brand that deliver to the session address (location travels in the cookies). */
    async search(brand: string): Promise<BranchCandidate[]> {
      const json = await call('getSearchFeedV1', {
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
      });
      return tagParse('uber getSearchFeedV1', () => parseUberSearch(json));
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
      return tagParse('uber getStoreV1', () => parseUberStore(json, url));
    },

    /** Number of open carts (read-only getDraftOrdersByEaterUuidV1, the same request the Uber Eats page makes). */
    async draftOrders(): Promise<number> {
      const n = countDrafts(await call('getDraftOrdersByEaterUuidV1', { removeAdapters: true }));
      if (n == null) {
        const e = new ParseError('Uber Eats: expected array at data.draftOrders');
        e.endpoint = 'uber getDraftOrdersByEaterUuidV1';
        throw e;
      }
      return n;
    },
  };
}
