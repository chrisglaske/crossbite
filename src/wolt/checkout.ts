import { classifyLine, moneyCents, sumFees, type FeeLine } from '../checkoutLabels';
import type { CheckoutFees } from '../feeMemory';

export interface CheckoutLine {
  name: string;
  qty: number;
}

/** Venue slug from a Wolt checkout URL (…/restaurant|venue/<slug>/checkout), else null. */
export function checkoutSlugFromUrl(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.hostname !== 'wolt.com') return null;
  const m = u.pathname.match(/^\/[a-z]{2}\/[a-z]{3}\/[^/]+\/(?:restaurant|venue)\/([^/]+)\/checkout\/?$/);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]!);
  } catch {
    return null;
  }
}

/**
 * The cart lines on Wolt's checkout page, same-named lines summed in first-seen order.
 * Null when the list is missing, empty, or any line is unreadable (never a partial cart).
 */
export function readCheckoutCart(doc: Document): CheckoutLine[] | null {
  const items = doc.querySelectorAll('[data-test-id="OrderItemsList"] [data-test-id="CartItem"]');
  if (items.length === 0) return null;
  const byName = new Map<string, number>();
  for (const item of items) {
    const name = item.querySelector('[data-test-id="CartItemName"]')?.textContent?.trim();
    const rawQty = item.querySelector('[data-test-id="CartItemStepperValue"]')?.textContent?.trim() ?? '';
    if (!name || !/^\d+$/.test(rawQty)) return null;
    const qty = Number(rawQty);
    if (qty < 1) return null;
    byName.set(name, (byName.get(name) ?? 0) + qty);
  }
  return [...byName].map(([name, qty]) => ({ name, qty }));
}

/**
 * The "pay block" of Wolt's checkout Summary card: the child of the card that holds the Pay now button,
 * found by walking up from the button until the parent also holds the Total row. Null if either is missing.
 */
export function findSummaryAnchor(doc: Document): Element | null {
  const button = doc.querySelector('[data-test-id="SendOrderButton"]');
  if (!button || !doc.querySelector('[data-test-id="PricePickerTotalRow"]')) return null;
  for (let el: Element = button; el.parentElement; el = el.parentElement) {
    if (el.parentElement.querySelector('[data-test-id="PricePickerTotalRow"]')) return el;
  }
  return null;
}

/** The Summary card's total row in cents as shown (0 allowed), null when missing or unreadable. */
function woltTotalCents(doc: Document): number | null {
  const totalRow = doc.querySelector('[data-test-id="PricePickerTotalRow"]');
  return totalRow ? moneyCents(totalRow.textContent ?? '') : null;
}

/** The checkout's total in cents, read even when the fee lines don't add up (tip, promo); null when unreadable or not positive. */
export function readWoltCheckoutTotal(doc: Document): number | null {
  const cents = woltTotalCents(doc);
  return cents !== null && cents > 0 ? cents : null;
}

/**
 * The fee lines of Wolt's checkout Summary card (reads the page only). Struck-through regular prices (<del>) are
 * skipped. Null when a row or the total is unreadable or the lines don't pass the self-check (see sumFees).
 */
export function readWoltCheckoutFees(doc: Document): CheckoutFees | null {
  const totalCents = woltTotalCents(doc);
  if (totalCents === null) return null;
  const lines: { kind: FeeLine; cents: number }[] = [];
  for (const row of doc.querySelectorAll('[data-test-id="AmountRow"]')) {
    const label = row.querySelector('dt')?.textContent?.trim();
    const dd = row.querySelector('dd');
    if (!label || !dd) return null;
    const amount = dd.cloneNode(true) as Element;
    amount.querySelectorAll('del').forEach((d) => d.remove());
    const cents = moneyCents(amount.textContent ?? '');
    if (cents === null) return null;
    lines.push({ kind: classifyLine(label), cents });
  }
  return sumFees(lines, totalCents, doc.querySelector('[data-test-id="WoltPlusTextRow"]') !== null);
}
