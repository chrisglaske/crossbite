// Prices a cart on both apps all-in: item deals, the single best reached cart deal and the delivery fee are
// subtracted/added. Cart quantities count every unit, free ones included (Wolt "2x hinzufügen, 1 bezahlen":
// qty 2 → pay 1). Free extras are hints, never counted as money.
import type { CartDeal, Deal, MenuItem } from './model';
import type { Comparison } from './compare';
import { deliveryRange, type FeeRange } from './fees';
import { normalizeName } from './match/normalize';

export interface LinePrice {
  paidCents: number;
  /** units of this item you could still add for free */
  freeHint: number;
}

const dealApplies = (memberOnly: string | null, hasMembership: boolean | null) => memberOnly == null || hasMembership === true;

export function priceLine(item: MenuItem, qty: number, hasMembership: boolean | null): LinePrice {
  const deal = item.deal;
  if (deal && !dealApplies(deal.memberOnly, hasMembership)) {
    // price without the member-only deal
    return { paidCents: (item.originalPriceCents ?? item.priceCents) * qty, freeHint: 0 };
  }
  if (deal?.kind === 'buyXgetY') {
    const group = deal.buy + deal.get;
    const groups = Math.floor(qty / group);
    const freeGroups = deal.maxUses != null ? Math.min(groups, deal.maxUses) : groups;
    const paidUnits = qty - freeGroups * deal.get;
    const rest = qty % group;
    const more = deal.maxUses == null || groups < deal.maxUses;
    return { paidCents: paidUnits * item.priceCents, freeHint: more && rest >= deal.buy ? group - rest : 0 };
  }
  return { paidCents: item.priceCents * qty, freeHint: 0 };
}

/** Progress towards whole-cart deals ("20% Rabatt ab 25€ Warenkorb"), measured against the items after item deals. */
export function cartDealStatus(
  totalCents: number,
  deals: CartDeal[],
  hasMembership: boolean | null,
): { deal: CartDeal; addCents: number }[] {
  return deals
    .filter((d) => dealApplies(d.memberOnly, hasMembership))
    .map((deal) => ({ deal, addCents: Math.max(0, deal.minTotalCents - totalCents) }));
}

/** Whether the best reached cart deal is subtracted from the price. */
export const SUBTRACT_CART_DEALS = true;

export interface CartSide {
  /** matched items at regular price (before any deal) */
  regularCents: number;
  /** saved by item deals */
  itemDealCents: number;
  /** saved by the single best reached cart deal */
  cartDealCents: number;
  /** delivery fee after deals; null when unknown */
  delivery: FeeRange | null;
  /** items after all deals + delivery; null when delivery is unknown */
  pay: FeeRange | null;
  /** items after item deals, before cart deals and delivery */
  itemsCents: number;
  hints: { name: string; free: number }[];
  /** addCents 0 = reached */
  cartDeals: { deal: CartDeal; addCents: number }[];
  /** item deals that actually saved money on matched lines (deduped by kind and size; 'other' excluded) */
  appliedItemDeals: Deal[];
  /** the cart deal that was subtracted; null when none was reached or cart deals aren't subtracted */
  bestCartDeal: CartDeal | null;
}

export interface CartRow {
  name: string;
  qty: number;
  /** regular price × qty, before deals; null when the line is a home-Uber line with no Wolt match (and, on a Wolt home, when the item isn't on the Wolt menu) */
  woltCents: number | null;
  /** regular price × qty, before deals; null when the line is a home-Wolt line with no Uber Eats match */
  uberCents: number | null;
}

export interface CartPrice {
  wolt: CartSide;
  uber: CartSide;
  /** cart items (home-app names) with no confident match on the other app */
  missing: string[];
  lines: number;
  verdict: 'uber' | 'wolt' | 'same' | 'incomplete' | 'empty';
  /** uber − wolt: guaranteed minimum difference when basis is 'all-in', else on items after item deals */
  diffCents: number;
  basis: 'all-in' | 'items';
  /** false when the all-in difference is a minimum over fee ranges */
  exact: boolean;
  /** the home app's own cart button total, for reference (includes options the panel doesn't price) */
  pageTotalCents: number | null;
  /** one row per cart line, in cart order, missing lines included */
  rows: CartRow[];
}

/** Items after every deal, before delivery: the figure the items-only form compares, so its table adds up. */
export const itemsTotal = (s: CartSide) => s.itemsCents - s.cartDealCents;

/** uber − wolt on items after every deal (item and cart deals). */
export const itemsDiffCents = (cart: CartPrice) => itemsTotal(cart.uber) - itemsTotal(cart.wolt);

/** The one saving figure the widget and the checkout note both show. */
export function cartSaving(cart: CartPrice): { verdict: CartPrice['verdict']; savingsCents: number; exact: boolean; basis: 'all-in' | 'items' } {
  if (cart.verdict === 'empty' || cart.verdict === 'incomplete') return { verdict: cart.verdict, savingsCents: 0, exact: cart.exact, basis: cart.basis };
  if (cart.basis === 'items') {
    const d = itemsDiffCents(cart);
    return { verdict: d < 0 ? 'uber' : d > 0 ? 'wolt' : 'same', savingsCents: d === 0 ? 0 : -d, exact: true, basis: 'items' };
  }
  return { verdict: cart.verdict, savingsCents: -cart.diffCents, exact: cart.exact, basis: 'all-in' };
}

