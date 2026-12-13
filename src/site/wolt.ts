// Wolt as a site: venue and checkout URLs, the page reads behind a compare request, item cards, the cart button and dialogs.
import type { WoltCompareRequest } from '../background';
import { woltLang, woltTheme } from '../settings';
import { checkoutSlugFromUrl, findSummaryAnchor, readCheckoutCart, readWoltCheckoutFees, readWoltCheckoutTotal } from '../wolt/checkout';
import { woltOrderId } from '../orders/urls';
import { readWoltMenu, type WoltMenuRead } from '../wolt/dom';
import { parseWoltHeader, type WoltPageInfo } from '../wolt/parse';
import type { CardRef, SiteAdapter } from './types';

type Point = { lat: number; lon: number };

export interface PageRead {
  page: WoltPageInfo;
  woltAddr: Point | null;
  woltMenu: WoltMenuRead;
}

/** Slug of a Wolt venue page (…/<city>/restaurant/<slug> or …/<city>/venue/<slug>), else null. */
export function venueSlugFromUrl(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.hostname !== 'wolt.com') return null;
  const m = u.pathname.match(/^\/[a-z]{2}\/[a-z]{3}\/[^/]+\/(?:restaurant|venue)\/([^/]+)(\/.*)?$/);
  if (!m || /^\/checkout(\/|$)/.test(m[2] ?? '')) return null; // checkout is not the venue page
  return decodeURIComponent(m[1]!);
}

/** Delivery address from the page's own venue request (…/venue/slug/<slug>/dynamic/?lat&lon), latest wins. */
export function woltAddrFromResources(names: string[], slug: string): Point | null {
  const marker = `/venue/slug/${encodeURIComponent(slug)}/dynamic`;
  for (let i = names.length - 1; i >= 0; i--) {
    if (!names[i]!.includes(marker)) continue;
    const q = new URL(names[i]!).searchParams;
    const lat = Number.parseFloat(q.get('lat') ?? '');
    const lon = Number.parseFloat(q.get('lon') ?? '');
    if (Number.isFinite(lat) && Number.isFinite(lon)) return { lat, lon };
  }
  return null;
}

const WOLT_API_HOSTS = new Set(['consumer-api.wolt.com', 'restaurant-api.wolt.com']);

/** Delivery address from the latest Wolt API request with numeric lat and lon (list pages have no venue request). */
export function woltAddrFromAnyResource(names: string[]): Point | null {
  for (let i = names.length - 1; i >= 0; i--) {
    let u: URL;
    try {
      u = new URL(names[i]!);
    } catch {
      continue;
    }
    if (!WOLT_API_HOSTS.has(u.hostname)) continue;
    // The basket request carries the saved address even where the page lists the city centre.
    if (u.pathname.startsWith('/order-xp/')) continue;
    const lat = Number.parseFloat(u.searchParams.get('lat') ?? '');
    const lon = Number.parseFloat(u.searchParams.get('lon') ?? '');
    if (Number.isFinite(lat) && Number.isFinite(lon)) return { lat, lon };
  }
  return null;
}

