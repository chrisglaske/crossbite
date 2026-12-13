import { describe, expect, it } from 'vitest';
import { cartDealStatus, cartSaving, priceCart, priceLine } from '../src/deals';
import { buildComparison } from '../src/compare';
import type { CartDeal, Deal, MenuItem, Venue } from '../src/model';
import type { Observation } from '../src/feeMemory';
import { similarity } from '../src/match/normalize';

let n = 0;
const item = (name: string, priceCents: number, deal?: Deal, originalPriceCents?: number): MenuItem => ({
  id: `i${n++}`,
  name,
  priceCents,
  available: true,
  ...(deal ? { deal } : {}),
  ...(originalPriceCents != null ? { originalPriceCents } : {}),
});
const bogo = (memberOnly: Deal['memberOnly'] = null): Deal => ({ kind: 'buyXgetY', buy: 1, get: 1, label: '2 für 1', memberOnly });

const venue = (platform: Venue['platform'], items: MenuItem[], extra: Partial<Venue> = {}): Venue => ({
  platform,
  id: platform,
  name: 'X',
  brand: 'X',
  url: 'https://x',
  address: '',
  lat: 52.46,
  lon: 13.32,
  items,
  promotions: [],
  deliveryFee: null,
  hasMembership: true,
  ...extra,
});
const compare = (w: MenuItem[], u: MenuItem[], we: Partial<Venue> = {}, ue: Partial<Venue> = {}) =>
  buildComparison(venue('wolt', w, we), venue('ubereats', u, ue), { distanceKm: 0, ambiguous: false }, null, { lat: 52.46, lon: 13.32 });

describe('priceLine', () => {
  it('plain line', () => {
    expect(priceLine(item('Big Mac', 799), 2, true)).toEqual({ paidCents: 1598, freeHint: 0 });
  });

  it('buyXgetY pays for odd units and hints the free one', () => {
    const it = item('Falafel Sandwich', 700, bogo());
    expect(priceLine(it, 1, null)).toEqual({ paidCents: 700, freeHint: 1 });
    expect(priceLine(it, 2, null)).toEqual({ paidCents: 700, freeHint: 0 });
    expect(priceLine(it, 3, null)).toEqual({ paidCents: 1400, freeHint: 1 });
    expect(priceLine(it, 4, null)).toEqual({ paidCents: 1400, freeHint: 0 });
  });

  it('buyXgetY with maxUses caps the free groups per line', () => {
    const it = item('Nuggets', 1049, { kind: 'buyXgetY', buy: 1, get: 1, label: 'x', memberOnly: null, maxUses: 1 });
    expect(priceLine(it, 4, null).paidCents).toBe(3 * 1049);
    expect(priceLine(it, 2, null).paidCents).toBe(1049);
    expect(priceLine(it, 3, null)).toEqual({ paidCents: 2 * 1049, freeHint: 0 });
    expect(priceLine(it, 1, null)).toEqual({ paidCents: 1049, freeHint: 1 });
    const unlimited = item('Nuggets', 1049, bogo());
    expect(priceLine(unlimited, 4, null).paidCents).toBe(2 * 1049);
  });

  it('percent line uses the price now', () => {
    const it = item('Baba Teller', 1920, { kind: 'percent', percent: 20, label: '20%', memberOnly: null }, 2400);
    expect(priceLine(it, 1, null)).toEqual({ paidCents: 1920, freeHint: 0 });
  });

  it('skips member-only deals without membership', () => {
    const it = item('Falafel Sandwich', 700, bogo('wolt_plus'));
    expect(priceLine(it, 2, null)).toEqual({ paidCents: 1400, freeHint: 0 });
    expect(priceLine(it, 2, true)).toEqual({ paidCents: 700, freeHint: 0 });
    const pct = item('Baba Teller', 1920, { kind: 'percent', percent: 20, label: '20%', memberOnly: 'uber_one' }, 2400);
    expect(priceLine(pct, 1, false).paidCents).toBe(2400);
  });
});

describe('cartDealStatus', () => {
  const d: CartDeal = { label: '20% Rabatt ab 25€ Warenkorb', percent: 20, amountOffCents: null, minTotalCents: 2500, memberOnly: 'wolt_plus' };

  it('says how much is missing, or that it is reached', () => {
    expect(cartDealStatus(1920, [d], true)).toEqual([{ deal: d, addCents: 580 }]);
    expect(cartDealStatus(2620, [d], true)).toEqual([{ deal: d, addCents: 0 }]);
  });

  it('leaves out member-only deals without membership', () => {
    expect(cartDealStatus(3000, [d], null)).toEqual([]);
  });
});

