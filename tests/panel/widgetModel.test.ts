import { describe, expect, it } from 'vitest';
import { buildComparison, type Comparison } from '../../src/compare';
import { priceCart } from '../../src/deals';
import type { MenuItem, Venue } from '../../src/model';
import type { PanelState } from '../../src/panel/state';
import { S } from '../../src/panel/strings';
import { widgetView, type Row } from '../../src/panel/widgetModel';

const base = (platform: Venue['platform']): Venue => ({
  platform,
  id: platform,
  name: platform === 'wolt' ? "McDonald's Berlin" : "McDonald's Titania Palast",
  brand: "McDonald's",
  url: platform === 'wolt' ? 'https://wolt.com/x' : 'https://www.ubereats.com/store/x/abc',
  address: 'Schloßstraße 4-5',
  lat: 52.46,
  lon: 13.32,
  items: [],
  promotions: [],
  deliveryFee: null,
  hasMembership: null,
});
const wolt: Venue = {
  ...base('wolt'),
  items: [
    { id: 'w1', name: 'Big Mac®', priceCents: 799, available: true },
    { id: 'w2', name: 'Cheeseburger', priceCents: 299, available: true },
    { id: 'w3', name: 'Pommes', priceCents: 300, available: true },
    { id: 'w4', name: 'Nur Wolt', priceCents: 300, available: true },
  ],
  deliveryFee: { feeCents: 199, minOrderCents: null, label: '1,99 €' },
  hasMembership: false,
};
const uber: Venue = {
  ...base('ubereats'),
  items: [
    { id: 'u1', name: 'Big Mac', priceCents: 699, available: true },
    { id: 'u2', name: 'Cheeseburger', priceCents: 299, available: true },
    { id: 'u3', name: 'Pommes', priceCents: 350, available: true },
  ],
  deliveryFee: { feeCents: 0, minOrderCents: null, label: '0 €' },
  hasMembership: true,
};
const here = { lat: 52.46, lon: 13.32 };
const fee = (label: string) => ({ feeCents: null, minOrderCents: null, label });

interface Opts {
  w?: Partial<Venue>;
  u?: Partial<Venue>;
  ambiguous?: boolean;
  far?: boolean;
}
const comparison = (o: Opts = {}): Comparison =>
  buildComparison({ ...wolt, ...o.w }, { ...uber, ...o.u }, { distanceKm: 0.4, ambiguous: o.ambiguous ?? false }, o.far ? { lat: 52.5, lon: 13.32 } : here, here);
const result = (lines: { name: string; qty: number }[] | null, o: Opts = {}): PanelState => {
  const c = comparison(o);
  return { kind: 'result', comparison: c, cart: lines ? priceCart(lines, c) : undefined };
};
const one = (name: string, qty = 1) => [{ name, qty }];
const row = (rows: Row[] | null, kind: Row['kind']) => rows!.find((r) => r.kind === kind);
const FOOT = 'Item prices, delivery and deals — service & small-order fees not included.';

