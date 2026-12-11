// Wolt as a site: venue and checkout URLs, the page reads behind a compare request, item cards, the cart button and dialogs.
import type { WoltCompareRequest } from '../background';
import { woltLang, woltTheme } from '../settings';
import { checkoutSlugFromUrl, findSummaryAnchor, readCheckoutCart } from '../wolt/checkout';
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

export function woltSite(seen: string[]): SiteAdapter {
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
    readCart: () => (lastRead = readWoltMenu(document)).cart,
    readCartTotal: () => lastRead?.cartTotalCents ?? null,
    cards: (root): CardRef[] => [...root.querySelectorAll(CARD)].map((el) => ({ el, name: cardName(el), anchor: priceAnchor(el) })),
    widgetAnchor,
    dialogOpen,
    readCheckoutCart,
    checkoutAnchor: findSummaryAnchor,
  };
}