describe('priceCart', () => {
  it('lists every cart line with its regular price on both apps', () => {
    const c = compare(
      [item('Big Mac', 799, undefined, 899), item('Nur Wolt', 300)],
      [item('Big Mac', 699)],
    );
    const p = priceCart([{ name: 'Big Mac', qty: 2 }, { name: 'Nur Wolt', qty: 1 }, { name: 'Ghost', qty: 1 }], c);
    expect(p.rows).toEqual([
      { name: 'Big Mac', qty: 2, woltCents: 1798, uberCents: 1398, match: 'exact' },
      { name: 'Nur Wolt', qty: 1, woltCents: 300, uberCents: null, match: 'missing' },
      { name: 'Ghost', qty: 1, woltCents: null, uberCents: null, match: 'missing' },
    ]);
    expect(p.wolt.regularCents).toBe(1798);
  });

  it('notes a free extra when totals are the same', () => {
    const c = compare([item('Big Mac®', 999)], [item('Big Mac', 999, bogo())]);
    expect(priceCart([{ name: 'Big Mac®', qty: 1 }], c)).toMatchObject({
      verdict: 'same',
      diffCents: 0,
      wolt: { itemsCents: 999, hints: [] },
      uber: { itemsCents: 999, hints: [{ name: 'Big Mac®', free: 1 }] },
      missing: [],
      lines: 1,
    });
  });

  it('picks the cheaper total', () => {
    const c = compare([item('Big Mac®', 999)], [item('Big Mac', 999, bogo())]);
    expect(priceCart([{ name: 'Big Mac®', qty: 2 }], c)).toMatchObject({ verdict: 'uber', diffCents: -999 });
  });

  it('reports cart-level progress and subtracts the deal', () => {
    const wd: CartDeal = { label: '20% ab 25€', percent: 20, amountOffCents: null, minTotalCents: 2500, memberOnly: 'wolt_plus' };
    const c = compare([item('Baba Teller', 1500)], [item('Baba Teller', 1400)], { cartDeals: [wd] });
    const p = priceCart([{ name: 'Baba Teller', qty: 2 }], c);
    expect(p.wolt).toMatchObject({ itemsCents: 3000, cartDealCents: 600, cartDeals: [{ deal: wd, addCents: 0 }] });
    expect(p).toMatchObject({ verdict: 'uber', diffCents: -200, basis: 'items' });
  });

  describe('cartSaving', () => {
    it('uses the widget figure (after Wolt cart deals) for the items-only basis', () => {
      const wd: CartDeal = { label: '20% ab 25€', percent: 20, amountOffCents: null, minTotalCents: 2500, memberOnly: 'wolt_plus' };
      const c = compare([item('Baba Teller', 1500)], [item('Baba Teller', 1400)], { cartDeals: [wd] });
      const p = priceCart([{ name: 'Baba Teller', qty: 2 }], c);
      expect(p.verdict).toBe('uber');
      expect(cartSaving(p)).toEqual({ verdict: 'wolt', savingsCents: -400, exact: true, basis: 'items', approx: false });
    });

    it('reports an items-only Uber win as a positive saving, and a tie as same', () => {
      const c = compare([item('Big Mac', 999)], [item('Big Mac', 949)]);
      expect(cartSaving(priceCart(one('Big Mac'), c))).toEqual({ verdict: 'uber', savingsCents: 50, exact: true, basis: 'items', approx: false });
      const t = compare([item('Big Mac', 999)], [item('Big Mac', 999)]);
      expect(cartSaving(priceCart(one('Big Mac'), t))).toMatchObject({ verdict: 'same', savingsCents: 0, basis: 'items' });
    });

    it('keeps the all-in verdict, difference, exactness and approx flag', () => {
      const c = compare([item('Pizza', 1500)], [item('Pizza', 1000)], { deliveryFee: fee('€1.99') }, { deliveryFee: fee('€0.99 - €2.99') });
      const p = priceCart(one('Pizza'), c);
      expect(p.basis).toBe('all-in');
      expect(cartSaving(p)).toEqual({ verdict: 'uber', savingsCents: 400, exact: false, basis: 'all-in', approx: true });
    });

    it('passes incomplete and empty carts through', () => {
      const c = compare([item('Big Mac', 999), item('Ayran', 300)], [item('Big Mac', 949)]);
      expect(cartSaving(priceCart([{ name: 'Big Mac', qty: 1 }, { name: 'Ayran', qty: 2 }], c))).toMatchObject({ verdict: 'incomplete', savingsCents: 0 });
      expect(cartSaving(priceCart([], compare([], [])))).toMatchObject({ verdict: 'empty', savingsCents: 0 });
    });
  });

  it('marks missing items incomplete', () => {
    const c = compare([item('Big Mac', 999), item('Ayran', 300)], [item('Big Mac', 949)]);
    expect(priceCart([{ name: 'Big Mac', qty: 1 }, { name: 'Ayran', qty: 2 }], c)).toMatchObject({
      verdict: 'incomplete',
      missing: ['Ayran'],
      wolt: { itemsCents: 999 },
      uber: { itemsCents: 949 },
      diffCents: -50,
    });
  });

  it('does not use possible matches', () => {
    const c = compare([item('Hamburger Royal TS', 1019)], [item('Hamburger Royal Käse', 900)]);
    expect(priceCart([{ name: 'Hamburger Royal TS', qty: 1 }], c)).toMatchObject({ verdict: 'incomplete', missing: ['Hamburger Royal TS'] });
  });

  it('empty cart', () => {
    expect(priceCart([], compare([], [])).verdict).toBe('empty');
  });

  const cd = (o: Partial<CartDeal>): CartDeal => ({ label: 'deal', percent: null, amountOffCents: null, minTotalCents: 0, memberOnly: null, ...o });
  const fee = (label: string) => ({ feeCents: null, minOrderCents: null, label });
  const one = (name: string) => [{ name, qty: 1 }];

  it('subtracts the best reached cart deal only', () => {
    const deals = [cd({ percent: 20, minTotalCents: 2000 }), cd({ amountOffCents: 500, minTotalCents: 2000 })];
    const c = compare([item('Pizza', 3000)], [item('Pizza', 3000)], { cartDeals: deals });
    expect(priceCart(one('Pizza'), c).wolt.cartDealCents).toBe(600);
  });

  it('measures cart-deal thresholds after item deals', () => {
    const d = cd({ percent: 10, minTotalCents: 2500 });
    const c = compare([item('Falafel', 1300, bogo())], [item('Falafel', 1300)], { cartDeals: [d] });
    const p = priceCart([{ name: 'Falafel', qty: 2 }], c);
    expect(p.wolt).toMatchObject({ itemsCents: 1300, cartDealCents: 0, cartDeals: [{ deal: d, addCents: 1200 }] });
  });

  it('member-only cart deal needs membership', () => {
    const d = cd({ percent: 20, minTotalCents: 1000, memberOnly: 'wolt_plus' });
    const c = compare([item('Pizza', 2000)], [item('Pizza', 2000)], { cartDeals: [d], hasMembership: false });
    expect(priceCart(one('Pizza'), c).wolt.cartDealCents).toBe(0);
    const c2 = compare([item('Pizza', 2000)], [item('Pizza', 2000)], { cartDeals: [d], hasMembership: true });
    expect(priceCart(one('Pizza'), c2).wolt.cartDealCents).toBe(400);
  });

  it('adds a fixed delivery fee and drops it at the free threshold', () => {
    const c = compare(
      [item('Pizza', 1000)],
      [item('Pizza', 1000)],
      { deliveryFee: fee('€1.99') },
      { deliveryFee: fee('€0 delivery fee on orders over €10') },
    );
    const p = priceCart(one('Pizza'), c);
    // + the €1.49 member service-fee guess on each side, so the total is approximate
    expect(p.wolt).toMatchObject({ delivery: { minCents: 199, maxCents: 199 }, pay: { minCents: 1348, maxCents: 1348 } });
    expect(p.uber).toMatchObject({ delivery: { minCents: 0, maxCents: 0 }, pay: { minCents: 1149, maxCents: 1149 } });
    expect(p).toMatchObject({ basis: 'all-in', verdict: 'uber', diffCents: -199, exact: false, approx: true });
  });

  it('falls back to items-only basis when a fee is unknown', () => {
    const c = compare([item('Pizza', 1000)], [item('Pizza', 900)], { deliveryFee: fee('€1.99') }, { deliveryFee: fee('€0 delivery fee on orders over €15') });
    const p = priceCart(one('Pizza'), c);
    expect(p.uber.pay).toBeNull();
    expect(p).toMatchObject({ basis: 'items', diffCents: -100, exact: true });
  });

  it('all-in with a range when the winner holds at both ends, reporting the minimum difference, exact false', () => {
    const c = compare([item('Pizza', 1500)], [item('Pizza', 1000)], { deliveryFee: fee('€1.99') }, { deliveryFee: fee('€0.99 - €2.99') });
    const p = priceCart(one('Pizza'), c);
    expect(p).toMatchObject({ basis: 'all-in', verdict: 'uber', diffCents: 1000 + 299 - (1500 + 199), exact: false });
  });

  it('items basis when a fee range could flip the winner', () => {
    const c = compare([item('Pizza', 1000)], [item('Pizza', 900)], { deliveryFee: fee('€1.99') }, { deliveryFee: fee('€0.99 - €3.99') });
    const p = priceCart(one('Pizza'), c);
    expect(p).toMatchObject({ basis: 'items', verdict: 'uber', diffCents: -100, exact: true });
  });

  it('regular + itemDeal reconstruct items', () => {
    const pct = item('Baba', 1920, { kind: 'percent', percent: 20, label: '20%', memberOnly: null }, 2400);
    const c = compare([pct, item('Falafel', 700, bogo())], [item('Baba', 2400), item('Falafel', 700)]);
    const p = priceCart([{ name: 'Baba', qty: 2 }, { name: 'Falafel', qty: 2 }], c);
    expect(p.wolt).toMatchObject({ regularCents: 4800 + 1400, itemDealCents: 960 + 700, itemsCents: 4800 + 1400 - 1660 });
    expect(p.wolt.regularCents - p.wolt.itemDealCents).toBe(p.wolt.itemsCents);
  });

  it('all-in Wolt win with ranges reports the minimum difference, exact false', () => {
    const c = compare([item('Pizza', 1000)], [item('Pizza', 1500)], { deliveryFee: fee('€0.99 - €1.99') }, { deliveryFee: fee('€0.99 - €1.99') });
    const p = priceCart(one('Pizza'), c);
    expect(p).toMatchObject({ basis: 'all-in', verdict: 'wolt', exact: false });
    expect(p.diffCents).toBe(p.uber.pay!.minCents - p.wolt.pay!.maxCents);
    expect(p.diffCents).toBe(400);
  });

  it('all-in same when all four pay values are equal', () => {
    const c = compare([item('Pizza', 1000)], [item('Pizza', 1000)], { deliveryFee: fee('€1.99') }, { deliveryFee: fee('€1.99') });
    expect(priceCart(one('Pizza'), c)).toMatchObject({ basis: 'all-in', verdict: 'same', diffCents: 0, exact: false, approx: true });
  });

  it('touching ranges fall back to the items basis', () => {
    const c = compare([item('Pizza', 1000)], [item('Pizza', 800)], { deliveryFee: fee('€1.00 - €2.00') }, { deliveryFee: fee('€1.00 - €3.00') });
    const p = priceCart(one('Pizza'), c);
    expect(p.uber.pay!.maxCents).toBe(p.wolt.pay!.minCents);
    expect(p).toMatchObject({ basis: 'items', verdict: 'uber', diffCents: -200, exact: true });
  });

  it('never saves more than the items total', () => {
    const d = cd({ amountOffCents: 5000, minTotalCents: 1000 });
    const c = compare([item('Pizza', 3000)], [item('Pizza', 3000)], { cartDeals: [d], deliveryFee: fee('€1.99') });
    const p = priceCart(one('Pizza'), c);
    expect(p.wolt.cartDealCents).toBe(3000);
    expect(p.wolt.pay).toEqual({ minCents: 199 + 149, maxCents: 199 + 149 });
  });

  describe('deal labels', () => {
    const pct: Deal = { kind: 'percent', percent: 20, label: '20% auf alles', memberOnly: null };
    it('lists item deals that saved money, deduped, and the cart deal that was subtracted', () => {
      const d = cd({ percent: 10, minTotalCents: 1000 });
      const c = compare(
        [item('A', 1000, bogo()), item('B', 1000, bogo()), item('C', 800, pct, 1000), item('D', 500, { kind: 'other', label: 'x', memberOnly: null })],
        [item('A', 1000), item('B', 1000), item('C', 1000), item('D', 500)],
        { cartDeals: [d] },
      );
      const p = priceCart([{ name: 'A', qty: 2 }, { name: 'B', qty: 2 }, { name: 'C', qty: 1 }, { name: 'D', qty: 1 }], c);
      expect(p.wolt.appliedItemDeals).toEqual([bogo(), pct]);
      expect(p.wolt.bestCartDeal).toBe(d);
      expect(p.uber.appliedItemDeals).toEqual([]);
      expect(p.uber.bestCartDeal).toBeNull();
    });
    it('skips deals that saved nothing (one unit of a 2-for-1) and unreached cart deals', () => {
      const c = compare([item('A', 1000, bogo())], [item('A', 1000)], { cartDeals: [cd({ percent: 10, minTotalCents: 9000 })] });
      const p = priceCart(one('A'), c);
      expect(p.wolt.appliedItemDeals).toEqual([]);
      expect(p.wolt.bestCartDeal).toBeNull();
    });
    it('picks the cart deal that saves the most', () => {
      const a = cd({ percent: 20, minTotalCents: 2000 });
      const b = cd({ amountOffCents: 500, minTotalCents: 2000 });
      const c = compare([item('Pizza', 3000)], [item('Pizza', 3000)], { cartDeals: [a, b] });
      expect(priceCart(one('Pizza'), c).wolt.bestCartDeal).toBe(a);
    });
  });

  describe('deposit fallback', () => {
    it('prices a page-only deposit item at the Uber Eats price in the Wolt cart', () => {
      const w = { ...item('McFlurry Mehrweg', 559), depositCents: 200 };
      const c = compare([w], [item('McFlurry Mehrweg', 759)]);
      const p = priceCart([{ name: 'McFlurry Mehrweg', qty: 1 }], c);
      expect(p.wolt.itemsCents).toBe(759);
      expect(p.rows[0]!.woltCents).toBe(759);
    });
  });
});

