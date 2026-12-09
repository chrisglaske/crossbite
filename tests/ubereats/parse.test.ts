import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseUberLocation, parseUberSearch, parseUberStore, uberStoreUrl } from '../../src/ubereats/parse';
import { ParseError } from '../../src/model';

const fx = (name: string) =>
  JSON.parse(readFileSync(resolve(process.cwd(), 'tests/fixtures/ubereats', name), 'utf8'));
const clone = <T>(v: T): T => structuredClone(v);

const search = fx('search-mcdonalds.json');
const store = fx('store-titania-palast.json');
const STORE_URL = 'https://www.ubereats.com/store/mcdonalds-titania-palast/yLFd8iClUf694JV5MBGF-A';

describe('parseUberSearch', () => {
  it("finds McDonald's branches with coordinates", () => {
    const c = parseUberSearch(search);
    const titania = c.find((x) => x.name === "McDonald's Titania Palast");
    expect(titania).toEqual({
      id: 'c8b15df2-20a5-51fe-bde0-9579301185f8',
      name: "McDonald's Titania Palast",
      brand: '',
      lat: 52.4639,
      lon: 13.327,
      url: STORE_URL,
    });
    expect(c.length).toBe(4);
  });

  it('also reads branches grouped in a carousel, once each', () => {
    // Observed 2026-12-08 for "Burger King": more branches of the chain come in a REGULAR_CAROUSEL.
    const s = clone(search);
    const first = s.data.feedItems[1].store;
    const extra = { ...clone(first), storeUuid: 'bk-ostpreussendamm', title: { text: 'Burger King (Ostpreussendamm)' } };
    s.data.feedItems.push({ uuid: 'car-1', type: 'REGULAR_CAROUSEL', carousel: { header: {}, stores: [extra, clone(first)] } });
    const c = parseUberSearch(s);
    expect(c.map((x) => x.name)).toContain('Burger King (Ostpreussendamm)');
    expect(c.length).toBe(5);
  });

  it('skips stores without a map position', () => {
    const s = clone(search);
    delete s.data.feedItems[1].store.mapMarker;
    expect(parseUberSearch(s).length).toBe(3);
  });

  it('throws ParseError on unexpected shape', () => {
    expect(() => parseUberSearch({})).toThrow(ParseError);
    expect(() => parseUberSearch({ data: { feedItems: 'x' } })).toThrow(ParseError);
  });
});

