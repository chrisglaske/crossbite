// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readUberCheckoutFees, readUberCheckoutTotal } from '../../src/ubereats/checkout';

const html = readFileSync(resolve(process.cwd(), 'tests/fixtures/ubereats/checkout-page.html'), 'utf8');
const PREFIX = 'fare-breakdown-charge-badge-';

describe('readUberCheckoutFees', () => {
  let doc: Document;
  beforeEach(() => {
    doc = new DOMParser().parseFromString(html, 'text/html');
  });

  const amountEl = (slug: string) =>
    [...doc.querySelectorAll('[data-testid]')].find((e) => e.getAttribute('data-testid') === PREFIX + slug)!;
  function addRow(slug: string, label: string, amount: string): void {
    const li = doc.createElement('li');
    li.innerHTML = '<div><div class="label"></div></div><div class="amount"><span></span></div>';
    const labelEl = li.querySelector('.label')!;
    labelEl.setAttribute('data-testid', `${PREFIX}${slug}-label`);
    labelEl.textContent = label;
    li.querySelector('.amount')!.setAttribute('data-testid', PREFIX + slug);
    li.querySelector('.amount span')!.textContent = amount;
    amountEl('servicegebühr').closest('li')!.after(li);
  }
  function removeRow(slug: string): void {
    amountEl(slug).closest('li')!.remove();
  }
  function setTotal(text: string): void {
    const box = doc.querySelector('[data-testid="fare-breakdown-total-label"]')!.parentElement!;
    box.lastChild!.textContent = text;
  }

  it('reads the Uber fare breakdown', () => {
    expect(readUberCheckoutFees(doc)).toEqual({ subtotalCents: 1337, serviceCents: 149, smallOrderCents: 0, deliveryCents: 449, otherCents: -36, totalCents: 1899, member: true });
  });
  it('returns null with an unknown positive line', () => {
    addRow('taschengebühr', 'Taschengebühr', '0,50 €');
    setTotal('19,49 €');
    expect(readUberCheckoutFees(doc)).toBeNull();
  });
  it('returns null when the total does not match (a tip was added)', () => {
    setTotal('20,99 €');
    expect(readUberCheckoutFees(doc)).toBeNull();
  });
  it('reads a small-order fee line', () => {
    addRow('kleinbestellungsgebühr', 'Kleinbestellungsgebühr', '2,00 €');
    setTotal('20,99 €');
    expect(readUberCheckoutFees(doc)!.smallOrderCents).toBe(200);
  });
  it('member is null without an Uber One row', () => {
    removeRow('uber-one-credits');
    setTotal('19,35 €');
    expect(readUberCheckoutFees(doc)!.member).toBeNull();
  });
  it('returns null on a page without a fare breakdown', () =>
    expect(readUberCheckoutFees(new DOMParser().parseFromString('<p>x</p>', 'text/html'))).toBeNull());
  it('returns null without a delivery row (pickup)', () => {
    removeRow('liefergebühr');
    setTotal('14,50 €');
    expect(readUberCheckoutFees(doc)).toBeNull();
  });
  it('does not count a courier tip line as delivery', () => {
    addRow('lieferpartner-trinkgeld', 'Lieferpartner-Trinkgeld', '1,00 €');
    setTotal('19,99 €');
    expect(readUberCheckoutFees(doc)).toBeNull();
  });
  it('returns null when a row has no label or an unreadable amount', () => {
    doc.querySelector(`[data-testid="${PREFIX}zwischensumme-label"]`)!.remove();
    expect(readUberCheckoutFees(doc)).toBeNull();
    doc = new DOMParser().parseFromString(html, 'text/html');
    amountEl('servicegebühr').textContent = 'gratis';
    expect(readUberCheckoutFees(doc)).toBeNull();
  });
  it('matches labels by attribute even when the slug has a quote', () => {
    addRow('x"y', 'Rabatt', '-0,10 €');
    setTotal('18,89 €');
    expect(readUberCheckoutFees(doc)!.otherCents).toBe(-46);
  });
  it('reads the checkout total', () => expect(readUberCheckoutTotal(doc)).toBe(1899));
  it('reads the total even when a tip row breaks the fee check', () => {
    addRow('trinkgeld', 'Trinkgeld', '1,00 €');
    setTotal('19,99 €');
    expect(readUberCheckoutFees(doc)).toBeNull();
    expect(readUberCheckoutTotal(doc)).toBe(1999);
  });
  it('total is null without a total box or for a zero total', () => {
    setTotal('0,00 €');
    expect(readUberCheckoutTotal(doc)).toBeNull();
    expect(readUberCheckoutFees(doc)).toBeNull();
    expect(readUberCheckoutTotal(new DOMParser().parseFromString('<p>x</p>', 'text/html'))).toBeNull();
  });
});
