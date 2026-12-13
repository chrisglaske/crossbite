import { describe, expect, it } from 'vitest';
import { estimateService, estimateSmallOrder, observationsFor, startingService } from '../src/feeEstimate';
import type { Observation } from '../src/feeMemory';
import type { Venue } from '../src/model';

function o(sub: number, fee: number, small = 0, member: boolean | null = true): Observation {
  return { subtotalCents: sub, serviceCents: fee, smallOrderCents: small, deliveryCents: 0, otherCents: 0, totalCents: sub + fee + small, member, at: 0 };
}

const base = { id: 'v', name: 'V', brand: 'V', url: 'https://example.test', address: '', lat: 0, lon: 0, items: [], promotions: [], deliveryFee: null, hasMembership: null };
const uberVenue: Venue = { ...base, platform: 'ubereats' };
const woltVenue: Venue = { ...base, platform: 'wolt' };

describe('estimateService', () => {
  const start = { cents: 999, exact: false };
  it('uses the starting guess without observations', () => expect(estimateService([], 2000, start)).toEqual(start));
  it('is exact at a seen subtotal', () => expect(estimateService([o(3097, 149)], 3097, start)).toEqual({ cents: 149, exact: true }));
  it('is exact between two equal fees', () => expect(estimateService([o(1337, 149), o(3097, 149)], 2000, start)).toEqual({ cents: 149, exact: true }));
  it('is exact between two points on one percentage', () =>
    expect(estimateService([o(1000, 80), o(3000, 240)], 2000, start)).toEqual({ cents: 160, exact: true }));
  it('is about the nearest percentage, clamped between neighbours', () => {
    expect(estimateService([o(1000, 100), o(3000, 150)], 2900, start)).toEqual({ cents: 145, exact: false });
    expect(estimateService([o(1000, 100), o(3000, 150)], 1100, start)).toEqual({ cents: 110, exact: false });
    expect(estimateService([o(3097, 248)], 1500, start)).toEqual({ cents: 120, exact: false });
  });
  it('sorts observations by subtotal before bracketing', () =>
    expect(estimateService([o(3000, 240), o(1000, 80)], 2000, start)).toEqual({ cents: 160, exact: true }));
  it('ignores observations below the Wolt threshold and looks up at the threshold', () => {
    // 850 had the surcharge folded into the service line (99 + 150): must not teach the service fee
    expect(estimateService([o(850, 249)], 900, start, 1000)).toEqual(start);
    expect(estimateService([o(1000, 99), o(850, 249)], 900, start, 1000)).toEqual({ cents: 99, exact: true });
    expect(estimateService([o(850, 249)], 900, start)).toEqual({ cents: 264, exact: false }); // no T: 249/850 × 900
  });
});

describe('estimateSmallOrder', () => {
  it('is exact 0 at or above the Wolt threshold', () => expect(estimateSmallOrder([], 1000, 1000)).toEqual({ cents: 0, exact: true }));
  it('is about the difference below it', () => expect(estimateSmallOrder([], 850, 1000)).toEqual({ cents: 150, exact: false }));
  it('is exact once a checkout confirmed the difference rule', () =>
    expect(estimateSmallOrder([o(700, 49, 300)], 850, 1000)).toEqual({ cents: 150, exact: true }));
  it('is exact 0 above a subtotal that had none (no threshold)', () =>
    expect(estimateSmallOrder([o(1337, 149, 0)], 2000, null)).toEqual({ cents: 0, exact: true }));
  it('is exact at a seen subtotal and between equal fees (no threshold)', () => {
    expect(estimateSmallOrder([o(800, 49, 200)], 800, null)).toEqual({ cents: 200, exact: true });
    expect(estimateSmallOrder([o(600, 49, 200), o(900, 49, 200)], 800, null)).toEqual({ cents: 200, exact: true });
  });
  it('is about 0 with no evidence', () => expect(estimateSmallOrder([], 900, null)).toEqual({ cents: 0, exact: false }));
  it('is about the next seen fee above when below every observation', () =>
    expect(estimateSmallOrder([o(800, 49, 200)], 600, null)).toEqual({ cents: 200, exact: false }));
});

describe('observationsFor / startingService', () => {
  it('ignores observations of the other membership', () => {
    const m = { wolt: [o(3097, 149, 0, true), o(2000, 160, 0, false), o(2500, 200, 0, null)], uber: [] };
    expect(observationsFor(m, 'wolt', true).map((x) => x.serviceCents)).toEqual([149]);
    expect(observationsFor(m, 'wolt', null).map((x) => x.serviceCents)).toEqual([160, 200]);
    expect(observationsFor(m, 'uber', true)).toEqual([]);
  });
  it('starts from the spec guesses', () => {
    expect(startingService('uber', { ...uberVenue, hasMembership: true, serviceFeeCents: 449 }, 1337)).toEqual({ cents: 149, exact: false });
    expect(startingService('uber', { ...uberVenue, hasMembership: null, serviceFeeCents: 449 }, 1337)).toEqual({ cents: 449, exact: false });
    expect(startingService('uber', { ...uberVenue, hasMembership: null, serviceFeeCents: null }, 2000)).toEqual({ cents: 160, exact: false });
    expect(startingService('wolt', { ...woltVenue, hasMembership: true }, 3097)).toEqual({ cents: 149, exact: false });
    expect(startingService('wolt', { ...woltVenue, hasMembership: false }, 3097)).toEqual({ cents: 248, exact: false });
  });
  it('uses the Wolt tiers at max(S, threshold) for non-members', () => {
    const tiers = [
      { minCents: 0, maxCents: 1000, a: 1099, b: -1 },
      { minCents: 1000, maxCents: 1238, a: 99, b: 0 },
      { minCents: 1238, maxCents: 4488, a: 0, b: 0.08 },
      { minCents: 4488, maxCents: null, a: 359, b: 0 },
    ];
    const v = { ...woltVenue, hasMembership: false, serviceFeeTiers: tiers, smallOrderFreeFromCents: 1000 };
    expect([850, 1100, 3097, 5000].map((s) => startingService('wolt', v, s).cents)).toEqual([99, 99, 248, 359]);
    expect(startingService('wolt', { ...v, hasMembership: true }, 3097)).toEqual({ cents: 149, exact: false });
    expect(startingService('wolt', { ...v, serviceFeeTiers: null }, 3097).cents).toBe(248); // 8 % fallback
  });
});
