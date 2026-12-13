// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const FIX = resolve(process.cwd(), 'tests/fixtures/wolt');
import { assortmentPartial, parseWoltAssortment, parseWoltHeader, parseWoltList, parseWoltSearch, parseWoltVenue, woltVenueBrand } from '../../src/wolt/parse';
import { ParseError } from '../../src/model';
import { priceLine } from '../../src/deals';

const fx = (name: string) =>
  JSON.parse(readFileSync(resolve(FIX, name), 'utf8'));
const clone = <T>(v: T): T => structuredClone(v);

const mcd = {
  stat: fx('static-schlossstr.json'),
  menu: fx('assortment-schlossstr.json'),
  dyn: fx('dynamic-schlossstr-anon.json'),
  url: 'https://wolt.com/de/deu/berlin/restaurant/mcdonalds-berlin-schlossstr',
};
const baba = {
  stat: fx('static-falafel-baba.json'),
  menu: fx('assortment-falafel-baba.json'),
  dyn: fx('dynamic-falafel-baba-anon.json'),
  url: 'https://wolt.com/de/deu/berlin/restaurant/falafel-baba',
};

describe('parseWoltVenue', () => {
  it("parses McDonald's venue", () => {
    const v = parseWoltVenue(mcd.stat, mcd.menu, mcd.dyn, mcd.url);
    expect(v.platform).toBe('wolt');
    expect(v.id).toBe('69525e440e342916b294f42b');
    expect(v.name).toBe("McDonald's Berlin Schloßstraße");
    expect(v.brand).toBe("McDonald's");
    expect(v.url).toBe(mcd.url);
    expect(v.lat).toBeCloseTo(mcd.stat.venue_raw.location.coordinates[1], 6);
    expect(v.lon).toBeCloseTo(mcd.stat.venue_raw.location.coordinates[0], 6);
    expect(v.items.length).toBeGreaterThan(20);
    expect(v.items.find((i) => i.name === 'Big Mac®')?.priceCents).toBe(999);
  });

  it('falls back to the name when there is no brand', () => {
    const v = parseWoltVenue(baba.stat, baba.menu, baba.dyn, baba.url);
    expect(v.brand).toBe('Falafel Baba');
    expect(v.address).toContain('Schloßstr. 106');
  });

  it('strips a location suffix from the name when there is no brand', () => {
    const stat = clone(baba.stat);
    stat.venue.name = 'Falafel Baba - Steglitz';
    expect(parseWoltVenue(stat, baba.menu, baba.dyn, baba.url).brand).toBe('Falafel Baba');
  });

  it('keeps discounted and original price', () => {
    const menu = clone(mcd.menu);
    const item = menu.items.find((i: { name: string }) => i.name === 'Big Mac®');
    item.price = 799;
    item.original_price = 999;
    const v = parseWoltVenue(mcd.stat, menu, mcd.dyn, mcd.url);
    const bigMac = v.items.find((i) => i.name === 'Big Mac®')!;
    expect(bigMac.priceCents).toBe(799);
    expect(bigMac.originalPriceCents).toBe(999);
    expect(v.items.find((i) => i.name === '3 McWings')!.originalPriceCents).toBeUndefined();
  });

  it('reads delivery fee and minimum order', () => {
    const v = parseWoltVenue(mcd.stat, mcd.menu, mcd.dyn, mcd.url);
    expect(v.deliveryFee).toEqual({ feeCents: 129, minOrderCents: 1000, label: '€1.29' });
    expect(v.hasMembership).toBeNull();
  });

  it('uses the fee and Wolt+ status shown on the page', () => {
    const v = parseWoltVenue(mcd.stat, mcd.menu, mcd.dyn, mcd.url, {
      hasMembership: true,
      feeText: '0 € - 1,29 €',
    });
    expect(v.hasMembership).toBe(true);
    expect(v.deliveryFee).toEqual({ feeCents: null, minOrderCents: 1000, label: '0 € - 1,29 €' });
  });

  it('keeps the signed-in range label and no single feeCents', () => {
    const withPage = parseWoltVenue(mcd.stat, mcd.menu, mcd.dyn, mcd.url, {
      hasMembership: true,
      feeText: '0 € - 1,29 €',
    });
    expect(withPage.deliveryFee!.label).toBe('0 € - 1,29 €');
    expect(withPage.deliveryFee!.feeCents).toBeNull();
    const without = parseWoltVenue(mcd.stat, mcd.menu, mcd.dyn, mcd.url);
    expect(without.deliveryFee!.label).toBe('€1.29');
    expect(without.deliveryFee!.feeCents).toBe(129);
  });

  it('marks sold-out items unavailable', () => {
    const menu = clone(mcd.menu);
    menu.items.find((i: { name: string }) => i.name === '3 McWings').disabled_info = {
      disable_reason: 'sold_out',
    };
    const v = parseWoltVenue(mcd.stat, menu, mcd.dyn, mcd.url);
    expect(v.items.find((i) => i.name === '3 McWings')!.available).toBe(false);
    expect(v.items.find((i) => i.name === 'Big Mac®')!.available).toBe(true);
  });

  it('reads Wolt promotions', () => {
    const dyn = clone(baba.dyn);
    dyn.venue.banners[2].discount.show_wolt_plus = true;
    const v = parseWoltVenue(baba.stat, baba.menu, dyn, baba.url);
    expect(v.promotions).toEqual([
      { title: 'Add 2x, pay for 1', memberOnly: null },
      { title: 'Get 20% off selected dishes', memberOnly: 'wolt_plus' },
    ]);
  });

  it('throws ParseError on unexpected shape', () => {
    expect(() => parseWoltVenue({}, {}, {}, mcd.url)).toThrow(ParseError);
    const menu = { items: [{ id: 'x', name: 'X', price: '7,99' }] };
    expect(() => parseWoltVenue(mcd.stat, menu, mcd.dyn, mcd.url)).toThrow(ParseError);
  });
});

