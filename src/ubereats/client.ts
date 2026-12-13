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
export const FEED_MAX_PAGES = 6;
const FEED_PAGE_SIZE = 80;
/** A background feed page (after the first) that takes longer ends the read, so the list's answer becomes final. */
export const FEED_PAGE_TIMEOUT_MS = 15_000;
/**
 * The feed lists closed stores too (seen live 2026-12-13: closed, too far, no couriers and "currently unavailable"
 * stores come with isOrderable false, the unavailable ones on the last pages), so a feed read to its end is complete.
 */

/**
 * complete: read to Uber's end (hasMore: false) and not empty, so a store it lacks isn't there.
 * done: reading has finished (end, FEED_MAX_PAGES reached, or a later page failed or timed out); until then more may come.
 */
export type UberFeed = { stores: ListPlace[]; complete: boolean; done: boolean };

type FeedRead = { first: Promise<void>; view(): UberFeed };

export function createUberClient(fetchFn: typeof fetch, getCookie: GetCookie, now: () => number = () => Date.now()) {
  // Only read-only endpoints belong here; never a cart, order or checkout call.
  // German unless asked: matching relies on German item and store names (Wolt's are German). Only the list feed
  // follows the page language, for the deal text its badges show.
  async function call(
    name: 'getSearchFeedV1' | 'getStoreV1' | 'getDraftOrdersByEaterUuidV1' | 'getFeedV1',
    body: unknown,
    locale: 'de' | 'en' = 'de',
    signal?: AbortSignal,
  ): Promise<unknown> {
    const res = await fetchFn(`${UBER_ORIGIN}/_p/api/${name}?localeCode=${locale}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json', 'x-csrf-token': 'x' },
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    });
    if (!res.ok) throw new HttpError(`uber ${name}` satisfies Endpoint, res.status, `Uber Eats ${name} failed: HTTP ${res.status}`);
    return res.json();
  }

  async function location(): Promise<UberLocation | typeof NoUberAddress> {
    return uberLocFromCookie(await getCookie('uev2.loc')) ?? NoUberAddress;
  }

  /**
   * Reads the feed page by page: `first` settles once page 1 is in (rejecting when page 1 fails), the remaining
   * pages keep loading in the background, and `view()` shows what has been read so far.
   */
  /** One background feed page, given up (and its request aborted) after FEED_PAGE_TIMEOUT_MS. */
  async function laterPage(body: unknown, lang: 'en' | 'de'): Promise<unknown> {
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        abort.abort();
        reject(new Error('Uber Eats getFeedV1 page timed out'));
      }, FEED_PAGE_TIMEOUT_MS);
    });
    try {
      return await Promise.race([call('getFeedV1', body, lang, abort.signal), timedOut]);
    } finally {
      clearTimeout(timer);
    }
  }

  function readFeed(lang: 'en' | 'de'): FeedRead {
    const stores = new Map<string, ListPlace>();
    const shops = new Set<string>();
    let end = false;
    let done = false;
    const view = (): UberFeed => ({
      // a store seen in the shops carousel on any page may be a shop, wherever else it is listed
      stores: [...stores.values()].map((s) => (shops.has(s.id) ? { ...s, shop: true } : s)),
      // Complete only when Uber said so (hasMore: false) and listed something: an empty or unflagged feed proves nothing.
      complete: end && stores.size > 0,
      done,
    });
    let pageOne!: { resolve(): void; reject(e: unknown): void };
    const first = new Promise<void>((resolve, reject) => (pageOne = { resolve, reject }));
    void (async () => {
      let offset: unknown = 0;
      for (let page = 0; !done; page++) {
        let res: ReturnType<typeof parseUberFeed>;
        try {
          const body = { pageInfo: { offset, pageSize: FEED_PAGE_SIZE } };
          // page 1 is what the page waits on, as before; later pages must not keep the answer provisional forever
          const json = page === 0 ? await call('getFeedV1', body, lang) : await laterPage(body, lang);
          res = tagParse('uber getFeedV1', () => parseUberFeed(json));
        } catch (e) {
          if (page === 0) return pageOne.reject(e);
          done = true; // a later page failed or hung: keep what was read; it just isn't complete
          return;
        }
        for (const id of res.shops) shops.add(id);
        for (const s of res.stores) if (!stores.has(s.id)) stores.set(s.id, s);
        end = res.end;
        offset = res.next;
        done = !res.more || page + 1 >= FEED_MAX_PAGES;
        if (page === 0) pageOne.resolve(); // answer now; the rest keeps loading
      }
    })();
    return { first, view };
  }

  // One read per rounded delivery location and language, shared by every caller (in flight too); failures are not kept.
  const feeds = new Map<string, { at: number; read: FeedRead }>();

  return {
    /** Session delivery address from the uev2.loc cookie; NoUberAddress when signed out / not set. */
    location,

    /**
     * Restaurants of the session's home feed in `lang` (up to FEED_MAX_PAGES pages, cached 10 minutes). Answers once
     * page 1 is in; later calls get what has been read since (`done` says whether more may come), with no new request
     * for pages already read.
     */
    async feed(lang: 'en' | 'de' = 'de'): Promise<UberFeed> {
      const loc = await location();
      const key = `${loc === NoUberAddress ? 'none' : `${loc.lat.toFixed(3)},${loc.lon.toFixed(3)}`}|${lang}`;
      let entry = feeds.get(key);
      if (!entry || now() - entry.at > FEED_TTL_MS) {
        const fresh = { at: now(), read: readFeed(lang) };
        feeds.set(key, fresh);
        fresh.read.first.catch(() => {
          if (feeds.get(key) === fresh) feeds.delete(key);
        });
        entry = fresh;
      }
      await entry.read.first;
      return entry.read.view();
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
