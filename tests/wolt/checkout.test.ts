// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checkoutSlugFromUrl, findSummaryAnchor, readCheckoutCart, readWoltCheckoutFees, readWoltCheckoutTotal } from '../../src/wolt/checkout';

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

describe('readWoltCheckoutFees', () => {
  const summary = readFileSync(resolve(process.cwd(), 'tests/fixtures/wolt/checkout-summary.html'), 'utf8');
  let doc: Document;
  beforeEach(() => {
    doc = new DOMParser().parseFromString(summary, 'text/html');
  });

  const rowByLabel = (label: string) =>
    [...doc.querySelectorAll('[data-test-id="AmountRow"]')].find((r) => r.querySelector('dt')?.textContent?.trim() === label)!;
  function addRow(label: string, amount: string): void {
    const row = doc.createElement('div');
    row.setAttribute('data-test-id', 'AmountRow');
    row.innerHTML = `<dt>${label}</dt><dd><div>${amount}</div></dd>`;
    rowByLabel('Service fee').after(row);
  }
  function setTotal(text: string): void {
    const spans = doc.querySelectorAll('[data-test-id="PricePickerTotalRow"] span');
    spans[spans.length - 1]!.textContent = text;
  }

  it('reads the Wolt summary fees', () => {
    expect(readWoltCheckoutFees(doc)).toEqual({ subtotalCents: 3097, serviceCents: 149, smallOrderCents: 0, deliveryCents: 0, otherCents: 0, totalCents: 3246, member: true });
  });
  it('reads a small-order line', () => {
    addRow('Small order surcharge', '€1.50');
    setTotal('€33.96');
    expect(readWoltCheckoutFees(doc)!.smallOrderCents).toBe(150);
  });
  it('returns null when a tip is on the bill', () => {
    addRow('Courier tip', '€1.00');
    setTotal('€33.46');
    expect(readWoltCheckoutFees(doc)).toBeNull();
  });
  it('returns null when the rows do not add up', () => {
    setTotal('€40.00');
    expect(readWoltCheckoutFees(doc)).toBeNull();
  });
  it('returns null when an amount is unreadable', () => {
    addRow('Bag fee', 'free');
    expect(readWoltCheckoutFees(doc)).toBeNull();
  });
  it('returns null without a service row or on the order-list fixture', () => {
    rowByLabel('Service fee').remove();
    setTotal('€30.97');
    expect(readWoltCheckoutFees(doc)).toBeNull();
    expect(readWoltCheckoutFees(new DOMParser().parseFromString(html, 'text/html'))).toBeNull();
  });
  it('says not a member without the Wolt+ row', () => {
    doc.querySelector('[data-test-id="WoltPlusTextRow"]')!.remove();
    doc.querySelectorAll('del').forEach((d) => d.remove());
    expect(readWoltCheckoutFees(doc)!.member).toBe(false);
  });
  it('returns null without a delivery row (pickup)', () => {
    rowByLabel('Delivery (820 m)').remove();
    expect(readWoltCheckoutFees(doc)).toBeNull();
  });
  it('reads the checkout total', () => expect(readWoltCheckoutTotal(doc)).toBe(3246));
  it('reads the total even when a tip row breaks the fee check', () => {
    addRow('Tip', '€1.00');
    setTotal('€33.46');
    expect(readWoltCheckoutFees(doc)).toBeNull();
    expect(readWoltCheckoutTotal(doc)).toBe(3346);
  });
  it('total is null without a total row or for a zero total', () => {
    const before = readWoltCheckoutFees(doc);
    setTotal('€0.00');
    expect(readWoltCheckoutTotal(doc)).toBeNull();
    expect(readWoltCheckoutFees(doc)).toBeNull();
    expect(before).not.toBeNull();
    expect(readWoltCheckoutTotal(new DOMParser().parseFromString(html, 'text/html'))).toBeNull();
  });
});