/** The saved delivery address from Wolt's `activeLocation` cookie ("[lon,lat]", URL-encoded), if it parses. */
function activeLocationFromCookie(cookie: string): Point | null {
  const m = cookie.match(/(?:^|;\s*)activeLocation=([^;]*)/);
  if (!m) return null;
  try {
    const v: unknown = JSON.parse(decodeURIComponent(m[1]!));
    if (!Array.isArray(v) || v.length < 2) return null;
    const [lon, lat] = v as unknown[];
    if (typeof lat !== 'number' || typeof lon !== 'number' || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    return { lat, lon };
  } catch {
    return null;
  }
}

/**
 * The address a Wolt list page shows restaurants for. /<lang>/discovery and /<lang>/search use the saved address (the
 * `activeLocation` cookie); city pages (/<lang>/<country>/<city>/…) use the city centre, which the page's own
 * API requests carry. Seen live 2026-12-13: those requests carry the centre on discovery pages too.
 */
export function woltListAddr(url: string, cookie: string, names: string[]): Point | null {
  let path = '';
  try {
    path = new URL(url).pathname;
  } catch {
    // keep the request fallback
  }
  if (/^\/[a-z]{2}\/(?:discovery|search)(?:\/|$)/.test(path)) {
    const saved = activeLocationFromCookie(cookie);
    if (saved) return saved;
  }
  return woltAddrFromAnyResource(names);
}

/** Polls the venue page every 250 ms until the header, address and menu are in, or 5 s passed. */
function realReadPage(seen: string[]) {
  return async (slug: string): Promise<PageRead> => {
    const deadline = Date.now() + 5000;
    for (;;) {
      const page = parseWoltHeader(document);
      const woltAddr = woltAddrFromResources(seen, slug);
      const woltMenu = readWoltMenu(document);
      if ((page.feeText != null && woltAddr != null && woltMenu.items.length > 0) || Date.now() > deadline) return { page, woltAddr, woltMenu };
      await new Promise((r) => setTimeout(r, 250));
    }
  };
}

/** A Wolt modal that is actually shown (jsdom has no layout, so only the element's own flags count). */
const dialogOpen = (doc: Document): boolean =>
  [...doc.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')].some(
    (d) => !d.hidden && d.getAttribute('aria-hidden') !== 'true' && d.style.display !== 'none',
  );

const tid = (id: string) => `[data-test-id="${id}"]`;
const CARD = tid('horizontal-item-card');

/** The item name shown on a Wolt card, whitespace-collapsed. */
export const cardName = (card: Element): string => (card.querySelector(tid('horizontal-item-card-header'))?.textContent ?? '').replace(/\s+/g, ' ').trim();
const PRICE = ['horizontal-item-card-price', 'horizontal-item-card-discounted-price', 'horizontal-item-card-original-price'].map(tid).join(',');

/**
 * Where the marker goes after: the price row (live Wolt wraps the prices in a non-wrapping row inside a wrapping
 * box, so a tag after the row sits beside it or drops to the next line), else the last price, else null.
 */
function priceAnchor(card: Element): Element | null {
  const all = card.querySelectorAll(PRICE);
  if (!all.length) return null;
  const last = all[all.length - 1]!;
  return last.parentElement && last.parentElement !== card ? last.parentElement : last;
}

const CART_BUTTON = tid('cart-view-button');

/** Wolt's cart button the widget sits above: the highest visible one in the lower half of the window. */
function widgetAnchor(doc: Document): Element | null {
  const win = doc.defaultView!;
  let best: Element | null = null;
  let minTop = Infinity;
  for (const btn of doc.querySelectorAll(CART_BUTTON)) {
    const r = btn.getBoundingClientRect();
    // Skip hidden buttons and header/top ones: only a button in the lower half can sit under the widget.
    if (r.right - r.left <= 0 || r.bottom - r.top <= 0 || r.top < win.innerHeight / 2) continue;
    if (r.top < minTop) {
      minTop = r.top;
      best = btn;
    }
  }
  return best;
}

/**
 * Whether Wolt's own basket for this venue has items: Wolt keeps the cart client-side in localStorage
 * `STORED_ORDERS` = { <venueSlug>: { cartItems: [{ id, quantity, … }] } } (seen 2026-12, move-cart spike). Null when
 * it can't be read, so the caller falls back to the cards alone.
 */
export function storedBasketHasItems(raw: string | null, slug: string): boolean | null {
  if (raw == null) return false;
  try {
    const all: unknown = JSON.parse(raw);
    if (all == null || typeof all !== 'object') return null;
    const venue = (all as Record<string, unknown>)[slug];
    if (venue == null) return false;
    const items = (venue as { cartItems?: unknown }).cartItems;
    if (!Array.isArray(items)) return null;
    return items.some((i) => typeof (i as { quantity?: unknown })?.quantity === 'number' && (i as { quantity: number }).quantity > 0);
  } catch {
    return null;
  }
}

/** Where the adapter reads the page URL and Wolt's stored basket (the real page by default; tests pass their own). */
export interface WoltEnv {
  url(): string;
  storedOrders(): string | null;
}
const pageEnv: WoltEnv = { url: () => location.href, storedOrders: () => localStorage.getItem('STORED_ORDERS') };

export function woltSite(seen: string[], env: WoltEnv = pageEnv): SiteAdapter {
  const readPage = realReadPage(seen);
  let lastRead: WoltMenuRead | null = null;
  return {
    app: 'wolt',
    storeId: venueSlugFromUrl,
    checkoutId: checkoutSlugFromUrl,
    lang: woltLang,
    theme: woltTheme,
    async compareRequest(slug, url, pick) {
      const r = await readPage(slug);
      const req: WoltCompareRequest = { type: 'compare', home: 'wolt', slug, url, page: r.page, woltAddr: r.woltAddr, woltMenu: r.woltMenu };
      if (pick !== undefined) req.pick = pick;
      return req;
    },
    // The content script calls readCart then readCartTotal: one pass over the cards serves both.
    // Wolt shows the cart as quantities on the item cards. Known once the cards render and agree with Wolt's stored
    // basket: while the basket has items the cards don't show yet (a restored basket still hydrating), it isn't known,
    // so a restored cart is never taken for one the user just filled. Unreadable storage: the cards alone decide.
    readCart: () => {
      lastRead = readWoltMenu(document);
      if (!document.querySelector(CARD)) return null;
      if (lastRead.cart.length > 0) return lastRead.cart;
      const slug = venueSlugFromUrl(env.url());
      let stored: boolean | null = null;
      try {
        stored = slug ? storedBasketHasItems(env.storedOrders(), slug) : null;
      } catch {
        stored = null;
      }
      return stored === true ? null : lastRead.cart;
    },
    readCartTotal: () => lastRead?.cartTotalCents ?? null,
    cards: (root): CardRef[] => [...root.querySelectorAll(CARD)].map((el) => ({ el, name: cardName(el), anchor: priceAnchor(el) })),
    widgetAnchor,
    dialogOpen,
    readCheckoutCart,
    isCheckout: (url) => checkoutSlugFromUrl(url) != null,
    readCheckoutFees: readWoltCheckoutFees,
    readCheckoutTotal: readWoltCheckoutTotal,
    orderId: woltOrderId,
    checkoutAnchor: findSummaryAnchor,
  };
}
