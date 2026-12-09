// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { depositFromText, parseCartDealText, parseDealBadge, readWoltMenu } from '../../src/wolt/dom';

const html = readFileSync(resolve(process.cwd(), 'tests/fixtures/wolt/menu-cards.html'), 'utf8');

describe('parseDealBadge', () => {
  it('reads "Nx hinzufügen, M bezahlen" as buy M get N−M', () => {
    expect(parseDealBadge('2x hinzufügen, 1 bezahlen')).toEqual({
      kind: 'buyXgetY',
      buy: 1,
      get: 1,
      label: '2x hinzufügen, 1 bezahlen',
      memberOnly: null,
    });
    expect(parseDealBadge('3x hinzufügen, 2 bezahlen')).toMatchObject({ kind: 'buyXgetY', buy: 2, get: 1 });
  });

  it('reads percent discounts', () => {
    expect(parseDealBadge('20% Rabatt auf ausgewählte Gerichte')).toEqual({
      kind: 'percent',
      percent: 20,
      label: '20% Rabatt auf ausgewählte Gerichte',
      memberOnly: null,
    });
  });

  it('reads the English Wolt badges', () => {
    expect(parseDealBadge('Add 2x, pay for 1')).toMatchObject({ kind: 'buyXgetY', buy: 1, get: 1, label: 'Add 2x, pay for 1' });
    expect(parseDealBadge('Add 3x, pay for 2')).toMatchObject({ kind: 'buyXgetY', buy: 2, get: 1 });
    expect(parseDealBadge('Get 20% off selected dishes')).toMatchObject({ kind: 'percent', percent: 20 });
  });

  it('keeps anything else as other', () => {
    expect(parseDealBadge('Gratis Dip ab 2 Stück')).toEqual({ kind: 'other', label: 'Gratis Dip ab 2 Stück', memberOnly: null });
  });
});

describe('parseCartDealText', () => {
  it('reads percent off from a minimum cart', () => {
    expect(parseCartDealText('20% Rabatt ab 25€ Warenkorb', 'wolt_plus')).toEqual({
      label: '20% Rabatt ab 25€ Warenkorb',
      percent: 20,
      amountOffCents: null,
      minTotalCents: 2500,
      memberOnly: 'wolt_plus',
    });
  });

  it('reads an amount off from a minimum cart', () => {
    expect(parseCartDealText('5 € Rabatt ab 20 € Warenkorb', null)).toMatchObject({
      percent: null,
      amountOffCents: 500,
      minTotalCents: 2000,
    });
  });

  it('keeps only the deal text from a banner', () => {
    expect(parseCartDealText('20% Rabatt ab 25€ WarenkorbDetails anzeigen', 'wolt_plus')?.label).toBe('20% Rabatt ab 25€ Warenkorb');
  });

  it('reads English cart deals', () => {
    expect(parseCartDealText('Get 20% off when you spend €25Show details', 'wolt_plus')).toEqual({
      label: '20% off when you spend €25',
      percent: 20,
      amountOffCents: null,
      minTotalCents: 2500,
      memberOnly: 'wolt_plus',
    });
    expect(parseCartDealText('Get €5 off when you spend €20.50', null)).toMatchObject({ percent: null, amountOffCents: 500, minTotalCents: 2050 });
  });

  it('returns null for other banners', () => {
    expect(parseCartDealText('2x hinzufügen, 1 bezahlen', null)).toBeNull();
  });
});

