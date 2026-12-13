// Prices a cart on both apps all-in: item deals and the single best reached cart deal are subtracted; the delivery
// fee and each app's service and small-order fees (learned from checkouts, a starting guess until then) are added.
// Members get €0 delivery above the free-delivery threshold (learned from their checkouts, else guessed for Wolt+),
// unless the venue's own label names a free-delivery threshold. Cart quantities count every unit, free ones included (Wolt "2x hinzufügen, 1 bezahlen":
// qty 2 → pay 1). Free extras are hints, never counted as money.
import type { CartDeal, Deal, MenuItem } from './model';
import type { App, Comparison } from './compare';
import { deliveryRange, freeDeliveryFromCents, memberDelivery, WOLT_PLUS_FREE_FROM_CENTS, type DeliveryPick, type FeeRange } from './fees';
import { EMPTY_MEMORY, type FeeMemory } from './feeMemory';
import { estimateService, estimateSmallOrder, observationsFor, startingService, type Estimate } from './feeEstimate';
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
  /** false when the delivery is a member estimate (guessed €0, or learned €0 while the venue's fee is unknown) */
  deliveryExact: boolean;
  /** where the delivery figure comes from */
  deliveryBasis: DeliveryPick['basis'];
  /** service fee at this subtotal; exact when backed by checkouts */
  service: Estimate;
  /** small-order fee at this subtotal; exact when backed by checkouts or the app's threshold */
  smallOrder: Estimate;
  /** items after all deals + delivery + service + small-order fee; null when delivery is unknown */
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
  /** exact: both apps use the same name; close: a confident match under a different name; missing: no match */
  match: 'exact' | 'close' | 'missing';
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
  /** false when the all-in difference is a minimum over fee ranges or rests on a fee estimate */
  exact: boolean;
  /** all-in only: at least one service or small-order fee is an estimate (not yet learned from a checkout), or a member's delivery is an estimate */
  approx: boolean;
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
export function cartSaving(cart: CartPrice): {
  verdict: CartPrice['verdict'];
  savingsCents: number;
  exact: boolean;
  basis: 'all-in' | 'items';
  approx: boolean;
} {
  if (cart.verdict === 'empty' || cart.verdict === 'incomplete') {
    return { verdict: cart.verdict, savingsCents: 0, exact: cart.exact, basis: cart.basis, approx: cart.approx };
  }
  if (cart.basis === 'items') {
    const d = itemsDiffCents(cart);
    return { verdict: d < 0 ? 'uber' : d > 0 ? 'wolt' : 'same', savingsCents: d === 0 ? 0 : -d, exact: true, basis: 'items', approx: false };
  }
  return { verdict: cart.verdict, savingsCents: -cart.diffCents, exact: cart.exact, basis: 'all-in', approx: cart.approx };
}

/**
 * Wolt on an Uber page for a remembered Wolt+ member: `range` is Wolt's fee for non-members. Below the Wolt+
 * free-delivery threshold a member pays that fee, so count it as an estimate; from the threshold on, the member
 * rule decides as it does without a readable fee. Where that rule has no answer, the quote stays as an estimate.
 */
function quotedMemberDelivery(
  range: FeeRange | null,
  sub: number,
  memberObs: { subtotalCents: number; deliveryCents: number }[],
  guessFrom: number | null,
): DeliveryPick {
  const quoted: DeliveryPick = { range, exact: false, basis: 'venue' };
  if (guessFrom == null || sub < guessFrom) return quoted;
  const member = memberDelivery(null, true, sub, memberObs, guessFrom);
  return member.range ? member : quoted;
}

export function priceCart(
  cart: { name: string; qty: number }[],
  comparison: Comparison,
  pageTotalCents: number | null = null,
  memory: FeeMemory = EMPTY_MEMORY,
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
      rows.push({ name: line.name, qty: line.qty, woltCents: home === 'wolt' ? homeCents : null, uberCents: home === 'uber' ? homeCents : null, match: 'missing' });
      continue;
    }
    rows.push({
      name: line.name,
      qty: line.qty,
      woltCents: (m.wolt.originalPriceCents ?? m.wolt.priceCents) * line.qty,
      uberCents: (m.uber.originalPriceCents ?? m.uber.priceCents) * line.qty,
      match: normalizeName(m.wolt.name) === normalizeName(m.uber.name) ? 'exact' : 'close',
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

  const finish = (app: App, s: (typeof sides)['wolt'], v: Comparison['wolt']): CartSide => {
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
    const sub = s.sum - cartDealCents;
    const label = v.deliveryFee?.label;
    const range = deliveryRange(label, sub);
    // the venue's own free-delivery threshold wins over the member rule
    const memberObs = observationsFor(memory, app, true);
    const guessFrom = app === 'wolt' ? WOLT_PLUS_FREE_FROM_CENTS : null;
    const pick: DeliveryPick =
      label && freeDeliveryFromCents(label) != null
        ? { range, exact: true, basis: 'venue' }
        : v.deliveryFeeQuotedForNonMember && v.hasMembership === true
          ? quotedMemberDelivery(range, sub, memberObs, guessFrom)
          : memberDelivery(range, v.hasMembership, sub, memberObs, guessFrom);
    const delivery = pick.range;
    const freeFrom = v.smallOrderFreeFromCents ?? null;
    const obs = observationsFor(memory, app, v.hasMembership);
    const service = estimateService(obs, sub, startingService(app, v, sub), freeFrom);
    const smallOrder = estimateSmallOrder(obs, sub, freeFrom);
    const base = sub + service.cents + smallOrder.cents;
    return {
      regularCents: s.regular,
      itemDealCents: s.regular - s.sum,
      cartDealCents,
      delivery,
      deliveryExact: pick.exact,
      deliveryBasis: pick.basis,
      service,
      smallOrder,
      pay: delivery && { minCents: base + delivery.minCents, maxCents: base + delivery.maxCents },
      itemsCents: s.sum,
      hints: s.hints,
      cartDeals,
      appliedItemDeals: s.applied,
      bestCartDeal,
    };
  };
  const wolt = finish('wolt', sides.wolt, comparison.wolt);
  const uber = finish('uber', sides.uber, comparison.uber);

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
  const approx =
    basis === 'all-in' &&
    (![wolt.service, wolt.smallOrder, uber.service, uber.smallOrder].every((e) => e.exact) || !wolt.deliveryExact || !uber.deliveryExact);
  if (approx) exact = false;
  const verdict: CartPrice['verdict'] =
    cart.length === 0 ? 'empty' : missing.length ? 'incomplete' : diffCents < 0 ? 'uber' : diffCents > 0 ? 'wolt' : 'same';
  return { wolt, uber, missing, lines: cart.length, verdict, diffCents, basis, exact, approx, pageTotalCents, rows };
}
