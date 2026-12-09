// @vitest-environment jsdom
// Big menus (400+ cards): apply runs on every page mutation, so buckets must be memoised per card name.
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => ({ n: 0 }));
vi.mock('../../src/match/normalize', async (orig) => {
  const m = await orig<typeof import('../../src/match/normalize')>();
  return { ...m, normalizeName: (s: string) => (calls.n++, m.normalizeName(s)) };
});

const { applyFilter } = await import('../../src/panel/filters');
const { buildComparison } = await import('../../src/compare');

describe('applyFilter on a big menu', () => {
  it('judges each card name once (counted via normalizeName), however often apply runs', () => {
    const N = 400;
    const v = (platform: 'wolt' | 'ubereats', items: { id: string; name: string; priceCents: number; available: boolean }[]) => ({
      platform, id: platform, name: 'X', brand: 'X', url: 'https://x', address: '', lat: 0, lon: 0,
      items, promotions: [], deliveryFee: null, hasMembership: true,
    });
    const wolt = Array.from({ length: N }, (_, i) => ({ id: `w${i}`, name: `Gericht Nummer ${i} Spezial`, priceCents: 500, available: true }));
    const uber = Array.from({ length: 20 }, (_, i) => ({ id: `u${i}`, name: `Anderes Zeug ${i}`, priceCents: 500, available: true }));
    const c = buildComparison(v('wolt', wolt), v('ubereats', uber), { distanceKm: 0, ambiguous: false }, null, { lat: 0, lon: 0 });
    document.body.innerHTML = wolt.map((w) => `<div data-test-id="horizontal-item-card"><h3 data-test-id="horizontal-item-card-header">${w.name}</h3></div>`).join('');
    applyFilter(document, c, 'all');
    calls.n = 0;
    applyFilter(document, c, 'missing'); // the only non-empty bucket
    expect(calls.n).toBeLessThan(4 * N); // the first filtered pass judges each name a bounded number of times
    calls.n = 0;
    const t0 = performance.now();
    for (let i = 0; i < 5; i++) applyFilter(document, c, 'missing');
    expect(document.querySelectorAll('[data-wuc-fade]')).toHaveLength(0); // all 400 are in the active bucket
    expect(calls.n).toBe(0);
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});
