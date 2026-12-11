// @vitest-environment jsdom
// Big menus (400+ cards): tags must be looked up from a table, not by re-normalizing every item per card.
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => ({ n: 0 }));
vi.mock('../../src/match/normalize', async (orig) => {
  const m = await orig<typeof import('../../src/match/normalize')>();
  return { ...m, normalizeName: (s: string) => (calls.n++, m.normalizeName(s)) };
});

const { applyMarkers } = await import('../../src/panel/markers');
const { buildComparison } = await import('../../src/compare');
const { woltSite } = await import('../../src/site/wolt');

describe('applyMarkers on a big menu', () => {
  it('normalizes each name a bounded number of times', () => {
    const N = 400;
    const items = (p: string) => Array.from({ length: N }, (_, i) => ({ id: `${p}${i}`, name: `Gericht Nummer ${i} Spezial`, priceCents: 500 + i + (p === 'ubereats' ? 50 : 0), available: true }));
    const v = (platform: 'wolt' | 'ubereats') => ({
      platform, id: platform, name: 'X', brand: 'X', url: 'https://x', address: '', lat: 0, lon: 0,
      items: items(platform), promotions: [], deliveryFee: null, hasMembership: true,
    });
    const c = buildComparison(v('wolt'), v('ubereats'), { distanceKm: 0, ambiguous: false }, null, { lat: 0, lon: 0 });
    document.body.innerHTML = Array.from({ length: N }, (_, i) =>
      `<div data-test-id="horizontal-item-card"><h3 data-test-id="horizontal-item-card-header">Gericht Nummer ${i} Spezial</h3><span data-test-id="horizontal-item-card-price">5,00 €</span></div>`).join('');
    calls.n = 0;
    applyMarkers(woltSite([]).cards(document), c, 'en', 'light', document);
    applyMarkers(woltSite([]).cards(document), c, 'en', 'light', document);
    expect(calls.n).toBeLessThan(4 * N);
    expect(document.querySelectorAll('[data-wuc-tag]')).toHaveLength(N);
  });
});
