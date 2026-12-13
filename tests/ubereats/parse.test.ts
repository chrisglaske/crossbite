import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { etaFromText, looksLikeShop, SHOP_WORDS, parseUberFeed, parseUberLocation, parseUberSearch, parseUberStore, uberStoreUrl } from '../../src/ubereats/parse';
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

describe('parseUberStore delivery time and service fee', () => {
  const eta = fx('store-eta.json');
  const withEta = { ...store, data: { ...store.data, etaRange: eta.data.etaRange, fareInfo: eta.data.fareInfo } };
  it('reads etaRange and fareInfo', () => {
    const v = parseUberStore(withEta, 'https://www.ubereats.com/store/x/y');
    expect(v.eta).toEqual({ minMinutes: 32, maxMinutes: 62 });
    expect(v.serviceFeeCents).toBe(449);
  });
  it('reads the saved store fixture fee', () => {
    expect(parseUberStore(store, 'u').serviceFeeCents).toBe(349);
  });
  it('leaves eta and service fee null when missing', () => {
    const { fareInfo: _f, ...rest } = store.data;
    const v = parseUberStore({ ...store, data: rest }, 'u');
    expect(v.eta).toBeNull();
    expect(v.serviceFeeCents).toBeNull();
  });
  it('falls back to serviceFee in euros', () => {
    expect(parseUberStore({ ...store, data: { ...store.data, fareInfo: { serviceFee: 1.49 } } }, 'u').serviceFeeCents).toBe(149);
  });
});

describe('etaFromText', () => {
  it.each([
    ['32–62 Min.', { minMinutes: 32, maxMinutes: 62 }],
    ['15-25 min', { minMinutes: 15, maxMinutes: 25 }],
    ['20 Min.', { minMinutes: 20, maxMinutes: 20 }],
    ['', null],
    ['bald', null],
    ['Öffnet um 11:00', null],
    ['Opens at 11:00 AM', null],
    ['1–2 Std.', null],
    ['Geplant 12:30–13:00', null],
    ['10–20 mins', { minMinutes: 10, maxMinutes: 20 }],
  ])('%s', (text, want) => expect(etaFromText(text)).toEqual(want));
});

