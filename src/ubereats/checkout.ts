import { classifyLine, moneyCents, sumFees, type FeeLine } from '../checkoutLabels';
import type { CheckoutFees } from '../feeMemory';

const ROW_PREFIX = 'fare-breakdown-charge-badge-';
const LABEL_SUFFIX = '-label';

/** The fare breakdown's total in cents as shown (0 allowed), null when missing or unreadable. */
function uberTotalCents(doc: Document): number | null {
  const totalLabel = doc.querySelector('[data-testid="fare-breakdown-total-label"]');
  const totalBox = totalLabel?.parentElement?.cloneNode(true) as Element | undefined;
  if (!totalBox) return null;
  totalBox.querySelector('[data-testid="fare-breakdown-total-label"]')?.remove();
  return moneyCents(totalBox.textContent ?? '');
}

/** The checkout's total in cents, read even when the fee lines don't add up (tip, promo); null when unreadable or not positive. */
export function readUberCheckoutTotal(doc: Document): number | null {
  const cents = uberTotalCents(doc);
  return cents !== null && cents > 0 ? cents : null;
}

/**
 * The fee lines of Uber Eats' checkout fare breakdown (reads the page only). Each row is an amount element
 * `fare-breakdown-charge-badge-<slug>` with a label element `<same testid>-label`; labels are matched by comparing
 * attributes, never by building a selector from the slug (it holds umlauts and could hold quotes).
 * Null when a row has no label, an amount or the total is unreadable, or the lines fail the self-check (see sumFees).
 */
export function readUberCheckoutFees(doc: Document): CheckoutFees | null {
  const totalCents = uberTotalCents(doc);
  if (totalCents === null) return null;

  const byTestId = new Map<string, Element>();
  for (const el of doc.querySelectorAll(`[data-testid^="${ROW_PREFIX}"]`)) byTestId.set(el.getAttribute('data-testid')!, el);

  const lines: { kind: FeeLine; cents: number }[] = [];
  let member: boolean | null = null;
  for (const [testId, el] of byTestId) {
    if (testId.endsWith(LABEL_SUFFIX)) continue;
    const label = byTestId.get(testId + LABEL_SUFFIX)?.textContent?.trim();
    const cents = moneyCents(el.textContent ?? '');
    if (!label || cents === null) return null;
    if (/uber\s*one/i.test(label)) member = true;
    lines.push({ kind: classifyLine(label), cents });
  }
  return sumFees(lines, totalCents, member);
}
