import type { BranchCandidate, Venue } from '../model';
import { parseWoltSearch, parseWoltVenue, type WoltPageInfo } from './parse';

const API = 'https://consumer-api.wolt.com';

export interface WoltClient {
  /** Venue with menu and fee; `at` = delivery address the fee is quoted for; `page` = what the venue page shows. */
  venue(slug: string, url: string, at: { lat: number; lon: number }, page: WoltPageInfo): Promise<Venue>;
  /** Wolt venues of this brand that deliver to `at` (already filtered to open, delivering ones). */
  search(brand: string, at: { lat: number; lon: number }): Promise<BranchCandidate[]>;
}

export function createWoltClient(fetchFn: typeof fetch): WoltClient {
  async function get(url: string): Promise<unknown> {
    const res = await fetchFn(url);
    if (!res.ok) throw new Error(`Wolt request failed: HTTP ${res.status}`);
    return res.json();
  }

  return {
    async search(brand, at) {
      const res = await fetchFn(`${API}/v1/pages/search`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ q: brand, target: null, lat: at.lat, lon: at.lon }),
      });
      if (!res.ok) throw new Error(`Wolt request failed: HTTP ${res.status}`);
      return parseWoltSearch(await res.json(), 'de', brand);
    },
    async venue(slug, url, at, page) {
      const s = encodeURIComponent(slug);
      const q = new URLSearchParams({ lat: String(at.lat), lon: String(at.lon), selected_delivery_method: 'homedelivery' });
      const [stat, menu, dyn] = await Promise.all([
        get(`${API}/order-xp/web/v1/pages/venue/slug/${s}/static`),
        get(`${API}/consumer-api/consumer-assortment/v1/venues/slug/${s}/assortment`),
        // trailing slash required, otherwise 404
        get(`${API}/order-xp/web/v1/venue/slug/${s}/dynamic/?${q}`),
      ]);
      return parseWoltVenue(stat, menu, dyn, url, page);
    },
  };
}