describe('parseUberStore', () => {
  it('parses the Titania Palast store', () => {
    const v = parseUberStore(store, STORE_URL);
    expect(v).toMatchObject({
      platform: 'ubereats',
      id: 'c8b15df2-20a5-51fe-bde0-9579301185f8',
      name: "McDonald's Titania Palast",
      brand: "McDonald's",
      url: STORE_URL,
      address: 'Schloßstrasse 4-5',
      lat: 52.4639383,
      lon: 13.3270033,
    });
    expect(v.items.find((i) => i.name === 'Big Mac®')?.priceCents).toBe(999);
  });

  it('dedupes items repeated across sections', () => {
    const v = parseUberStore(store, STORE_URL);
    expect(new Set(v.items.map((i) => i.id)).size).toBe(v.items.length);
    expect(v.items.length).toBe(66);
  });

  it('reads 2-for-1 item deals as promotions', () => {
    const v = parseUberStore(store, STORE_URL);
    expect(v.promotions).toContainEqual({ title: '2 für 1: Big Mac®', memberOnly: null });
  });

  it('reads delivery fee and Uber One', () => {
    const v = parseUberStore(store, STORE_URL);
    expect(v.deliveryFee).toEqual({ feeCents: 0, minOrderCents: null, label: '0 € Liefergebühr für 15 € oder mehr' });
    expect(v.hasMembership).toBe(true);
  });

  it('reports membership unknown without the Uber One badge', () => {
    const s = clone(store);
    delete s.data.eatsPassExclusionBadge;
    expect(parseUberStore(s, STORE_URL).hasMembership).toBeNull();
  });

  it('rounds fractional discounted prices to the cent Uber Eats shows', () => {
    // Observed 2026-12-08 at Burger King: 20% off gives price 1039.2, shown as "10,39 €".
    const s = clone(store);
    const items = Object.values<any>(s.data.catalogSectionsMap)[0][0].payload.standardItemsPayload.catalogItems;
    items[0].price = 1039.2;
    items[1].price = 321.5;
    const v = parseUberStore(s, STORE_URL);
    expect(v.items.find((i) => i.id === items[0].uuid)!.priceCents).toBe(1039);
    expect(v.items.find((i) => i.id === items[1].uuid)!.priceCents).toBe(322);
  });

  it('reads 2-for-1 as a buyXgetY deal', () => {
    const bigMac = parseUberStore(store, STORE_URL).items.find((i) => i.name === 'Big Mac®')!;
    expect(bigMac.deal).toEqual({ kind: 'buyXgetY', buy: 1, get: 1, label: '2 für 1', memberOnly: null });
    expect(bigMac.originalPriceCents).toBeUndefined();
  });

  it('reads percent deals with the original price', () => {
    // Observed 2026-12-08 at Burger King: Hot Brownie price 321.3 with badge "30 % sparen" (regular 4,59 €).
    const s = clone(store);
    const it0 = Object.values<any>(s.data.catalogSectionsMap)[0][0].payload.standardItemsPayload.catalogItems[1];
    it0.price = 321.3;
    it0.promoInfo = {
      promotionUUID: 'p1',
      promoBadge: { content: { richText: { richTextElements: [{ text: { text: { text: '30 % sparen' } }, type: 'text' }] } } },
    };
    const v = parseUberStore(s, STORE_URL);
    expect(v.promotions).toContainEqual({ title: `30 % sparen: ${it0.title}`, memberOnly: null });
    const item = v.items.find((i) => i.id === it0.uuid)!;
    expect(item).toMatchObject({
      priceCents: 321,
      originalPriceCents: 459,
      deal: { kind: 'percent', percent: 30, label: '30 % sparen', memberOnly: null },
    });
  });

  it('takes the deal from whichever copy of an item carries it', () => {
    // Observed 2026-12-08 at Falafel Baba: the first copy of "Duo Shawarma Deal" has promoInfo without a badge,
    // a later section's copy has "20 % sparen"; every copy says "22,40 €, discounted from 28,00 €".
    const s = clone(store);
    const sections = Object.values<any>(s.data.catalogSectionsMap)[0];
    const items = sections[0].payload.standardItemsPayload.catalogItems;
    const first = items[1];
    first.price = 2240;
    first.promoInfo = { promotionUUID: 'p2' };
    first.priceTagline = { text: '22,40 €', accessibilityText: '22,40 €, discounted from 28,00 €' };
    const copy = {
      ...clone(first),
      promoInfo: { promotionUUID: 'p2', promoBadge: { content: { richText: { richTextElements: [{ text: { text: { text: '20 % sparen' } } }] } } } },
    };
    sections.push({ type: 'HORIZONTAL_GRID', payload: { type: 'standardItem', standardItemsPayload: { catalogItems: [copy] } } });
    const item = parseUberStore(s, STORE_URL).items.find((i) => i.id === first.uuid)!;
    expect(item).toMatchObject({ priceCents: 2240, originalPriceCents: 2800, deal: { kind: 'percent', percent: 20, label: '20 % sparen' } });
  });

  it('reads the original price from "discounted from" without a badge', () => {
    const s = clone(store);
    const it0 = Object.values<any>(s.data.catalogSectionsMap)[0][0].payload.standardItemsPayload.catalogItems[1];
    it0.price = 1920;
    it0.priceTagline = { text: '19,20 €', accessibilityText: '19,20 €, discounted from 24,00 €' };
    const item = parseUberStore(s, STORE_URL).items.find((i) => i.id === it0.uuid)!;
    expect(item.originalPriceCents).toBe(2400);
  });

  it('leaves items without deals alone', () => {
    const v = parseUberStore(store, STORE_URL);
    expect(v.items.filter((i) => i.deal).map((i) => i.name)).toEqual(['Big Mac®']);
  });

  it('marks sold-out items unavailable', () => {
    const s = clone(store);
    const first = Object.values<any>(s.data.catalogSectionsMap)[0][0].payload.standardItemsPayload.catalogItems[0];
    first.isSoldOut = true;
    expect(parseUberStore(s, STORE_URL).items.find((i) => i.id === first.uuid)!.available).toBe(false);
  });

  it('throws ParseError on unexpected shape', () => {
    expect(() => parseUberStore({}, STORE_URL)).toThrow(ParseError);
    const s = clone(store);
    Object.values<any>(s.data.catalogSectionsMap)[0][0].payload.standardItemsPayload.catalogItems[0].price = '9,99';
    expect(() => parseUberStore(s, STORE_URL)).toThrow(ParseError);
  });
});

describe('uberStoreUrl', () => {
  it('builds the store link from slug and uuid', () => {
    expect(uberStoreUrl('mcdonalds-titania-palast', 'c8b15df2-20a5-51fe-bde0-9579301185f8')).toBe(STORE_URL);
  });
});

describe('parseUberLocation', () => {
  it('reads the session address', () => {
    expect(parseUberLocation(fx('location-cookie.json'))).toEqual({
      lat: 52.4635,
      lon: 13.3265,
      address: 'Schloßstraße 1, 12163 Berlin, Deutschland',
    });
  });

  it('returns null without coordinates', () => {
    expect(parseUberLocation({})).toBeNull();
    expect(parseUberLocation(null)).toBeNull();
  });
});
