import { describe, expect, it } from 'vitest';
import { deliveryRange, freeDeliveryFromCents, listFeeCents, memberDelivery } from '../src/fees';

describe('freeDeliveryFromCents', () => {
  it('reads the german threshold', () => {
    expect(freeDeliveryFromCents('0 € Liefergebühr für 15 € oder mehr')).toBe(1500);
  });
  it('reads the english threshold', () => {
    expect(freeDeliveryFromCents('€0 delivery fee on orders over €15')).toBe(1500);
  });
  it('returns null otherwise', () => {
    expect(freeDeliveryFromCents('€1.29')).toBeNull();
    expect(freeDeliveryFromCents('')).toBeNull();
  });
});

describe('deliveryRange', () => {
  it('reads a fixed fee that carries a fee word', () => {
    const p = (c: number) => ({ minCents: c, maxCents: c });
    expect(deliveryRange('1,49 € Liefergebühr', 0)).toEqual(p(149));
    expect(deliveryRange('0 € Liefergebühr', 0)).toEqual(p(0));
    expect(deliveryRange('€1.49 Delivery Fee', 0)).toEqual(p(149));
    expect(deliveryRange('Lieferung 1,99 €', 0)).toEqual(p(199));
    expect(deliveryRange('Delivery €1.99', 0)).toEqual(p(199));
  });
  it('never reads a threshold label as one price', () => {
    expect(deliveryRange('€0 Delivery Fee on €15+', 0)).toBeNull();
    expect(deliveryRange('0 € Liefergebühr für 15 € oder mehr', 0)).toBeNull();
    expect(deliveryRange('Delivery fee tbd', 0)).toBeNull();
  });
  it('parses both live range formats', () => {
    expect(deliveryRange('0 € - 1,29 €', 0)).toEqual({ minCents: 0, maxCents: 129 });
    expect(deliveryRange('€0 - €1.29', 0)).toEqual({ minCents: 0, maxCents: 129 });
  });
  it('applies a free-delivery threshold only when reached', () => {
    const label = '0 € Liefergebühr für 15 € oder mehr';
    expect(deliveryRange(label, 1499)).toBeNull();
    expect(deliveryRange(label, 1500)).toEqual({ minCents: 0, maxCents: 0 });
  });
  it('parses a single price', () => {
    expect(deliveryRange('€1.29', 0)).toEqual({ minCents: 129, maxCents: 129 });
  });
  it('returns null for garbage or missing labels', () => {
    expect(deliveryRange('free!', 0)).toBeNull();
    expect(deliveryRange(undefined, 0)).toBeNull();
    expect(deliveryRange(null, 0)).toBeNull();
  });
});

describe('memberDelivery', () => {
  const R = { minCents: 0, maxCents: 129 };
  const seen = [{ subtotalCents: 3097, deliveryCents: 0 }];
  it('leaves non-members, single fees and ranges above 0 alone', () => {
    expect(memberDelivery(R, false, 5000, seen, 1200)).toEqual({ range: R, exact: true, basis: 'venue' });
    expect(memberDelivery(R, null, 5000, seen, 1200)).toEqual({ range: R, exact: true, basis: 'venue' });
    expect(memberDelivery({ minCents: 99, maxCents: 99 }, true, 5000, seen, 1200).basis).toBe('venue');
    expect(memberDelivery({ minCents: 50, maxCents: 129 }, true, 5000, seen, 1200).basis).toBe('venue');
  });
  it('uses a learned €0 at or below the subtotal, exact when the venue range starts at 0', () => {
    expect(memberDelivery(R, true, 3097, seen, null)).toEqual({ range: { minCents: 0, maxCents: 0 }, exact: true, basis: 'member-learned' });
    expect(memberDelivery(R, true, 3096, seen, null).basis).toBe('venue');
  });
  it('unknown venue fee with a learned €0 stays an estimate', () => {
    expect(memberDelivery(null, true, 3500, seen, null)).toEqual({ range: { minCents: 0, maxCents: 0 }, exact: false, basis: 'member-learned' });
  });
  it('guesses €0 from the threshold, never exact', () => {
    expect(memberDelivery(R, true, 1200, [], 1200)).toEqual({ range: { minCents: 0, maxCents: 0 }, exact: false, basis: 'member-guess' });
    expect(memberDelivery(null, true, 1500, [], 1200).exact).toBe(false);
  });
  it('keeps the range below the guess threshold', () => {
    expect(memberDelivery(R, true, 1199, [], 1200)).toEqual({ range: R, exact: true, basis: 'venue' });
    expect(memberDelivery(null, true, 5000, [], null)).toEqual({ range: null, exact: true, basis: 'venue' });
  });
  it('ignores learned non-zero delivery', () => {
    expect(memberDelivery(R, true, 5000, [{ subtotalCents: 1000, deliveryCents: 129 }], null).basis).toBe('venue');
  });
  it('a learned €0 below the known threshold stays an estimate (it may have been a venue promo)', () => {
    const promo = [{ subtotalCents: 800, deliveryCents: 0 }];
    expect(memberDelivery(R, true, 900, promo, 1200)).toEqual({ range: { minCents: 0, maxCents: 0 }, exact: false, basis: 'member-learned' });
    expect(memberDelivery(R, true, 1500, [{ subtotalCents: 1300, deliveryCents: 0 }], 1200).exact).toBe(true);
  });
  it('a member checkout that paid delivery at or above this subtotal beats the learned €0 and the guess', () => {
    const paid = { subtotalCents: 1400, deliveryCents: 129 };
    expect(memberDelivery(R, true, 1350, [paid], 1200)).toEqual({ range: R, exact: true, basis: 'venue' });
    expect(memberDelivery(R, true, 1400, [paid], 1200).basis).toBe('venue');
    expect(memberDelivery(R, true, 900, [{ subtotalCents: 800, deliveryCents: 0 }, { subtotalCents: 1000, deliveryCents: 129 }], 1200).basis).toBe('venue');
  });
  it('a member checkout that paid delivery at or above the guess threshold disproves the guess', () => {
    expect(memberDelivery(R, true, 1350, [{ subtotalCents: 1300, deliveryCents: 129 }], 1200).basis).toBe('venue');
    // a learned €0 above it still counts
    expect(memberDelivery(R, true, 1600, [{ subtotalCents: 1300, deliveryCents: 129 }, { subtotalCents: 1500, deliveryCents: 0 }], 1200).basis).toBe('member-learned');
    // a paid checkout below the threshold says nothing about it
    expect(memberDelivery(R, true, 1500, [{ subtotalCents: 1000, deliveryCents: 129 }], 1200).basis).toBe('member-guess');
  });
});

describe('listFeeCents', () => {
  it('reads one plain fee', () => {
    expect(listFeeCents('0 € Liefergebühr')).toBe(0);
    expect(listFeeCents('1,49 € Liefergebühr')).toBe(149);
  });
  it('treats a conditional fee as unknown', () => {
    expect(listFeeCents('0 € Liefergebühr für 15 € oder mehr')).toBeNull();
    expect(listFeeCents('€0 delivery fee on orders over €15')).toBeNull();
  });
  it('treats a range as unknown', () => {
    expect(listFeeCents('0 € - 1,29 €')).toBeNull();
  });
  it('is null without an amount', () => {
    expect(listFeeCents('Liefergebühr')).toBeNull();
  });
});
