import { describe, expect, it } from 'vitest';
import { buildComparison, type Comparison } from '../../src/compare';
import { priceCart } from '../../src/deals';
import type { FeeMemory, Observation } from '../../src/feeMemory';
import type { MenuItem, Venue } from '../../src/model';
import type { PanelState } from '../../src/panel/state';
import { S } from '../../src/panel/strings';
import { meterCells, widgetView, type CostRow } from '../../src/panel/widgetModel';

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
  memory?: FeeMemory;
}
const comparison = (o: Opts = {}): Comparison =>
  buildComparison({ ...wolt, ...o.w }, { ...uber, ...o.u }, { distanceKm: 0.4, ambiguous: o.ambiguous ?? false }, o.far ? { lat: 52.5, lon: 13.32 } : here, here);
const result = (lines: { name: string; qty: number }[] | null, o: Opts = {}): PanelState => {
  const c = comparison(o);
  return { kind: 'result', comparison: c, cart: lines ? priceCart(lines, c, null, o.memory) : undefined };
};
const one = (name: string, qty = 1) => [{ name, qty }];
const obs = (subtotalCents: number, serviceCents: number, member: boolean): Observation => ({
  subtotalCents,
  serviceCents,
  smallOrderCents: 0,
  deliveryCents: 0,
  otherCents: 0,
  totalCents: subtotalCents + serviceCents,
  member,
  at: 1,
});
/** Learned flat fees on both apps: €1.49 service for members, €0.99 for non-members, no small-order fee. */
const flat = (): Observation[] => [obs(100, 149, true), obs(100000, 149, true), obs(100, 99, false), obs(100000, 99, false)];
const FLAT: FeeMemory = { wolt: flat(), uber: flat() };
const costRow = (rows: CostRow[] | null, kind: CostRow['kind']) => rows!.find((r) => r.kind === kind)!;
const FOOT = 'Includes items, deals, delivery, service and small-order fees. Not included: tips, credits and promo codes.';

