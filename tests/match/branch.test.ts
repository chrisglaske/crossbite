import { describe, expect, it } from 'vitest';
import { distanceKm, pickBranch, rankBranches, searchBrand } from '../../src/match/branch';
import type { BranchCandidate, Venue } from '../../src/model';

const venue = (brand: string, lat: number, lon: number): Venue => ({
  platform: 'wolt',
  id: 'w1',
  name: `${brand} Berlin Schloßstraße`,
  brand,
  url: 'https://wolt.com/x',
  address: 'Schloßstraße 4-5',
  lat,
  lon,
  items: [],
  promotions: [],
  deliveryFee: null,
  hasMembership: null,
});

let n = 0;
const cand = (brand: string, lat: number, lon: number, name = `${brand} ${n}`): BranchCandidate => ({
  id: `c${n++}`,
  name,
  brand,
  lat,
  lon,
  url: 'https://www.ubereats.com/store/x',
});

// Wolt McDonald's Schloßstraße
const W = { lat: 52.4618, lon: 13.3254 };

describe('distanceKm', () => {
  it('measures Alexanderplatz to Zoo', () => {
    const d = distanceKm({ lat: 52.5219, lon: 13.4132 }, { lat: 52.507, lon: 13.332 });
    expect(d).toBeGreaterThan(5.6);
    expect(d).toBeLessThan(6.0);
  });
});

describe('pickBranch', () => {
  it('picks nearest same-brand', () => {
    const bk = cand('Burger King', W.lat, W.lon);
    const near = cand("McDonald's", W.lat + 0.005, W.lon);
    const far = cand("McDonald's", W.lat + 0.015, W.lon);
    const res = pickBranch(venue("McDonald's", W.lat, W.lon), [bk, far, near]);
    expect(res?.branch).toBe(near);
    expect(res!.distanceKm).toBeCloseTo(0.556, 2);
    expect(res!.ambiguous).toBe(false);
  });

  it('compares brands by normalized name', () => {
    const c = cand('MCDONALDS', W.lat, W.lon);
    expect(pickBranch(venue("McDonald's®", W.lat, W.lon), [c])?.branch).toBe(c);
  });

  it('accepts a candidate whose name starts with the brand when its brand is unknown', () => {
    const c = cand('', W.lat, W.lon, "McDonald's Titania Palast");
    expect(pickBranch(venue("McDonald's", W.lat, W.lon), [c])?.branch).toBe(c);
  });

  it('returns null beyond 3 km', () => {
    const c = cand("McDonald's", W.lat + 0.03, W.lon); // ~3.3 km
    expect(pickBranch(venue("McDonald's", W.lat, W.lon), [c])).toBeNull();
  });

  it('returns null without same-brand candidates', () => {
    expect(pickBranch(venue('Falafel Baba', W.lat, W.lon), [cand("McDonald's", W.lat, W.lon)])).toBeNull();
  });

  it('ambiguous when second within 0.3 km', () => {
    const a = cand("McDonald's", W.lat + 0.005, W.lon);
    const b = cand("McDonald's", W.lat + 0.007, W.lon); // 0.22 km further
    expect(pickBranch(venue("McDonald's", W.lat, W.lon), [a, b])).toMatchObject({ branch: a, ambiguous: true });
  });
});

describe('rankBranches', () => {
  it('orders by distance and drops other brands and > 3 km', () => {
    const bk = cand('Burger King', W.lat, W.lon);
    const far = cand("McDonald's", W.lat + 0.015, W.lon);
    const tooFar = cand("McDonald's", W.lat + 0.05, W.lon);
    const near = cand("McDonald's", W.lat + 0.005, W.lon);
    const res = rankBranches({ brand: "McDonald's", ...W }, [bk, tooFar, far, near]);
    expect(res.map((r) => r.branch)).toEqual([near, far]);
    expect(res[0]!.distanceKm).toBeCloseTo(0.556, 2);
  });
});

describe('searchBrand', () => {
  it('keeps the chain only when the title starts with it', () => {
    expect(searchBrand('germany_dominos', "Domino's Berlin")).toBe("Domino's Berlin");
    expect(searchBrand("McDonald's", "McDonald's Titania Palast")).toBe("McDonald's");
    expect(searchBrand("McDonald's", "McDonald's")).toBe("McDonald's");
    expect(searchBrand('', 'Falafel Baba')).toBe('Falafel Baba');
  });
});