describe('readWoltMenu', () => {
  beforeEach(() => {
    document.body.innerHTML = html;
  });

  it('reads items with deals and prices', () => {
    const baba = readWoltMenu(document).items.find((i) => i.name === 'Baba Teller');
    expect(baba).toEqual({
      name: 'Baba Teller',
      priceCents: 1920,
      originalPriceCents: 2400,
      deal: { kind: 'percent', percent: 20, label: '20% Rabatt auf ausgewählte Gerichte', memberOnly: null },
    });
  });

  it('applies a percent badge without a reduced price', () => {
    const t = readWoltMenu(document).items.find((i) => i.name === 'Falafel Teller');
    expect(t).toMatchObject({ priceCents: 1275, originalPriceCents: 1500 });
  });

  it('lists each item once', () => {
    expect(readWoltMenu(document).items.map((i) => i.name)).toEqual([
      'Falafel Sandwich',
      'Baba Teller',
      'Falafel Teller',
      'Halloumi Sandwich',
      'Ayran',
    ]);
  });

  it('counts a cart item once across sections', () => {
    expect(readWoltMenu(document).cart).toEqual([
      { name: 'Falafel Sandwich', qty: 3 },
      { name: 'Baba Teller', qty: 1 },
    ]);
  });

  it('reads cart total and cart-level deals', () => {
    const r = readWoltMenu(document);
    expect(r.cartTotalCents).toBe(4020);
    expect(r.cartDeals).toEqual([
      { label: '20% Rabatt ab 25€ Warenkorb', percent: 20, amountOffCents: null, minTotalCents: 2500, memberOnly: 'wolt_plus' },
    ]);
  });

  it('reads the English page (observed live 2026-12-08)', () => {
    document.body.innerHTML = `
      <div data-test-id="campaignBanner.container"><img src="https://x/static-assets/wolt-plus/exclusive_offer_v3.png"><span>Get 20% off when you spend €25</span><span>Show details</span></div>
      <div data-test-id="campaignBanner.container"><img src="https://x/static-assets/venue-content/campaigns/banners/deal.png"><span>Add 2x, pay for 1</span></div>
      <div data-test-id="horizontal-item-card"><h3 data-test-id="horizontal-item-card-header">Falafel Sandwich</h3>
        <div data-test-id="ItemDiscountBadge">Add 2x, pay for 1</div><p><span data-test-id="horizontal-item-card-price">€7.00</span></p>
        <span data-test-id="horizontal-item-card-stepperValue">2</span></div>
      <div data-test-id="horizontal-item-card"><h3 data-test-id="horizontal-item-card-header">Baba Teller</h3>
        <div data-test-id="ItemDiscountBadge">Get 20% off selected dishes</div>
        <p><span data-test-id="horizontal-item-card-discounted-price">€19.20</span><span data-test-id="horizontal-item-card-original-price">€24.00</span></p></div>
      <button data-test-id="cart-view-button">2View order€7.00</button>`;
    expect(readWoltMenu(document)).toEqual({
      items: [
        { name: 'Falafel Sandwich', priceCents: 700, deal: { kind: 'buyXgetY', buy: 1, get: 1, label: 'Add 2x, pay for 1', memberOnly: null } },
        { name: 'Baba Teller', priceCents: 1920, originalPriceCents: 2400, deal: { kind: 'percent', percent: 20, label: 'Get 20% off selected dishes', memberOnly: null } },
      ],
      cart: [{ name: 'Falafel Sandwich', qty: 2 }],
      cartTotalCents: 700,
      cartDeals: [{ label: '20% off when you spend €25', percent: 20, amountOffCents: null, minTotalCents: 2500, memberOnly: 'wolt_plus' }],
    });
  });

  it('reads an empty page as nothing', () => {
    document.body.innerHTML = '<main></main>';
    expect(readWoltMenu(document)).toEqual({ items: [], cart: [], cartTotalCents: null, cartDeals: [] });
  });
});

describe('depositFromText', () => {
  it('reads the deposit line in English and German', () => {
    expect(depositFromText('Excl. €2.00 deposit (MEHRWEG)')).toBe(200);
    expect(depositFromText('Zzgl. 2,00\u00a0€ Pfand (MEHRWEG)')).toBe(200);
    expect(depositFromText('Excl. €0.25 deposit (EINWEG)')).toBe(25);
  });

  it('ignores other mentions of a deposit and plain prices', () => {
    expect(depositFromText('Bei Auswahl pfandpflichtiger Getränke erhöht sich der Endpreis um das Pfand (+ 0,25 € EINWEG)')).toBeNull();
    expect(depositFromText('€2.99')).toBeNull();
  });
});

describe('readWoltMenu deposits', () => {
  it('reads the deposit line next to the price block', () => {
    document.body.innerHTML = `<div data-test-id="horizontal-item-card"><h3 data-test-id="horizontal-item-card-header">Coca-Cola® Zero Sugar 0,25l Mehrweg</h3><div><div><p><span data-test-id="horizontal-item-card-price">€2.99</span><span data-test-id="horizontal-item-card-product-information">(250 ml, €11.96/l)</span></p></div><div><span>Excl. €2.00 deposit (MEHRWEG)</span></div></div></div>`;
    expect(readWoltMenu(document).items[0]).toMatchObject({ priceCents: 299, depositCents: 200 });
  });
});

describe('readWoltMenu item ids', () => {
  it('reads the id from the item-card-content element', () => {
    document.body.innerHTML = `<div data-test-id="horizontal-item-card"><div id="item-card-content-abc"><h3 data-test-id="horizontal-item-card-header">Nuggets</h3><span data-test-id="horizontal-item-card-price">€10.49</span></div></div>
      <div data-test-id="horizontal-item-card"><h3 data-test-id="horizontal-item-card-header">Ohne Id</h3><span data-test-id="horizontal-item-card-price">€1.00</span></div>`;
    const items = readWoltMenu(document).items;
    expect(items[0]).toMatchObject({ id: 'abc', name: 'Nuggets' });
    expect('id' in items[1]!).toBe(false);
  });
});
