import { describe, expect, it } from 'vitest';
import { buildComparison, type Comparison } from '../../src/compare';
import { priceCart } from '../../src/deals';
import type { Venue } from '../../src/model';
import type { PanelState } from '../../src/panel/state';
import { isPanelTabRequest, isTabAnswer, tabAnswer, type TabAnswer } from '../../src/panel/tabAnswer';
import { widgetView } from '../../src/panel/widgetModel';

const base = (platform: Venue['platform']): Venue => ({
  platform,
  id: platform,
  name: platform === 'wolt' ? "McDonald's Berlin" : "McDonald's Titania Palast",
  brand: "McDonald's",
  url: platform === 'wolt' ? 'https://wolt.com/x' : 'https://www.ubereats.com/store/x/abc',
  address: '',
  lat: 52.46,
  lon: 13.32,
  items: [],
  promotions: [],
  deliveryFee: null,
  hasMembership: null,
});
const wolt: Venue = {
  ...base('wolt'),
  items: [{ id: 'w1', name: 'Big Mac', priceCents: 799, available: true }],
  deliveryFee: { feeCents: 199, minOrderCents: null, label: '1,99 €' },
  eta: { minMinutes: 20, maxMinutes: 30 },
};
const uber: Venue = {
  ...base('ubereats'),
  items: [{ id: 'u1', name: 'Big Mac', priceCents: 699, available: true }],
  deliveryFee: { feeCents: 0, minOrderCents: null, label: '0 €' },
  eta: { minMinutes: 15, maxMinutes: 25 },
};
const here = { lat: 52.46, lon: 13.32 };
const c: Comparison = buildComparison(wolt, uber, { distanceKm: 0.4, ambiguous: false }, here, here);
const cart = priceCart([{ name: 'Big Mac', qty: 1 }], c);
const uberState: PanelState & { kind: 'result' } = { kind: 'result', comparison: { ...c, home: 'uber' } };

describe('tabAnswer', () => {
  it('null state is browse', () => expect(tabAnswer('wolt', null, 'en')).toEqual({ kind: 'browse', app: 'wolt' }));

  it('loading', () => expect(tabAnswer('uber', { kind: 'loading', home: 'uber' }, 'de')).toEqual({ kind: 'loading', app: 'uber' }));

  it('result carries the widget kicker, verdict and times in the asked language', () => {
    const state: PanelState = { kind: 'result', comparison: c, cart };
    for (const lang of ['en', 'de'] as const) {
      const card = widgetView(state, lang, 'all', false).card!;
      expect(card.times).not.toBeNull();
      expect(tabAnswer('wolt', state, lang)).toEqual({ kind: 'result', app: 'wolt', restaurant: c.wolt.name, kicker: card.kicker, verdict: card.verdict, times: card.times });
    }
  });

  it('restaurant is the home venue name on Uber Eats', () => {
    const a = tabAnswer('uber', uberState, 'en');
    expect(a.kind === 'result' && a.restaurant).toBe(uberState.comparison.uber.name);
  });

  it('messages use the widget pill text', () => {
    const s: PanelState = { kind: 'no-uber-address' };
    const p = widgetView(s, 'en', 'all', false).pill;
    expect(tabAnswer('wolt', s, 'en')).toEqual({ kind: 'message', app: 'wolt', lead: p.lead, rest: p.rest, link: p.link });
    expect(p.link).not.toBeNull();
  });

  it('a message without a link carries link null', () => {
    const s: PanelState = { kind: 'no-branch', home: 'wolt', venue: wolt };
    const p = widgetView(s, 'de', 'all', false).pill;
    expect(tabAnswer('wolt', s, 'de')).toEqual({ kind: 'message', app: 'wolt', lead: p.lead, rest: p.rest, link: null });
  });

  it('recognises the request and rejects others', () => {
    expect(isPanelTabRequest({ type: 'panel-tab', lang: 'de' })).toBe(true);
    expect(isPanelTabRequest({ type: 'panel-tab', lang: 'en' })).toBe(true);
    expect(isPanelTabRequest({ type: 'panel-tab', lang: 'fr' })).toBe(false);
    expect(isPanelTabRequest({ type: 'compare' })).toBe(false);
    expect(isPanelTabRequest(null)).toBe(false);
  });

  it('isTabAnswer accepts every kind and rejects junk', () => {
    const state: PanelState = { kind: 'result', comparison: c, cart };
    const good: TabAnswer[] = [
      { kind: 'elsewhere' },
      { kind: 'reload', app: 'wolt' },
      { kind: 'browse', app: 'uber' },
      { kind: 'loading', app: 'wolt' },
      tabAnswer('wolt', { kind: 'no-uber-address' }, 'en'),
      tabAnswer('wolt', { kind: 'no-branch', home: 'wolt', venue: wolt }, 'en'),
      tabAnswer('wolt', state, 'en'),
      { kind: 'result', app: 'uber', restaurant: 'R', kicker: 'K', verdict: null, times: null },
    ];
    for (const a of good) expect(isTabAnswer(a)).toBe(true);
    const bad: unknown[] = [
      null,
      undefined,
      'result',
      {},
      { kind: 'nope' },
      { kind: 'browse', app: 'deliveroo' },
      { kind: 'message', app: 'wolt', lead: 'a' },
      { kind: 'message', app: 'wolt', lead: 'a', rest: 'b', link: { href: 1, text: 'x' } },
      { kind: 'result', app: 'wolt', restaurant: 'R', kicker: 'K', verdict: { text: 1 }, times: null },
      { kind: 'result', app: 'wolt', restaurant: 'R', kicker: 'K', verdict: null, times: [] },
    ];
    for (const b of bad) expect(isTabAnswer(b)).toBe(false);
  });
});
