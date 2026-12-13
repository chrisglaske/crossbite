import { describe, expect, it } from 'vitest';
import { classifyLine, moneyCents, sumFees, type FeeLine } from '../src/checkoutLabels';

describe('classifyLine', () => {
  it.each([
    ['Item subtotal', 'subtotal'], ['Zwischensumme', 'subtotal'], ['Service fee', 'service'], ['Servicegebühr', 'service'],
    ['Delivery (820 m)', 'delivery'], ['Liefergebühr', 'delivery'], ['Small order surcharge', 'smallOrder'],
    ['Kleinbestellzuschlag', 'smallOrder'], ['Kleinbestellungsgebühr', 'smallOrder'], ['Uber One Credits', 'other'],
    ['Courier tip', 'other'], ['Rabatt auf Servicegebühr', 'other'], ['Service fee discount', 'other'], ['Servicegebühr-Gutschein', 'other'], ['Promo: free delivery', 'other'], ['Lieferpartner-Trinkgeld', 'other'], ['Delivery tip', 'other'], ['Item subtotal', 'subtotal'],
  ])('%s → %s', (label, kind) => expect(classifyLine(label)).toBe(kind));
});

describe('moneyCents', () => {
  it('parses the last amount with its sign', () => {
    expect(moneyCents('2.48€1.49')).toBe(149);
    expect(moneyCents('13,37 €')).toBe(1337);
    expect(moneyCents(' -0,36 €')).toBe(-36);
    expect(moneyCents('−0,36 €')).toBe(-36);
    expect(moneyCents('€1.5')).toBe(150);
    expect(moneyCents('Totalincl. taxes (if applicable)€32.46')).toBe(3246);
    expect(moneyCents('Total')).toBeNull();
  });
});

describe('sumFees', () => {
  const lines: { kind: FeeLine; cents: number }[] = [
    { kind: 'subtotal', cents: 1337 }, { kind: 'other', cents: -36 }, { kind: 'service', cents: 149 }, { kind: 'delivery', cents: 449 },
  ];
  it('adds up subtotal, service and delivery lines that match the total', () => {
    expect(sumFees(lines, 1899, true)).toEqual({ subtotalCents: 1337, serviceCents: 149, smallOrderCents: 0, deliveryCents: 449, otherCents: -36, totalCents: 1899, member: true });
  });
  it('adds several lines of one kind', () => {
    expect(sumFees([...lines, { kind: 'delivery', cents: -449 }], 1450, null)!.deliveryCents).toBe(0);
  });
  it('returns null without a delivery line (pickup)', () => expect(sumFees(lines.filter((l) => l.kind !== 'delivery'), 1450, true)).toBeNull());
  it('returns null without a service line', () => expect(sumFees(lines.filter((l) => l.kind !== 'service'), 1750, true)).toBeNull());
  it('returns null without exactly one positive subtotal', () => {
    expect(sumFees(lines.filter((l) => l.kind !== 'subtotal'), 562, true)).toBeNull();
    expect(sumFees([...lines, { kind: 'subtotal', cents: 100 }], 1999, true)).toBeNull();
  });
  it('returns null with a positive unknown line (a tip)', () => expect(sumFees([...lines, { kind: 'other', cents: 100 }], 1999, true)).toBeNull());
  it('returns null when a service or small-order line is negative (a discount or promo on the fee)', () => {
    expect(sumFees([...lines, { kind: 'service', cents: -149 }], 1750, true)).toBeNull();
    expect(sumFees([...lines, { kind: 'smallOrder', cents: 200 }, { kind: 'smallOrder', cents: -200 }], 1899, true)).toBeNull();
  });
  it('returns null when the lines do not add up', () => expect(sumFees(lines, 1900, true)).toBeNull());
});
