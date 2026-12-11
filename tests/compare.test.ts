import { describe, expect, it } from 'vitest';
import { buildComparison } from '../src/compare';
import type { MenuItem, Venue } from '../src/model';

const item = (id: string, name: string, priceCents: number): MenuItem => ({ id, name, priceCents, available: true });

const venue = (platform: Venue['platform'], items: MenuItem[], extra: Partial<Venue> = {}): Venue => ({
  platform,
  id: platform,
  name: "McDonald's",
  brand: "McDonald's",
  url: `https://${platform}.example/x`,
  address: 'Schloßstraße 4-5',
  lat: 52.4618,
  lon: 13.3254,
  items,
  promotions: [],
  deliveryFee: null,
  hasMembership: null,
  ...extra,
});

const wolt = venue('wolt', [
  item('w1', 'Big Mac', 999),
  item('w2', 'Cheeseburger', 299),
  item('w3', 'Pommes Frites Groß', 579),
  item('w4', 'Hamburger Royal TS', 1019),
]);
const uber = venue('ubereats', [
  item('u1', 'Big Mac', 949), // cheaper on Uber
  item('u2', 'Cheeseburger', 299), // same
  item('u3', 'Pommes Frites Groß', 629), // pricier on Uber
  item('u4', 'Hamburger Royal Käse', 700), // only a possible match
]);
const branch = { distanceKm: 0.2, ambiguous: false };
const here = { lat: 52.4635, lon: 13.3265 };

describe('buildComparison', () => {
  it('summary counts only confident matches', () => {
    const c = buildComparison(wolt, uber, branch, here, here);
    expect(c.summary).toEqual({ cheaperOnUber: 1, same: 1, cheaperOnWolt: 1, bogoUber: 0, bogoWolt: 0 });
    expect(c.matches.map((m) => m.status)).toContain('possible');
  });

  it('sorts matches by biggest price difference first', () => {
    const c = buildComparison(wolt, uber, branch, here, here);
    expect(c.matches.map((m) => Math.abs(m.diffCents))).toEqual([319, 50, 50, 0]);
  });

  it('promotions do not affect summary', () => {
    const withDeal = { ...uber, promotions: [{ title: '2 für 1: Big Mac', memberOnly: null }] };
    expect(buildComparison(wolt, withDeal, branch, here, here).summary).toEqual(
      buildComparison(wolt, uber, branch, here, here).summary,
    );
  });

  it('counts 2-for-1 per side', () => {
    const bogo = { kind: 'buyXgetY', buy: 1, get: 1, label: '2 für 1', memberOnly: null } as const;
    const u = { ...uber, items: uber.items.map((i) => (i.name === 'Big Mac' ? { ...i, deal: bogo } : i)) };
    expect(buildComparison(wolt, u, branch, here, here).summary).toMatchObject({ bogoUber: 1, bogoWolt: 0 });
  });

  it('addressMismatch true when > 1 km apart', () => {
    expect(buildComparison(wolt, uber, branch, { lat: 52.4635 + 0.01, lon: 13.3265 }, here).addressMismatch).toBe(true);
    expect(buildComparison(wolt, uber, branch, { lat: 52.4635 + 0.005, lon: 13.3265 }, here).addressMismatch).toBe(false);
  });

  it('addressMismatch false when Wolt address unknown', () => {
    expect(buildComparison(wolt, uber, branch, null, here).addressMismatch).toBe(false);
  });

  it('carries branch distance and ambiguity', () => {
    const c = buildComparison(wolt, uber, { distanceKm: 1.4, ambiguous: true }, null, here);
    expect(c).toMatchObject({ wolt, uber, branchDistanceKm: 1.4, branchAmbiguous: true });
  });
});

describe('home and candidates', () => {
  it('records home and candidates', () => {
    const opt = { id: 'b1', name: 'Branch', distanceKm: 0.4, url: 'https://x/b1' };
    const c = buildComparison(wolt, uber, { distanceKm: 0, ambiguous: false }, null, here, 'uber', [opt]);
    expect(c.home).toBe('uber');
    expect(c.candidates).toEqual([opt]);
    const d = buildComparison(wolt, uber, { distanceKm: 0, ambiguous: false }, null, here);
    expect(d.home).toBe('wolt');
    expect(d.candidates).toEqual([]);
  });
});
