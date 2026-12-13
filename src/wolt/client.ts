import { HttpError, tagParse, type BranchCandidate, type MenuItem, type Venue } from '../model';
import type { Endpoint } from '../health/types';
import { parseWoltAssortment, parseWoltList, parseWoltSearch, parseWoltVenue, type WoltPageInfo } from './parse';
import type { WoltList } from '../list/types';

const API = 'https://consumer-api.wolt.com';

/** Wolt rate-limited us (HTTP 429); the widget words it in the page language. */
export class WoltBusy extends HttpError {
  override name = 'WoltBusy';
  constructor(endpoint: Endpoint = 'wolt restaurants') {
    super(endpoint, 429, 'Wolt request failed: HTTP 429');
  }
}

export interface WoltClient {
  /**
   * Venue with menu and fee; `at` = delivery address the fee is quoted for; `page` = what the venue page shows. Calls
   * for the same slug and rounded address share one set of requests, in flight and for 60 s after.
   */
  venue(slug: string, url: string, at: { lat: number; lon: number }, page: WoltPageInfo): Promise<Venue>;
  /** Wolt venues of this brand that deliver to `at` (already filtered to open, delivering ones). */
  search(brand: string, at: { lat: number; lon: number }): Promise<BranchCandidate[]>;
  /** The venue's menu items only (one read-only GET), e.g. to check that Wolt's menu data is still readable. */
  assortment(slug: string): Promise<MenuItem[]>;
  /** Every venue of the restaurant list at `at`, open or not (shares the 10-minute list cache with search). */
  list(at: { lat: number; lon: number }): Promise<WoltList>;
}

const LIST_TTL_MS = 10 * 60 * 1000;
/** A venue's three answers are kept this long per slug and rounded address: re-asks during one visit share them. */
const VENUE_TTL_MS = 60_000;

/**
 * Web-client version sent on the assortment GET. Wolt sends the full assortment only to web clients from about
 * 1.16 on (recon 2026-12-13: with `platform: Web` and `client-version` 1.16.x the GET returned all 218 items of a
 * menu, without them only 131). Not auto-updated: if Wolt raises the gate, `menuPartial` keeps the widget honest.
 * `loading_strategy` is not a reliable signal (it said "full" on the partial answer).
 */
export const WOLT_CLIENT_VERSION = '1.16.166';
const WEB_CLIENT_HEADERS: Record<string, string> = { platform: 'Web', 'client-version': WOLT_CLIENT_VERSION };

export function createWoltClient(fetchFn: typeof fetch, now: () => number = () => Date.now()): WoltClient {
  // Wolt rate-limits (429) the ~840-venue list, so keep the raw JSON per rounded location. Raw, not parsed,
  // because parseWoltSearch's brand hint changes how branches are labelled. Failures are never kept.
  const lists = new Map<string, { at: number; json: Promise<unknown> }>();
  function restaurantList(at: { lat: number; lon: number }): Promise<unknown> {
    const key = `${at.lat.toFixed(3)},${at.lon.toFixed(3)}`;
    const hit = lists.get(key);
    if (hit && now() - hit.at < LIST_TTL_MS) return hit.json;
    const q = new URLSearchParams({ lat: String(at.lat), lon: String(at.lon) });
    const json = get(`${API}/v1/pages/restaurants?${q}`, 'wolt restaurants');
    const entry = { at: now(), json };
    lists.set(key, entry);
    json.catch(() => {
      if (lists.get(key) === entry) lists.delete(key);
    });
    return json;
  }

  // The venue's raw answers per slug and rounded address, in flight too; failures are never kept. Raw, not parsed:
  // each caller's url and page facts (Wolt+ pill, fee text) go into its own parse.
  const venues = new Map<string, { at: number; raw: Promise<[unknown, unknown, unknown]> }>();
  function venueRaw(slug: string, at: { lat: number; lon: number }): Promise<[unknown, unknown, unknown]> {
    const key = `${slug}|${at.lat.toFixed(3)},${at.lon.toFixed(3)}`;
    const hit = venues.get(key);
    if (hit && now() - hit.at < VENUE_TTL_MS) return hit.raw;
    const s = encodeURIComponent(slug);
    const q = new URLSearchParams({ lat: String(at.lat), lon: String(at.lon), selected_delivery_method: 'homedelivery' });
    const raw = Promise.all([
      get(`${API}/order-xp/web/v1/pages/venue/slug/${s}/static`, 'wolt static'),
      get(assortmentUrl(slug), 'wolt assortment', WEB_CLIENT_HEADERS),
      // trailing slash required, otherwise 404
      get(`${API}/order-xp/web/v1/venue/slug/${s}/dynamic/?${q}`, 'wolt dynamic'),
    ]);
    const entry = { at: now(), raw };
    venues.set(key, entry);
    raw.catch(() => {
      if (venues.get(key) === entry) venues.delete(key);
    });
    return raw;
  }

  async function get(url: string, endpoint: Endpoint, headers?: Record<string, string>): Promise<unknown> {
    const res = await (headers ? fetchFn(url, { headers: { ...headers } }) : fetchFn(url));
    if (res.status === 429) throw new WoltBusy(endpoint);
    if (!res.ok) throw new HttpError(endpoint, res.status, `Wolt request failed: HTTP ${res.status}`);
    return res.json();
  }
  const assortmentUrl = (slug: string) => `${API}/consumer-api/consumer-assortment/v1/venues/slug/${encodeURIComponent(slug)}/assortment`;

  return {
    async search(brand, at) {
      // Wolt's search is a POST that its CDN refuses unless it comes from wolt.com itself, so
      // read the public list of restaurants delivering here and keep the brand's branches.
      const list = await restaurantList(at);
      return tagParse('wolt restaurants', () => parseWoltSearch(list, 'de', brand).filter((c) => c.brand === brand));
    },
    async list(at) {
      const list = await restaurantList(at);
      return tagParse('wolt restaurants', () => parseWoltList(list));
    },
    async venue(slug, url, at, page) {
      const [stat, menu, dyn] = await venueRaw(slug, at);
      return tagParse('wolt venue', () => parseWoltVenue(stat, menu, dyn, url, page));
    },
    async assortment(slug) {
      const menu = await get(assortmentUrl(slug), 'wolt assortment', WEB_CLIENT_HEADERS);
      return tagParse('wolt assortment', () => parseWoltAssortment(menu));
    },
  };
}