describe('priceCart with service and small-order fees', () => {
  const fee = (label: string) => ({ feeCents: null, minOrderCents: null, label });
  const obs = (subtotalCents: number, serviceCents: number, member: boolean, smallOrderCents = 0): Observation => ({
    subtotalCents,
    serviceCents,
    smallOrderCents,
    deliveryCents: 0,
    otherCents: 0,
    totalCents: subtotalCents + serviceCents + smallOrderCents,
    member,
    at: 1,
  });
  const cmp = (w = 1000, u = 1000, we: Partial<Venue> = {}, ue: Partial<Venue> = {}) =>
    compare(
      [item('Baba Teller', w)],
      [item('Baba Teller', u)],
      { hasMembership: false, deliveryFee: fee('0 €'), ...we },
      { hasMembership: true, deliveryFee: fee('0 €'), ...ue },
    );
  const baba = [{ name: 'Baba Teller', qty: 1 }];

  describe('member delivery', () => {
    const plus = (we: Partial<Venue> = {}) =>
      cmp(1500, 1500, { hasMembership: true, deliveryFee: fee('0 € - 1,29 €'), ...we }, { hasMembership: false, deliveryFee: fee('0 €') });

    it('a Wolt+ cart above €12 compares all-in with an estimated €0 delivery', () => {
      const c = priceCart(baba, plus());
      expect(c.wolt.delivery).toEqual({ minCents: 0, maxCents: 0 });
      expect(c.wolt.deliveryExact).toBe(false);
      expect(c.wolt.deliveryBasis).toBe('member-guess');
      expect(c.uber.deliveryBasis).toBe('venue');
      expect(c).toMatchObject({ basis: 'all-in', approx: true, exact: false });
      // what the checkout note stores (content.ts -> cartSaving)
      expect(cartSaving(c)).toMatchObject({ basis: 'all-in', approx: true, exact: false });
    });
    it('a learned member €0 delivery at or above €12 makes the Wolt delivery exact', () => {
      const c = priceCart(baba, plus(), null, { wolt: [obs(1200, 149, true)], uber: [] });
      expect(c.wolt).toMatchObject({ delivery: { minCents: 0, maxCents: 0 }, deliveryExact: true, deliveryBasis: 'member-learned' });
    });
    it('a learned member €0 delivery below €12 stays an estimate', () => {
      const c = priceCart(baba, plus(), null, { wolt: [obs(1000, 149, true)], uber: [] });
      expect(c.wolt).toMatchObject({ delivery: { minCents: 0, maxCents: 0 }, deliveryExact: false, deliveryBasis: 'member-learned' });
    });
    it('a venue free-delivery threshold beats the member guess', () => {
      const c = priceCart(baba, plus({ deliveryFee: fee('0 € Liefergebühr für 20 € oder mehr') }));
      expect(c.wolt).toMatchObject({ delivery: null, pay: null, deliveryExact: true, deliveryBasis: 'venue' });
      expect(c.basis).toBe('items');
    });
    it('a Wolt+ member below €12 keeps the range', () => {
      const c = priceCart(baba, cmp(1100, 1100, { hasMembership: true, deliveryFee: fee('0 € - 1,29 €') }, { hasMembership: false, deliveryFee: fee('0 €') }));
      expect(c.wolt).toMatchObject({ delivery: { minCents: 0, maxCents: 129 }, deliveryBasis: 'venue' });
    });

    describe("Wolt's quoted fee for a remembered Wolt+ member on an Uber page", () => {
      const flagged = (sub: number, we: Partial<Venue> = {}) =>
        cmp(sub, sub, { hasMembership: true, deliveryFee: fee('1,29 €'), deliveryFeeQuotedForNonMember: true, ...we }, { hasMembership: false, deliveryFee: fee('0 €') });

      it('below €12 counts the quoted fee as an estimate', () => {
        const c = priceCart(baba, flagged(639));
        expect(c.wolt).toMatchObject({ delivery: { minCents: 129, maxCents: 129 }, deliveryExact: false, deliveryBasis: 'venue' });
        expect(c.basis).toBe('all-in');
        expect(c.approx).toBe(true);
      });
      it('at or above €12 guesses €0 as before', () => {
        const c = priceCart(baba, flagged(1200));
        expect(c.wolt).toMatchObject({ delivery: { minCents: 0, maxCents: 0 }, deliveryExact: false, deliveryBasis: 'member-guess' });
      });
      it('a learned member €0 checkout at €12 or more works as before', () => {
        const c = priceCart(baba, flagged(1500), null, { wolt: [obs(1200, 149, true)], uber: [] });
        expect(c.wolt).toMatchObject({ delivery: { minCents: 0, maxCents: 0 }, deliveryExact: false, deliveryBasis: 'member-learned' });
      });
      it('above €12 with the €0 guess disproved, falls back to the quoted fee instead of unknown', () => {
        const paid: Observation = { ...obs(1300, 149, true), deliveryCents: 129, totalCents: 1300 + 149 + 129 };
        const c = priceCart(baba, flagged(1500), null, { wolt: [paid], uber: [] });
        expect(c.wolt).toMatchObject({ delivery: { minCents: 129, maxCents: 129 }, deliveryExact: false, deliveryBasis: 'venue' });
      });
      it('a venue free-delivery threshold still wins', () => {
        const c = priceCart(baba, flagged(639, { deliveryFee: fee('0 € Liefergebühr für 20 € oder mehr') }));
        expect(c.wolt).toMatchObject({ deliveryExact: true, deliveryBasis: 'venue' });
      });
      it('without the flag (Wolt page) a member below €12 is unchanged', () => {
        const c = priceCart(baba, cmp(639, 639, { hasMembership: true, deliveryFee: fee('1,29 €') }, { hasMembership: false, deliveryFee: fee('0 €') }));
        expect(c.wolt).toMatchObject({ delivery: { minCents: 129, maxCents: 129 }, deliveryExact: true, deliveryBasis: 'venue' });
      });
    });
  });

  it('adds starting-guess fees and marks the total approximate', () => {
    const p = priceCart(baba, cmp());
    expect(p.wolt.service).toEqual({ cents: 80, exact: false });
    expect(p.uber.service).toEqual({ cents: 149, exact: false });
    expect(p.wolt.smallOrder).toEqual({ cents: 0, exact: false });
    expect(p.wolt.pay).toEqual({ minCents: 1080, maxCents: 1080 });
    expect(p.uber.pay).toEqual({ minCents: 1149, maxCents: 1149 });
    expect(p).toMatchObject({ basis: 'all-in', approx: true, exact: false, verdict: 'wolt', diffCents: 69 });
  });

  it('is exact with learned fees on both sides', () => {
    const memory = { wolt: [obs(1000, 80, false)], uber: [obs(1000, 149, true)] };
    const p = priceCart(baba, cmp(), null, memory);
    expect(p).toMatchObject({ approx: false, exact: true, diffCents: 69 });
    expect(p.wolt.service).toEqual({ cents: 80, exact: true });
    expect(p.wolt.smallOrder).toEqual({ cents: 0, exact: true });
  });

  it('flips a same-price verdict once the service fee counts', () => {
    const memory = { wolt: [obs(1920, 0, true)], uber: [obs(1920, 229, false)] };
    const p = priceCart(baba, cmp(1920, 1920, { hasMembership: true }, { hasMembership: false }), null, memory);
    expect(p.verdict).toBe('wolt');
    expect(cartSaving(p)).toEqual({ verdict: 'wolt', savingsCents: -229, exact: true, basis: 'all-in', approx: false });
  });

  it('adds the Wolt small-order fee below the threshold', () => {
    const p = priceCart(baba, cmp(850, 850, { smallOrderFreeFromCents: 1000 }));
    expect(p.wolt.smallOrder).toEqual({ cents: 150, exact: false });
    // service guess is 8 % of 850 = 68; pay = 850 + 0 delivery + 68 + 150
    expect(p.wolt.pay).toEqual({ minCents: 1068, maxCents: 1068 });
  });

  it('keeps the items basis without approx when delivery is unknown', () => {
    const p = priceCart(baba, cmp(1000, 900, {}, { deliveryFee: fee('€0 delivery fee on orders over €15') }));
    expect(p.uber.pay).toBeNull();
    expect(p).toMatchObject({ basis: 'items', approx: false, exact: true });
    expect(cartSaving(p).approx).toBe(false);
  });
});