describe('parseWoltHeader', () => {
  const html = readFileSync(resolve(FIX, 'venue-header-member.html'), 'utf8');

  it('reads Wolt+ pill and fee text from the venue header', () => {
    document.body.innerHTML = html;
    expect(parseWoltHeader(document)).toEqual({ hasMembership: true, feeText: '0 € - 1,29 €' });
  });

  it('returns unknowns when the header is missing', () => {
    document.body.innerHTML = '<main></main>';
    expect(parseWoltHeader(document)).toEqual({ hasMembership: null, feeText: null });
  });

  it('reports no membership when the header has no Wolt+ pill', () => {
    document.body.innerHTML = html;
    document.querySelector('img[alt="Wolt+"]')!.remove();
    expect(parseWoltHeader(document).hasMembership).toBe(false);
  });
});

describe('parseWoltVenue item deals from venue_raw.discounts', () => {
  const wed12 = new Date('2026-12-09T11:00:00Z'); // Wed 12:00 Berlin
  const venueOf = (dyn: unknown, now: Date = wed12) => parseWoltVenue(baba.stat, baba.menu, dyn, baba.url, undefined, now);
  const freeItems = (items: string[], extra: Record<string, unknown> = {}, maxUses: number | null = null) => ({
    effects: { free_items: { buy: 1, get: 1, max_uses: maxUses, include: { categories: null, items } }, item_discount: null },
    conditions: { delivery_methods: null, has_wolt_plus: null },
    condition_item_badge: { text: 'New day, new Mecces deal' },
    description: { title: 'Fallback title' },
    ...extra,
  });
  const withDiscounts = (discounts: unknown[]) => {
    const dyn = clone(baba.dyn);
    dyn.venue_raw.discounts = discounts;
    return dyn;
  };

  it('Falafel Baba: free_items become buyXgetY and item_discount becomes percent', () => {
    const v = venueOf(baba.dyn);
    const byName = (n: string) => v.items.find((i) => i.name === n)!;
    const bogo = { kind: 'buyXgetY', buy: 1, get: 1, label: 'Add 2x, pay for 1', memberOnly: null };
    expect(byName('Falafel Sandwich').deal).toEqual(bogo);
    expect(byName('Tabuli Hummus Sandwich').deal).toEqual(bogo);
    const teller = byName('Baba Teller');
    expect(teller.deal).toEqual({ kind: 'percent', percent: 20, label: 'Get 20% off selected dishes', memberOnly: null });
    expect(teller.originalPriceCents).toBe(2400);
    expect(teller.priceCents).toBe(1920);
    expect(v.itemDeals!['08974c98e5dcfb19aae748bc']).toEqual(bogo);
    expect(v.itemDeals!['c6195d70ddac6b919d172024']).toMatchObject({ kind: 'percent', percent: 20 });
  });

  it('does not reduce a price Wolt already reduced', () => {
    const menu = clone(baba.menu);
    const t = menu.items.find((i: { name: string }) => i.name === 'Baba Teller');
    t.price = 1920;
    t.original_price = 2400;
    const teller = parseWoltVenue(baba.stat, menu, baba.dyn, baba.url).items.find((i) => i.name === 'Baba Teller')!;
    expect(teller).toMatchObject({ priceCents: 1920, originalPriceCents: 2400 });
  });

  it('keeps max_uses as maxUses and labels from the item badge', () => {
    const v = venueOf(withDiscounts([freeItems(['6294856f4763119e85dbee0d'], {}, 1)]));
    expect(v.items.find((i) => i.name === 'Falafel Sandwich')!.deal).toEqual({
      kind: 'buyXgetY', buy: 1, get: 1, label: 'New day, new Mecces deal', memberOnly: null, maxUses: 1,
    });
  });

  it('falls back to the description title and marks Wolt+ deals', () => {
    const d = freeItems(['6294856f4763119e85dbee0d'], { condition_item_badge: null, conditions: { delivery_methods: ['homedelivery', 'takeaway'], has_wolt_plus: true } });
    expect(venueOf(withDiscounts([d])).items.find((i) => i.name === 'Falafel Sandwich')!.deal).toMatchObject({ label: 'Fallback title', memberOnly: 'wolt_plus' });
  });

  it('skips takeaway-only deals', () => {
    const d = freeItems(['6294856f4763119e85dbee0d'], { conditions: { delivery_methods: ['takeaway'], has_wolt_plus: null } });
    const v = venueOf(withDiscounts([d]));
    expect(v.items.find((i) => i.name === 'Falafel Sandwich')!.deal).toBeUndefined();
    expect(v.itemDeals).toEqual({});
  });

  it('parses a dynamic without venue_raw and no deals', () => {
    const dyn = clone(baba.dyn);
    delete dyn.venue_raw;
    const v = venueOf(dyn);
    expect(v.items.some((i) => i.deal)).toBe(false);
    expect(v.itemDeals ?? {}).toEqual({});
  });

  describe('member-only percent deals', () => {
    const TELLER = '629481cc2303dfa93477be57';
    const pctDeal = (extra: Record<string, unknown> = {}, conditions: Record<string, unknown> = {}) => ({
      effects: { free_items: null, item_discount: { fraction: 0.2, include: { categories: null, items: [TELLER] } } },
      conditions: { delivery_methods: null, has_wolt_plus: true, ...conditions },
      condition_item_badge: { text: 'Wolt+ 20%' },
      description: { title: 'x' },
      ...extra,
    });
    const tellerOf = (hasMembership: boolean | null, discounts: unknown[] = [pctDeal()]) =>
      parseWoltVenue(baba.stat, baba.menu, withDiscounts(discounts), baba.url, { hasMembership, feeText: null }, wed12).items.find((i) => i.name === 'Baba Teller')!;

    it('does not reduce the price when membership is unknown', () => {
      const t = tellerOf(null);
      expect(t.priceCents).toBe(2400);
      expect(t.originalPriceCents).toBeUndefined();
      expect(t.deal).toMatchObject({ kind: 'percent', memberOnly: 'wolt_plus' });
    });

    it('does not reduce the price for a non-member', () => {
      expect(tellerOf(false).priceCents).toBe(2400);
    });

    it('reduces the price for a member', () => {
      expect(tellerOf(true)).toMatchObject({ priceCents: 1920, originalPriceCents: 2400 });
    });

    it('a non-member is priced at the regular price', () => {
      expect(priceLine(tellerOf(false), 1, false).paidCents).toBe(2400);
    });

    it('a later member-only deal does not overwrite an earlier general deal for the same item', () => {
      const general = pctDeal({}, { has_wolt_plus: null });
      const member = pctDeal({ condition_item_badge: { text: 'Member' } });
      expect(tellerOf(false, [general, member]).deal).toMatchObject({ memberOnly: null });
      expect(tellerOf(false, [member, general]).deal).toMatchObject({ memberOnly: null });
    });

    it('an empty badge falls back to the description title', () => {
      expect(tellerOf(true, [pctDeal({ condition_item_badge: { text: '' } })]).deal).toMatchObject({ label: 'x' });
    });
  });

  describe('weekly time windows', () => {
    const window = (restr: unknown) => withDiscounts([freeItems(['6294856f4763119e85dbee0d'], { conditions: { delivery_methods: null, has_wolt_plus: null, weekly_time_restrictions: restr } })]);
    const dealAt = (iso: string, restr: unknown) => venueOf(window(restr), new Date(iso)).items.find((i) => i.name === 'Falafel Sandwich')!.deal;
    const wedWindow = [{ start: 2 * 1440 + 630, end: 3 * 1440 }]; // Wed 10:30-24:00

    it('applies inside a window and not outside, in the venue time zone', () => {
      expect(dealAt('2026-12-09T11:00:00Z', wedWindow)).toBeDefined(); // Wed 12:00 Berlin
      expect(dealAt('2026-12-09T08:00:00Z', wedWindow)).toBeUndefined(); // Wed 09:00 Berlin
    });

    it('uses the venue time zone across the UTC day boundary', () => {
      const mondayLate = [{ start: 1410, end: 1440 }]; // Mon 23:30-24:00
      expect(dealAt('2026-12-07T22:30:00Z', mondayLate)).toBeDefined(); // Mon 23:30 Berlin, still Mon in UTC
      expect(dealAt('2026-12-07T23:30:00Z', mondayLate)).toBeUndefined(); // Tue 00:30 Berlin
    });

    it('null or empty windows mean always', () => {
      expect(dealAt('2026-12-12T03:00:00Z', null)).toBeDefined();
      expect(dealAt('2026-12-12T03:00:00Z', [])).toBeDefined();
    });

    it('Falafel Baba: the Mon-Thu BOGO is absent on a Friday', () => {
      const fri = venueOf(baba.dyn, new Date('2026-12-11T11:00:00Z'));
      expect(fri.itemDeals!['08974c98e5dcfb19aae748bc']).toBeDefined(); // always-on BOGO
      expect(fri.itemDeals!['3086036fe974b68918ea37c0']).toBeUndefined(); // Mon-Thu BOGO
      expect(venueOf(baba.dyn, wed12).itemDeals!['3086036fe974b68918ea37c0']).toBeDefined();
    });
  });
});