describe('widgetView: result cases', () => {
  it('tags off drops the segments and the active filter', () => {
    const v = widgetView(result([]), 'en', 'uber', false, false);
    expect(v.card!.segments).toEqual([]);
    expect(v.card!.filter).toBe('all');
    expect(v.activeFilter).toBeNull();
  });

  it('empty cart: menu summary pill and card', () => {
    const moreUber: MenuItem[] = [...uber.items, { id: 'u5', name: 'Nur Wolt', priceCents: 250, available: true }];
    const v = widgetView(result([], { u: { items: moreUber } }), 'en', 'all', true);
    expect(v.pill).toEqual({ mark: 'uber', lead: '2 items', rest: ' cheaper on Uber Eats · 1 on Wolt', link: null, openable: true });
    expect(v.card!.kicker).toBe('On this menu');
    expect(v.card!.big).toBe('2 cheaper on Uber Eats');
    expect(v.card!.tint).toBe('uber');
    expect(v.card!.rows).toBeNull();
    expect(v.card!.fees).toEqual({ wolt: '€1.99', uber: '€0.00' });
    expect(v.card!.awayButton).toBe(true);
    expect(v.card!.away).toEqual({ href: uber.url, name: uber.name, distance: '0.4 km from this Wolt branch', app: 'uber' });
  });

  it('no cart at all behaves like an empty cart; a tie marks same with no tint', () => {
    const v = widgetView(result(null), 'en', 'all', true);
    expect(v.pill.mark).toBe('same');
    expect(v.card!.tint).toBeNull();
    expect(v.card!.kicker).toBe('On this menu');
    expect(v.card!.rows).toBeNull();
  });

  it('empty cart with no cheaper item on either side falls back to the emptyCart text', () => {
    const v = widgetView(result([], { u: { items: [{ id: 'u2', name: 'Cheeseburger', priceCents: 299, available: true }] } }), 'en', 'all', true);
    expect(v.card!.big).toBe('Same prices on both apps');
    expect(v.pill).toMatchObject({ mark: 'same', lead: '', rest: 'Same prices on both apps' });
    expect(v.card!.tint).toBeNull();
  });

  it('pillMenu: wolt majority, singular, and no other side', () => {
    const woltWins: MenuItem[] = [
      { id: 'u1', name: 'Big Mac', priceCents: 899, available: true },
      { id: 'u2', name: 'Cheeseburger', priceCents: 399, available: true },
      { id: 'u3', name: 'Pommes', priceCents: 250, available: true },
    ];
    const v = widgetView(result([], { u: { items: woltWins } }), 'en', 'all', true);
    expect(v.pill).toMatchObject({ mark: 'wolt', lead: '2 items', rest: ' cheaper on Wolt · 1 on Uber Eats' });
    expect(v.card!.tint).toBe('wolt');
    const single = widgetView(result([], { u: { items: [woltWins[0]!] } }), 'en', 'all', true);
    expect(single.pill).toMatchObject({ mark: 'wolt', lead: '1 item', rest: ' cheaper on Wolt' });
    const de = widgetView(result([], { u: { items: woltWins } }), 'de', 'all', true);
    expect(de.pill).toMatchObject({ lead: '2 Artikel', rest: ' günstiger bei Wolt · 1 bei Uber Eats' });
    expect(de.card!.big).toBe('2 günstiger bei Wolt');
  });

  it('all missing: noneMatched, no verdict, no rows', () => {
    const v = widgetView(result(one('Nur Wolt')), 'en', 'all', true);
    expect(v.pill).toEqual({ mark: 'same', lead: '', rest: 'None of your items are on Uber Eats', link: null, openable: true });
    expect(v.card!.kicker).toBe('None of your items are on Uber Eats');
    expect(v.card!.big).toBeNull();
    expect(v.card!.tint).toBeNull();
    expect(v.card!.rows).toBeNull();
    expect(v.card!.fees).toBeNull();
    expect(v.card!.awayButton).toBe(true);
  });

  it('all-in exact, uber', () => {
    const v = widgetView(result(one('Big Mac®')), 'en', 'all', true);
    expect(v.pill).toEqual({ mark: 'uber', lead: 'Uber Eats −€2.99', rest: '', link: null, openable: true });
    expect(v.card!.kicker).toBe('Your order is cheaper on Uber Eats');
    expect(v.card!.big).toBe('Save €2.99');
    expect(v.card!.tint).toBe('uber');
    expect(v.card!.rows).toEqual([
      { kind: 'line', label: '1× Big Mac®', wolt: '€7.99', uber: '€6.99', low: 'uber', missing: false },
      { kind: 'delivery', label: 'Delivery', wolt: '€1.99', uber: '€0.00', low: 'uber', missing: false },
      { kind: 'total', label: 'Total', wolt: '€9.98', uber: '€6.99', low: 'uber', missing: false },
    ]);
    expect(v.card!.fees).toBeNull();
    expect(v.card!.awayButton).toBe(true);
  });

  it('all-in at-least: ranges and a minimum saving', () => {
    const v = widgetView(result(one('Big Mac®'), { w: { deliveryFee: fee('0 € - 1,29 €') } }), 'en', 'all', true);
    expect(v.pill).toMatchObject({ mark: 'uber', lead: 'Uber Eats −€1.00+', rest: '' });
    expect(v.card!.kicker).toBe('Your order is cheaper on Uber Eats');
    expect(v.card!.big).toBe('Save at least €1.00');
    expect(v.card!.tint).toBe('uber');
    expect(row(v.card!.rows, 'delivery')).toMatchObject({ wolt: '€0–1.29', uber: '€0.00' });
    expect(row(v.card!.rows, 'total')).toMatchObject({ label: 'Total', wolt: '€7.99–9.28', uber: '€6.99', low: 'uber' });
  });

  it('colours the cheaper delivery side only for two differing single fees', () => {
    const v = widgetView(result(one('Big Mac®'), { w: { deliveryFee: fee('0,50 €') }, u: { deliveryFee: fee('1,99 €') } }), 'en', 'all', true);
    expect(row(v.card!.rows, 'delivery')!.low).toBe('wolt');
    const range = widgetView(result(one('Big Mac®'), { w: { deliveryFee: fee('0 € - 1,29 €') } }), 'en', 'all', true);
    expect(row(range.card!.rows, 'delivery')!.low).toBeNull();
    const same = widgetView(result(one('Cheeseburger'), { u: { deliveryFee: fee('1,99 €') } }), 'en', 'all', true);
    expect(row(same.card!.rows, 'delivery')!.low).toBeNull();
    const items = widgetView(result(one('Big Mac®'), { u: { deliveryFee: null } }), 'en', 'all', true);
    expect(row(items.card!.rows, 'delivery')!.low).toBeNull();
  });

  it('all-in same', () => {
    const v = widgetView(result(one('Cheeseburger'), { u: { deliveryFee: fee('1,99 €') } }), 'en', 'all', true);
    expect(v.pill).toMatchObject({ mark: 'same', lead: 'Same price on both', rest: '' });
    expect(v.card!.kicker).toBe('Your order');
    expect(v.card!.big).toBe('Same price on both');
    expect(v.card!.tint).toBeNull();
    expect(row(v.card!.rows, 'total')).toMatchObject({ label: 'Total', wolt: '€4.98', uber: '€4.98', low: null });
    expect(row(v.card!.rows, 'line')!.low).toBeNull();
  });

  it('items basis: an unknown fee keeps the verdict to items', () => {
    const v = widgetView(result(one('Big Mac®'), { u: { deliveryFee: null } }), 'en', 'all', true);
    expect(v.pill).toMatchObject({ mark: 'uber', lead: 'Uber Eats −€1.00', rest: ' (items)' });
    expect(v.card!.kicker).toBe('Items cheaper on Uber Eats by');
    expect(v.card!.big).toBe('€1.00');
    expect(v.card!.tint).toBeNull();
    expect(row(v.card!.rows, 'delivery')).toMatchObject({ wolt: '€1.99', uber: 'unknown' });
    expect(row(v.card!.rows, 'total')).toEqual({ kind: 'total', label: 'Items', wolt: '€7.99', uber: '€6.99', low: null, missing: false });
    expect(v.card!.awayButton).toBe(true);
  });

  it('items basis with equal items says Same price (items)', () => {
    const v = widgetView(result(one('Cheeseburger'), { u: { deliveryFee: null } }), 'en', 'all', true);
    expect(v.pill).toMatchObject({ mark: 'same', lead: 'Same price', rest: ' (items)' });
    expect(v.card!.kicker).toBe('Items');
    expect(v.card!.big).toBe('Same price');
  });

  it('items form subtracts a reached cart deal from the figure and the Items cells', () => {
    const deal = { label: 'RAW', percent: null, amountOffCents: 100, minTotalCents: 500, memberOnly: null };
    const v = widgetView(result(one('Big Mac®'), { u: { deliveryFee: null, cartDeals: [deal] } }), 'en', 'all', true);
    expect(v.card!.big).toBe('€2.00');
    expect(row(v.card!.rows, 'deals')).toMatchObject({ label: 'Deals', wolt: '—', uber: '−€1.00' });
    expect(row(v.card!.rows, 'total')).toMatchObject({ wolt: '€7.99', uber: '€5.99' });
  });

  it('adds up: lines − deals + delivery = total', () => {
    const bogo: MenuItem = { id: 'u1', name: 'Big Mac', priceCents: 699, available: true, deal: { kind: 'buyXgetY', buy: 1, get: 1, label: 'RAW', memberOnly: null } };
    const v = widgetView(result(one('Big Mac®', 2), { u: { items: [bogo, ...uber.items.slice(1)] } }), 'en', 'all', true);
    const rows = v.card!.rows!;
    expect(rows.map((r) => r.kind)).toEqual(['line', 'deals', 'delivery', 'total']);
    expect(rows[0]).toMatchObject({ label: '2× Big Mac®', uber: '€13.98' });
    expect(rows[1]).toMatchObject({ label: 'Deals', wolt: '—', uber: '−€6.99' });
    expect(rows[2]).toMatchObject({ uber: '€0.00' });
    expect(rows[3]).toMatchObject({ label: 'Total', uber: '€6.99' });
  });

  it('incomplete: missing line greyed, out of both totals', () => {
    const v = widgetView(result([{ name: 'Big Mac®', qty: 1 }, { name: 'Nur Wolt', qty: 1 }]), 'en', 'all', true);
    expect(v.pill).toMatchObject({ lead: 'Uber Eats −€1.00', rest: ' (items)' });
    expect(v.card!.kicker).toBe('Items cheaper on Uber Eats by');
    expect(v.card!.rows).toContainEqual({ kind: 'line', label: '1× Nur Wolt', wolt: '€3.00', uber: '—', low: null, missing: true });
    expect(row(v.card!.rows, 'total')).toMatchObject({ label: 'Items', wolt: '€7.99', uber: '€6.99' });
    expect(v.card!.notes[0]).toBe("1 item isn't on Uber Eats, left out");
  });

  it('a missing line not on the Wolt menu shows — on both sides', () => {
    const v = widgetView(result([{ name: 'Big Mac®', qty: 1 }, { name: 'Ghost', qty: 1 }]), 'en', 'all', true);
    expect(v.card!.rows).toContainEqual({ kind: 'line', label: '1× Ghost', wolt: '—', uber: '—', low: null, missing: true });
  });

  it('empty cart: fees per app', () => {
    const o = { w: { deliveryFee: fee('0,00–1,29 €') }, u: { deliveryFee: fee('0 € Liefergebühr für 15 € oder mehr') } };
    expect(widgetView(result([], o), 'en', 'all', true).card!.fees).toEqual({ wolt: '€0–1.29', uber: '€0 from €15' });
    expect(widgetView(result(null, o), 'de', 'all', true).card!.fees).toEqual({ wolt: '0–1,29 €', uber: '0 € ab 15 €' });
    const odd = { w: { deliveryFee: fee('Gratis-Lieferung!') }, u: { deliveryFee: null } };
    expect(widgetView(result(null, odd), 'en', 'all', true).card!.fees).toEqual({ wolt: '?', uber: '?' });
  });

  it('notes keep every caveat in order', () => {
    const near = { label: 'RAW', percent: null, amountOffCents: 500, minTotalCents: 1099, memberOnly: null };
    const pct: MenuItem = { id: 'u3', name: 'Pommes', priceCents: 350, available: true, deal: { kind: 'buyXgetY', buy: 1, get: 1, label: 'RAW', memberOnly: null } };
    const v = widgetView(
      result([{ name: 'Big Mac®', qty: 1 }, { name: 'Pommes', qty: 3 }, { name: 'Nur Wolt', qty: 1 }], {
        ambiguous: true,
        far: true,
        w: { cartDeals: [{ ...near, minTotalCents: 1999 }] },
        u: { hasMembership: null, items: [uber.items[0]!, uber.items[1]!, pct] },
      }),
      'en',
      'all',
      true,
    );
    expect(v.card!.notes).toEqual([
      "1 item isn't on Uber Eats, left out",
      "Uber Eats: Add 1 more Pommes, it's free",
      'Wolt: Add €3.00 more for €5.00 off',
      'Uber Eats deals: 2-for-1',
      "Another McDonald's branch is close by — check this is the one you want.",
      'Uber Eats is set to a different address than Wolt, so prices and fees may not match your order.',
      'Uber Eats: membership status unknown',
      FOOT,
    ]);
  });

  it('membership note names each side, and is left out when neither applies', () => {
    const both = widgetView(result(one('Big Mac®'), { w: { hasMembership: true } }), 'en', 'all', true);
    expect(both.card!.notes).toContain('Wolt: Wolt+ · Uber Eats: Uber One');
    const none = widgetView(result(one('Big Mac®'), { u: { hasMembership: false } }), 'en', 'all', true);
    expect(none.card!.notes).toEqual([FOOT]);
  });

  it('deals note lists cart deals too, per side', () => {
    const deal = { label: 'RAW', percent: 10, amountOffCents: null, minTotalCents: 500, memberOnly: null };
    const v = widgetView(result(one('Big Mac®'), { w: { cartDeals: [deal] }, u: { hasMembership: false } }), 'de', 'all', true);
    expect(v.card!.notes).toContain('Wolt-Deals: 10 % Rabatt');
  });

  it('message states are pill-only', () => {
    const msg = (s: PanelState) => widgetView(s, 'en', 'uber', true);
    expect(msg({ kind: 'loading', home: 'wolt' })).toEqual({
      pill: { mark: 'info', lead: '', rest: 'Checking Uber Eats…', link: null, openable: false },
      card: null,
      activeFilter: null,
    });
    expect(msg({ kind: 'no-uber-address' }).pill).toEqual({
      mark: 'info',
      lead: 'Uber Eats has no delivery address for you yet.',
      rest: ', then reload this page.',
      link: { href: 'https://www.ubereats.com/de', text: 'Set your address on Uber Eats' },
      openable: false,
    });
    expect(msg({ kind: 'no-branch', home: 'wolt', venue: wolt }).pill).toMatchObject({ mark: 'info', lead: 'Not on Uber Eats nearby', rest: "No McDonald's on Uber Eats within 3 km delivers to your Uber Eats address.", openable: false });
    expect(msg({ kind: 'error', message: 'boom' }).pill).toMatchObject({ mark: 'info', lead: "Couldn't compare prices.", rest: 'boom', openable: false });
    expect(widgetView({ kind: 'error', message: 'Extension context invalidated.', code: 'reload' }, 'de', 'all', true).pill.rest).toBe(
      'Die Erweiterung wurde aktualisiert. Lade diese Seite neu, um Preise zu vergleichen.',
    );
    expect(msg({ kind: 'no-branch', home: 'wolt', venue: wolt }).card).toBeNull();
  });

  it('words a Wolt rate limit in the page language', () => {
    const busy = { kind: 'error', message: 'Wolt request failed: HTTP 429', code: 'busy' } as const;
    expect(widgetView(busy, 'en', 'all', true).pill.rest).toBe('Wolt is busy right now. Try again in a minute.');
    expect(widgetView(busy, 'de', 'all', true).pill.rest).toBe('Wolt ist gerade ausgelastet. Versuch es in einer Minute noch einmal.');
  });

  it('Wolt winning hides the Uber button and tints wolt', () => {
    const v = widgetView(result(one('Pommes'), { u: { deliveryFee: fee('1,99 €') } }), 'en', 'all', true);
    expect(v.pill).toMatchObject({ mark: 'wolt', lead: 'Wolt −€0.50' });
    expect(v.card!.kicker).toBe('Your order is cheaper on Wolt');
    expect(v.card!.tint).toBe('wolt');
    expect(v.card!.awayButton).toBe(false);
    expect(row(v.card!.rows, 'total')!.low).toBe('wolt');
    expect(row(v.card!.rows, 'line')!.low).toBe('wolt');
  });

  it('de copy', () => {
    const v = widgetView(result(one('Big Mac®')), 'de', 'all', true);
    expect(v.card!.kicker).toBe('Deine Bestellung ist bei Uber Eats günstiger');
    expect(v.card!.big).toBe('2,99 € sparen');
    expect(v.pill.lead).toBe('Uber Eats −2,99 €');
    expect(row(v.card!.rows, 'total')!.label).toBe('Gesamt');
    expect(v.card!.segments.map((s) => s.label)[0]).toBe('Alle');
  });
});

