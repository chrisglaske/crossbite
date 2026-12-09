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