describe('widgetView: result cases', () => {
  it('Items row: Cheeseburger×2 + Big Mac counts 3 units, not 2 lines', () => {
    const lines = [{ name: 'Cheeseburger', qty: 2 }, { name: 'Big Mac®', qty: 1 }];
    expect(costRow(widgetView(result(lines), 'en', 'all', false).card!.table, 'items').label).toBe('3 items');
    expect(costRow(widgetView(result(lines), 'de', 'all', false).card!.table, 'items').label).toBe('3 Artikel');
  });

  it('Items row: matched units of all units when a line is missing', () => {
    const lines = [{ name: 'Cheeseburger', qty: 2 }, { name: 'Nur Wolt', qty: 3 }];
    expect(costRow(widgetView(result(lines), 'en', 'all', false).card!.table, 'items').label).toBe('2 of 5 items');
    expect(costRow(widgetView(result(lines), 'de', 'all', false).card!.table, 'items').label).toBe('2 von 5 Artikeln');
  });

  it('the card carries only the verdict-first fields', () => {
    for (const st of [result([]), result(one('Big Mac®')), result(one('Nur Wolt'))]) {
      expect(Object.keys(widgetView(st, 'en', 'all', false).card!).sort()).toEqual(
        ['action', 'away', 'branches', 'details', 'filter', 'form', 'kicker', 'lines', 'segments', 'sure', 'table', 'times', 'tint', 'verdict', 'warnings'],
      );
    }
  });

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
    expect(v.card!.verdict!.text).toBe('2 cheaper on Uber Eats');
    expect(v.card!.tint).toBe('uber');
    expect(v.card!.lines).toBeNull();
    expect(costRow(v.card!.table, 'delivery')).toMatchObject({ wolt: '€1.99', uber: '€0.00' });
    expect(v.card!.times).toBeNull();
    expect(v.card!.action.kind).toBe('open');
    expect(v.card!.away).toEqual({ href: uber.url, name: uber.name, distance: '0.4 km from this Wolt branch', app: 'uber' });
  });

  it('no cart at all behaves like an empty cart; a tie marks same with no tint', () => {
    const v = widgetView(result(null), 'en', 'all', true);
    expect(v.pill.mark).toBe('same');
    expect(v.card!.tint).toBeNull();
    expect(v.card!.kicker).toBe('On this menu');
    expect(v.card!.lines).toBeNull();
  });

  it('empty cart with no cheaper item on either side falls back to the emptyCart text', () => {
    const v = widgetView(result([], { u: { items: [{ id: 'u2', name: 'Cheeseburger', priceCents: 299, available: true }] } }), 'en', 'all', true);
    expect(v.card!.verdict!.text).toBe('Same prices on both apps');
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
    expect(de.card!.verdict!.text).toBe('2 günstiger bei Wolt');
  });

  it('all missing: noneMatched, no verdict, no rows', () => {
    const v = widgetView(result(one('Nur Wolt')), 'en', 'all', true);
    expect(v.pill).toEqual({ mark: 'same', lead: '', rest: 'None of your items are on Uber Eats', link: null, openable: true });
    expect(v.card!.kicker).toBe('Your order');
    expect(v.card!.verdict!.text).toBe('None of your items are on Uber Eats');
    expect(v.card!.tint).toBeNull();
    expect(v.card!.table).toBeNull();
    expect(v.card!.lines).toBeNull();
    expect(v.card!.action.kind).toBe('open');
  });

  it('all-in exact, uber', () => {
    const v = widgetView(result(one('Big Mac®'), { memory: FLAT }), 'en', 'all', true);
    expect(v.pill).toEqual({ mark: 'uber', lead: 'Uber Eats −€2.49', rest: '', link: null, openable: true });
    expect(v.card!.kicker).toBe('Your order, everything included');
    expect(v.card!.verdict!.text).toBe('Uber Eats is €2.49 cheaper');
    expect(v.card!.tint).toBe('uber');
    expect(v.card!.table).toEqual([
      { kind: 'items', label: '1 item', wolt: '€7.99', uber: '€6.99', low: 'uber', win: null, muted: false },
      { kind: 'delivery', label: 'Delivery', wolt: '€1.99', uber: '€0.00', low: 'uber', win: null, muted: false },
      { kind: 'service', label: 'Service fee', wolt: '€0.99', uber: '€1.49', low: 'wolt', win: null, muted: false },
      { kind: 'total', label: 'Total', wolt: '€10.97', uber: '€8.48', low: null, win: 'uber', muted: false },
    ]);
    expect(v.card!.lines).toEqual([{ label: '1× Big Mac®', wolt: '€7.99', uber: '€6.99', low: 'uber', missing: false, unsure: false }]);
    expect(v.card!.action.kind).toBe('open');
  });

  it('all-in at-least: ranges and a minimum saving', () => {
    const v = widgetView(result(one('Big Mac®'), { w: { deliveryFee: fee('0 € - 1,29 €') }, memory: FLAT }), 'en', 'all', true);
    expect(v.pill).toMatchObject({ mark: 'uber', lead: 'Uber Eats −€0.50+', rest: '' });
    expect(v.card!.kicker).toBe('Your order, everything included');
    expect(v.card!.verdict!.text).toBe('Uber Eats is at least €0.50 cheaper');
    expect(v.card!.tint).toBe('uber');
    expect(costRow(v.card!.table, 'delivery')).toMatchObject({ wolt: '€0–1.29', uber: '€0.00' });
    expect(costRow(v.card!.table, 'total')).toMatchObject({ label: 'Total', wolt: '€8.98–10.27', uber: '€8.48', win: 'uber' });
  });

  it('colours the cheaper delivery side only for two differing single fees', () => {
    const v = widgetView(result(one('Big Mac®'), { w: { deliveryFee: fee('0,50 €') }, u: { deliveryFee: fee('1,99 €') } }), 'en', 'all', true);
    expect(costRow(v.card!.table, 'delivery').low).toBe('wolt');
    const range = widgetView(result(one('Big Mac®'), { w: { deliveryFee: fee('0 € - 1,29 €') } }), 'en', 'all', true);
    expect(costRow(range.card!.table, 'delivery').low).toBeNull();
    const same = widgetView(result(one('Cheeseburger'), { u: { deliveryFee: fee('1,99 €') } }), 'en', 'all', true);
    expect(costRow(same.card!.table, 'delivery').low).toBeNull();
    const items = widgetView(result(one('Big Mac®'), { u: { deliveryFee: null } }), 'en', 'all', true);
    expect(costRow(items.card!.table, 'delivery').low).toBeNull();
  });

  it('all-in same', () => {
    const v = widgetView(result(one('Cheeseburger'), { w: { hasMembership: true }, u: { deliveryFee: fee('1,99 €') }, memory: FLAT }), 'en', 'all', true);
    expect(v.pill).toMatchObject({ mark: 'same', lead: 'Same price on both', rest: '' });
    expect(v.card!.kicker).toBe('Your order, everything included');
    expect(v.card!.verdict!.text).toBe('Same price');
    expect(v.card!.tint).toBeNull();
    expect(costRow(v.card!.table, 'total')).toMatchObject({ label: 'Total', wolt: '€6.47', uber: '€6.47', win: null });
    expect(v.card!.lines![0]!.low).toBeNull();
  });

  it('items basis: an unknown fee keeps the verdict to items', () => {
    const v = widgetView(result(one('Big Mac®'), { u: { deliveryFee: null } }), 'en', 'all', true);
    expect(v.pill).toMatchObject({ mark: 'uber', lead: 'Uber Eats −€1.00', rest: ' (items)' });
    expect(v.card!.kicker).toBe('Your order, items and deals only');
    expect(v.card!.verdict!.text).toBe('Uber Eats is €1.00 cheaper');
    expect(v.card!.tint).toBeNull();
    expect(costRow(v.card!.table, 'delivery')).toMatchObject({ wolt: '€1.99', uber: 'unknown' });
    expect(costRow(v.card!.table, 'total')).toEqual({ kind: 'total', label: 'Items total', wolt: '€7.99', uber: '€6.99', low: null, win: 'uber', muted: false });
    expect(v.card!.action.kind).toBe('open');
  });

  it('items basis with equal items says Same price (items)', () => {
    const v = widgetView(result(one('Cheeseburger'), { u: { deliveryFee: null } }), 'en', 'all', true);
    expect(v.pill).toMatchObject({ mark: 'same', lead: 'Same price', rest: ' (items)' });
    expect(v.card!.kicker).toBe('Your order, items and deals only');
    expect(v.card!.verdict!.text).toBe('Same price');
  });

  it('items form subtracts a reached cart deal from the figure and the Items cells', () => {
    const deal = { label: 'RAW', percent: null, amountOffCents: 100, minTotalCents: 500, memberOnly: null };
    const v = widgetView(result(one('Big Mac®'), { u: { deliveryFee: null, cartDeals: [deal] } }), 'en', 'all', true);
    expect(v.card!.verdict!.text).toBe('Uber Eats is €2.00 cheaper');
    expect(costRow(v.card!.table, 'deals')).toMatchObject({ label: 'Deals', wolt: '€0.00', uber: '−€1.00' });
    expect(costRow(v.card!.table, 'total')).toMatchObject({ wolt: '€7.99', uber: '€5.99' });
  });

  it('adds up: items − deals + delivery + service fee = total', () => {
    const bogo: MenuItem = { id: 'u1', name: 'Big Mac', priceCents: 699, available: true, deal: { kind: 'buyXgetY', buy: 1, get: 1, label: 'RAW', memberOnly: null } };
    const v = widgetView(result(one('Big Mac®', 2), { u: { items: [bogo, ...uber.items.slice(1)] } }), 'en', 'all', true);
    const rows = v.card!.table!;
    expect(rows.map((r) => r.kind)).toEqual(['items', 'deals', 'delivery', 'service', 'total']);
    expect(v.card!.lines![0]).toMatchObject({ label: '2× Big Mac®', uber: '€13.98' });
    expect(rows[0]).toMatchObject({ label: '2 items', uber: '€13.98' });
    expect(rows[1]).toMatchObject({ label: 'Deals', wolt: '€0.00', uber: '−€6.99' });
    expect(rows[2]).toMatchObject({ uber: '€0.00' });
    expect(rows[3]).toMatchObject({ label: 'Service fee', uber: '≈ €1.49' });
    expect(rows[4]).toMatchObject({ label: 'Total', uber: '≈ €8.48' });
  });

  it('incomplete: missing line greyed, out of both totals', () => {
    const v = widgetView(result([{ name: 'Big Mac®', qty: 1 }, { name: 'Nur Wolt', qty: 1 }]), 'en', 'all', true);
    expect(v.pill).toMatchObject({ lead: 'Uber Eats −€1.00', rest: ' (items)' });
    expect(v.card!.kicker).toBe('Your order, items and deals only');
    expect(v.card!.lines).toContainEqual({ label: '1× Nur Wolt', wolt: '€3.00', uber: '—', low: null, missing: true, unsure: false });
    expect(costRow(v.card!.table, 'total')).toMatchObject({ label: 'Items total', wolt: '€7.99', uber: '€6.99' });
    expect(v.card!.sure!.text).toContain("Nur Wolt isn't on Uber Eats");
  });

  it("empty cart: a remembered Wolt+ member's quoted Wolt fee reads as a range from €0", () => {
    const o = { w: { hasMembership: true, deliveryFee: { feeCents: 129, minOrderCents: null, label: '1,29 €' }, deliveryFeeQuotedForNonMember: true } };
    expect(costRow(widgetView(result([], o), 'en', 'all', true).card!.table, 'delivery').wolt).toBe('€0–1.29');
    expect(costRow(widgetView(result(null, o), 'de', 'all', true).card!.table, 'delivery').wolt).toBe('0–1,29 €');
  });

  it('a missing line not on the Wolt menu shows — on both sides', () => {
    const v = widgetView(result([{ name: 'Big Mac®', qty: 1 }, { name: 'Ghost', qty: 1 }]), 'en', 'all', true);
    expect(v.card!.lines).toContainEqual({ label: '1× Ghost', wolt: '—', uber: '—', low: null, missing: true, unsure: false });
  });

  it('empty cart: fees per app', () => {
    const o = { w: { deliveryFee: fee('0,00–1,29 €') }, u: { deliveryFee: fee('0 € Liefergebühr für 15 € oder mehr') } };
    expect(costRow(widgetView(result([], o), 'en', 'all', true).card!.table, 'delivery')).toMatchObject({ wolt: '€0–1.29', uber: '€0 from €15' });
    expect(costRow(widgetView(result(null, o), 'de', 'all', true).card!.table, 'delivery')).toMatchObject({ wolt: '0–1,29 €', uber: '0 € ab 15 €' });
    const odd = { w: { deliveryFee: fee('Gratis-Lieferung!') }, u: { deliveryFee: null } };
    expect(costRow(widgetView(result(null, odd), 'en', 'all', true).card!.table, 'delivery')).toMatchObject({ wolt: '?', uber: '?' });
  });

  it('warnings and details keep every caveat in order', () => {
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
    expect(v.card!.warnings).toEqual([
      "Another McDonald's branch is close by — check this is the one you want.",
      'Uber Eats is set to a different address than Wolt, so prices and fees may not match your order.',
    ]);
    expect(v.card!.details).toEqual([
      "Uber Eats: Add 1 more Pommes, it's free",
      'Wolt: Add €3.00 more for €5.00 off',
      'Uber Eats deals: 2-for-1',
      'Uber Eats: membership status unknown',
      S.en.footnoteIncomplete,
    ]);
    expect(v.card!.sure!.text).toContain("Nur Wolt isn't on Uber Eats");
  });

  it('membership note names each side, and is left out when neither applies', () => {
    const both = widgetView(result(one('Big Mac®'), { w: { hasMembership: true } }), 'en', 'all', true);
    expect(both.card!.details).toContain('Wolt: Wolt+ · Uber Eats: Uber One');
    const none = widgetView(result(one('Big Mac®'), { u: { hasMembership: false } }), 'en', 'all', true);
    expect(none.card!.details).toEqual([FOOT, S.en.approxNote]);
  });

  it('deals note lists cart deals too, per side', () => {
    const deal = { label: 'RAW', percent: 10, amountOffCents: null, minTotalCents: 500, memberOnly: null };
    const v = widgetView(result(one('Big Mac®'), { w: { cartDeals: [deal] }, u: { hasMembership: false } }), 'de', 'all', true);
    expect(v.card!.details).toContain('Wolt-Deals: 10 % Rabatt');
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

  it('Wolt winning shows the quiet note and tints wolt', () => {
    const v = widgetView(result(one('Pommes'), { u: { deliveryFee: fee('1,99 €') }, memory: FLAT }), 'en', 'all', true);
    expect(v.pill).toMatchObject({ mark: 'wolt', lead: 'Wolt −€1.00' });
    expect(v.card!.kicker).toBe('Your order, everything included');
    expect(v.card!.tint).toBe('wolt');
    expect(v.card!.action.kind).toBe('here');
    expect(costRow(v.card!.table, 'total').win).toBe('wolt');
    expect(v.card!.lines![0]!.low).toBe('wolt');
  });

  it('de copy', () => {
    const v = widgetView(result(one('Big Mac®'), { memory: FLAT }), 'de', 'all', true);
    expect(v.card!.kicker).toBe('Deine Bestellung, alles inklusive');
    expect(v.card!.verdict!.text).toBe('Uber Eats ist 2,49 € günstiger');
    expect(v.pill.lead).toBe('Uber Eats −2,49 €');
    expect(costRow(v.card!.table, 'total').label).toBe('Gesamt');
    expect(v.card!.segments.map((s) => s.label)[0]).toBe('Alle');
  });
});