describe('widgetView: segments and filter', () => {
  it('labels every non-empty segment and names the active one', () => {
    const v = widgetView(result([]), 'en', 'uber', true);
    expect(v.card!.segments.map((s) => s.label)).toEqual(['All', 'Uber cheaper', 'Wolt cheaper', 'Not on Uber']);
    expect(v.card!.segments.find((s) => s.filter === 'uber')!.count).toBe(1);
    expect(v.card!.filter).toBe('uber');
    expect(v.activeFilter).toBe('Uber cheaper');
    expect(widgetView(result([]), 'en', 'all', true).activeFilter).toBeNull();
  });

  it('falls back to All when the filtered segment is empty', () => {
    const v = widgetView(result([], { u: { items: [uber.items[0]!, uber.items[1]!, { id: 'u3', name: 'Pommes', priceCents: 300, available: true }] } }), 'en', 'wolt', true);
    expect(v.card!.segments.some((s) => s.filter === 'wolt')).toBe(false);
    expect(v.card!.filter).toBe('all');
    expect(v.activeFilter).toBeNull();
  });
});

describe('direction and branch switcher', () => {
  const opts = [
    { id: 'u', name: "McDonald's Titania Palast", distanceKm: 0.4, url: 'https://www.ubereats.com/store/x/abc' },
    { id: 'b2', name: "McDonald's Clayallee", distanceKm: 2.9, url: 'https://www.ubereats.com/store/y/def' },
  ];
  const withCands = (home: 'wolt' | 'uber', candidates = opts, w: Partial<Venue> = {}, awayId = candidates[0]!.id): PanelState => ({
    kind: 'result',
    comparison: buildComparison({ ...wolt, ...w }, uber, { distanceKm: 0.4, ambiguous: false }, here, here, home, candidates, awayId),
  });
  const wOpts = [
    { id: 'wolt', name: "McDonald's Berlin", distanceKm: 0.4, url: 'https://wolt.com/x' },
    { id: 'w2', name: "McDonald's Mitte", distanceKm: 1.3, url: 'https://wolt.com/y' },
  ];

  it('Uber home: button opens Wolt and missing segment says Not on Wolt', () => {
    const v = widgetView(withCands('uber', wOpts), 'en', 'all', true);
    expect(v.card!.awayButton).toBe(true);
    expect(v.card!.away).toEqual({ href: wolt.url, name: wolt.name, distance: '0.4 km from this Uber Eats store', app: 'wolt' });
    const extra = withCands('uber', wOpts, { items: wolt.items.slice(0, 2) });
    const missing = widgetView(extra, 'en', 'all', true).card!.segments.find((s) => s.filter === 'missing');
    expect(missing?.label).toBe('Not on Wolt');
    expect(widgetView(withCands('uber', wOpts, { items: wolt.items.slice(0, 2) }), 'de', 'all', true).card!.segments.find((s) => s.filter === 'missing')?.label).toBe('Nicht bei Wolt');
  });

  it('branches listed with current marked when ≥ 2 candidates', () => {
    const v = widgetView(withCands('wolt'), 'en', 'all', true);
    expect(v.card!.branches).toEqual([
      { id: 'u', name: "McDonald's Titania Palast", distance: '0.4 km', current: true },
      { id: 'b2', name: "McDonald's Clayallee", distance: '2.9 km', current: false },
    ]);
    expect(widgetView(withCands('wolt'), 'de', 'all', true).card!.branches![1]!.distance).toBe('2,9 km');
  });

  it('Uber home: marks the picked branch even when the Wolt venue id and url differ from the candidate', () => {
    const cands = [
      { id: 'slug-a', name: 'A', distanceKm: 0.4, url: 'https://wolt.com/en/x/slug-a' },
      { id: 'slug-b', name: 'B', distanceKm: 1.3, url: 'https://wolt.com/en/x/slug-b' },
    ];
    const v = widgetView(withCands('uber', cands, { id: 'numeric-venue-id', url: 'https://other.example/v' }, 'slug-b'), 'en', 'all', true);
    expect(v.card!.branches!.map((b) => b.current)).toEqual([false, true]);
  });

  it('no branch list with one candidate', () => {
    expect(widgetView(withCands('wolt', [opts[0]!]), 'en', 'all', true).card!.branches).toBeNull();
    expect(widgetView(result([]), 'en', 'all', true).card!.branches).toBeNull();
  });

  it('drops the other-branch note when the list is shown', () => {
    const note = "Another McDonald's branch is close by — check this is the one you want.";
    const amb = (cands: typeof opts) => {
      const c = buildComparison(wolt, uber, { distanceKm: 0.4, ambiguous: true }, here, here, 'wolt', cands);
      return widgetView({ kind: 'result', comparison: c }, 'en', 'all', true).card!.notes;
    };
    expect(amb(opts)).not.toContain(note);
    expect(amb([])).toContain(note);
  });

  it('no-branch pill words the direction', () => {
    expect(widgetView({ kind: 'no-branch', home: 'uber', venue: uber }, 'en', 'all', true).pill.rest).toBe("No McDonald's nearby on Wolt");
    expect(widgetView({ kind: 'no-branch', home: 'uber', venue: uber }, 'de', 'all', true).pill.rest).toBe("Kein McDonald's in der Nähe bei Wolt");
    expect(widgetView({ kind: 'no-branch', home: 'wolt', venue: wolt }, 'en', 'all', true).pill.rest).toBe(S.en.noBranch("McDonald's"));
  });

  it('Uber home no-branch pill: Not on Wolt, falling back to the store name without a brand', () => {
    expect(widgetView({ kind: 'no-branch', home: 'uber', venue: uber }, 'en', 'all', true).pill).toMatchObject({ lead: 'Not on Wolt', rest: "No McDonald's nearby on Wolt" });
    expect(widgetView({ kind: 'no-branch', home: 'uber', venue: uber }, 'de', 'all', true).pill).toMatchObject({ lead: 'Nicht bei Wolt', rest: "Kein McDonald's in der Nähe bei Wolt" });
    const indie = { ...uber, name: 'Samakki Talad Thai', brand: '' };
    expect(widgetView({ kind: 'no-branch', home: 'uber', venue: indie }, 'en', 'all', true).pill.rest).toBe('No Samakki Talad Thai nearby on Wolt');
    expect(widgetView({ kind: 'no-branch', home: 'uber', venue: indie }, 'de', 'all', true).pill.rest).toBe('Kein Samakki Talad Thai in der Nähe bei Wolt');
  });

  it('Uber home: notes and empty-match text name Wolt as the away app', () => {
    const uberCart = (lines: { name: string; qty: number }[], lang: 'en' | 'de') => {
      const c = buildComparison(wolt, uber, { distanceKm: 0.4, ambiguous: false }, here, here, 'uber', wOpts);
      return widgetView({ kind: 'result', comparison: c, cart: priceCart(lines, c) }, lang, 'all', true);
    };
    const some = [{ name: 'Big Mac', qty: 1 }, { name: 'Ghost', qty: 1 }];
    expect(uberCart(some, 'en').card!.notes[0]).toBe("1 item isn't on Wolt, left out");
    expect(uberCart(some, 'de').card!.notes[0]).toBe('1 Artikel ist nicht bei Wolt, ausgelassen');
    expect(uberCart([...some, { name: 'Ghost 2', qty: 1 }], 'de').card!.notes[0]).toBe('2 Artikel sind nicht bei Wolt, ausgelassen');
    expect(uberCart(one('Ghost'), 'en').pill.rest).toBe('None of your items are on Wolt');
    expect(uberCart(one('Ghost'), 'de').card!.kicker).toBe('Keiner deiner Artikel ist bei Wolt');
  });

  it('loading names the app being checked', () => {
    expect(widgetView({ kind: 'loading', home: 'uber' }, 'en', 'all', true).pill.rest).toBe('Checking Wolt…');
    expect(widgetView({ kind: 'loading', home: 'uber' }, 'de', 'all', true).pill.rest).toBe('Wolt wird geprüft…');
    expect(widgetView({ kind: 'loading', home: 'wolt' }, 'de', 'all', true).pill.rest).toBe('Uber Eats wird geprüft…');
  });

  it('Uber home: Uber winning hides the Wolt button', () => {
    const c = buildComparison(wolt, { ...uber, deliveryFee: fee('0 €') }, { distanceKm: 0.4, ambiguous: false }, here, here, 'uber', wOpts);
    const v = widgetView({ kind: 'result', comparison: c, cart: priceCart(one('Big Mac'), c) }, 'en', 'all', true);
    expect(v.card!.tint).toBe('uber');
    expect(v.card!.awayButton).toBe(false);
  });
});
