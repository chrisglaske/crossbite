import { describe, expect, it } from 'vitest';
import { mergeWoltMenu } from '../../src/wolt/merge';
import type { Venue } from '../../src/model';
import type { WoltMenuRead } from '../../src/wolt/dom';

const venue: Venue = {
  platform: 'wolt',
  id: 'w',
  name: 'Falafel Baba',
  brand: 'Falafel Baba',
  url: 'https://wolt.com/x',
  address: '',
  lat: 52.46,
  lon: 13.32,
  items: [
    { id: 'a', name: 'Baba Teller', priceCents: 2400, available: true },
    { id: 'b', name: 'Ayran', priceCents: 300, available: true },
  ],
  promotions: [],
  deliveryFee: null,
  hasMembership: true,
};

const pct = { kind: 'percent', percent: 20, label: '20% Rabatt auf ausgewählte Gerichte', memberOnly: null } as const;
const cartDeal = { label: '20% Rabatt ab 25€ Warenkorb', percent: 20, amountOffCents: null, minTotalCents: 2500, memberOnly: 'wolt_plus' } as const;
const read: WoltMenuRead = {
  items: [{ name: 'BABA TELLER', priceCents: 1920, originalPriceCents: 2400, deal: pct }],
  cart: [],
  cartTotalCents: null,
  cartDeals: [cartDeal],
};

