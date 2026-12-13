import { priceTextToCents } from './json';

export type FeeRange = { minCents: number; maxCents: number };

const MONEY = String.raw`(?:€\s*)?\d+(?:[.,]\d{1,2})?(?:\s*€)?`;
const RANGE = new RegExp(String.raw`^\s*(${MONEY})\s*[-–]\s*(${MONEY})\s*$`);
const SINGLE = new RegExp(String.raw`^\s*${MONEY}\s*$`);

/** "0 € Liefergebühr für 15 € oder mehr" / "€0 delivery fee on orders over €15" → 1500 */
export function freeDeliveryFromCents(label: string): number | null {
  const m =
    label.match(/für\s+(\d+(?:[.,]\d+)?)\s*€\s+oder mehr/) ??
    label.match(/orders over\s*€\s*(\d+(?:[.,]\d+)?)/i);
  return m ? Math.round(Number(m[1]!.replace(',', '.')) * 100) : null;
}

/**
 * Delivery fee on a restaurant list card or feed entry: one plain amount ("1,49 € Liefergebühr" → 149). A
 * conditional ("0 € Liefergebühr für 15 € oder mehr") or a range ("0 € - 1,29 €") is unknown (null), so free
 * delivery above a threshold never reads as free.
 */
export function listFeeCents(text: string): number | null {
  if (freeDeliveryFromCents(text) != null) return null;
  if ((text.match(/\d+(?:[.,]\d{1,2})?/g) ?? []).length !== 1) return null;
  return priceTextToCents(text);
}

/** Cents of a label that is exactly one price ("€1.29"), else null. */
export function singlePriceCents(label: string): number | null {
  return SINGLE.test(label) ? priceTextToCents(label) : null;
}

/** Delivery fee range implied by a platform label for an order of `itemsCents`; null when unknown. */
export function deliveryRange(label: string | undefined | null, itemsCents: number): FeeRange | null {
  if (!label) return null;
  const threshold = freeDeliveryFromCents(label);
  if (threshold != null) return itemsCents >= threshold ? { minCents: 0, maxCents: 0 } : null;
  const range = label.match(RANGE);
  if (range) {
    const min = priceTextToCents(range[1]!);
    const max = priceTextToCents(range[2]!);
    return min == null || max == null ? null : { minCents: min, maxCents: max };
  }
  const bare = label.replace(/liefergeb(?:ü|ue)hr|lieferkosten|lieferung|delivery\s+fee|delivery/gi, ' ').trim();
  const p = singlePriceCents(bare);
  return p == null ? null : { minCents: p, maxCents: p };
}

/** Order value from which Wolt+ members get free delivery (what Wolt showed; a guess until a checkout confirms it). */
export const WOLT_PLUS_FREE_FROM_CENTS = 1200;

export interface DeliveryPick {
  range: FeeRange | null;
  /** false when €0 is a guess or the venue's own fee is unknown */
  exact: boolean;
  basis: 'venue' | 'member-learned' | 'member-guess';
}

/**
 * Members get free delivery above a threshold. Applies only when member === true and the venue's own fee is a
 * range starting at 0 (or unknown, e.g. Wolt on an Uber page). A member checkout that paid delivery at or above
 * this subtotal rules €0 out. Otherwise a member checkout with €0 delivery at or below this subtotal counts
 * (exact only when the venue range starts at 0 and that checkout reached `guessFromCents`, since a smaller one
 * may have been a venue promo); else €0 is guessed from `guessFromCents` unless a member checkout paid delivery
 * at or above it; else the venue's range stays.
 */
export function memberDelivery(
  range: FeeRange | null,
  member: boolean | null,
  subtotalCents: number,
  memberObs: { subtotalCents: number; deliveryCents: number }[],
  guessFromCents: number | null,
): DeliveryPick {
  const venue: DeliveryPick = { range, exact: true, basis: 'venue' };
  if (member !== true) return venue;
  if (range && (range.minCents === range.maxCents || range.minCents > 0)) return venue;
  if (memberObs.some((o) => o.deliveryCents > 0 && o.subtotalCents >= subtotalCents)) return venue;
  const free = { minCents: 0, maxCents: 0 };
  const learned = memberObs.filter((o) => o.deliveryCents === 0 && o.subtotalCents <= subtotalCents);
  if (learned.length) {
    const confirmed = guessFromCents == null || learned.some((o) => o.subtotalCents >= guessFromCents);
    return { range: free, exact: range != null && confirmed, basis: 'member-learned' };
  }
  // a member who paid delivery at or above the guessed threshold shows the guess is wrong for them
  const disproved = guessFromCents != null && memberObs.some((o) => o.deliveryCents > 0 && o.subtotalCents >= guessFromCents);
  if (guessFromCents != null && !disproved && subtotalCents >= guessFromCents) return { range: free, exact: false, basis: 'member-guess' };
  return venue;
}
