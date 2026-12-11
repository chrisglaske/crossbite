// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildComparison, type Comparison } from '../../src/compare';
import { priceCart } from '../../src/deals';
import type { MenuItem, Venue } from '../../src/model';
import type { PanelState } from '../../src/panel/state';
import { S } from '../../src/panel/strings';
import { TOKENS } from '../../src/panel/theme';
import { mountWidget, type WidgetHandlers, type WidgetUi } from '../../src/panel/widget';
import { widgetView, type WidgetView } from '../../src/panel/widgetModel';
import { woltSite } from '../../src/site/wolt';

const woltAnchor = (doc: Document) => woltSite([]).widgetAnchor(doc);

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
const cmp = (w: Venue = wolt, u: Venue = uber): Comparison => buildComparison(w, u, { distanceKm: 0.4, ambiguous: false }, here, here);
const result = (lines: { name: string; qty: number }[] | null, c: Comparison = cmp()): PanelState => ({ kind: 'result', comparison: c, cart: lines ? priceCart(lines, c) : undefined });

/** A long menu: 30 items cheaper on Uber Eats, 29 cheaper on Wolt. */
const WORDS = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel', 'India', 'Juliet', 'Kilo', 'Lima'];
const NAMES = Array.from({ length: 59 }, (_, i) => `${WORDS[i % 12]} ${WORDS[Math.floor(i / 12)]} Menü`);
const bigMenu = (): Comparison => {
  const w: MenuItem[] = NAMES.map((name, i) => ({ id: `w${i}`, name, priceCents: 500, available: true }));
  const u: MenuItem[] = NAMES.map((name, i) => ({ id: `u${i}`, name, priceCents: i < 30 ? 400 : 600, available: true }));
  return cmp({ ...wolt, items: w }, { ...uber, items: u });
};

const OPEN: WidgetUi = { collapsed: false, hint: false };
const SHUT: WidgetUi = { collapsed: true, hint: false };

let handlers: { onPickBranch: ReturnType<typeof vi.fn>; onToggle: ReturnType<typeof vi.fn>; onFilter: ReturnType<typeof vi.fn>; onDismissHint: ReturnType<typeof vi.fn>; onOpenSettings: ReturnType<typeof vi.fn> };
let w: ReturnType<typeof mountWidget>;
const root = () => w.element.shadowRoot!;
const $ = <T extends Element = HTMLElement>(sel: string) => root().querySelector(sel) as T | null;
const $$ = (sel: string) => [...root().querySelectorAll<HTMLElement>(sel)];
const draw = (v: WidgetView, ui: WidgetUi = OPEN, theme: 'dark' | 'light' = 'dark') => w.render(v, ui, 'en', theme);

beforeEach(() => {
  document.body.replaceChildren();
  handlers = { onPickBranch: vi.fn(), onToggle: vi.fn(), onFilter: vi.fn(), onDismissHint: vi.fn(), onOpenSettings: vi.fn() };
  w = mountWidget(document, handlers as unknown as WidgetHandlers, woltAnchor);
});
afterEach(() => {
  w.destroy();
  vi.restoreAllMocks();
});

