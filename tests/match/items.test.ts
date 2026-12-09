import { describe, expect, it } from 'vitest';
import { normalizeName, similarity } from '../../src/match/normalize';
import { matchItems } from '../../src/match/items';
import type { MenuItem } from '../../src/model';

let n = 0;
const item = (name: string, priceCents = 500, available = true): MenuItem => ({
  id: `i${n++}`,
  name,
  priceCents,
  available,
});

describe('normalizeName', () => {
  it('ignores trademark signs, case and umlauts', () => {
    expect(normalizeName('Big Mac® Menü')).toBe(normalizeName('BIG MAC Menu'));
  });

  it('treats "N Stück" and "Ner" as the same count', () => {
    expect(normalizeName('McNuggets 9 Stück')).toBe(normalizeName('McNuggets 9er'));
  });

  it('writes litre sizes with a dot', () => {
    expect(normalizeName('Coca-Cola 0,4l')).toBe(normalizeName('Coca-Cola 0.4 l'));
  });
});

describe('similarity', () => {
  it('is 1 for the same name', () => {
    expect(similarity('Big Mac®', 'BIG MAC')).toBe(1);
  });

  it('is 0 when size tokens differ', () => {
    expect(similarity('Coca-Cola 0,4l', 'Coca-Cola 0,5l')).toBe(0);
    expect(similarity('Sake Maki (4 Stück)', 'Sake Maki (6 Stück)')).toBe(0);
  });

  it('does not let a count on one side only block a match', () => {
    expect(similarity('Sake Maki', 'Sake Maki (6 Stück)')).toBe(1);
  });

  it('compares volumes in one unit', () => {
    expect(similarity('Coca-Cola® 0,2 l', 'Coca Cola 200 ml')).toBe(1);
    expect(similarity('Coca-Cola 0,2 l', 'Coca-Cola 250 ml')).toBe(0);
  });

  it('ignores word order, plurals and Soße/Sauce, Spezial/Special, Avo/Avocado spellings', () => {
    expect(similarity('Tamago Nigiri', 'Nigiri Tamago')).toBe(1);
    expect(similarity('Chicken Dumpling', 'Chicken Dumplings')).toBe(1);
    expect(similarity('Spezial Ebi Roll', 'Special Ebi Rolls')).toBe(1);
    expect(similarity('Teriyaki-Soße', 'Teriyaki Sauce')).toBe(1);
    expect(similarity('Avocado Cream Cheese Maki', 'Avo Cream Cheese Maki')).toBe(1);
  });

  it('keeps a menu apart from the single item', () => {
    expect(similarity('Big Mac® Menü', 'Big Mac')).toBeLessThan(0.85);
  });
});

describe('matchItems', () => {
  it('does not match different sizes', () => {
    expect(matchItems([item('McNuggets 6er')], [item('McNuggets 9er')])).toEqual([]);
    expect(matchItems([item('Coca-Cola 0,4l')], [item('Coca-Cola 0,5l')])).toEqual([]);
  });

  it('exact match has confidence 1 and status match', () => {
    const w = item('Big Mac®', 899);
    const u = item('Big Mac', 949);
    expect(matchItems([w], [u])).toEqual([{ wolt: w, uber: u, confidence: 1, status: 'match', diffCents: 50 }]);
  });

  it('close name is possible', () => {
    const [m] = matchItems([item('Hamburger Royal TS')], [item('Hamburger Royal Käse')]);
    expect(m?.status).toBe('possible');
    expect(m!.confidence).toBeGreaterThanOrEqual(0.6);
    expect(m!.confidence).toBeLessThan(0.85);
  });

  it('leaves unrelated names unmatched', () => {
    expect(matchItems([item('McFlurry Oreo')], [item('Big Rösti')])).toEqual([]);
  });

  it('each uber item used once', () => {
    const exact = item('Big Mac');
    const close = item('Big Mac Classic');
    const u = item('Big Mac');
    const res = matchItems([close, exact], [u]);
    expect(res).toHaveLength(1);
    expect(res[0]!.wolt).toBe(exact);
  });

  it('skips unavailable items', () => {
    expect(matchItems([item('Big Mac', 500, false)], [item('Big Mac')])).toEqual([]);
    expect(matchItems([item('Big Mac')], [item('Big Mac', 500, false)])).toEqual([]);
  });

  it("pairs real McDonald's names across apps", () => {
    const res = matchItems(
      [item('9 Chicken McNuggets® McMenü®', 1429), item('Coca-Cola® 0,4l', 389)],
      [item('9 Chicken McNuggets® McMenü®', 1429), item('6 Chicken McNuggets® McMenü®', 1249), item('Coca-Cola 0,4l', 399)],
    );
    expect(res.map((m) => [m.wolt.name, m.uber.name, m.status])).toEqual([
      ['9 Chicken McNuggets® McMenü®', '9 Chicken McNuggets® McMenü®', 'match'],
      ['Coca-Cola® 0,4l', 'Coca-Cola 0,4l', 'match'],
    ]);
  });
});

describe('matchItems deposit fallback', () => {
  const w = (priceCents: number, depositCents?: number): MenuItem => ({ ...item('McFlurry Mehrweg', priceCents), ...(depositCents != null ? { depositCents } : {}) });

  it('adds the deposit when the Uber Eats price equals price + deposit', () => {
    const [m] = matchItems([{ ...w(559, 200), originalPriceCents: 659 }], [item('McFlurry Mehrweg', 759)]);
    expect(m!.wolt.priceCents).toBe(759);
    expect(m!.wolt.originalPriceCents).toBe(859);
    expect(m!.diffCents).toBe(0);
  });

  it('leaves the price alone when Uber Eats differs', () => {
    const [m] = matchItems([w(559, 200)], [item('McFlurry Mehrweg', 700)]);
    expect(m!.wolt.priceCents).toBe(559);
    expect(m!.diffCents).toBe(141);
  });

  it('does nothing without a deposit', () => {
    const [m] = matchItems([w(559)], [item('McFlurry Mehrweg', 759)]);
    expect(m!.wolt.priceCents).toBe(559);
    expect(m!.diffCents).toBe(200);
  });
});