describe('parseUberFeed', () => {
  const feed = fx('feed.json');
  const byName = (name: string) => parseUberFeed(feed).stores.find((s) => s.name === name)!;
  /** A one-store feed page around `store` (fields merged over a minimal valid store). */
  const one = (store: Record<string, unknown>, meta: unknown = { offset: 1, hasMore: false }) => ({
    data: {
      feedItems: [
        {
          type: 'REGULAR_STORE',
          store: {
            storeUuid: 'aaaaaaaa-0000-4000-8000-000000000001',
            title: { text: 'Test Store' },
            actionUrl: '/store/test-store/qqqqqqqqQACAAAAAAAAAAQ',
            mapMarker: { latitude: 52.46, longitude: 13.32 },
            ...store,
          },
        },
      ],
      meta,
    },
  });

  // feed.json: a real getFeedV1 first page (2026-12-13, localeCode=de), trimmed; feed-late-page.json: a later page.
  it('reads stores from single items and carousels, de-duplicated', () => {
    const { stores } = parseUberFeed(feed);
    expect(stores).toHaveLength(9);
    expect(new Set(stores.map((s) => s.id)).size).toBe(9);
    const t = byName("McDonald's Titania Palast");
    expect(t.id).toBe('c8b15df2-20a5-51fe-bde0-9579301185f8');
    expect(t.lat).toBe(52.4639);
    expect(t.lon).toBe(13.327);
    expect(t.brand).toBe('');
    expect(t.delivering).toBe(true);
    expect(t.url.endsWith('/yLFd8iClUf694JV5MBGF-A')).toBe(true);
  });

  it('reads the fee from the plain Liefergebühr meta text; the Uber One member line is unknown', () => {
    // "0 € Liefergebühr" as a MembershipBenefit (Uber One, text never names it): free only above a basket size
    expect(byName("McDonald's Titania Palast").feeCents).toBeNull();
    expect(byName('Yo Shi Sushi Steglitz').feeCents).toBe(0); // "0,00 € Liefergebühr", FARE
    expect(byName('KIACHI').feeCents).toBe(449);
    expect(byName('Suna Sushi').feeCents).toBeNull(); // too far: no fee line
    expect(parseUberFeed(one({})).stores[0]!.feeCents).toBeNull();
    expect(parseUberFeed(one({ meta: [{ text: '0 € Liefergebühr für 15 € oder mehr', badgeType: 'FARE' }] })).stores[0]!.feeCents).toBeNull();
  });

  it('skips an Uber One fee line', () => {
    const s = parseUberFeed(one({ meta: [{ text: 'Mit Uber One 0 € Liefergebühr', badgeType: 'MembershipBenefit' }] })).stores[0]!;
    expect(s.feeCents).toBeNull();
  });

  it('skips a membership fee line by its badge, not its text, and still reads a plain fee beside it', () => {
    const member = { text: '0 € Liefergebühr', badgeType: 'MembershipBenefit', badgeDataWithFallback: { membership: { brandingType: 'UBER_ONE', originalDeliveryFee: '5,99 €' }, type: 'membership' } };
    expect(parseUberFeed(one({ meta: [member] })).stores[0]!.feeCents).toBeNull();
    expect(parseUberFeed(one({ meta: [{ ...member, badgeType: 'X' }] })).stores[0]!.feeCents).toBeNull();
    expect(parseUberFeed(one({ meta: [member, { text: '1,99 € Liefergebühr', badgeType: 'FARE' }] })).stores[0]!.feeCents).toBe(199);
  });

  it('a single number in the ETD meta is the low end only, so it is no time', () => {
    expect(parseUberFeed(one({ meta: [{ text: '59 Min.', badgeType: 'ETD' }] })).stores[0]!.eta).toBeNull();
  });

  it('stores of the shops carousel (FEATURED_STORES) are marked shop and listed in shops', () => {
    const res = parseUberFeed(fx('feed.json'));
    expect(res.stores.filter((s) => s.shop).map((s) => s.name).sort()).toEqual(['Diana Apotheke', 'Mitte Meer']);
    expect(res.shops).toEqual(['81ebb8cc-435c-58a4-8d6c-015121c9124a', '71aaa9b1-0d10-5b2f-8a3b-e3d71aeca577']);
    expect(byName('KIACHI').shop).toBeUndefined();
  });

  it('a grid store named like a shop is marked shop (Uber has no shop field)', () => {
    const s = parseUberFeed(one({ title: { text: 'Edeka Center' } })).stores[0]!;
    expect(s.shop).toBe(true);
    const sale = parseUberFeed(one({ title: { text: 'Mitte Laden' }, signposts: [{ text: '100+ items on sale' }] })).stores[0]!;
    expect(sale.shop).toBe(true);
    expect(parseUberFeed(one({ title: { text: 'Saiko Sushi' } })).stores[0]!.shop).toBeUndefined();
  });

  it('reads the eta range from tracking.storePayload.etdInfo, not the shorter meta text', () => {
    // the meta line says "59 Min." (the low end); the range is 59-88
    expect(byName("McDonald's Titania Palast").eta).toEqual({ minMinutes: 59, maxMinutes: 88 });
    expect(byName('Yo Shi Sushi Steglitz').eta).toEqual({ minMinutes: 15, maxMinutes: 15 });
    expect(byName('Suna Sushi').eta).toBeNull(); // "Zu weit entfernt, um zu liefern"
    expect(parseUberFeed(one({ meta: [{ text: '20–30 Min.', badgeType: 'ETD' }] })).stores[0]!.eta).toEqual({ minMinutes: 20, maxMinutes: 30 });
  });

  it('a store that is closed, too far, without couriers or unavailable is not delivering', () => {
    expect(byName('Diana Apotheke').delivering).toBe(false); // STORE_CLOSED, "Geschlossen"
    expect(byName('Suna Sushi').delivering).toBe(false); // TOO_FAR_TO_DELIVER
    // every open store says NOT_ACCEPTING_ORDERS too: only isOrderable tells them apart
    expect(byName('KIACHI').delivering).toBe(true);
    const late = parseUberFeed(fx('feed-late-page.json')).stores;
    expect(late.map((s) => s.delivering)).toEqual([false, false, false]); // "Currently unavailable"
    expect(late.map((s) => s.eta)).toEqual([null, null, null]);
  });

  it('takes the deal from the first signpost that is not Uber One (trimmed; empty text is no deal)', () => {
    expect(byName("McDonald's Titania Palast").deal).toBe('2 für 1 Deal');
    expect(byName('Yo Shi Sushi Steglitz').deal).toBe('2 für 1 Deal'); // sent as " 2 für 1 Deal"
    expect(byName('Any Sushi Berlin-Steglitz').deal).toBe('Kostenloser Artikel ab 30 €+');
    expect(byName('KIACHI').deal).toBeNull();
    expect(byName('Mitte Meer').deal).toBeNull(); // signposts: [{ text: '' }]
    const s = parseUberFeed(one({ signposts: [{ text: 'Spare mit Uber One' }, { text: '20 % Rabatt' }] })).stores[0]!;
    expect(s.deal).toBe('20 % Rabatt');
  });

  it('skips a store without a map position', () => {
    expect(parseUberFeed(one({ mapMarker: null })).stores).toEqual([]);
  });

  it('reflects the paging flag and passes the next offset on', () => {
    expect(parseUberFeed(feed)).toMatchObject({ more: true, next: 133 });
    expect(parseUberFeed(fx('feed-late-page.json'))).toMatchObject({ more: true, next: 375 });
    expect(parseUberFeed(one({})).more).toBe(false);
    expect(parseUberFeed(one({}, undefined)).more).toBe(false);
  });

  it('throws a ParseError when feedItems is missing', () => {
    expect(() => parseUberFeed({ data: {} })).toThrow(ParseError);
  });
});

