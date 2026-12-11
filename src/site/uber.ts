// Uber Eats as a site: store URLs, item cards, dialogs, and the store's cart read from Uber's own draft orders.
import type { UberCompareRequest } from '../background';
import { langFromUrl } from '../panel/strings';
import { uberLang, uberTheme } from '../settings';
import { cartFromDraftOrders, type UberCart } from '../ubereats/cart';
import { hasUberCards, readUberCards } from '../ubereats/dom';
import type { SiteAdapter } from './types';

/** Store uuid of an Uber Eats store page (/<lang>/store/<slug>/<22-char base64url id>), else null. */
export function uberStoreIdFromUrl(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.hostname !== 'www.ubereats.com') return null;
  // Section links share the shape but end in a 36-char uuid: only a 22-char short id is a store.
  const m = u.pathname.match(/^(?:\/[^/]+)?\/store\/[^/]+\/([A-Za-z0-9_-]{22})\/?$/);
  if (!m) return null;
  let bin: string;
  try {
    bin = atob(m[1]!.replace(/-/g, '+').replace(/_/g, '/') + '==');
  } catch {
    return null;
  }
  if (bin.length !== 16) return null;
  const hex = [...bin].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Any Uber dialog that is shown (item dialog, cart drawer); jsdom has no layout, so only the element's own flags count. */
const dialogOpen = (doc: Document): boolean =>
  [...doc.querySelectorAll<HTMLElement>('[role="dialog"]')].some(
    (d) => !d.hidden && d.getAttribute('aria-hidden') !== 'true' && d.style.display !== 'none',
  );

/** At most one cart read per this window (store entry exempt). */
const MIN_GAP_MS = 4000;
/** No reads for this long after a failed one (store entry exempt). */
const FAIL_PAUSE_MS = 30_000;
const BADGE = '[data-testid="view-carts-badge"]';

export type UberSite = SiteAdapter & {
  /** The content script's page-change hook: passes page changes through and fires once more when the cart changed. */
  onPageChange(cb: () => void): void;
};

export function uberSite(opts: {
  /** same-origin fetch (cookies included); tests inject the fixture */
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  /** raw page changes (DOM mutations, debounced by the caller) */
  pageChanges: (cb: () => void) => void;
  doc?: Document;
  /** the page URL right now */
  url?: () => string;
}): UberSite {
  const doc = opts.doc ?? document;
  const pageUrl = opts.url ?? (() => doc.location.href);
  const listeners: (() => void)[] = [];
  /** the last cart read, with the store it belongs to */
  let cache: { store: string; cart: UberCart } | null = null;
  let inFlight = false;
  /** a store entry arrived during a read: read again right after it */
  let entryAfter = false;
  /** a trigger came due during a read: schedule it after the read */
  let triggerAfter = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastReadAt = -Infinity;
  let pausedUntil = -Infinity;
  /** badge text at the last read; null after a failed read (any change then counts) */
  let readBadge: string | null = null;
  let dialogWas = false;

  const badgeText = () => doc.querySelector(BADGE)?.textContent?.trim() ?? '';

  const currentCart = (): UberCart | null => {
    const store = uberStoreIdFromUrl(pageUrl());
    return store && cache?.store === store ? cache.cart : null;
  };

  /** Read the cart of the store on screen now; one read at a time. */
  async function read(): Promise<void> {
    const url = pageUrl();
    const store = uberStoreIdFromUrl(url);
    if (!store) return;
    inFlight = true;
    lastReadAt = Date.now();
    readBadge = badgeText();
    let ok = false;
    try {
      const res = await opts.fetch(`/_p/api/getDraftOrdersByEaterUuidV1?localeCode=${langFromUrl(url)}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', 'x-csrf-token': 'x' },
        body: JSON.stringify({ removeAdapters: true }),
      });
      if (res.ok) {
        const cart = cartFromDraftOrders(await res.json(), store);
        if (cart) {
          ok = true;
          const before = JSON.stringify(cache);
          cache = { store, cart };
          if (JSON.stringify(cache) !== before) for (const cb of listeners) cb();
        }
      }
    } catch {
      // offline, signed out or a changed API: keep the last cart
    } finally {
      inFlight = false;
    }
    if (!ok) {
      pausedUntil = Date.now() + FAIL_PAUSE_MS;
      readBadge = null;
    }
    if (entryAfter) {
      entryAfter = triggerAfter = false;
      await read();
    } else if (triggerAfter) {
      triggerAfter = false;
      schedule();
    }
  }

  /** A store entry reads at once (after the read in flight, if any). */
  function readNow() {
    clearTimeout(timer);
    timer = undefined;
    if (inFlight) entryAfter = true;
    else void read().catch(() => {});
  }

  /** A trigger reads once the 4 s gap and any failure pause are over; one pending read, never a queue. */
  function schedule() {
    if (timer !== undefined) return;
    const wait = Math.max(0, lastReadAt + MIN_GAP_MS - Date.now(), pausedUntil - Date.now());
    timer = setTimeout(() => {
      timer = undefined;
      if (inFlight) triggerAfter = true;
      else void read().catch(() => {});
    }, wait);
  }

  opts.pageChanges(() => {
    // Scrolling and lazy cards change the page all the time: only a new badge count or a closed dialog means the cart may have changed.
    const dialogNow = dialogOpen(doc);
    const closed = dialogWas && !dialogNow;
    dialogWas = dialogNow;
    if (uberStoreIdFromUrl(pageUrl()) && (closed || badgeText() !== readBadge)) schedule();
    for (const cb of listeners) cb();
  });

  return {
    app: 'uber',
    storeId: uberStoreIdFromUrl,
    checkoutId: () => null,
    lang: uberLang,
    theme: uberTheme,
    async compareRequest(storeId, url, pick) {
      if (pick === undefined) readNow(); // entering a store page (a branch pick keeps the page)
      const deadline = Date.now() + 5000;
      while (!hasUberCards(doc) && Date.now() <= deadline) await new Promise((r) => setTimeout(r, 250));
      // The query carries the delivery address (pl): never pass it on.
      const req: UberCompareRequest = { type: 'compare', home: 'uber', storeId, url: url.split(/[?#]/)[0]! };
      if (pick !== undefined) req.pick = pick;
      return req;
    },
    readCart: () => currentCart()?.lines ?? [],
    readCartTotal: () => currentCart()?.totalCents ?? null,
    cards: readUberCards,
    widgetAnchor: () => null,
    dialogOpen,
    readCheckoutCart: () => null,
    checkoutAnchor: () => null,
    onPageChange: (cb) => void listeners.push(cb),
  };
}