describe('mountWidget', () => {
  it('mounts a host with a labelled region', () => {
    expect(w.element.getAttribute('data-wuc')).toBe('widget');
    expect(w.element.parentElement).toBe(document.body);
    draw(widgetView(result([]), 'en', 'all', true), SHUT);
    const s = $('section')!;
    expect(s.getAttribute('role')).toBe('region');
    expect(s.getAttribute('aria-label')).toBe('Crossbite');
  });

  it('renders the pill when collapsed and the card when open', () => {
    const v = widgetView(result([], bigMenu()), 'en', 'all', true);
    draw(v, SHUT);
    const pill = $('.pill')!;
    expect(pill.tagName).toBe('BUTTON');
    expect($('.card')).toBeNull();
    expect(pill.querySelector('.txt')!.textContent).toBe('30 items cheaper on Uber Eats · 29 on Wolt');
    expect(pill.querySelector('b')!.textContent).toBe('30 items');
    const badge = pill.querySelector('.badge')!;
    expect(badge.classList.contains('uber')).toBe(true);
    expect(badge.textContent).toBe('U');
    expect(badge.getAttribute('aria-hidden')).toBe('true');
    expect(pill.getAttribute('aria-label')).toBe('30 items cheaper on Uber Eats · 29 on Wolt. Open price comparison');
    pill.click();
    expect(handlers.onToggle).toHaveBeenCalledWith(false);

    draw(v, OPEN);
    expect($('.pill')).toBeNull();
    expect($('.card')).not.toBeNull();
    expect($('.head')!.classList.contains('uber')).toBe(true);
    expect($('.big')!.textContent).toBe('30 cheaper on Uber Eats');
    expect($('.big')!.getAttribute('aria-live')).toBe('polite');
  });

  it('a card with no verdict shows the pill when there is no card at all', () => {
    draw(widgetView({ kind: 'loading', home: 'wolt' }, 'en', 'all', false), OPEN);
    expect($('.pill')).not.toBeNull();
    expect($('.card')).toBeNull();
  });

  it('the collapse button calls onToggle(true)', () => {
    draw(widgetView(result([]), 'en', 'all', false));
    const x = $('.x')!;
    expect(x.tagName).toBe('BUTTON');
    expect(x.getAttribute('aria-label')).toBe('Collapse');
    x.click();
    expect(handlers.onToggle).toHaveBeenCalledWith(true);
  });

  it('message pill is a status, not a button', () => {
    draw(widgetView({ kind: 'no-uber-address' }, 'en', 'all', true), SHUT);
    const pill = $('.pill')!;
    expect(pill.tagName).toBe('DIV');
    expect(pill.getAttribute('role')).toBe('status');
    expect(pill.querySelector('.badge')!.textContent).toBe('i');
    const a = pill.querySelector('a')!;
    expect(a.getAttribute('href')).toBe('https://www.ubereats.com/de');
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener');
    expect(pill.querySelector('.txt')!.textContent).toBe('Uber Eats has no delivery address for you yet. Set your address on Uber Eats, then reload this page.');
    pill.click();
    expect(handlers.onToggle).not.toHaveBeenCalled();
  });

  it('table rows carry lo/lw/miss classes', () => {
    // Big Mac cheaper on Uber, Pommes cheaper on Wolt, Nur Wolt missing → items form.
    const v = widgetView(result([{ name: 'Big Mac®', qty: 1 }, { name: 'Pommes', qty: 1 }, { name: 'Nur Wolt', qty: 1 }]), 'en', 'all', false);
    draw(v);
    const tbl = $('.tbl')!;
    expect(tbl.getAttribute('role')).toBe('table');
    const rows = $$('.tbl .tr');
    expect(rows[0]!.classList.contains('h')).toBe(true);
    expect([...rows[0]!.children].map((c) => c.textContent)).toEqual(['', 'Wolt', 'Uber Eats']);
    const byLabel = (s: string) => rows.find((r) => r.firstElementChild!.textContent === s)!;
    const mac = byLabel('1× Big Mac®');
    expect(mac.children[2]!.classList.contains('lo')).toBe(true);
    expect(mac.children[1]!.classList.contains('lo')).toBe(false);
    const pommes = byLabel('1× Pommes');
    expect(pommes.children[1]!.classList.contains('lw')).toBe(true);
    expect(byLabel('1× Nur Wolt').classList.contains('miss')).toBe(true);
    expect(mac.classList.contains('miss')).toBe(false);
  });

  it('items form mutes the delivery row so it does not read as part of the Items sum', () => {
    const v = widgetView(result([{ name: 'Big Mac®', qty: 1 }, { name: 'Nur Wolt', qty: 1 }]), 'en', 'all', false);
    draw(v);
    const rows = $$('.tbl .tr');
    const total = rows[rows.length - 1]!;
    expect(total.classList.contains('tot')).toBe(true);
    expect(total.firstElementChild!.textContent).toBe('Items');
    const delivery = rows.find((r) => r.firstElementChild!.textContent === 'Delivery')!;
    expect(delivery.classList.contains('sub')).toBe(true);
    expect($('style')!.textContent).toMatch(/\.tr\.sub\s*\{[^}]*color:\s*var\(--wuc-muted\)[^}]*font-weight:\s*400/);

    // All-in form: delivery is part of the total and isn't muted.
    draw(widgetView(result([{ name: 'Big Mac®', qty: 1 }]), 'en', 'all', false));
    const allIn = $$('.tbl .tr').find((r) => r.firstElementChild!.textContent === 'Delivery')!;
    expect(allIn.classList.contains('sub')).toBe(false);
  });

  it('empty cart shows the fees row', () => {
    draw(widgetView(result([]), 'en', 'all', false));
    const rows = $$('.tbl .tr');
    expect([...rows[rows.length - 1]!.children].map((c) => c.textContent)).toEqual(['Delivery', '€1.99', '€0.00']);
  });

  it('segments are a radio group; arrow keys move and select', () => {
    draw(widgetView(result([], bigMenu()), 'en', 'all', false));
    const seg = $('.seg')!;
    expect(seg.getAttribute('role')).toBe('radiogroup');
    const radios = $$('.seg [role="radio"]');
    expect(radios.map((r) => r.getAttribute('aria-label'))).toEqual(['All', 'Uber cheaper, 30', 'Wolt cheaper, 29']);
    expect(radios[1]!.querySelector('.seg-count')!.textContent).toBe('30');
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
    expect(radios.map((r) => r.getAttribute('tabindex'))).toEqual(['0', '-1', '-1']);
    radios[0]!.focus();
    radios[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(root().activeElement).toBe(radios[1]);
    expect(handlers.onFilter).toHaveBeenLastCalledWith('uber');
    radios[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(root().activeElement).toBe(radios[2]);
    expect(handlers.onFilter).toHaveBeenLastCalledWith('wolt');
    radios[2]!.click();
    expect(handlers.onFilter).toHaveBeenLastCalledWith('wolt');
  });

  it('Up/Down act like Right/Left and Home/End jump to the first and last segment', () => {
    draw(widgetView(result([], bigMenu()), 'en', 'all', false));
    const radios = $$('.seg [role="radio"]');
    const key = (el: HTMLElement, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    radios[0]!.focus();
    key(radios[0]!, 'ArrowDown');
    expect(root().activeElement).toBe(radios[1]);
    expect(handlers.onFilter).toHaveBeenLastCalledWith('uber');
    key(radios[1]!, 'ArrowUp');
    expect(root().activeElement).toBe(radios[0]);
    expect(handlers.onFilter).toHaveBeenLastCalledWith('all');
    key(radios[0]!, 'End');
    expect(root().activeElement).toBe(radios[2]);
    expect(handlers.onFilter).toHaveBeenLastCalledWith('wolt');
    key(radios[2]!, 'Home');
    expect(root().activeElement).toBe(radios[0]);
    expect(handlers.onFilter).toHaveBeenLastCalledWith('all');
  });

  it('renders each segment as a label line and a count line, in German too', () => {
    draw(widgetView(result([], bigMenu()), 'de', 'all', false));
    const radios = $$('.seg [role="radio"]');
    expect(radios.map((r) => r.querySelector('.seg-label')!.textContent)).toEqual(['Alle', 'Uber günstiger', 'Wolt günstiger']);
    expect(radios.map((r) => r.querySelector('.seg-count')?.textContent ?? null)).toEqual([null, '30', '29']);
    expect(radios.map((r) => r.getAttribute('aria-label'))).toEqual(['Alle', 'Uber günstiger, 30', 'Wolt günstiger, 29']);
    expect(radios.every((r) => r.getAttribute('role') === 'radio')).toBe(true);
  });

  it('setHidden toggles the host attribute and writes only on change', () => {
    draw(widgetView(result([]), 'en', 'all', false));
    const host = w.element;
    const spy = vi.spyOn(host, 'toggleAttribute');
    expect(host.hasAttribute('hidden')).toBe(false);
    w.setHidden(false);
    expect(spy).not.toHaveBeenCalled();
    w.setHidden(true);
    w.setHidden(true);
    expect(host.hasAttribute('hidden')).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);
    w.setHidden(false);
    expect(host.hasAttribute('hidden')).toBe(false);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('names the radiogroup and the table', () => {
    draw(widgetView(result([]), 'en', 'all', false));
    expect($('.seg')!.getAttribute('aria-label')).toBe('Filter menu items');
    expect($('.tbl')!.getAttribute('aria-label')).toBe('Price breakdown');
    w.render(widgetView(result([]), 'de', 'all', false), OPEN, 'de', 'dark');
    expect($('.seg')!.getAttribute('aria-label')).toBe('Menüartikel filtern');
    expect($('.tbl')!.getAttribute('aria-label')).toBe('Preisaufschlüsselung');
  });

  it('moves focus to the pill when the chip that had it is removed', () => {
    draw(widgetView(result([], bigMenu()), 'en', 'uber', true), SHUT);
    $('.chip')!.focus();
    expect(root().activeElement).toBe($('.chip'));
    draw(widgetView(result([], bigMenu()), 'en', 'all', true), SHUT);
    expect($('.chip')).toBeNull();
    expect(root().activeElement).toBe($('.pill'));
  });

  it('moves focus to the checked segment when Got it is removed, or to collapse without segments', () => {
    const v = widgetView(result([], bigMenu()), 'en', 'uber', false);
    draw(v, { collapsed: false, hint: true });
    $('.hint button')!.focus();
    draw(v, { collapsed: false, hint: false });
    expect($('.hint')).toBeNull();
    expect(root().activeElement).toBe($$('.seg [role="radio"]')[1]);

    const full = widgetView(result([]), 'en', 'all', false);
    const bare: WidgetView = { ...full, card: { ...full.card!, segments: [] } };
    draw(bare, { collapsed: false, hint: true });
    $('.hint button')!.focus();
    draw(bare, { collapsed: false, hint: false });
    expect(root().activeElement).toBe($('.x'));
  });

  it('keeps focus on the selected segment across a live re-render', () => {
    const c = bigMenu();
    draw(widgetView(result([{ name: NAMES[0]!, qty: 1 }], c), 'en', 'uber', false));
    const seg = $$('.seg [role="radio"]')[1]!;
    const big = $('.big')!;
    const before = big.textContent;
    seg.focus();
    draw(widgetView(result([{ name: NAMES[0]!, qty: 3 }], c), 'en', 'uber', false));
    expect(root().activeElement).toBe(seg);
    expect($('.big')).toBe(big);
    expect(big.textContent).not.toBe(before);
    expect(seg.getAttribute('aria-checked')).toBe('true');
  });

  it('active filter chip on the collapsed pill clears the filter without opening', () => {
    draw(widgetView(result([], bigMenu()), 'en', 'uber', true), SHUT);
    const chip = $('.chip')!;
    expect(chip.tagName).toBe('BUTTON');
    expect(chip.getAttribute('aria-label')).toBe('Showing: Uber cheaper, Clear filter');
    w.render(widgetView(result([], bigMenu()), 'de', 'uber', true), SHUT, 'de', 'dark');
    expect($('.chip')!.getAttribute('aria-label')).toBe('Angezeigt: Uber günstiger, Filter entfernen');
    draw(widgetView(result([], bigMenu()), 'en', 'uber', true), SHUT);
    expect(chip.textContent).toBe('Showing: Uber cheaper ×');
    expect($('.pill')!.contains(chip)).toBe(false);
    chip.click();
    expect(handlers.onFilter).toHaveBeenCalledWith('all');
    expect(handlers.onToggle).not.toHaveBeenCalled();
    draw(widgetView(result([], bigMenu()), 'en', 'all', true), SHUT);
    expect($('.chip')).toBeNull();
  });

  it('Uber home hint names the Wolt price', () => {
    const c = buildComparison(wolt, uber, { distanceKm: 0.4, ambiguous: false }, here, here, 'uber');
    draw(widgetView({ kind: 'result', comparison: c }, 'en', 'all', false), { collapsed: false, hint: true });
    expect($('.hint p')!.textContent).toBe('Every item shows its Wolt price. Add items to see which app is cheaper for your order.');
    w.render(widgetView({ kind: 'result', comparison: c }, 'de', 'all', false), { collapsed: false, hint: true }, 'de', 'dark');
    expect($('.hint p')!.textContent).toBe('Jeder Artikel zeigt seinen Wolt-Preis. Füge Artikel hinzu, um zu sehen, welche App für deine Bestellung günstiger ist.');
  });

  it('uses the short hint when tags are off', () => {
    draw(widgetView(result([]), 'en', 'all', false, false), { collapsed: false, hint: true, tags: false });
    expect($('.hint p')!.textContent).toBe(S.en.hintNoTags);
  });

  it('hint shows when ui.hint and Got it calls onDismissHint', () => {
    const v = widgetView(result([]), 'en', 'all', false);
    draw(v, { collapsed: false, hint: false });
    expect($('.hint')).toBeNull();
    draw(v, { collapsed: false, hint: true });
    const hint = $('.hint')!;
    expect(hint.textContent).toContain('Every item shows its Uber Eats price.');
    const ok = hint.querySelector<HTMLElement>('.ok')!;
    expect(ok.textContent).toBe('Got it');
    ok.click();
    expect(handlers.onDismissHint).toHaveBeenCalled();
  });

  it('the hint links to settings', () => {
    draw(widgetView(result([]), 'en', 'all', false), { collapsed: false, hint: true });
    const link = [...$('.hint')!.querySelectorAll('button')].find((b) => b.textContent === S.en.settingsLink)!;
    expect(link).toBeTruthy();
    link.click();
    expect(handlers.onOpenSettings).toHaveBeenCalledTimes(1);
    expect(handlers.onDismissHint).not.toHaveBeenCalled();
  });

  it('shows the Uber button and the store foot', () => {
    draw(widgetView(result([]), 'en', 'all', false));
    const a = $<HTMLAnchorElement>('a.btn.u')!;
    expect(a.getAttribute('href')).toBe('https://www.ubereats.com/store/x/abc');
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener');
    expect(a.textContent).toBe('Open on Uber Eats ↗');
    const foot = $$('.foot p').map((p) => p.textContent);
    expect($('.cmp')!.textContent).toContain("Compared with McDonald's Titania Palast · 0.4 km from this Wolt branch");
    expect(foot.some((l) => l!.includes('Titania'))).toBe(false);
    expect(foot[foot.length - 1]).toBe('Item prices, delivery and deals — service & small-order fees not included.');
  });

  it('lifts above Wolt\'s cart button when it overlaps the corner', () => {
    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 768, configurable: true });
    const btn = document.createElement('button');
    btn.setAttribute('data-test-id', 'cart-view-button');
    document.body.append(btn);
    let rect = { top: 700, left: 900, right: 1260, bottom: 756 };
    btn.getBoundingClientRect = () => ({ ...rect, width: rect.right - rect.left, height: rect.bottom - rect.top, x: rect.left, y: rect.top, toJSON() {} }) as DOMRect;
    draw(widgetView(result([]), 'en', 'all', true), SHUT);
    expect(w.element.style.bottom).toBe('80px');
    expect(w.element.style.getPropertyValue('--wuc-lift')).toBe('80px');
    expect($('style')!.textContent).toMatch(/\.card\s*\{[^}]*max-height:\s*min\(560px,\s*calc\(100vh - var\(--wuc-lift/);
    rect = { top: 700, left: 100, right: 400, bottom: 756 };
    w.place();
    expect(w.element.style.bottom).toBe('16px');
    expect(w.element.style.getPropertyValue('--wuc-lift')).toBe('16px');
    rect = { top: 600, left: 900, right: 1260, bottom: 656 };
    window.dispatchEvent(new Event('resize'));
    expect(w.element.style.bottom).toBe('180px');
    btn.remove();
    w.place();
    expect(w.element.style.bottom).toBe('16px');
  });

  it("widget sits above the site's anchor", () => {
    w.destroy();
    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 768, configurable: true });
    const bar = document.createElement('div');
    let r = { top: 690, left: 0, right: 1280, bottom: 768 };
    bar.getBoundingClientRect = () => ({ ...r, width: r.right - r.left, height: r.bottom - r.top, x: r.left, y: r.top, toJSON() {} }) as DOMRect;
    let anchor: Element | null = bar;
    const seen: Document[] = [];
    w = mountWidget(document, handlers as unknown as WidgetHandlers, (doc) => (seen.push(doc), anchor));
    draw(widgetView(result([]), 'en', 'all', true), SHUT);
    expect(seen[0]).toBe(document);
    expect(w.element.style.bottom).toBe('90px');
    expect(w.element.style.getPropertyValue('--wuc-lift')).toBe('90px');
    r = { top: 690, left: 0, right: 300, bottom: 768 }; // beside the widget, not under it
    w.place();
    expect(w.element.style.bottom).toBe('16px');
    anchor = null; // no anchor: the default corner
    w.place();
    expect(w.element.style.bottom).toBe('16px');
  });

  function cartButton(r: { top: number; left: number; right: number; bottom: number }): HTMLButtonElement {
    const b = document.createElement('button');
    b.setAttribute('data-test-id', 'cart-view-button');
    document.body.append(b);
    b.getBoundingClientRect = () => ({ ...r, width: r.right - r.left, height: r.bottom - r.top, x: r.left, y: r.top, toJSON() {} }) as DOMRect;
    return b;
  }

  it('does not lift for a cart button in the top header', () => {
    Object.defineProperty(window, 'innerWidth', { value: 1386, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 754, configurable: true });
    const b = cartButton({ top: 11, bottom: 59, left: 1124, right: 1354 });
    draw(widgetView(result([]), 'en', 'all', true), SHUT);
    expect(w.element.style.bottom).toBe('16px');
    b.remove();
  });

  it('lifts for the visible bottom cart button even when a hidden one comes first', () => {
    Object.defineProperty(window, 'innerWidth', { value: 700, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    const hidden = cartButton({ top: 0, bottom: 0, left: 0, right: 0 });
    const real = cartButton({ top: 728, bottom: 784, left: 150, right: 550 });
    draw(widgetView(result([]), 'en', 'all', true), SHUT);
    expect(w.element.style.bottom).toBe('84px');
    expect(w.element.style.getPropertyValue('--wuc-lift')).toBe('84px');
    hidden.remove();
    real.remove();
  });

  it('long carts scroll inside the card', () => {
    const lines = NAMES.slice(0, 14).map((name) => ({ name, qty: 1 }));
    draw(widgetView(result(lines, bigMenu()), 'en', 'all', false));
    const lineRows = $$('.tbl .tr').filter((r) => r.firstElementChild!.textContent!.startsWith('1× '));
    expect(lineRows).toHaveLength(14);
    const css = $('style')!.textContent!;
    expect(css).toMatch(/\.tbl\s*\{[^}]*overflow:\s*auto/);
    expect(css).toContain('max-height: min(560px');
  });

  it('uses the theme tokens and re-styles on theme change', () => {
    const v = widgetView(result([]), 'en', 'all', false);
    draw(v, OPEN, 'dark');
    const style = $('style')!;
    expect(style.textContent).toContain(TOKENS.dark);
    draw(v, OPEN, 'light');
    expect($('style')).toBe(style);
    expect(style.textContent).toContain(TOKENS.light);
    expect(style.textContent).not.toContain(TOKENS.dark);
    expect(style.textContent).not.toMatch(/var\(--wuc-(paper|cheaper|pricier|accent)\)/);
  });

  it('destroy removes the host and the resize listener', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const x = mountWidget(document, handlers as unknown as WidgetHandlers, woltAnchor);
    const listener = add.mock.calls.find((c) => c[0] === 'resize')![1];
    expect(document.body.contains(x.element)).toBe(true);
    x.destroy();
    expect(document.body.contains(x.element)).toBe(false);
    expect(remove).toHaveBeenCalledWith('resize', listener);
  });
});

describe('branch switcher', () => {
  const two = (home: 'wolt' | 'uber' = 'wolt') =>
    buildComparison(wolt, uber, { distanceKm: 0.4, ambiguous: false }, here, here, home, [
      { id: 'a', name: 'Branch A', distanceKm: 0.4, url: uber.url },
      { id: 'b', name: 'Branch B', distanceKm: 2.9, url: 'https://www.ubereats.com/store/b' },
    ], 'a');
  const open = (c = two()) => draw(widgetView(result([], c), 'en', 'all', false));
  const change = () => $<HTMLButtonElement>('.chg')!;

  it('Change opens the list; picking calls onPickBranch with the id', () => {
    open();
    expect($('.cmp')!.textContent).toContain("Compared with McDonald's Titania Palast");
    expect($('.branches')!.hidden).toBe(true);
    expect(change().textContent).toBe('Change');
    expect(change().getAttribute('aria-expanded')).toBe('false');
    change().click();
    expect($('.branches')!.hidden).toBe(false);
    expect(change().textContent).toBe('Close');
    expect(change().getAttribute('aria-expanded')).toBe('true');
    const items = $$('.branches button');
    expect(items.map((b) => b.textContent)).toEqual(['✓Branch A0.4 km', 'Branch B2.9 km']);
    expect(items[0]!.classList.contains('cur')).toBe(true);
    expect(items[0]!.getAttribute('aria-current')).toBe('true');
    items[1]!.click();
    expect(handlers.onPickBranch).toHaveBeenCalledWith('b');
  });

  it('survives re-renders while open, and a new result with the same list closes nothing', () => {
    open();
    change().click();
    open();
    expect($('.branches')!.hidden).toBe(false);
  });

  it('Escape closes the list and returns focus to the button', () => {
    open();
    change().click();
    $$('.branches button')[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    expect($('.branches')!.hidden).toBe(true);
    expect(change().textContent).toBe('Change');
  });

  it('Escape on the Change button closes the list too', () => {
    open();
    change().click();
    change().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    expect($('.branches')!.hidden).toBe(true);
  });

  it('shows the line without a button below two candidates', () => {
    draw(widgetView(result([]), 'en', 'all', false));
    expect($('.cmp')!.textContent).toContain("Compared with McDonald's Titania Palast");
    expect($('.chg')!.hidden).toBe(true);
  });

  it('opens Wolt in blue from an Uber page', () => {
    open(two('uber'));
    const a = $<HTMLAnchorElement>('a.btn')!;
    expect(a.textContent).toBe('Open on Wolt ↗');
    expect(a.classList.contains('w')).toBe(true);
    expect(a.getAttribute('href')).toBe(wolt.url);
  });
});

describe('widget css contrast guard', () => {
  it('uses --wuc-faint for text colour only on the header row', () => {
    draw(widgetView(result([]), 'en', 'all', false));
    const css = $('style')!.textContent!;
    const offenders = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, , body]) => /(?:^|[;\s])color:\s*var\(--wuc-faint\)/.test(body!))
      .map(([, sel]) => sel!.trim())
      .filter((sel) => sel !== '.tr.h');
    expect(offenders).toEqual([]);
  });
  it('greys missing lines in italics with the muted colour', () => {
    draw(widgetView(result([]), 'en', 'all', false));
    const css = $('style')!.textContent!;
    expect(css).toMatch(/\.tr\.miss[^{]*\{[^}]*color:\s*var\(--wuc-muted\)/);
    expect(css).toMatch(/\.tr\.miss\s*\{[^}]*font-style:\s*italic/);
  });
});
