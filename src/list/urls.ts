// Restaurant list pages on both apps (Wolt discovery / category / search, Uber Eats feed / search / category)
// and the restaurant id behind a list card's link.
import type { App } from '../compare';
import { uberStoreIdFromUrl } from '../site/uber';
import { venueSlugFromUrl } from '../site/wolt';

function parse(url: string): URL | null {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

// Seen live 2026-12-13: /<lang>/<country>/<city> with /discovery/…, /search or a section slug
// (/en/deu/berlin/popular-for-pizza) or /stores/category/restaurants; signed in, Wolt also serves
// /<lang>/discovery, its sections (/en/discovery/promotions-near-you) and /en/discovery/stores/category/restaurants.
const WOLT_CITY = /^\/[a-z]{2}\/[a-z]{3}\/[^/]+(?:\/(?:discovery(?:\/.*)?|search|stores\/category\/restaurants(?:\/.*)?|(?!restaurant$|venue$|stores$|search$|discovery$)[^/]+))?\/?$/;
const WOLT_DISCOVERY = /^\/[a-z]{2}\/discovery(?:\/(?:stores\/category\/restaurants(?:\/.*)?|(?!search$|stores$)[^/]+))?\/?$/;
// The header search with a chosen address: /<lang>/search?q=… (seen 2026-12-13).
const WOLT_SEARCH = /^\/[a-z]{2}\/search\/?$/;
// Shops and groceries live on their own Wolt pages; Crossbite only reads the restaurant list.
const WOLT_RETAIL = /(?:groceries|grocery|retail)/i;
// Never a list, whatever the shape around it: checkout and order pages.
const NEVER = /\/(?:checkout|orders?)(?:\/|$)/i;
const UBER_LIST = /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/(?:feed|search|category\/[^/]+)\/?$/i;

/** A Wolt restaurant list: /<lang>/<country>/<city> (+ /discovery/…, /search, a section), /<lang>/discovery/…, /<lang>/search. */
export function isWoltList(url: string): boolean {
  const u = parse(url);
  if (!u || u.hostname !== 'wolt.com') return false;
  const p = u.pathname;
  return (WOLT_CITY.test(p) || WOLT_DISCOVERY.test(p) || WOLT_SEARCH.test(p)) && !WOLT_RETAIL.test(p) && !NEVER.test(p);
}

/** An Uber Eats restaurant list: (/<lang>)/feed, /search or /category/<x>. */
export function isUberList(url: string): boolean {
  const u = parse(url);
  if (!u || u.hostname !== 'www.ubereats.com') return false;
  return UBER_LIST.test(u.pathname) && !NEVER.test(u.pathname);
}

/** The restaurant id a list card links to: Wolt venue slug, Uber store uuid; null for anything else. */
export function listCardId(app: App, href: string): string | null {
  if (app === 'uber') return uberStoreIdFromUrl(href);
  // Wolt shop cards (/venue/<slug>) share list pages with restaurants; only /restaurant/<slug> is a restaurant.
  return /\/restaurant\//.test(href) ? venueSlugFromUrl(href) : null;
}