describe('widgetView: fees, estimates and delivery times', () => {
  const baba = (cents: number): MenuItem[] => [{ id: 'b', name: 'Baba Teller', priceCents: cents, available: true }];
  const ETA = { w: { eta: { minMinutes: 20, maxMinutes: 30 } }, u: { eta: { minMinutes: 32, maxMinutes: 62 } } };
  /** Wolt non-member, Uber One member, free delivery on both, both deliver in known times */
  const opts = (o: Opts = {}): Opts => ({
    ...o,
    w: { items: baba(1000), deliveryFee: fee('0 €'), ...ETA.w, ...o.w },
    u: { items: baba(1000), deliveryFee: fee('0 €'), ...ETA.u, ...o.u },
  });
  const order = one('Baba Teller');

  it('shows service fee, total and delivery time tiles with estimates marked', () => {
    const v = widgetView(result(order, opts()), 'en', 'all', false);
    const rows = v.card!.table!;
    expect(rows.map((r) => r.kind)).toEqual(['items', 'delivery', 'service', 'total']);
    expect(costRow(rows, 'service')).toMatchObject({ label: 'Service fee', wolt: '≈ €0.80', uber: '≈ €1.49', about: { wolt: true, uber: true }, low: null });
    expect(costRow(rows, 'total')).toMatchObject({ wolt: '≈ €10.80', uber: '≈ €11.49', about: { wolt: true, uber: true }, win: 'wolt' });
    expect(v.card!.times).toEqual([
      { app: 'wolt', name: 'Wolt', text: '20–30 min', faster: true },
      { app: 'uber', name: 'Uber Eats', text: '32–62 min', faster: false },
    ]);
    expect(v.card!.verdict!.text).toBe('Wolt is about €0.69 cheaper');
    expect(v.pill.lead).toBe('Wolt about −€0.69');
    expect(v.card!.details.slice(-2)).toEqual([S.en.footnote, S.en.approxNote]);
  });

  it('words the estimates in German', () => {
    const v = widgetView(result(order, opts()), 'de', 'all', false);
    expect(costRow(v.card!.table, 'service')).toMatchObject({ label: 'Servicegebühr', wolt: '≈ 0,80 €' });
    expect(v.card!.times![0]).toMatchObject({ name: 'Wolt', text: '20–30 Min.' });
    expect(v.card!.verdict!.text).toBe('Wolt ist ca. 0,69 € günstiger');
    expect(v.pill.lead).toBe('Wolt ca. −0,69 €');
  });

  it('hides the small-order row when both sides are 0 and shows it otherwise', () => {
    const none = widgetView(result(order, opts()), 'en', 'all', false);
    expect(none.card!.table!.find((r) => r.kind === 'smallOrder')).toBeUndefined();
    const small = widgetView(result(order, opts({ w: { smallOrderFreeFromCents: 1200 } })), 'en', 'all', false);
    const rows = small.card!.table!;
    expect(rows.map((r) => r.kind)).toEqual(['items', 'delivery', 'service', 'smallOrder', 'total']);
    expect(costRow(rows, 'smallOrder')).toMatchObject({ label: 'Small-order fee', wolt: '≈ €2.00', uber: '≈ €0.00', about: { wolt: true, uber: true } });
  });

  it('drops the approx note and ≈ when everything is learned', () => {
    const v = widgetView(result(order, opts({ memory: FLAT })), 'en', 'all', false);
    const rows = v.card!.table!;
    for (const r of rows) expect(`${r.wolt} ${r.uber}`).not.toContain('≈');
    expect(costRow(rows, 'service')).toEqual({ kind: 'service', label: 'Service fee', wolt: '€0.99', uber: '€1.49', low: 'wolt', win: null, muted: false });
    expect(costRow(rows, 'total').about).toBeUndefined();
    expect(v.card!.verdict!.text).toBe('Wolt is €0.50 cheaper');
    expect(v.card!.details[v.card!.details.length - 1]).toBe(S.en.footnote);
    expect(v.card!.details).not.toContain(S.en.approxNote);
  });

  it('marks only the side whose fees are still estimates', () => {
    const memory: FeeMemory = { wolt: flat(), uber: [] };
    const v = widgetView(result(order, opts({ memory })), 'en', 'all', false);
    expect(costRow(v.card!.table, 'service')).toMatchObject({ wolt: '€0.99', uber: '≈ €1.49', about: { wolt: false, uber: true } });
    expect(costRow(v.card!.table, 'total')).toMatchObject({ wolt: '€10.99', uber: '≈ €11.49', about: { wolt: false, uber: true } });
    expect(v.card!.verdict!.text).toBe('Wolt is about €0.50 cheaper');
  });

  it('shows the delivery time tiles with the items-only table too', () => {
    const v = widgetView(result(order, opts({ u: { deliveryFee: null } })), 'en', 'all', false);
    const rows = v.card!.table!;
    expect(rows.map((r) => r.kind)).toEqual(['items', 'delivery', 'total']);
    expect(costRow(rows, 'total').label).toBe('Items total');
    expect(v.card!.times!.map((x) => [x.text, x.faster])).toEqual([['20–30 min', true], ['32–62 min', false]]);
  });

  it('shows "—" for a side without delivery time and no tiles when neither knows it', () => {
    const one_ = widgetView(result(order, opts({ u: { eta: null } })), 'en', 'all', false);
    expect(one_.card!.times!.map((x) => [x.text, x.faster])).toEqual([['20–30 min', false], ['—', false]]);
    const neither = widgetView(result(order, opts({ w: { eta: null }, u: { eta: null } })), 'en', 'all', false);
    expect(neither.card!.times).toBeNull();
    const same = widgetView(result(order, opts({ u: { eta: { minMinutes: 25, maxMinutes: 25 } } })), 'en', 'all', false);
    expect(same.card!.times!.map((x) => [x.text, x.faster])).toEqual([['20–30 min', false], ['25 min', false]]);
  });

  it('says "About the same" for an estimated tie', () => {
    const v = widgetView(result(order, opts({ w: { hasMembership: true } })), 'en', 'all', false);
    expect(v.pill).toMatchObject({ mark: 'same', lead: '', rest: S.en.sameAbout });
    expect(v.card!.verdict!.text).toBe(S.en.sameAbout);
    expect(S.de.sameAbout).toBe('Etwa gleich bei beiden');
  });

  it('uses the items footnote and no ≈ note on the items-only table', () => {
    const unknown = widgetView(result(order, opts({ u: { deliveryFee: null } })), 'en', 'all', false);
    expect(unknown.card!.details[unknown.card!.details.length - 1]).toBe(S.en.footnoteItems);
    expect(unknown.card!.details).not.toContain(S.en.approxNote);
    expect(unknown.card!.details).not.toContain(S.en.footnote);
    expect(unknown.card!.table!.map((r) => r.kind)).toEqual(['items', 'delivery', 'total']);
    const incomplete = widgetView(result([...order, { name: 'Nur Wolt', qty: 1 }], opts({ w: { items: [...baba(1000), wolt.items[3]!] } })), 'en', 'all', false);
    expect(incomplete.card!.details[incomplete.card!.details.length - 1]).toBe(S.en.footnoteIncomplete);
    expect(incomplete.card!.details).not.toContain(S.en.footnoteItems);
    expect(incomplete.card!.details).not.toContain(S.en.approxNote);
  });

  it('says why when an item is missing but delivery is known on both apps', () => {
    const cart = [...order, { name: 'Nur Wolt', qty: 1 }];
    const v = widgetView(result(cart, opts({ w: { items: [...baba(1000), wolt.items[3]!], deliveryFee: fee('0 €') }, u: { deliveryFee: fee('1,99 €') } })), 'en', 'all', false);
    expect(costRow(v.card!.table, 'delivery')).toMatchObject({ wolt: '€0.00', uber: '€1.99' });
    expect(v.card!.details[v.card!.details.length - 1]).toBe(S.en.footnoteIncomplete);
    expect(S.en.footnoteIncomplete).toBe("Items and deals only: an item isn't on both apps, so delivery and fees aren't counted.");
    expect(S.de.footnoteIncomplete).toBe('Nur Artikel und Deals: Ein Artikel ist nicht bei beiden Apps, daher sind Lieferung und Gebühren nicht eingerechnet.');
  });

  it('shows the full comparison when both delivery fees are known but their ranges leave the winner open', () => {
    const v = widgetView(result(order, opts({ w: { deliveryFee: fee('0,99–3,99 €') }, u: { deliveryFee: fee('1,99 €') } })), 'en', 'all', false);
    expect(v.card!.form).toBe('all-in');
    expect(v.card!.verdict).toEqual({ text: 'Too close to call', app: null, appName: null });
    expect(costRow(v.card!.table, 'total').label).toBe('Total');
    expect(v.card!.details).not.toContain(S.en.footnoteItems);
  });

  it('shows no footnote about totals when no item matched', () => {
    const v = widgetView(result(one('Nur Wolt'), opts({ w: { items: [wolt.items[3]!] } })), 'en', 'all', false);
    expect(v.card!.table).toBeNull();
    for (const n of [S.en.footnote, S.en.footnoteItems, S.en.footnoteIncomplete, S.en.approxNote]) expect(v.card!.details).not.toContain(n);
  });

  it('keeps the general footnote on the menu view', () => {
    const v = widgetView(result([], opts()), 'en', 'all', false);
    expect(v.card!.details[v.card!.details.length - 1]).toBe(S.en.footnote);
  });

  it('shows delivery time on the empty-cart menu view', () => {
    expect(widgetView(result(null, opts()), 'de', 'all', false).card!.times!.map((x) => [x.text, x.faster])).toEqual([['20–30 Min.', true], ['32–62 Min.', false]]);
    expect(widgetView(result(null), 'en', 'all', false).card!.times).toBeNull();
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
    expect(v.card!.action).toEqual({ kind: 'open', app: 'wolt', href: wolt.url, text: 'Open on Wolt ↗' });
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

  it('keeps the other-branch note visible when the list is in Details, pointing there', () => {
    const amb = (cands: typeof opts) => {
      const c = buildComparison(wolt, uber, { distanceKm: 0.4, ambiguous: true }, here, here, 'wolt', cands);
      return widgetView({ kind: 'result', comparison: c }, 'en', 'all', true).card!.warnings;
    };
    expect(amb(opts)).toContain(S.en.otherBranchListed("McDonald's"));
    expect(amb([])).toContain(S.en.otherBranch("McDonald's"));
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

  it('Uber home: the sure line and empty-match text name Wolt as the away app', () => {
    const uberCart = (lines: { name: string; qty: number }[], lang: 'en' | 'de') => {
      const c = buildComparison(wolt, uber, { distanceKm: 0.4, ambiguous: false }, here, here, 'uber', wOpts);
      return widgetView({ kind: 'result', comparison: c, cart: priceCart(lines, c) }, lang, 'all', true);
    };
    const some = [{ name: 'Big Mac', qty: 1 }, { name: 'Ghost', qty: 1 }];
    expect(uberCart(some, 'en').card!.sure!.text).toContain("Ghost isn't on Wolt");
    expect(uberCart(some, 'de').card!.sure!.text).toContain('Ghost gibt es nicht bei Wolt');
    expect(uberCart([...some, { name: 'Ghost 2', qty: 1 }], 'de').card!.sure!.text).toContain('2 Artikel gibt es nicht bei Wolt');
    expect(uberCart(one('Ghost'), 'en').pill.rest).toBe('None of your items are on Wolt');
    expect(uberCart(one('Ghost'), 'de').card!.verdict!.text).toBe('Keiner deiner Artikel ist bei Wolt');
  });

  it("Uber home, Wolt menu partial: unmatched lines can't be checked, never 'not on Wolt'", () => {
    const uberCart = (lines: { name: string; qty: number }[], lang: 'en' | 'de') => {
      const c = buildComparison({ ...wolt, menuPartial: true }, uber, { distanceKm: 0.4, ambiguous: false }, here, here, 'uber', wOpts);
      return widgetView({ kind: 'result', comparison: c, cart: priceCart(lines, c) }, lang, 'all', true);
    };
    const some = [{ name: 'Big Mac', qty: 1 }, { name: 'Ghost', qty: 1 }];
    const en = uberCart(some, 'en');
    expect(en.card!.sure!.text).toBe("Exact for 1 of 2 items · Ghost can't be checked on Wolt");
    expect(uberCart(some, 'de').card!.sure!.text).toContain('Ghost ist auf Wolt nicht prüfbar');
    expect(uberCart([...some, { name: 'Ghost 2', qty: 1 }], 'en').card!.sure!.text).toContain("2 items can't be checked on Wolt");
    expect(uberCart([...some, { name: 'Ghost 2', qty: 1 }], 'de').card!.sure!.text).toContain('2 Artikel sind auf Wolt nicht prüfbar');
    expect(en.card!.details[en.card!.details.length - 1]).toBe(S.en.footnotePartial);
    expect(en.card!.details).not.toContain(S.en.footnoteIncomplete);
    expect(uberCart(one('Ghost'), 'en').pill.rest).toBe("Can't check your items on Wolt");
    expect(uberCart(one('Ghost'), 'de').card!.verdict!.text).toBe('Deine Artikel sind auf Wolt nicht prüfbar');
    for (const lang of ['en', 'de'] as const) {
      const all = [uberCart(some, lang), uberCart(one('Ghost'), lang)];
      for (const v of all) {
        const text = [v.pill.lead, v.pill.rest, v.card!.verdict!.text, v.card!.sure?.text ?? '', ...v.card!.details].join(' | ');
        expect(text).not.toMatch(/isn't on Wolt|aren't on Wolt|are on Wolt|nicht bei Wolt|ist bei Wolt|isn't on both/);
      }
    }
  });

  it('loading names the app being checked', () => {
    expect(widgetView({ kind: 'loading', home: 'uber' }, 'en', 'all', true).pill.rest).toBe('Checking Wolt…');
    expect(widgetView({ kind: 'loading', home: 'uber' }, 'de', 'all', true).pill.rest).toBe('Wolt wird geprüft…');
    expect(widgetView({ kind: 'loading', home: 'wolt' }, 'de', 'all', true).pill.rest).toBe('Uber Eats wird geprüft…');
  });

  it('Uber home: Uber winning shows the quiet note', () => {
    const c = buildComparison(wolt, { ...uber, deliveryFee: fee('0 €') }, { distanceKm: 0.4, ambiguous: false }, here, here, 'uber', wOpts);
    const v = widgetView({ kind: 'result', comparison: c, cart: priceCart(one('Big Mac'), c) }, 'en', 'all', true);
    expect(v.card!.tint).toBe('uber');
    expect(v.card!.action.kind).toBe('here');
  });
});

describe('widgetView: verdict first (forms, kicker, verdict, pill, time tiles)', () => {
  it('all-in winner: kicker, coloured verdict and pill', () => {
    // Wolt 300 + 199 + 99 = 598; Uber 350 + 199 + 149 = 698
    const v = widgetView(result(one('Pommes'), { u: { deliveryFee: fee('1,99 €') }, memory: FLAT }), 'en', 'all', false);
    expect(v.card!.form).toBe('all-in');
    expect(v.card!.kicker).toBe('Your order, everything included');
    expect(v.card!.verdict).toEqual({ text: 'Wolt is €1.00 cheaper', app: 'wolt', appName: 'Wolt' });
    expect(v.pill.lead).toBe('Wolt −€1.00');
  });

  it('at least: a decided winner over a delivery range', () => {
    const v = widgetView(result(one('Big Mac®'), { w: { deliveryFee: fee('0 € - 1,29 €') }, memory: FLAT }), 'en', 'all', false);
    expect(v.card!.form).toBe('all-in');
    expect(v.card!.verdict).toEqual({ text: 'Uber Eats is at least €0.50 cheaper', app: 'uber', appName: 'Uber Eats' });
    expect(v.pill.lead).toBe('Uber Eats −€0.50+');
  });

  it('about: a winner that rests on estimated fees, in both languages', () => {
    const o: Opts = { w: { items: [{ id: 'b', name: 'Baba Teller', priceCents: 1000, available: true }], deliveryFee: fee('0 €') }, u: { items: [{ id: 'b', name: 'Baba Teller', priceCents: 1000, available: true }], deliveryFee: fee('0 €') } };
    const v = widgetView(result(one('Baba Teller'), o), 'en', 'all', false);
    expect(v.card!.verdict).toEqual({ text: 'Wolt is about €0.69 cheaper', app: 'wolt', appName: 'Wolt' });
    expect(v.pill.lead).toBe('Wolt about −€0.69');
    expect(widgetView(result(one('Baba Teller'), o), 'de', 'all', false).card!.verdict!.text).toBe('Wolt ist ca. 0,69 € günstiger');
  });

  it('same price only when exact, about the same for an estimated tie', () => {
    const exact = widgetView(result(one('Cheeseburger'), { w: { hasMembership: true }, u: { deliveryFee: fee('1,99 €') }, memory: FLAT }), 'en', 'all', false);
    expect(exact.card!.form).toBe('all-in');
    expect(exact.card!.verdict).toEqual({ text: 'Same price', app: null, appName: null });
    expect(exact.pill).toMatchObject({ mark: 'same', lead: 'Same price on both', rest: '' });
    const about = widgetView(result(one('Cheeseburger'), { w: { hasMembership: true }, u: { deliveryFee: fee('1,99 €') } }), 'en', 'all', false);
    expect(about.card!.verdict).toEqual({ text: 'About the same on both', app: null, appName: null });
    expect(about.pill).toMatchObject({ mark: 'same', lead: '', rest: 'About the same on both' });
  });

  it('items form says so in the kicker', () => {
    const v = widgetView(result([...one('Big Mac®'), ...one('Nur Wolt')], { memory: FLAT }), 'en', 'all', false);
    expect(v.card!.form).toBe('items');
    expect(v.card!.kicker).toBe('Your order, items and deals only');
    expect(v.card!.verdict).toEqual({ text: 'Uber Eats is €1.00 cheaper', app: 'uber', appName: 'Uber Eats' });
    expect(v.pill).toMatchObject({ mark: 'uber', lead: 'Uber Eats −€1.00', rest: ' (items)' });
  });

  it('items form with an unknown delivery fee, and a same-price items verdict', () => {
    const v = widgetView(result(one('Cheeseburger'), { u: { deliveryFee: null } }), 'de', 'all', false);
    expect(v.card!.form).toBe('items');
    expect(v.card!.kicker).toBe('Deine Bestellung, nur Artikel und Deals');
    expect(v.card!.verdict).toEqual({ text: 'Gleicher Preis', app: null, appName: null });
  });

  it('overlap touching zero is one-sided', () => {
    // Wolt 799 + 0–129 + 99 = 898–1027; Uber 699 + 50 + 149 = 898 → lo = −129, hi = 0
    const v = widgetView(result(one('Big Mac®'), { w: { deliveryFee: fee('0 € - 1,29 €') }, u: { deliveryFee: fee('0,50 €') }, memory: FLAT }), 'en', 'all', false);
    expect(v.card!.form).toBe('all-in');
    expect(v.card!.kicker).toBe('Your order, everything included');
    expect(v.card!.verdict).toEqual({ text: 'Uber Eats is up to €1.29 cheaper', app: 'uber', appName: 'Uber Eats' });
    expect(v.pill.lead).toBe('Uber Eats up to −€1.29');
    expect(v.pill.mark).toBe('uber');
  });

  it('overlap where Wolt can never be dearer says Wolt up to', () => {
    const dear: MenuItem[] = [{ id: 'u1', name: 'Big Mac', priceCents: 878, available: true }, ...uber.items.slice(1)];
    // Wolt 799 + 0–129 + 99 = 898–1027; Uber 878 + 0 + 149 = 1027 → lo = 0, hi = 129
    const v = widgetView(result(one('Big Mac®'), { w: { deliveryFee: fee('0 € - 1,29 €') }, u: { items: dear }, memory: FLAT }), 'de', 'all', false);
    expect(v.card!.verdict).toEqual({ text: 'Wolt ist bis zu 1,29 € günstiger', app: 'wolt', appName: 'Wolt' });
    expect(v.pill.lead).toBe('Wolt bis zu −1,29 €');
  });

  it('overlap both ways is too close to call', () => {
    // Wolt 299 + 0–129 + 99 = 398–527; Uber 299 + 0 + 149 = 448 → lo = −79, hi = 50
    const v = widgetView(result(one('Cheeseburger'), { w: { deliveryFee: fee('0 € - 1,29 €') }, memory: FLAT }), 'en', 'all', false);
    expect(v.card!.form).toBe('all-in');
    expect(v.card!.verdict).toEqual({ text: 'Too close to call', app: null, appName: null });
    expect(v.pill).toMatchObject({ mark: 'same', lead: '', rest: 'Too close to call' });
    expect(v.card!.tint).toBeNull();
  });

  it('none form keeps "Your order" as kicker and says why in the verdict', () => {
    const v = widgetView(result(one('Nur Wolt')), 'en', 'all', false);
    expect(v.card!).toMatchObject({ form: 'none', kicker: 'Your order', verdict: { text: 'None of your items are on Uber Eats', app: null, appName: null } });
  });

  it('menu view verdict colours the lead app; tiles mark the faster side', () => {
    const moreUber: MenuItem[] = [...uber.items, { id: 'u5', name: 'Nur Wolt', priceCents: 250, available: true }];
    const v = widgetView(result([], { w: { eta: { minMinutes: 20, maxMinutes: 30 } }, u: { items: moreUber, eta: { minMinutes: 30, maxMinutes: 45 } } }), 'en', 'all', false);
    expect(v.card!.form).toBe('menu');
    expect(v.card!.kicker).toBe('On this menu');
    expect(v.card!.verdict).toEqual({ text: '2 cheaper on Uber Eats', app: 'uber', appName: 'Uber Eats' });
    expect(v.card!.times).toEqual([
      { app: 'wolt', name: 'Wolt', text: '20–30 min', faster: true },
      { app: 'uber', name: 'Uber Eats', text: '30–45 min', faster: false },
    ]);
  });

  it('menu view without a lead app has an uncoloured verdict', () => {
    const v = widgetView(result(null), 'en', 'all', false);
    expect(v.card!.form).toBe('menu');
    expect(v.card!.verdict!.app).toBeNull();
    expect(v.card!.verdict!.appName).toBeNull();
  });

  it('tiles in a cart form: an unknown side shows a dash and nobody is faster', () => {
    const v = widgetView(result(one('Big Mac®'), { u: { eta: { minMinutes: 30, maxMinutes: 45 } }, memory: FLAT }), 'de', 'all', false);
    expect(v.card!.times).toEqual([
      { app: 'wolt', name: 'Wolt', text: '—', faster: false },
      { app: 'uber', name: 'Uber Eats', text: '30–45 Min.', faster: false },
    ]);
  });

  it('no tiles when neither app knows its time', () => {
    expect(widgetView(result([]), 'en', 'all', false).card!.times).toBeNull();
  });
});

describe('widgetView: one row per cost and the item lines', () => {
  it('sums the cart into Items, Delivery, Service fee and Total', () => {
    const v = widgetView(result([{ name: 'Big Mac®', qty: 1 }, { name: 'Pommes', qty: 1 }], { memory: FLAT }), 'en', 'all', false);
    expect(v.card!.table!.map((r) => r.kind)).toEqual(['items', 'delivery', 'service', 'total']); // no deals, no small-order
    expect(v.card!.table![0]).toMatchObject({ label: '2 items', wolt: '€10.99', uber: '€10.49', low: 'uber', win: null, muted: false });
    // Wolt 1099 + 199 + 99 = 1397; Uber 1049 + 0 + 149 = 1198
    expect(costRow(v.card!.table, 'total')).toEqual({ kind: 'total', label: 'Total', wolt: '€13.97', uber: '€11.98', low: null, win: 'uber', muted: false });
    expect(costRow(v.card!.table, 'service')).toEqual({ kind: 'service', label: 'Service fee', wolt: '€0.99', uber: '€1.49', low: 'wolt', win: null, muted: false });
    expect(costRow(v.card!.table, 'delivery')).toEqual({ kind: 'delivery', label: 'Delivery', wolt: '€1.99', uber: '€0.00', low: 'uber', win: null, muted: false });
  });

  it('shows deals as one negative row that adds up to the total', () => {
    const bogo: MenuItem = { id: 'u1', name: 'Big Mac', priceCents: 699, available: true, deal: { kind: 'buyXgetY', buy: 1, get: 1, label: 'RAW', memberOnly: null } };
    const v = widgetView(result(one('Big Mac®', 2), { u: { items: [bogo, ...uber.items.slice(1)] }, memory: FLAT }), 'en', 'all', false);
    expect(v.card!.table!.map((r) => r.kind)).toEqual(['items', 'deals', 'delivery', 'service', 'total']);
    expect(costRow(v.card!.table, 'items')).toMatchObject({ label: '2 items', wolt: '€15.98', uber: '€13.98' });
    expect(costRow(v.card!.table, 'deals')).toMatchObject({ label: 'Deals', wolt: '€0.00', uber: '−€6.99', low: null });
    // Uber 1398 − 699 + 0 + 149 = 848
    expect(costRow(v.card!.table, 'total')).toMatchObject({ uber: '€8.48', win: 'uber' });
  });

  it('keeps Delivery even when both are €0.00', () => {
    const v = widgetView(result(one('Big Mac®'), { w: { deliveryFee: fee('0 €') }, memory: FLAT }), 'en', 'all', false);
    expect(costRow(v.card!.table, 'delivery')).toMatchObject({ wolt: '€0.00', uber: '€0.00', low: null });
  });

  it('highlights the winning total only, and nothing on a tie', () => {
    const v = widgetView(result([...one('Big Mac®'), ...one('Pommes')], { memory: FLAT }), 'en', 'all', false);
    expect(v.card!.table!.filter((r) => r.win).map((r) => [r.kind, r.win])).toEqual([['total', 'uber']]);
    const tie = widgetView(result(one('Cheeseburger'), { w: { hasMembership: true }, u: { deliveryFee: fee('1,99 €') }, memory: FLAT }), 'en', 'all', false);
    expect(tie.card!.table!.some((r) => r.win)).toBe(false);
  });

  it('items form: delivery muted, no fee rows, Items total', () => {
    const v = widgetView(result([...one('Big Mac®'), ...one('Pommes'), ...one('Nur Wolt')], { memory: FLAT }), 'en', 'all', false);
    expect(v.card!.table!.map((r) => r.kind)).toEqual(['items', 'delivery', 'total']);
    expect(costRow(v.card!.table, 'delivery').muted).toBe(true);
    expect(costRow(v.card!.table, 'total')).toMatchObject({ label: 'Items total', wolt: '€10.99', uber: '€10.49', win: 'uber' });
    expect(costRow(v.card!.table, 'items').label).toBe('2 of 3 items');
  });

  it('items form with an unknown delivery fee says unknown', () => {
    const v = widgetView(result(one('Big Mac®'), { u: { deliveryFee: null } }), 'en', 'all', false);
    expect(costRow(v.card!.table, 'delivery')).toMatchObject({ wolt: '€1.99', uber: 'unknown', muted: true });
  });

  it("a remembered Wolt+ member on an Uber page sees Wolt's quoted fee as ≈, never unknown", () => {
    const w = { hasMembership: true, deliveryFee: { feeCents: 129, minOrderCents: null, label: '1,29 €' }, deliveryFeeQuotedForNonMember: true };
    const v = widgetView(result(one('Cheeseburger'), { w }), 'de', 'all', false);
    expect(costRow(v.card!.table, 'delivery')).toMatchObject({ wolt: '≈ 1,29 €', about: { wolt: true } });
    expect(costRow(v.card!.table, 'delivery').wolt).not.toBe(S.de.unknown);
  });

  it('estimated member delivery reads ≈ €0.00 with an about flag', () => {
    // Wolt+ member, range from 0, subtotal €15.98, no memory (FLAT's member observations would make it learned/exact)
    const v = widgetView(result(one('Big Mac®', 2), { w: { hasMembership: true, deliveryFee: fee('0 € - 1,29 €') } }), 'en', 'all', false);
    expect(costRow(v.card!.table, 'delivery')).toMatchObject({ wolt: '≈ €0.00', uber: '€0.00', about: { wolt: true, uber: false } });
    expect(costRow(v.card!.table, 'total').wolt).toMatch(/^≈ /);
    expect(costRow(v.card!.table, 'total').about!.wolt).toBe(true);
  });

  it('overlap shows range totals and highlights nobody', () => {
    const v = widgetView(result(one('Big Mac®'), { w: { deliveryFee: fee('0 € - 1,29 €') }, u: { deliveryFee: fee('0,50 €') }, memory: FLAT }), 'en', 'all', false);
    expect(costRow(v.card!.table, 'total')).toMatchObject({ wolt: '€8.98–10.27', uber: '€8.98', win: null });
    expect(costRow(v.card!.table, 'delivery')).toMatchObject({ wolt: '€0–1.29', uber: '€0.50', muted: false });
  });

  it('lists every cart line, unsure ones with a question mark', () => {
    const w = { items: [...wolt.items, { id: 'w9', name: 'Cheeseburger Royal TS', priceCents: 399, available: true }] };
    const u = { items: [...uber.items, { id: 'u9', name: 'Cheeseburger Royal', priceCents: 399, available: true }] };
    const pair = comparison({ w, u }).matches.find((m) => m.wolt.name === 'Cheeseburger Royal TS');
    expect(pair).toMatchObject({ status: 'match', uber: { name: 'Cheeseburger Royal' } });
    const v = widgetView(result([...one('Big Mac®'), ...one('Cheeseburger Royal TS'), ...one('Nur Wolt')], { w, u }), 'en', 'all', false);
    expect(v.card!.lines!.map((l) => [l.label, l.missing, l.unsure])).toEqual([
      ['1× Big Mac®', false, false],
      ['1× Cheeseburger Royal TS?', false, true],
      ['1× Nur Wolt', true, false],
    ]);
    expect(v.card!.lines![0]).toEqual({ label: '1× Big Mac®', wolt: '€7.99', uber: '€6.99', low: 'uber', missing: false, unsure: false });
    expect(v.card!.lines![2]).toMatchObject({ wolt: '€3.00', uber: '—', low: null });
  });

  it('German table labels', () => {
    const dv = widgetView(result(one('Big Mac®'), { w: { smallOrderFreeFromCents: 1500 }, memory: FLAT }), 'de', 'all', false);
    expect(dv.card!.table!.map((r) => r.label)).toEqual(['1 Artikel', 'Lieferung', 'Servicegebühr', 'Kleinbestellzuschlag', 'Gesamt']);
  });

  it('menu view table is the delivery row only', () => {
    const v = widgetView(result([], { w: { deliveryFee: fee('0,00–1,29 €') } }), 'en', 'all', false);
    expect(v.card!.table).toEqual([{ kind: 'delivery', label: 'Delivery', wolt: '€0–1.29', uber: '€0.00', low: null, win: null, muted: false }]);
    expect(v.card!.lines).toBeNull();
  });

  it('none form has no table and no lines', () => {
    const v = widgetView(result(one('Nur Wolt')), 'en', 'all', false);
    expect(v.card!.table).toBeNull();
    expect(v.card!.lines).toBeNull();
  });
});

describe('widgetView: how sure, warnings, action and details', () => {
  const closePair = {
    w: { items: [...wolt.items, { id: 'w9', name: 'Cheeseburger Royal TS', priceCents: 399, available: true }] },
    u: { items: [...uber.items, { id: 'u9', name: 'Cheeseburger Royal', priceCents: 399, available: true }] },
  };

  it('says how sure: exact, unsure names the item, missing names it too', () => {
    const v = widgetView(result([...one('Big Mac®'), ...one('Cheeseburger Royal TS'), ...one('Nur Wolt')], closePair), 'en', 'all', false);
    expect(v.card!.sure).toEqual({ text: "Exact for 1 of 3 items · not sure about Cheeseburger Royal TS · Nur Wolt isn't on Uber Eats", meter: ['on', 'half', 'off'] });
  });

  it('all exact in the all-in form', () => {
    const v = widgetView(result([...one('Big Mac®'), ...one('Pommes')], { memory: FLAT }), 'en', 'all', false);
    expect(v.card!.sure).toEqual({ text: 'Exact for 2 of 2 items', meter: ['on', 'on'] });
  });

  it('how sure counts units like the Items row (Cheeseburger×2 + Big Mac = 3), the meter stays one cell per line', () => {
    const lines = [{ name: 'Cheeseburger', qty: 2 }, { name: 'Big Mac®', qty: 1 }];
    expect(widgetView(result(lines), 'en', 'all', false).card!.sure).toEqual({ text: 'Exact for 3 of 3 items', meter: ['on', 'on'] });
    expect(widgetView(result(lines), 'de', 'all', false).card!.sure!.text).toBe('Exakt für 3 von 3 Artikeln');
    const missing = [{ name: 'Cheeseburger', qty: 2 }, { name: 'Nur Wolt', qty: 3 }];
    expect(widgetView(result(missing), 'en', 'all', false).card!.sure!.text).toBe("Exact for 2 of 5 items · Nur Wolt isn't on Uber Eats");
  });

  it('orders the meter on, half, off whatever the cart order', () => {
    const v = widgetView(result([...one('Nur Wolt'), ...one('Cheeseburger Royal TS'), ...one('Big Mac®')], closePair), 'en', 'all', false);
    expect(v.card!.sure!.meter).toEqual(['on', 'half', 'off']);
  });

  it('scales the meter to 8 cells above 8 lines', () => {
    const nine = Array.from({ length: 9 }, () => ({ name: 'Big Mac®', qty: 1 }));
    expect(widgetView(result(nine), 'en', 'all', false).card!.sure!.meter).toEqual(Array(8).fill('on'));
  });

  it('never makes more than 8 meter cells when two roundings go up', () => {
    expect(meterCells(7, 9, 16)).toEqual([...Array(4).fill('on'), ...Array(4).fill('half')]);
    expect(meterCells(1, 1, 2)).toEqual(['on', 'half']);
    expect(meterCells(0, 0, 10)).toEqual(Array(8).fill('off'));
  });

  it('several missing items are counted, in German', () => {
    const dv = widgetView(result([...one('Big Mac®'), ...one('Nur Wolt'), ...one('Ghost')]), 'de', 'all', false);
    expect(dv.card!.sure!.text).toBe('Exakt für 1 von 3 Artikeln · 2 Artikel gibt es nicht bei Uber Eats');
  });

  it('several unsure items name the first and count the rest', () => {
    const w = { items: [...closePair.w.items, { id: 'w8', name: 'Hamburger Royal TS', priceCents: 399, available: true }] };
    const u = { items: [...closePair.u.items, { id: 'u8', name: 'Hamburger Royal', priceCents: 399, available: true }] };
    const v = widgetView(result([...one('Cheeseburger Royal TS'), ...one('Hamburger Royal TS')], { w, u }), 'en', 'all', false);
    expect(v.card!.sure!.text).toBe('Exact for 0 of 2 items · not sure about Cheeseburger Royal TS and 1 more');
  });

  it('no sure line on the menu view or when no item matched', () => {
    expect(widgetView(result([]), 'en', 'all', false).card!.sure).toBeNull();
    expect(widgetView(result(one('Nur Wolt')), 'en', 'all', false).card!.sure).toBeNull();
  });

  it('the home app winning shows the quiet note', () => {
    const v = widgetView(result(one('Pommes'), { u: { deliveryFee: fee('1,99 €') }, memory: FLAT }), 'en', 'all', false); // Wolt (home) wins
    expect(v.card!.action).toEqual({ kind: 'here', text: "You're on the cheaper app" });
    const items = widgetView(result([...one('Pommes'), ...one('Nur Wolt')]), 'de', 'all', false); // Wolt cheaper on items
    expect(items.card!.action).toEqual({ kind: 'here', text: 'Du bist schon in der günstigeren App' });
  });

  it('the away app winning opens it', () => {
    const v = widgetView(result(one('Big Mac®'), { memory: FLAT }), 'en', 'all', false); // Uber Eats wins
    expect(v.card!.action).toEqual({ kind: 'open', app: 'uber', href: uber.url, text: 'Open on Uber Eats ↗' });
  });

  it('ties, overlaps, the menu and none forms open the other app', () => {
    const tie = widgetView(result(one('Cheeseburger'), { w: { hasMembership: true }, u: { deliveryFee: fee('1,99 €') }, memory: FLAT }), 'en', 'all', false);
    // Wolt can be up to €1.29 cheaper here, but it is not decided
    const dear: MenuItem[] = [{ id: 'u1', name: 'Big Mac', priceCents: 878, available: true }, ...uber.items.slice(1)];
    const overlap = widgetView(result(one('Big Mac®'), { w: { deliveryFee: fee('0 € - 1,29 €') }, u: { items: dear }, memory: FLAT }), 'en', 'all', false);
    const woltLeadMenu: MenuItem[] = [{ id: 'u1', name: 'Big Mac', priceCents: 899, available: true }, { id: 'u2', name: 'Cheeseburger', priceCents: 399, available: true }];
    const menu = widgetView(result([], { u: { items: woltLeadMenu } }), 'en', 'all', false);
    const none = widgetView(result(one('Nur Wolt')), 'en', 'all', false);
    for (const v of [tie, overlap, menu, none]) expect(v.card!.action).toEqual({ kind: 'open', app: 'uber', href: uber.url, text: 'Open on Uber Eats ↗' });
  });

  it('Uber home opens Wolt', () => {
    const wOpts = [
      { id: 'wolt', name: "McDonald's Berlin", distanceKm: 0.4, url: 'https://wolt.com/x' },
      { id: 'w2', name: "McDonald's Mitte", distanceKm: 1.3, url: 'https://wolt.com/y' },
    ];
    const c = buildComparison(wolt, { ...uber, deliveryFee: fee('1,99 €') }, { distanceKm: 0.4, ambiguous: false }, here, here, 'uber', wOpts);
    const v = widgetView({ kind: 'result', comparison: c, cart: priceCart(one('Pommes'), c, null, FLAT) }, 'en', 'all', false);
    expect(v.card!.action).toEqual({ kind: 'open', app: 'wolt', href: wolt.url, text: 'Open on Wolt ↗' });
    expect(v.card!.sure!.text).toBe('Exact for 1 of 1 item');
  });

  it('keeps warnings visible and the rest in details, in order', () => {
    const pommes: MenuItem = { id: 'w3', name: 'Pommes', priceCents: 240, originalPriceCents: 300, available: true, deal: { kind: 'percent', percent: 20, label: 'RAW', memberOnly: null } };
    const items = wolt.items.map((i) => (i.id === 'w3' ? pommes : i));
    const cartDeals = [{ label: 'RAW', percent: 20, amountOffCents: null, minTotalCents: 820, memberOnly: null }];
    // Wolt 240 + 199 + 99 = 538; Uber 350 + 0 + 149 = 499: exact, Uber Eats wins
    const v = widgetView(result(one('Pommes'), { far: true, memory: FLAT, w: { items, cartDeals } }), 'en', 'all', false);
    expect(v.card!.warnings).toEqual([S.en.addressDiffers]);
    expect(v.card!.details).toEqual(['Wolt: Add €5.80 more for 20% off', 'Wolt deals: 20% off', 'Uber Eats: Uber One', FOOT]);
  });

  it('shows warnings in the menu and none forms too', () => {
    const menu = widgetView(result([], { ambiguous: true, far: true }), 'en', 'all', false);
    expect(menu.card!.warnings).toEqual([S.en.otherBranch("McDonald's"), S.en.addressDiffers]);
    expect(menu.card!.details).toEqual(['Uber Eats: Uber One', FOOT]);
    const none = widgetView(result(one('Nur Wolt'), { far: true }), 'en', 'all', false);
    expect(none.card!.warnings).toEqual([S.en.addressDiffers]);
    expect(none.card!.details).toEqual(['Uber Eats: Uber One']);
  });

  it('missing items are no longer a details line', () => {
    const v = widgetView(result([...one('Big Mac®'), ...one('Nur Wolt')]), 'en', 'all', false);
    expect(v.card!.details).toEqual(['Uber Eats: Uber One', S.en.footnoteIncomplete]);
  });

  it('explains a member delivery guess, a learned one, and a range total', () => {
    const guess = widgetView(result(one('Big Mac®', 2), { w: { hasMembership: true, deliveryFee: fee('0 € - 1,29 €') } }), 'en', 'all', false);
    expect(guess.card!.details).toContain('Wolt: delivery counted as €0 with Wolt+ from €12 (≈: none of your Wolt checkouts confirms it for this order size yet).');
    expect(guess.card!.details.slice(-2)).toEqual([FOOT, S.en.approxNote]);
    // a member checkout with €0 delivery at €12 (the Wolt+ threshold) makes it exact
    const at12: FeeMemory = { wolt: [...flat(), obs(1200, 149, true)], uber: flat() };
    const learned = widgetView(result(one('Big Mac®', 2), { w: { hasMembership: true, deliveryFee: fee('0 € - 1,29 €') }, memory: at12 }), 'de', 'all', false);
    expect(learned.card!.details).toContain('Wolt: 0 € Lieferung mit Wolt+ bei dieser Bestellgröße, wie bei deinen früheren Bestellungen.');
    expect(learned.card!.details).not.toContain(S.de.approxNote);
    const r = widgetView(result(one('Big Mac®'), { w: { deliveryFee: fee('0 € - 1,29 €') }, u: { deliveryFee: fee('0,50 €') }, memory: FLAT }), 'en', 'all', false);
    expect(r.card!.details.slice(-2)).toEqual([FOOT, 'The delivery fee is a range, so the total is too.']);
  });

  it('the ≈ note follows the sides in the overlap form too', () => {
    // two-sided overlap with no memory: the service fees are estimates
    const v = widgetView(result(one('Cheeseburger'), { w: { deliveryFee: fee('0 € - 1,29 €') } }), 'en', 'all', false);
    expect(v.card!.form).toBe('all-in');
    expect(v.card!.details.slice(-3)).toEqual([FOOT, S.en.approxNote, S.en.rangeNote]);
  });
});