describe('parseWoltSearch', () => {
  it('reads Wolt search venues', () => {
    const res = parseWoltSearch(fx('search.json'));
    expect(res).toContainEqual(
      expect.objectContaining({ id: 'mcdonalds-berlin-schlossstr', lat: 52.4638306, lon: 13.3270528, brand: "McDonald's" }),
    );
    expect(res.find((c) => c.id === 'mcdonalds-clayallee')?.url).toBe('https://wolt.com/de/deu/berlin/restaurant/mcdonalds-clayallee');
  });
  it('drops venues that do not deliver to the address', () => {
    expect(parseWoltSearch(fx('search.json')).map((c) => c.id)).not.toContain('mcdonalds-grossbeerenstr');
  });
  it('uses the searched brand and the requested language', () => {
    const res = parseWoltSearch(fx('search.json'), 'en', "McDonald's");
    expect(res.every((c) => c.brand === "McDonald's")).toBe(true);
    expect(res[0]!.url.startsWith('https://wolt.com/en/deu/berlin/restaurant/')).toBe(true);
  });
  const withVenues = (...names: [string, string][]) => {
    const json = fx('search.json');
    json.sections[0].items.push(
      ...names.map(([name, slug]) => ({ venue: { name, slug, delivers: true, online: true, location: [13.32, 52.46] } })),
    );
    return json;
  };
  it('matches an Uber store title by its part before the city word', () => {
    const json = withVenues(["Domino's Pizza Berlin Steglitz", 'dominos-steglitz']);
    const res = parseWoltSearch(json, 'de', "Domino's Berlin Steglitz").filter((c) => c.brand === "Domino's Berlin Steglitz");
    expect(res.map((c) => c.id)).toEqual(['dominos-steglitz']);
  });
  it('an independent store title with no Wolt venue yields no candidates', () => {
    const res = parseWoltSearch(fx('search.json'), 'de', 'Samakki Talad Thai').filter((c) => c.brand === 'Samakki Talad Thai');
    expect(res).toEqual([]);
  });
  it('a store title without the city word matches only venues starting with it', () => {
    const json = withVenues(['Burgermeister Schloßstraße', 'burgermeister-schlossstr'], ['Burgermeister Kreuzberg', 'burgermeister-xberg']);
    const res = parseWoltSearch(json, 'de', 'Burgermeister Schloßstraße').filter((c) => c.brand === 'Burgermeister Schloßstraße');
    expect(res.map((c) => c.id)).toEqual(['burgermeister-schlossstr']);
  });
  it('skips malformed venues instead of failing the whole search', () => {
    const json = fx('search.json');
    const good = parseWoltSearch(clone(json)).map((c) => c.id);
    const ok = { delivers: true, online: true, location: [13.32, 52.46] };
    json.sections[0].items.unshift(
      'junk',
      { venue: 'junk' },
      { venue: { ...ok, slug: 'no-name' } },
      { venue: { ...ok, name: 'No Slug' } },
      { venue: { delivers: true, online: true, name: 'No Location', slug: 'no-location' } },
      { venue: { ...ok, name: 'Bad Location', slug: 'bad-location', location: 'x' } },
      { venue: { ...ok, name: 'NaN Coords', slug: 'nan-coords', location: ['a', 52.46] } },
    );
    expect(parseWoltSearch(json).map((c) => c.id)).toEqual(good);
  });
  it('throws ParseError on a malformed root or sections', () => {
    expect(() => parseWoltSearch({ city: 'berlin', sections: 'x' })).toThrow(ParseError);
    expect(() => parseWoltSearch({ city: 'berlin', sections: ['x'] })).toThrow(ParseError);
    expect(() => parseWoltSearch({ city: 'berlin', sections: [{ items: 'x' }] })).toThrow(ParseError);
    expect(() => parseWoltSearch(null)).toThrow(ParseError);
  });
  it('throws ParseError on a malformed response', () => {
    expect(() => parseWoltSearch({})).toThrow(ParseError);
  });
});