export function priceCart(
  cart: { name: string; qty: number }[],
  comparison: Comparison,
  pageTotalCents: number | null = null,
): CartPrice {
  const home = comparison.home;
  const byName = new Map(comparison.matches.filter((m) => m.status === 'match').map((m) => [normalizeName(m[home].name), m]));
  const byHomeName = new Map<string, MenuItem>();
  for (const i of comparison[home].items) {
    const k = normalizeName(i.name);
    if (!byHomeName.has(k)) byHomeName.set(k, i);
  }
  const rows: CartRow[] = [];
  const sides = {
    wolt: { regular: 0, sum: 0, hints: [] as CartSide['hints'], applied: [] as Deal[] },
    uber: { regular: 0, sum: 0, hints: [] as CartSide['hints'], applied: [] as Deal[] },
  };
  const missing: string[] = [];

  for (const line of cart) {
    const m = byName.get(normalizeName(line.name));
    if (!m) {
      missing.push(line.name);
      const h = byHomeName.get(normalizeName(line.name));
      const homeCents = h ? (h.originalPriceCents ?? h.priceCents) * line.qty : null;
      rows.push({ name: line.name, qty: line.qty, woltCents: home === 'wolt' ? homeCents : null, uberCents: home === 'uber' ? homeCents : null });
      continue;
    }
    rows.push({
      name: line.name,
      qty: line.qty,
      woltCents: (m.wolt.originalPriceCents ?? m.wolt.priceCents) * line.qty,
      uberCents: (m.uber.originalPriceCents ?? m.uber.priceCents) * line.qty,
    });
    for (const [side, it, member] of [
      ['wolt', m.wolt, comparison.wolt.hasMembership],
      ['uber', m.uber, comparison.uber.hasMembership],
    ] as const) {
      const p = priceLine(it, line.qty, member);
      const regular = (it.originalPriceCents ?? it.priceCents) * line.qty;
      sides[side].regular += regular;
      sides[side].sum += p.paidCents;
      const d = it.deal;
      if (d && d.kind !== 'other' && p.paidCents < regular) {
        const same = (x: Deal) =>
          x.kind === d.kind && (d.kind === 'percent' ? x.kind === 'percent' && x.percent === d.percent : x.kind === 'buyXgetY' && x.buy === d.buy && x.get === d.get);
        if (!sides[side].applied.some(same)) sides[side].applied.push(d);
      }
      if (p.freeHint > 0) sides[side].hints.push({ name: line.name, free: p.freeHint });
    }
  }

  const finish = (s: (typeof sides)['wolt'], v: Comparison['wolt']): CartSide => {
    const cartDeals = cartDealStatus(s.sum, v.cartDeals ?? [], v.hasMembership);
    const saving = (d: CartDeal) => d.amountOffCents ?? Math.round((s.sum * (d.percent ?? 0)) / 100);
    let bestCartDeal: CartDeal | null = null;
    let best = 0;
    if (SUBTRACT_CART_DEALS) {
      for (const c of cartDeals) {
        if (c.addCents === 0 && saving(c.deal) > best) {
          best = saving(c.deal);
          bestCartDeal = c.deal;
        }
      }
    }
    const cartDealCents = Math.min(s.sum, best);
    const delivery = deliveryRange(v.deliveryFee?.label, s.sum - cartDealCents);
    const base = s.sum - cartDealCents;
    return {
      regularCents: s.regular,
      itemDealCents: s.regular - s.sum,
      cartDealCents,
      delivery,
      pay: delivery && { minCents: base + delivery.minCents, maxCents: base + delivery.maxCents },
      itemsCents: s.sum,
      hints: s.hints,
      cartDeals,
      appliedItemDeals: s.applied,
      bestCartDeal,
    };
  };
  const wolt = finish(sides.wolt, comparison.wolt);
  const uber = finish(sides.uber, comparison.uber);

  let basis: CartPrice['basis'] = 'items';
  let diffCents = uber.itemsCents - wolt.itemsCents;
  let exact = true;
  if (wolt.pay && uber.pay) {
    const single = (r: FeeRange) => r.minCents === r.maxCents;
    const allSame = wolt.pay.minCents === wolt.pay.maxCents && uber.pay.minCents === uber.pay.maxCents && wolt.pay.minCents === uber.pay.minCents;
    const decided =
      uber.pay.maxCents < wolt.pay.minCents ? uber.pay.maxCents - wolt.pay.minCents
      : wolt.pay.maxCents < uber.pay.minCents ? uber.pay.minCents - wolt.pay.maxCents
      : allSame ? 0
      : null;
    if (decided != null) {
      basis = 'all-in';
      diffCents = decided;
      exact = single(wolt.pay) && single(uber.pay);
    }
  }
  const verdict: CartPrice['verdict'] =
    cart.length === 0 ? 'empty' : missing.length ? 'incomplete' : diffCents < 0 ? 'uber' : diffCents > 0 ? 'wolt' : 'same';
  return { wolt, uber, missing, lines: cart.length, verdict, diffCents, basis, exact, pageTotalCents, rows };
}
