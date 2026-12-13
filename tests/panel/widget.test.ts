// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildComparison, type Comparison } from '../../src/compare';
import { priceCart } from '../../src/deals';
import type { Observation } from '../../src/feeMemory';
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

const one = (name: string, qty = 1) => [{ name, qty }];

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

let handlers: { onPickBranch: ReturnType<typeof vi.fn>; onToggle: ReturnType<typeof vi.fn>; onFilter: ReturnType<typeof vi.fn>; onDismissHint: ReturnType<typeof vi.fn>; onOpenSettings: ReturnType<typeof vi.fn>; onStar: ReturnType<typeof vi.fn> };
let w: ReturnType<typeof mountWidget>;
const root = () => w.element.shadowRoot!;
const $ = <T extends Element = HTMLElement>(sel: string) => root().querySelector(sel) as T | null;
const $$ = (sel: string) => [...root().querySelectorAll<HTMLElement>(sel)];
const draw = (v: WidgetView, ui: WidgetUi = OPEN, theme: 'dark' | 'light' = 'dark') => w.render(v, ui, 'en', theme);

beforeEach(() => {
  document.body.replaceChildren();
  handlers = { onPickBranch: vi.fn(), onToggle: vi.fn(), onFilter: vi.fn(), onDismissHint: vi.fn(), onOpenSettings: vi.fn(), onStar: vi.fn() };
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

  // this file's result() prices without memory, so fees are guesses: compare against the model, not literals
  const twoLines = () => widgetView(result([...one('Big Mac®'), ...one('Pommes')]), 'en', 'all', false);
  const rowOf = (kind: string) => $(`tr.row-${kind}`)!;

  it('renders the verdict with the app name in its colour', () => {
    const view = twoLines();
    draw(view);
    expect($('.big')!.textContent).toBe(view.card!.verdict!.text);
    expect($('.big .app.uber')!.textContent).toBe('Uber Eats');
  });

  it('renders delivery time tiles as a labelled group with a Faster tag', () => {
    const c = cmp({ ...wolt, eta: { minMinutes: 20, maxMinutes: 30 } }, { ...uber, eta: { minMinutes: 30, maxMinutes: 45 } });
    draw(widgetView(result([], c), 'en', 'all', false));
    expect($('.times')!.getAttribute('role')).toBe('group');
    expect($('.times')!.getAttribute('aria-label')).toBe('Delivery time');
    expect($$('.tile').map((t) => t.textContent)).toEqual(['WoltFaster20–30 min', 'Uber Eats30–45 min']);
    draw(widgetView(result([]), 'en', 'all', false));
    expect($('.times')!.hidden).toBe(true);
  });

  it('uses a real table with a caption, column and row headers', () => {
    const view = twoLines();
    draw(view);
    expect($('table.tbl caption')!.textContent).toBe('Price breakdown');
    expect($('table.tbl')!.hasAttribute('aria-label')).toBe(false);
    expect($$('th[scope="col"]').map((t) => t.textContent)).toEqual(['Wolt', 'Uber Eats']);
    expect($$('tbody:not([hidden]) tr').map((r) => r.className)).toEqual(['row-items', 'row-delivery', 'row-service', 'row-total']);
    expect($$('tbody:not([hidden]) th[scope="row"]').map((t) => t.textContent)).toEqual(['▸2 items', 'Delivery', 'Service fee', 'Total']);
    const total = view.card!.table!.find((r) => r.kind === 'total')!;
    expect($('td.win.uber')!.textContent).toBe(total.uber);
  });

  it('colours the cheaper cost cell', () => {
    draw(widgetView(result([...one('Big Mac®'), ...one('Nur Wolt')]), 'en', 'all', false));
    expect(rowOf('items').children[2]!.classList.contains('lo')).toBe(true);
    expect(rowOf('items').children[1]!.classList.contains('lo')).toBe(false);
    draw(widgetView(result(one('Pommes')), 'en', 'all', false));
    expect(rowOf('items').children[1]!.classList.contains('lw')).toBe(true);
  });

  it('items form mutes the delivery row so it does not read as part of the Items sum', () => {
    draw(widgetView(result([...one('Big Mac®'), ...one('Nur Wolt')]), 'en', 'all', false));
    expect(rowOf('total').firstElementChild!.textContent).toBe('Items total');
    expect(rowOf('delivery').classList.contains('sub')).toBe(true);
    expect($('style')!.textContent).toMatch(/tr\.sub\s*\{[^}]*color:\s*var\(--wuc-muted\)[^}]*font-weight:\s*400/);
    // All-in form: delivery is part of the total and isn't muted.
    draw(widgetView(result(one('Big Mac®')), 'en', 'all', false));
    expect(rowOf('delivery').classList.contains('sub')).toBe(false);
  });

  it('empty cart shows only the delivery row', () => {
    draw(widgetView(result([]), 'en', 'all', false));
    expect($('tbody.t-items')!.hidden).toBe(true);
    expect($$('tbody.t-rest tr').map((r) => r.className)).toEqual(['row-delivery']);
    expect([...rowOf('delivery').children].map((c) => c.textContent)).toEqual(['Delivery', '€1.99', '€0.00']);
  });

  it('hides the table when no item matched', () => {
    draw(widgetView(result(one('Nur Wolt')), 'en', 'all', false));
    expect($('table.tbl')!.hidden).toBe(true);
    expect($('.big')!.textContent).toBe(S.en.noneMatched);
  });

  /** `selector { body }` pairs of the widget stylesheet. A raw regex over the whole text false-matches
   *  ("min-width" … next rule `.seg-label { … text-overflow }`), so tests look only at rules whose selector names a token. */
  const rules = () =>
    root().querySelector('style')!.textContent!.split('}').map((r) => r.split('{')).filter((x) => x.length === 2).map(([sel, body]) => ({ sel: sel!.trim(), body: body! }));
  const names = (sel: string, token: RegExp) => sel.split(',').some((part) => token.test(part));

  it('never truncates table cells and never scrolls the table', () => {
    draw(twoLines());
    const cellRules = rules().filter((r) => names(r.sel, /(^|[\s>+~])(td|th)\b|\.tbl\b/));
    expect(cellRules.length).toBeGreaterThan(0);
    for (const r of cellRules) expect(r.body, r.sel).not.toMatch(/text-overflow|overflow\s*:|overflow-[xy]\s*:/);
    // label cells may wrap: no nowrap on row-header rules
    for (const r of rules().filter((x) => names(x.sel, /th\[scope="?row"?\]|tbody th\b/))) expect(r.body, r.sel).not.toContain('nowrap');
    const card = rules().find((r) => r.sel === '.card')!.body;
    expect(card).toContain('width: 340px');
    expect(card).toContain('overflow-y: auto');
    expect(card).toMatch(/max-height:\s*min\(600px,\s*calc\(100vh - var\(--wuc-lift/);
    expect(card).not.toMatch(/overflow\s*:\s*hidden/);
  });

  it('draws no rule under the empty corner cell of the header row', () => {
    // live check: the corner `td` picked up the value cells' bottom rule, a short stray line above "2 items"
    draw(twoLines());
    const corner = rules().find((r) => names(r.sel, /^\.tbl thead td$/));
    expect(corner?.body).toMatch(/border-bottom:\s*0/);
  });

  // Wolt 300 + 199 + ≈ fees vs Uber 350 + 199 + ≈ fees: Wolt, the home app, wins
  const woltWins = () => widgetView(result(one('Pommes'), cmp(wolt, { ...uber, deliveryFee: { feeCents: 199, minOrderCents: null, label: '1,99 €' } })), 'en', 'all', false);

  it('Items toggle shows and hides the cart lines, and keeps focus', () => {
    draw(twoLines());
    const t = $('button.itog')!;
    expect(t.getAttribute('aria-expanded')).toBe('false');
    expect(t.getAttribute('aria-controls')).toBe($('tbody.t-lines')!.id);
    expect(t.getAttribute('title')).toBe('Show items');
    expect(t.querySelector('[aria-hidden="true"]')!.textContent).toBe('▸');
    expect($('tbody.t-lines')!.hidden).toBe(true);
    t.focus();
    t.click();
    expect($('button.itog')).toBe(t);
    expect(root().activeElement).toBe(t);
    expect(t.getAttribute('aria-expanded')).toBe('true');
    expect(t.getAttribute('title')).toBe('Hide items');
    expect($('tbody.t-lines')!.hidden).toBe(false);
    expect($$('tr.line').map((r) => r.firstElementChild!.textContent)).toEqual(['1× Big Mac®', '1× Pommes']);
    expect($$('tr.line th[scope="row"]')).toHaveLength(2);
    t.click();
    expect($('tbody.t-lines')!.hidden).toBe(true);
    expect(root().activeElement).toBe(t);
  });

  it('greys a missing line in italics and marks an unsure one', () => {
    draw(widgetView(result([...one('Big Mac®'), ...one('Nur Wolt')]), 'en', 'all', false));
    $('button.itog')!.click();
    expect($$('tr.line.miss').map((r) => r.firstElementChild!.textContent)).toEqual(['1× Nur Wolt']);
    const css = $('style')!.textContent!;
    expect(css).toMatch(/tr\.line\.miss[^{]*\{[^}]*font-style:\s*italic/);
    expect(css).toMatch(/tr\.line\.miss[^{]*\{[^}]*color:\s*var\(--wuc-muted\)/);
  });

  it('titles an unsure line', () => {
    const c = cmp({ ...wolt, items: [...wolt.items, { id: 'w9', name: 'Cheeseburger Royal TS', priceCents: 599, available: true }] }, { ...uber, items: [...uber.items, { id: 'u9', name: 'Cheeseburger Royal', priceCents: 599, available: true }] });
    const view = widgetView(result(one('Cheeseburger Royal TS'), c), 'en', 'all', false);
    const line = view.card!.lines!.find((l) => l.unsure);
    expect(line).toBeTruthy();
    draw(view);
    $('button.itog')!.click();
    const th = $$('tr.line').find((r) => r.firstElementChild!.textContent === line!.label)!.firstElementChild!;
    expect(th.getAttribute('title')).toBe('Not sure this is the same item');
    draw(twoLines());
    expect($$('tr.line th[title]')).toHaveLength(0);
  });

  it('renders the how-sure line with a hidden meter', () => {
    draw(twoLines());
    expect($('.sure-t')!.textContent).toBe('Exact for 2 of 2 items');
    expect($('.meter')!.getAttribute('aria-hidden')).toBe('true');
    expect($$('.meter i').map((i) => i.className)).toEqual(['on', 'on']);
    draw(widgetView(result([]), 'en', 'all', false));
    expect($('p.sure')!.hidden).toBe(true);
  });

  it('shows visible warnings', () => {
    const far = buildComparison(wolt, uber, { distanceKm: 0.4, ambiguous: false }, { lat: 52.5, lon: 13.32 }, here);
    draw(widgetView(result([], far), 'en', 'all', false));
    expect($$('.warns p.warn').map((p) => p.lastChild!.textContent)).toEqual([S.en.addressDiffers]);
    expect($('.warns p.warn [aria-hidden="true"]')!.textContent).toBe('!');
    draw(widgetView(result([]), 'en', 'all', false));
    expect($$('.warns p.warn')).toHaveLength(0);
  });

  it('shows the quiet note instead of the button on the cheaper app', () => {
    draw(woltWins());
    expect($('p.here')!.textContent).toBe("You're on the cheaper app");
    expect($('p.here')!.hidden).toBe(false);
    expect($('p.here')!.hasAttribute('tabindex')).toBe(false);
    expect($('a.btn')!.hidden).toBe(true);
    draw(twoLines());
    expect($('a.btn')!.hidden).toBe(false);
    expect($('p.here')!.hidden).toBe(true);
  });

  it('Details holds the compared line, Change and the small print', () => {
    const view = twoLines();
    draw(view);
    const more = $('button.more')!;
    expect(more.textContent).toContain('Details');
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect($('.details')!.hidden).toBe(true);
    more.click();
    expect(more.getAttribute('aria-expanded')).toBe('true');
    expect($('#' + more.getAttribute('aria-controls'))!.hidden).toBe(false);
    const a = $<HTMLAnchorElement>('.details .cmp a')!;
    expect(a.getAttribute('href')).toBe(uber.url);
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener');
    expect($$('.details .notes p').map((p) => p.textContent)).toEqual(view.card!.details);
    more.click();
    expect($('.details')!.hidden).toBe(true);
  });

  it('keeps Items and Details open and focused across re-renders', () => {
    draw(twoLines());
    $('button.itog')!.click();
    $('button.more')!.focus();
    $('button.more')!.click();
    draw(twoLines());
    expect($('button.itog')!.getAttribute('aria-expanded')).toBe('true');
    expect($('button.more')!.getAttribute('aria-expanded')).toBe('true');
    expect(root().activeElement).toBe($('button.more'));
  });

  it('orders the blocks: head, times, table, sure, warnings, action, hint, filters, details', () => {
    draw(twoLines(), { collapsed: false, hint: true });
    const card = $('.card')!;
    expect([...card.children].map((c) => c.classList[0])).toEqual(['head', 'times', 'tbl', 'sure', 'warns', 'btn', 'here', 'hint', 'seg', 'more', 'details']);
    expect($('.head .cmp')).toBeNull();
    expect($('.details .branches')).not.toBeNull();
  });

  it('sets the section language for hyphenation', () => {
    w.render(widgetView(result([]), 'de', 'all', false), OPEN, 'de', 'dark');
    expect($('section')!.getAttribute('lang')).toBe('de');
    draw(widgetView(result([]), 'en', 'all', false));
    expect($('section')!.getAttribute('lang')).toBe('en');
  });

  describe('estimate cells', () => {
    const flat = (member: boolean, cents: number): Observation[] =>
      [100, 100000].map((sub) => ({ subtotalCents: sub, serviceCents: cents, smallOrderCents: 0, deliveryCents: 0, otherCents: 0, totalCents: sub + cents, member, at: 1 }));

    it('gives estimate cells an accessible "about" name', () => {
      const view = widgetView(result(one('Big Mac®')), 'en', 'all', false);
      draw(view);
      const cell = rowOf('service').children[2]!;
      expect(cell.textContent).toBe('≈ €1.49');
      expect(cell.getAttribute('aria-label')).toBe('about €1.49');
      expect(cell.getAttribute('title')).toBe('about €1.49');
      const total = view.card!.table!.find((r) => r.kind === 'total')!;
      expect(rowOf('total').children[1]!.getAttribute('aria-label')).toBe(`about ${total.wolt.replace(/^≈\s*/, '')}`);
      expect(rowOf('items').children[1]!.hasAttribute('aria-label')).toBe(false);
    });

    it('drops a stale "about" name once the fee is learned', () => {
      draw(widgetView(result(one('Big Mac®')), 'en', 'all', false));
      expect(rowOf('service').children[2]!.hasAttribute('aria-label')).toBe(true);
      const c = cmp();
      const memory = { wolt: flat(false, 99), uber: flat(true, 149) };
      draw(widgetView({ kind: 'result', comparison: c, cart: priceCart(one('Big Mac®'), c, null, memory) }, 'en', 'all', false));
      const cell = rowOf('service').children[2]!;
      expect(cell.textContent).toBe('€1.49');
      expect(cell.hasAttribute('aria-label')).toBe(false);
      expect(cell.hasAttribute('title')).toBe(false);
    });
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
    expect($('.tbl caption')!.textContent).toBe('Price breakdown');
    w.render(widgetView(result([]), 'de', 'all', false), OPEN, 'de', 'dark');
    expect($('.seg')!.getAttribute('aria-label')).toBe('Menüartikel filtern');
    expect($('.tbl caption')!.textContent).toBe('Preisaufschlüsselung');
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

  it('shows the Uber button and the compared line in Details', () => {
    draw(widgetView(result([]), 'en', 'all', false));
    const a = $<HTMLAnchorElement>('a.btn.u')!;
    expect(a.getAttribute('href')).toBe('https://www.ubereats.com/store/x/abc');
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener');
    expect(a.textContent).toBe('Open on Uber Eats ↗');
    $('button.more')!.click();
    const foot = $$('.details .notes p').map((p) => p.textContent);
    expect($('.cmp')!.textContent).toContain("Compared with McDonald's Titania Palast · 0.4 km from this Wolt branch");
    expect(foot.some((l) => l!.includes('Titania'))).toBe(false);
    expect(foot[foot.length - 1]).toBe('Includes items, deals, delivery, service and small-order fees. Not included: tips, credits and promo codes.');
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
    expect($('style')!.textContent).toMatch(/\.card\s*\{[^}]*max-height:\s*min\(600px,\s*calc\(100vh - var\(--wuc-lift/);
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
  const open = (c = two()) => {
    draw(widgetView(result([], c), 'en', 'all', false));
    const more = $('button.more')!;
    if (more.getAttribute('aria-expanded') === 'false') more.click();
  };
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
    expect(root().activeElement).toBe(change());
    expect($('.details')!.hidden).toBe(false);
  });

  it('closing Details closes the branch list too', () => {
    open();
    change().click();
    $('button.more')!.click();
    expect($('.details')!.hidden).toBe(true);
    $('button.more')!.click();
    expect($('.branches')!.hidden).toBe(true);
    expect(change().getAttribute('aria-expanded')).toBe('false');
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
  it('uses --wuc-faint for text colour only on the column headers', () => {
    draw(widgetView(result([]), 'en', 'all', false));
    const css = $('style')!.textContent!;
    const offenders = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, , body]) => /(?:^|[;\s])color:\s*var\(--wuc-faint\)/.test(body!))
      .map(([, sel]) => sel!.trim())
      .filter((sel) => sel !== '.tbl thead th');
    expect(offenders).toEqual([]);
  });
});

describe('star button', () => {
  const view = () => widgetView(result([]), 'en', 'all', false);
  const starBtn = () => $<HTMLButtonElement>('.head .star')!;

  it('hides the star without a star source', () => {
    draw(view(), OPEN);
    expect(starBtn().hidden).toBe(true);
  });

  it('sits in the head before the collapse button', () => {
    draw(view(), { ...OPEN, starred: false });
    expect(starBtn().nextElementSibling).toBe($('.head .x'));
    expect(starBtn().getAttribute('type')).toBe('button');
  });

  it('shows an unpressed star with its label', () => {
    draw(view(), { ...OPEN, starred: false });
    expect(starBtn().hidden).toBe(false);
    expect(starBtn().getAttribute('aria-pressed')).toBe('false');
    expect(starBtn().getAttribute('aria-label')).toBe(S.en.star);
    expect(starBtn().getAttribute('title')).toBe(S.en.star);
    expect(starBtn().textContent).toBe('☆');
  });

  it('shows a pressed star in German', () => {
    w.render(widgetView(result([]), 'de', 'all', false), { ...OPEN, starred: true }, 'de', 'dark');
    expect(starBtn().getAttribute('aria-pressed')).toBe('true');
    expect(starBtn().getAttribute('aria-label')).toBe(S.de.starred);
    expect(starBtn().textContent).toBe('★');
  });

  it('click calls onStar with the new state', () => {
    draw(view(), { ...OPEN, starred: false });
    starBtn().click();
    expect(handlers.onStar).toHaveBeenLastCalledWith(true);
    draw(view(), { ...OPEN, starred: true });
    starBtn().click();
    expect(handlers.onStar).toHaveBeenLastCalledWith(false);
    expect(handlers.onStar).toHaveBeenCalledTimes(2);
  });

  it('keeps the star focused across a re-render', () => {
    draw(view(), { ...OPEN, starred: false });
    const b = starBtn();
    b.focus();
    draw(view(), { ...OPEN, starred: true });
    expect(starBtn()).toBe(b);
    expect(root().activeElement).toBe(b);
  });

  it('says the list is full', () => {
    draw(view(), { ...OPEN, starred: false, starsFull: true });
    expect(starBtn().getAttribute('aria-label')).toBe(S.en.starsFull);
    expect(starBtn().getAttribute('title')).toBe(S.en.starsFull);
    expect(starBtn().getAttribute('aria-pressed')).toBe('false');
    draw(view(), { ...OPEN, starred: false, starsFull: false });
    expect(starBtn().getAttribute('aria-label')).toBe(S.en.star);
  });

  it('shows and announces the full list in a status line under the verdict', () => {
    const status = () => root().querySelector<HTMLElement>('.head [role="status"]')!;
    draw(view(), { ...OPEN, starred: false });
    expect(status()).not.toBeNull();
    expect(status().textContent).toBe('');
    const node = status();
    draw(view(), { ...OPEN, starred: false, starsFull: true });
    expect(status()).toBe(node);
    expect(status().textContent).toBe(S.en.starsFull);
    draw(view(), { ...OPEN, starred: false, starsFull: false });
    expect(status().textContent).toBe('');
  });

  it('an unchanged re-render causes no mutations', async () => {
    draw(view(), { ...OPEN, starred: true });
    const records: MutationRecord[] = [];
    const mo = new MutationObserver((r) => records.push(...r));
    mo.observe(root(), { subtree: true, childList: true, attributes: true, characterData: true });
    draw(view(), { ...OPEN, starred: true });
    await Promise.resolve();
    records.push(...mo.takeRecords());
    mo.disconnect();
    expect(records).toHaveLength(0);
  });

  it('gives the head room for both buttons', () => {
    draw(view(), OPEN);
    expect($('style')!.textContent).toContain('.head { padding: 14px 76px 12px 16px');
  });

  it('uses a darker filled star in the light theme', () => {
    draw(view(), OPEN);
    expect($('style')!.textContent).toMatch(/:host\(\[data-theme="light"\]\) \.head \.star\[aria-pressed="true"\]\s*\{[^}]*#B7791F/);
    expect($('style')!.textContent).toMatch(/\.head \.star\[aria-pressed="true"\]\s*\{[^}]*#FFD23F/);
  });
});