describe('priceCart from the Uber side', () => {
  const uberHome = (w: MenuItem[], u: MenuItem[]) => ({ ...compare(w, u), home: 'uber' as const });

  it('prices an Uber cart against Wolt', () => {
    const w = [item('Big Mac', 599)];
    const u = [item('Big Mac', 549)];
    const p = priceCart([{ name: 'Big Mac', qty: 2 }], uberHome(w, u));
    expect(p.rows[0]).toEqual({ name: 'Big Mac', qty: 2, woltCents: 1198, uberCents: 1098, match: 'exact' });
    expect(p.verdict).toBe(priceCart([{ name: 'Big Mac', qty: 2 }], compare(w, u)).verdict);
  });

  it('Uber line with no Wolt match is missing, Uber price kept', () => {
    const p = priceCart([{ name: 'McRib', qty: 2 }], uberHome([item('Big Mac', 599)], [item('McRib', 700)]));
    expect(p.missing).toEqual(['McRib']);
    expect(p.rows[0]).toMatchObject({ woltCents: null, uberCents: 1400 });
    expect(p.verdict).toBe('incomplete');
  });

  it('duplicate home names map to the first home item', () => {
    const w = [item('Cola', 300), item('Cola', 350)];
    const u = [item('Cola', 250), item('Cola', 280)];
    for (const home of ['wolt', 'uber'] as const) {
      const p = priceCart([{ name: 'Cola', qty: 1 }], { ...compare(w, u), home });
      expect(p.missing).toEqual([]);
      expect(p.rows[0]).toMatchObject({ woltCents: 300, uberCents: 250 });
    }
  });
});

describe('cart row match quality', () => {
  it('marks each cart row exact, close or missing', () => {
    expect(similarity('Cheeseburger Royal TS', 'Cheeseburger Royal')).toBeGreaterThanOrEqual(0.85); // about 0.919 today
    const c = compare(
      [item('Big Mac®', 799), item('Cheeseburger Royal TS', 399), item('Nur Wolt', 300)],
      [item('Big Mac', 699), item('Cheeseburger Royal', 399)],
    );
    const p = priceCart([{ name: 'Big Mac®', qty: 1 }, { name: 'Cheeseburger Royal TS', qty: 1 }, { name: 'Nur Wolt', qty: 1 }], c);
    expect(p.rows.map((r) => r.match)).toEqual(['exact', 'close', 'missing']);
  });
});
