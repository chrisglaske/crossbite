// Uber Eats as a site: store and checkout URLs, item cards, dialogs, and the carts read from Uber's own draft orders.
import type { UberCompareRequest } from '../background';
import { langFromUrl } from '../panel/strings';
import { uberLang, uberTheme } from '../settings';
import { cartFromDraftOrders, latestDraft, type UberCart } from '../ubereats/cart';
import { readUberCheckoutFees, readUberCheckoutTotal } from '../ubereats/checkout';
import { uberOrderId } from '../orders/urls';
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

/** Uber's checkout page (/<lang>/checkout; the query, e.g. the upsell modal, doesn't matter). */
export function isUberCheckout(url: string): boolean {
  try {
    const u = new URL(url);
    return u.hostname === 'www.ubereats.com' && /^(?:\/[^/]+)?\/checkout\/?$/.test(u.pathname);
  } catch {
    return false;
  }
}

const PLACE_ORDER = '[data-testid="place-order-btn"]';
const SUMMARY = '[data-testid="cart-summary-panel"]';

/**
 * The summary card and its place-order button. The page has two buttons; the summary card's one shares its card with
 * the cart summary panel, so its nearest ancestor holding the panel holds no other button.
 */
function summaryCard(doc: Document): { card: Element; button: Element } | null {
  for (const btn of doc.querySelectorAll(PLACE_ORDER)) {
    let box = btn.parentElement;
    while (box && !box.querySelector(SUMMARY)) box = box.parentElement;
    if (box && box.querySelectorAll(PLACE_ORDER).length === 1) return { card: box, button: btn };
  }
  return null;
}

/** The summary card's place-order button, which the note goes right after. */
export function uberCheckoutAnchor(doc: Document): Element | null {
  return summaryCard(doc)?.button ?? null;
}

/**
 * The store name in the summary card's header: the card's first link above its place-order button, and in it the
 * Base Web label (`data-baseweb="typo-labelmedium"`). Uber's classes are hashed and the header has no data-testid,
 * so only the card structure and Base Web's component attribute are relied on. Null when it can't be read.
 */
export function uberCheckoutStoreName(doc: Document): string | null {
  const found = summaryCard(doc);
  if (!found) return null;
  const link = [...found.card.querySelectorAll('a')].find(
    (a) => a.compareDocumentPosition(found.button) & Node.DOCUMENT_POSITION_FOLLOWING,
  );
  const name = link?.querySelector('[data-baseweb="typo-labelmedium"]')?.textContent?.trim();
  return name ? name : null;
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
  /** at checkout: the latest draft read this visit (its store and cart); null until read */
  let checkoutDraft: { store: string; cart: UberCart } | null = null;
  /** whether the last checkoutId() call was for the checkout page (entering it reads at once) */
  let wasCheckout = false;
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

  const changed = (before: string, now: unknown) => {
    if (JSON.stringify(now) !== before) for (const cb of listeners) cb();
  };

  /** Read the cart of the store on screen now (at checkout: the latest draft); one read at a time. */
  async function read(): Promise<void> {
    const url = pageUrl();
    const store = uberStoreIdFromUrl(url);
    const atCheckout = !store && isUberCheckout(url);
    if (!store && !atCheckout) return;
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
        const json: unknown = await res.json();
        if (store) {
          const cart = cartFromDraftOrders(json, store);
          if (cart) {
            ok = true;
            const before = JSON.stringify(cache);
            cache = { store, cart };
            changed(before, cache);
          }
        } else {
          // Never guess: no clear latest draft means no store (and no note).
          const draft = latestDraft(json);
          ok = draft != null;
          const before = JSON.stringify(checkoutDraft);
          checkoutDraft = draft;
          changed(before, checkoutDraft);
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

  const waitMs = () => Math.max(0, lastReadAt + MIN_GAP_MS - Date.now(), pausedUntil - Date.now());

  /** A trigger reads once the 4 s gap and any failure pause are over; one pending read, never a queue. */
  function schedule() {
    if (timer !== undefined) return;
    timer = setTimeout(() => {
      timer = undefined;
      if (inFlight) triggerAfter = true;
      // A read that failed after this was armed starts a pause (or a read moved the gap): wait for it instead.
      else if (waitMs() > 0) schedule();
      else void read().catch(() => {});
    }, waitMs());
  }

  opts.pageChanges(() => {
    // Scrolling and lazy cards change the page all the time: only a new badge count or a closed dialog means the cart may have changed.
    const dialogNow = dialogOpen(doc);
    const closed = dialogWas && !dialogNow;
    dialogWas = dialogNow;
    const url = pageUrl();
    if ((uberStoreIdFromUrl(url) || isUberCheckout(url)) && (closed || badgeText() !== readBadge)) schedule();
    for (const cb of listeners) cb();
  });

  return {
    app: 'uber',
    storeId: uberStoreIdFromUrl,
    checkoutId(url) {
      const at = isUberCheckout(url);
      if (at !== wasCheckout) checkoutDraft = null; // a new visit starts unknown
      if (at && !wasCheckout) readNow(); // entering checkout counts as an entry
      wasCheckout = at;
      return at ? (checkoutDraft?.store ?? null) : null;
    },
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
    // Known only once a draft-orders read for this store succeeded: before that (or signed out) it's null, not [].
    readCart: () => currentCart()?.lines ?? null,
    readCartTotal: () => currentCart()?.totalCents ?? null,
    cards: readUberCards,
    widgetAnchor: () => null,
    dialogOpen,
    readCheckoutCart: () => (isUberCheckout(pageUrl()) ? (checkoutDraft?.cart.lines ?? null) : null),
    isCheckout: isUberCheckout,
    readCheckoutFees: readUberCheckoutFees,
    readCheckoutTotal: readUberCheckoutTotal,
    orderId: uberOrderId,
    checkoutAnchor: uberCheckoutAnchor,
    checkoutStoreName: uberCheckoutStoreName,
    checkoutPlace: 'after',
    onPageChange: (cb) => void listeners.push(cb),
  };
}