describe('parseWoltVenue delivery time, small-order threshold and service tiers', () => {
  it('reads delivery time and the small-order threshold from dynamic', () => {
    const v = parseWoltVenue(mcd.stat, mcd.menu, mcd.dyn, mcd.url);
    expect(v.eta).toEqual({ minMinutes: 20, maxMinutes: 30 });
    expect(v.smallOrderFreeFromCents).toBe(1000);
  });
  it('falls back to preestimate_total and to null', () => {
    const dyn = clone(mcd.dyn);
    dyn.venue.delivery_configs = [];
    delete dyn.venue_raw.delivery_specs.order_minimum_no_surcharge;
    const v = parseWoltVenue(mcd.stat, mcd.menu, dyn, mcd.url);
    expect(v.eta).toEqual({ minMinutes: 20, maxMinutes: 30 });
    expect(v.smallOrderFreeFromCents).toBeNull();
    delete dyn.venue_raw.preestimate_total;
    expect(parseWoltVenue(mcd.stat, mcd.menu, dyn, mcd.url).eta).toBeNull();
  });
  it('reads Falafel Baba delivery time', () => {
    expect(parseWoltVenue(baba.stat, baba.menu, baba.dyn, baba.url).eta).toEqual({ minMinutes: 15, maxMinutes: 25 });
  });
  it('reads the service-fee tiers', () => {
    expect(parseWoltVenue(mcd.stat, mcd.menu, mcd.dyn, mcd.url).serviceFeeTiers).toEqual([
      { minCents: 0, maxCents: 1000, a: 1099, b: -1 },
      { minCents: 1000, maxCents: 1238, a: 99, b: 0 },
      { minCents: 1238, maxCents: 4488, a: 0, b: 0.08 },
      { minCents: 4488, maxCents: null, a: 359, b: 0 },
    ]);
  });
  it('drops malformed tiers to null', () => {
    const dyn = clone(mcd.dyn);
    dyn.venue_raw.delivery_specs.delivery_pricing.price_ranges[1].a = 'x';
    expect(parseWoltVenue(mcd.stat, mcd.menu, dyn, mcd.url).serviceFeeTiers).toBeNull();
    delete dyn.venue_raw.delivery_specs.delivery_pricing;
    expect(parseWoltVenue(mcd.stat, mcd.menu, dyn, mcd.url).serviceFeeTiers).toBeNull();
  });
});

