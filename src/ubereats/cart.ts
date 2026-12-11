// The Uber Eats cart of one store, read from Uber's own draft-orders answer (getDraftOrdersByEaterUuidV1).
import { isObj } from '../json';

export interface UberCart {
  lines: { name: string; qty: number }[];
  /** sum of unit price × quantity in cents; null when any item lacks its unit price */
  totalCents: number | null;
}

/** Unit price in cents from `billingInfo.priceInfo.unitPrice.amountE5.low` (amount × 10⁵), else null. */
function unitCents(item: Record<string, unknown>): number | null {
  const bi = item.billingInfo;
  const pi = isObj(bi) ? bi.priceInfo : null;
  const up = isObj(pi) ? pi.unitPrice : null;
  const amt = isObj(up) ? up.amountE5 : null;
  const low = isObj(amt) ? amt.low : null;
  if (typeof low !== 'number' || !Number.isInteger(low) || low < 0) return null;
  if (isObj(amt) && amt.high !== undefined && amt.high !== 0) return null;
  return low / 1000;
}

/**
 * The cart of `storeUuid`: its unordered draft's items, merged by name. No draft → empty cart.
 * Null when the answer can't be read (never a guessed cart).
 */
export function cartFromDraftOrders(json: unknown, storeUuid: string): UberCart | null {
  const data = isObj(json) ? json.data : null;
  const drafts = isObj(data) ? data.draftOrders : null;
  if (!Array.isArray(drafts)) return null;
  const draft = drafts.find((d) => isObj(d) && d.restaurantUUID === storeUuid && (d.state === undefined || d.state === 'UNORDERED'));
  if (!isObj(draft)) return { lines: [], totalCents: null };
  const sc = draft.shoppingCart;
  const items = isObj(sc) ? sc.items : null;
  if (!Array.isArray(items)) return null;
  const qty = new Map<string, number>();
  let total: number | null = 0;
  for (const it of items) {
    if (!isObj(it) || typeof it.title !== 'string' || !it.title.trim()) return null;
    const q = it.quantity;
    if (typeof q !== 'number' || !Number.isInteger(q) || q <= 0) return null;
    const name = it.title.replace(/\s+/g, ' ').trim();
    qty.set(name, (qty.get(name) ?? 0) + q);
    const unit = unitCents(it);
    total = total == null || unit == null ? null : total + unit * q;
  }
  const lines = [...qty].map(([name, q]) => ({ name, qty: q }));
  return { lines, totalCents: lines.length ? (total == null ? null : Math.round(total)) : null };
}