describe('mergeWoltMenu', () => {
  it('DOM price and deal win', () => {
    const v = mergeWoltMenu(venue, read);
    expect(v.items[0]).toEqual({ id: 'a', name: 'Baba Teller', priceCents: 1920, originalPriceCents: 2400, available: true, deal: pct });
    expect(v.cartDeals).toEqual([cartDeal]);
  });

  it("adds items the page shows but Wolt's public menu leaves out", () => {
    // Observed 2026-12-08 at McDonald's: the public assortment had 139 items, the page 330 (e.g. "Big Rösti").
    const m = mergeWoltMenu(venue, { ...read, items: [...read.items, { name: 'Big Rösti', priceCents: 1199 }, { name: 'Pommes Frites Groß', priceCents: 579, deal: pct }] });
    expect(m.items).toHaveLength(4);
    expect(m.items.slice(2)).toEqual([
      { id: 'page:big rosti', name: 'Big Rösti', priceCents: 1199, available: true },
      { id: 'page:pommes frites gross', name: 'Pommes Frites Groß', priceCents: 579, available: true, deal: pct },
    ]);
  });

  it('keeps the deposit on page-only items so the Uber Eats price can settle it', () => {
    const m = mergeWoltMenu(venue, { ...read, items: [...read.items, { name: 'McFlurry Mehrweg', priceCents: 559, depositCents: 200 }] });
    expect(m.items[2]).toEqual({ id: 'page:mcflurry mehrweg', name: 'McFlurry Mehrweg', priceCents: 559, available: true, depositCents: 200 });
  });

  describe('item deals from Wolt\'s deal data', () => {
    const api = { kind: 'buyXgetY', buy: 1, get: 1, label: 'New day, new Mecces deal', memberOnly: null, maxUses: 1 } as const;
    const other = { kind: 'other', label: 'New day, new Mecces deal', memberOnly: null } as const;
    const apiVenue: Venue = { ...venue, items: [{ id: 'n', name: 'Nuggets', priceCents: 1049, available: true, deal: api }] };
    const pageOf = (items: WoltMenuRead['items']): WoltMenuRead => ({ items, cart: [], cartTotalCents: null, cartDeals: [] });

    it("a page deal of kind 'other' never replaces the API deal", () => {
      expect(mergeWoltMenu(apiVenue, pageOf([{ name: 'Nuggets', priceCents: 1049, deal: other }])).items[0]!.deal).toEqual(api);
    });

    it('a page percent deal still wins over the API deal', () => {
      expect(mergeWoltMenu(apiVenue, pageOf([{ name: 'Nuggets', priceCents: 839, originalPriceCents: 1049, deal: pct }])).items[0]!.deal).toEqual(pct);
    });

    it('page-only item with a real id takes the deal and the id', () => {
      const v = { ...apiVenue, items: [], itemDeals: { abc: api } };
      expect(mergeWoltMenu(v, pageOf([{ id: 'abc', name: 'McPlant Nuggets', priceCents: 1049, deal: other }])).items[0]).toEqual({
        id: 'abc', name: 'McPlant Nuggets', priceCents: 1049, available: true, deal: api,
      });
    });

    it('matches a renamed card to its API item by id: one item, page price and deal', () => {
      const m = mergeWoltMenu({ ...apiVenue, items: [{ id: 'abc', name: 'Chicken Nuggets 9', priceCents: 1049, available: true }] },
        pageOf([{ id: 'abc', name: '9 Chicken McNuggets', priceCents: 899, originalPriceCents: 1049, deal: pct }]));
      expect(m.items).toHaveLength(1);
      expect(m.items[0]).toMatchObject({ id: 'abc', name: 'Chicken Nuggets 9', priceCents: 899, originalPriceCents: 1049, deal: pct });
    });

    it('a colliding card id falls back to page:<key>', () => {
      const v = { ...apiVenue, items: [{ id: 'abc', name: 'A', priceCents: 100, available: true }] };
      const m = mergeWoltMenu(v, pageOf([{ id: 'abc', name: 'A', priceCents: 100 }, { id: 'abc', name: 'B', priceCents: 200 }]));
      expect(m.items.map((i) => i.id)).toEqual(['abc', 'page:b']);
    });

    it('page-only item without a card id keeps the page: id', () => {
      const v = { ...apiVenue, items: [], itemDeals: { abc: api } };
      expect(mergeWoltMenu(v, pageOf([{ name: 'Big Rösti', priceCents: 1199 }])).items[0]!.id).toBe('page:big rosti');
    });

    it('page-only percent deal: reduces when the page shows no reduction, keeps the price when it does', () => {
      const p20 = { kind: 'percent', percent: 20, label: '20%', memberOnly: null } as const;
      const v = { ...apiVenue, items: [], itemDeals: { abc: p20, def: p20 } };
      const m = mergeWoltMenu(v, pageOf([
        { id: 'abc', name: 'A', priceCents: 1000 },
        { id: 'def', name: 'B', priceCents: 800, originalPriceCents: 1000 },
      ]));
      expect(m.items[0]).toMatchObject({ priceCents: 800, originalPriceCents: 1000, deal: p20 });
      expect(m.items[1]).toMatchObject({ priceCents: 800, originalPriceCents: 1000, deal: p20 });
    });
  });

  describe('member-only percent deals from Wolt\'s deal data', () => {
    const plus = { kind: 'percent', percent: 20, label: 'Wolt+ 20%', memberOnly: 'wolt_plus' } as const;
    const pageOf = (items: WoltMenuRead['items']): WoltMenuRead => ({ items, cart: [], cartTotalCents: null, cartDeals: [] });
    const withDeal = (hasMembership: boolean | null): Venue => ({
      ...venue, hasMembership, items: [{ id: 'a', name: 'Baba Teller', priceCents: 2400, available: true, deal: plus }], itemDeals: { x: plus },
    });

    it('does not reduce an item for a non-member or unknown membership', () => {
      for (const m of [false, null]) {
        const it = mergeWoltMenu(withDeal(m), pageOf([{ name: 'Baba Teller', priceCents: 2400 }])).items[0]!;
        expect(it).toMatchObject({ priceCents: 2400, deal: plus });
        expect(it.originalPriceCents).toBeUndefined();
      }
    });

    it('reduces an item for a member', () => {
      expect(mergeWoltMenu(withDeal(true), pageOf([{ name: 'Baba Teller', priceCents: 2400 }])).items[0]).toMatchObject({ priceCents: 1920, originalPriceCents: 2400 });
    });

    it('does not reduce a page-only item for a non-member', () => {
      const v = { ...withDeal(false), items: [], itemDeals: { abc: plus } };
      const it = mergeWoltMenu(v, pageOf([{ id: 'abc', name: 'New', priceCents: 1000 }])).items[0]!;
      expect(it).toMatchObject({ priceCents: 1000, deal: plus });
      expect(it.originalPriceCents).toBeUndefined();
    });
  });

  it('does not reduce a deposit item twice when the API already reduced it', () => {
    const p20 = { kind: 'percent', percent: 20, label: '20%', memberOnly: null } as const;
    const v: Venue = { ...venue, items: [{ id: 'z', name: 'Zero', priceCents: 320, originalPriceCents: 400, available: true, deal: p20 }] };
    const m = mergeWoltMenu(v, { items: [{ name: 'Zero', priceCents: 120, depositCents: 200 }], cart: [], cartTotalCents: null, cartDeals: [] });
    expect(m.items[0]).toMatchObject({ priceCents: 320, originalPriceCents: 400 });
  });

  it('items without a card stay', () => {
    const v = mergeWoltMenu(venue, read);
    expect(v.items[1]).toEqual(venue.items[1]);
    expect(venue.items[0]!.priceCents).toBe(2400); // input not mutated
  });

  describe('deposits', () => {
    const drink = (priceCents: number): Venue => ({ ...venue, items: [{ id: 'z', name: 'Zero', priceCents, available: true }] });
    const page = (depositCents: number): WoltMenuRead => ({ items: [{ name: 'Zero', priceCents: 299, depositCents }], cart: [], cartTotalCents: null, cartDeals: [] });

    it("adds the deposit when Wolt's own price includes it", () => {
      expect(mergeWoltMenu(drink(499), page(200)).items[0]!.priceCents).toBe(499);
    });

    it("keeps the page price when Wolt's own price excludes the deposit", () => {
      expect(mergeWoltMenu(drink(299), page(25)).items[0]!.priceCents).toBe(299);
    });

    it('page price wins when the API price differs otherwise', () => {
      expect(mergeWoltMenu(drink(520), page(200)).items[0]!.priceCents).toBe(299);
    });

    it('page-only items keep the page price', () => {
      expect(mergeWoltMenu({ ...venue, items: [] }, page(200)).items[0]!.priceCents).toBe(299);
    });
  });
});