describe('looksLikeShop', () => {
  it('knows shops by name', () => {
    expect(looksLikeShop('Diana Apotheke', [])).toBe(true);
    expect(looksLikeShop('REWE Schloßstraße', [])).toBe(true);
    expect(looksLikeShop('Späti am Eck', [])).toBe(true);
    expect(looksLikeShop('Flink Steglitz', [])).toBe(true);
    expect(looksLikeShop('dm-drogerie markt', [])).toBe(true);
    expect(looksLikeShop('Bio Company Steglitz', [])).toBe(true);
    expect(looksLikeShop('Getränke Hoffmann', [])).toBe(true);
    expect(looksLikeShop('Asia Markt', [])).toBe(true); // "Asia" is no food word on its own
    expect(looksLikeShop('Vape Store', [])).toBe(true);
  });

  it("knows shops by Uber's sale signpost, in either language", () => {
    expect(looksLikeShop('Mitte Laden', ['100+ Artikel im Angebot'])).toBe(true);
    expect(looksLikeShop('Mitte Laden', ['100+ items on sale'])).toBe(true);
    expect(looksLikeShop('Mitte Laden', ['2 für 1 Deal'])).toBe(false);
  });

  it('keeps restaurants: Markt/Store/Shop/Market/Kiosk/Drinks next to a food word are no shop', () => {
    expect(looksLikeShop('Pizza Markt Grill', [])).toBe(false);
    expect(looksLikeShop('Burger Store', [])).toBe(false);
    expect(looksLikeShop('Saiko Sushi', [])).toBe(false);
    expect(looksLikeShop('Döner Kiosk', [])).toBe(false);
    expect(looksLikeShop('The Burger Shop', [])).toBe(false);
    expect(looksLikeShop("McDonald's Titania Palast", [])).toBe(false);
  });

  it('matches whole words only', () => {
    expect(looksLikeShop('Admiral Grill', [])).toBe(false); // "dm" inside a word
    expect(looksLikeShop('Pennywise Pizza', [])).toBe(false);
  });

  it('keeps every shop word in one exported list', () => {
    expect(SHOP_WORDS).toContain('apotheke');
    expect(SHOP_WORDS).toContain('store');
  });
});