describe('parseWoltAssortment', () => {
  it('parses the assortment items alone', () => {
    expect(parseWoltAssortment(fx('assortment-falafel-baba.json'))).toHaveLength(45);
  });

  it('throws a ParseError when the items are missing', () => {
    expect(() => parseWoltAssortment({})).toThrow(ParseError);
  });
});

describe('parseWoltList', () => {
  const list = () => fx('restaurants-list.json');
  const venueWith = (extra: Record<string, unknown>) => {
    const json = list();
    json.sections[0].items = [
      { venue: { name: 'Test Kitchen', slug: 'test-kitchen', delivers: true, online: true, location: [13.32, 52.46], ...extra } },
    ];
    return json;
  };

  it('reads every venue with delivering and eta', () => {
    const res = parseWoltList(list());
    expect(res.city).toBe('berlin');
    expect(res.places).toHaveLength(9);
    const mcd = res.places.find((p) => p.id === 'mcdonalds-berlin-schlossstr')!;
    expect(mcd).toMatchObject({
      name: "McDonald's Berlin Schloßstraße",
      brand: "McDonald's",
      delivering: true,
      eta: { minMinutes: 35, maxMinutes: 45 },
      feeCents: null,
      url: 'https://wolt.com/de/deu/berlin/restaurant/mcdonalds-berlin-schlossstr',
    });
    expect(mcd.lat).toBeCloseTo(52.4638, 3);
    expect(mcd.lon).toBeCloseTo(13.327, 3);
    // An empty promotions list does not prove there is no deal.
    expect(mcd.deal).toBeUndefined();
    expect(res.places.find((p) => p.id === 'falafel-baba')!.delivering).toBe(false);
    expect(res.places.find((p) => p.id === 'mymy-catering')!.delivering).toBe(false);
  });

  it('uses the requested language for urls', () => {
    expect(parseWoltList(list(), 'en').places[0]!.url.startsWith('https://wolt.com/en/deu/berlin/restaurant/')).toBe(true);
  });

  it('eta falls back to estimate when estimate_range is missing', () => {
    expect(parseWoltList(venueWith({ estimate: 30 })).places[0]!.eta).toEqual({ minMinutes: 30, maxMinutes: 30 });
    expect(parseWoltList(venueWith({ estimate_range: 'soon' })).places[0]!.eta).toBeNull();
    expect(parseWoltList(venueWith({ estimate_range: '45-35' })).places[0]!.eta).toBeNull();
    expect(parseWoltList(venueWith({})).places[0]!.eta).toBeNull();
  });

  it('a malformed venue is skipped', () => {
    const json = list();
    const ok = { delivers: true, online: true, location: [13.32, 52.46] };
    json.sections[0].items.unshift(
      'junk',
      { venue: { ...ok, name: 'No Slug' } },
      { venue: { ...ok, name: 'Bad Location', slug: 'bad-location', location: ['a', 52.46] } },
    );
    expect(parseWoltList(json).places).toHaveLength(9);
  });

  it('deal and fee are read when present', () => {
    const p = parseWoltList(venueWith({ promotions: [{ text: '20% off' }], delivery_price_int: 199 })).places[0]!;
    expect(p.deal).toBe('20% off');
    expect(p.feeCents).toBe(199);
    expect(parseWoltList(venueWith({ promotions: [{ title: '2 for 1' }] })).places[0]!.deal).toBe('2 for 1');
  });

  it('throws ParseError on a malformed response', () => {
    expect(() => parseWoltList({})).toThrow(ParseError);
  });
});

