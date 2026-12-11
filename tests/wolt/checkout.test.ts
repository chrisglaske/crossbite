// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checkoutSlugFromUrl, findSummaryAnchor, readCheckoutCart } from '../../src/wolt/checkout';

const html = readFileSync(resolve(process.cwd(), 'tests/fixtures/wolt/checkout.html'), 'utf8');

describe('checkoutSlugFromUrl', () => {
  it('reads the venue slug from a checkout URL', () => {
    expect(checkoutSlugFromUrl('https://wolt.com/de/deu/berlin/restaurant/mcdonalds-x/checkout')).toBe('mcdonalds-x');
    expect(checkoutSlugFromUrl('https://wolt.com/en/deu/berlin/restaurant/mcdonalds-x/checkout')).toBe('mcdonalds-x');
    expect(checkoutSlugFromUrl('https://wolt.com/de/deu/berlin/venue/mcdonalds-x/checkout')).toBe('mcdonalds-x');
  });

  it('tolerates a trailing slash and a query string', () => {
    expect(checkoutSlugFromUrl('https://wolt.com/de/deu/berlin/restaurant/mcdonalds-x/checkout/')).toBe('mcdonalds-x');
    expect(checkoutSlugFromUrl('https://wolt.com/de/deu/berlin/restaurant/mcdonalds-x/checkout?a=1')).toBe('mcdonalds-x');
  });

  it('decodes percent-encoded slugs', () => {
    expect(checkoutSlugFromUrl('https://wolt.com/de/deu/berlin/restaurant/caf%C3%A9-x/checkout')).toBe('café-x');
  });

  it('returns null for the venue page, other hosts and malformed URLs', () => {
    expect(checkoutSlugFromUrl('https://wolt.com/de/deu/berlin/restaurant/mcdonalds-x')).toBeNull();
    expect(checkoutSlugFromUrl('https://example.com/de/deu/berlin/restaurant/mcdonalds-x/checkout')).toBeNull();
    expect(checkoutSlugFromUrl('not a url')).toBeNull();
  });
});

describe('readCheckoutCart', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  const list = (items: string) => `<div data-test-id="OrderItemsList">${items}</div>`;
  const item = (name: string, qty: string) =>
    `<div data-test-id="CartItem"><span data-test-id="CartItemName">${name}</span><span data-test-id="CartItemStepperValue">${qty}</span></div>`;

  it('reads the lines from the recorded fixture', () => {
    document.documentElement.innerHTML = html;
    expect(readCheckoutCart(document)).toEqual([
      { name: '9 Chicken McNuggets®', qty: 2 },
      { name: 'Big Mac®', qty: 1 },
    ]);
  });

  it('sums lines with the same name, keeping first-seen order', () => {
    document.body.innerHTML = list(item('Big Mac', '1') + item('Fries', '2') + item(' Big Mac ', '3'));
    expect(readCheckoutCart(document)).toEqual([
      { name: 'Big Mac', qty: 4 },
      { name: 'Fries', qty: 2 },
    ]);
  });

  it('returns null on an empty page or an empty list', () => {
    expect(readCheckoutCart(document)).toBeNull();
    document.body.innerHTML = list('');
    expect(readCheckoutCart(document)).toBeNull();
  });

  it('returns null when any line is unreadable', () => {
    for (const bad of [item('', '1'), item('Fries', 'x'), item('Fries', '0'), item('Fries', '1.5'), item('Fries', '')]) {
      document.body.innerHTML = list(item('Big Mac', '1') + bad);
      expect(readCheckoutCart(document)).toBeNull();
    }
    document.body.innerHTML = list(item('Big Mac', '1') + '<div data-test-id="CartItem"></div>');
    expect(readCheckoutCart(document)).toBeNull();
  });
});

describe('findSummaryAnchor', () => {
  const summary = readFileSync(resolve(process.cwd(), 'tests/fixtures/wolt/checkout-summary.html'), 'utf8');
  beforeEach(() => {
    document.body.innerHTML = summary;
  });

  it('returns the pay block, right after the Total row block', () => {
    const anchor = findSummaryAnchor(document)!;
    expect(anchor.querySelector('[data-test-id="SendOrderButton"]')).not.toBeNull();
    expect(anchor.previousElementSibling!.querySelector('[data-test-id="PricePickerTotalRow"]')).not.toBeNull();
    expect(anchor.querySelector('[data-test-id="PricePickerTotalRow"]')).toBeNull();
  });

  it('is null without the Total row or without the Pay now button', () => {
    document.querySelector('[data-test-id="PricePickerTotalRow"]')!.remove();
    expect(findSummaryAnchor(document)).toBeNull();
    document.body.innerHTML = summary;
    document.querySelector('[data-test-id="SendOrderButton"]')!.remove();
    expect(findSummaryAnchor(document)).toBeNull();
  });

  it('is null on a page without a summary', () => {
    document.body.innerHTML = '<div></div>';
    expect(findSummaryAnchor(document)).toBeNull();
  });
});