describe('woltVenueBrand', () => {
  it('cuts at the city word and honours the hint', () => {
    expect(woltVenueBrand("Domino's Berlin Steglitz", 'berlin', "Domino's Berlin Steglitz")).toBe("Domino's Berlin Steglitz");
    expect(woltVenueBrand("McDonald's Berlin Schloßstraße", 'berlin')).toBe("McDonald's");
    expect(woltVenueBrand("Domino's Pizza Berlin Steglitz", 'berlin', 'Samakki Talad Thai')).toBe("Domino's Pizza");
  });
});

describe('assortmentPartial', () => {
  const partial = fx('assortment-partial.json');
  const complete = {
    categories: [
      { id: 'c1', item_ids: ['a', 'b'], subcategories: [{ id: 'c1a', item_ids: ['c'], subcategories: [] }] },
      { id: 'c2', item_ids: ['a'] },
    ],
    items: [
      { id: 'a', name: 'A', price: 100, disabled_info: null },
      { id: 'b', name: 'B', price: 100, disabled_info: null },
      { id: 'c', name: 'C', price: 100, disabled_info: null },
    ],
  };

  it('is true when categories list item ids the answer lacks (Wolt sent 131 of 218)', () => {
    expect(partial.items).toHaveLength(131);
    expect(assortmentPartial(partial)).toBe(true);
  });

  it('is false when every listed id is present', () => {
    expect(assortmentPartial(complete)).toBe(false);
  });

  it('looks into subcategories', () => {
    const c = clone(complete);
    c.categories[0]!.subcategories![0]!.item_ids.push('zzz');
    expect(assortmentPartial(c)).toBe(true);
  });

  it('is false for malformed answers or answers without categories', () => {
    expect(assortmentPartial(null)).toBe(false);
    expect(assortmentPartial({})).toBe(false);
    expect(assortmentPartial({ items: [] })).toBe(false);
    expect(assortmentPartial({ categories: 'x', items: [] })).toBe(false);
    expect(assortmentPartial(mcd.menu)).toBe(false);
  });

  it('parseWoltVenue sets menuPartial from the assortment', () => {
    expect(parseWoltVenue(mcd.stat, partial, mcd.dyn, mcd.url).menuPartial).toBe(true);
    expect(parseWoltVenue(mcd.stat, complete, mcd.dyn, mcd.url).menuPartial).toBe(false);
    expect(parseWoltVenue(mcd.stat, mcd.menu, mcd.dyn, mcd.url).menuPartial).toBe(false);
  });
});
