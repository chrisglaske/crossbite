// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { savingsCard, type SavingsActions, type SavingsCardState } from '../../src/options/savings';
import { O } from '../../src/options/strings';
import type { Lang } from '../../src/panel/strings';
import type { SavedOrder } from '../../src/savings';

const NOW = new Date(2026, 11, 12, 20).getTime();

let seq = 0;
function order(over: Partial<SavedOrder> = {}): SavedOrder {
  seq += 1;
  const paidCents = over.paidCents ?? 2000;
  const savingCents = over.savingCents ?? 100;
  return {
    key: `wolt:${seq.toString(16).padStart(16, '0')}`,
    app: 'wolt',
    restaurant: `Place ${seq}`,
    paidCents,
    savingCents,
    otherCents: paidCents + savingCents,
    basis: 'all-in',
    exact: true,
    approx: false,
    at: NOW - seq * 60_000,
    ...over,
  };
}

function recorder() {
  const calls: string[] = [];
  const actions: SavingsActions = {
    remove: (key) => calls.push(`remove ${key}`),
    showMore: () => calls.push('more'),
    exportCsv: () => calls.push('export'),
    askForget: () => calls.push('ask'),
    cancelForget: () => calls.push('cancel'),
    forget: () => calls.push('forget'),
  };
  return { calls, actions };
}

function card(orders: SavedOrder[] | null, lang: Lang = 'en', over: Partial<SavingsCardState> = {}, actions = recorder().actions) {
  document.body.innerHTML = '';
  const el = savingsCard(document, lang, NOW, { orders, shown: 20, confirming: false, ...over }, actions);
  document.body.append(el);
  return el;
}

const months = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('ol[data-months] > li')];
const month = (el: HTMLElement, key: string) => el.querySelector<HTMLElement>(`li[data-month="${key}"]`)!;
const rows = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('ul[data-orders] > li')];
const click = (el: Element) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
const at = (y: number, m: number, d: number, hour = 19) => new Date(y, m, d, hour).getTime();

/** 14 orders since 3 September 2026, 9 of them with a saving, adding up to €43.20 */
function fourteen(): SavedOrder[] {
  const list: SavedOrder[] = [order({ savingCents: 4320 - 8 * 100, at: at(2026, 8, 3) })];
  for (let i = 0; i < 8; i++) list.push(order({ savingCents: 100, at: at(2026, 9, 1 + i) }));
  for (let i = 0; i < 5; i++) list.push(order({ savingCents: 0, at: at(2026, 10, 1 + i) }));
  return list.sort((a, b) => b.at - a.at);
}

describe('savingsCard', () => {
  it('has the section hooks and a focusable heading', () => {
    const el = card([]);
    expect(el.id).toBe('savings');
    expect(el.hasAttribute('data-savings')).toBe(true);
    const head = el.querySelector('h2')!;
    expect(head.textContent).toBe(O.en.savings);
    expect(head.getAttribute('tabindex')).toBe('-1');
    expect(head.getAttribute('data-focus')).toBe('savings-head');
  });

  it('shows only heading and intro before the orders load', () => {
    const el = card(null);
    expect(el.textContent).toContain(O.en.savings);
    expect(el.textContent).toContain(O.en.savingsIntro);
    expect(el.textContent).not.toContain(O.en.savingsEmpty);
    expect(el.querySelector('button')).toBeNull();
  });

  it('shows the empty state without bars, list or buttons', () => {
    const el = card([]);
    expect(el.textContent).toContain(O.en.savingsIntro);
    expect(el.textContent).toContain(O.en.savingsEmpty);
    expect(el.querySelector('[data-months], [data-orders], [data-focus="savings-export"], [data-focus="savings-forget"]')).toBeNull();
  });

  it('sums up a positive total', () => {
    const el = card(fourteen());
    expect(el.textContent).toContain('€43.20 saved since September');
    expect(el.textContent).toContain('14 orders, 9 of them on the cheaper app');
  });

  it('words a negative total as paid more', () => {
    const el = card([order({ savingCents: -250, at: at(2025, 9, 3) })]);
    expect(el.textContent).toContain('€2.50 more than on the other app since October 2025');
    expect(el.textContent).toContain('1 order, 0 of them on the cheaper app');
  });

  it('draws one bar per month from the first order, widest for the largest month', () => {
    const el = card([
      order({ savingCents: 640, at: at(2026, 8, 10) }),
      order({ savingCents: 1190, at: at(2026, 9, 10) }),
      order({ savingCents: 1030, at: at(2026, 11, 4) }),
    ]);
    expect(months(el).map((li) => li.getAttribute('data-month'))).toEqual(['2026-09', '2026-10', '2026-11', '2026-12']);
    expect(month(el, '2026-10').querySelector<HTMLElement>('.bar')!.style.width).toBe('100%');
    expect(month(el, '2026-09').querySelector<HTMLElement>('.bar')!.style.width).toBe('54%');
    expect(month(el, '2026-11').querySelector('.bar')).toBeNull();
    expect(month(el, '2026-11').textContent).toContain('–');
    expect(month(el, '2026-12').textContent).toContain('December so far');
    expect(month(el, '2026-12').textContent).toContain('€10.30');
    expect(el.querySelector('.bar.neg')).toBeNull();
  });

  it('draws a negative month to the left in the warning colour', () => {
    const el = card([order({ savingCents: 640, at: at(2026, 9, 10) }), order({ savingCents: -210, at: at(2026, 10, 10) })]);
    const nov = month(el, '2026-11');
    expect(nov.querySelector('.bar.neg')).not.toBeNull();
    expect(nov.textContent).toContain('−€2.10');
    expect(el.querySelector('.track.two')).not.toBeNull();
  });

  it('reads each month as label and amount for screen readers', () => {
    const el = card([order({ savingCents: 1190, at: at(2026, 9, 10) })]);
    const oct = month(el, '2026-10');
    expect(oct.querySelector('.bar')!.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(oct.textContent).toContain('October€11.90');
  });

  it('labels months of another year with the year', () => {
    document.body.innerHTML = '';
    const el = savingsCard(document, 'en', at(2026, 1, 5), { orders: [order({ savingCents: 100, at: at(2025, 11, 10) })], shown: 20, confirming: false }, recorder().actions);
    expect(month(el, '2025-12').textContent).toContain('December 2025');
    expect(month(el, '2026-02').textContent).toContain('February so far');
  });

  it('lists orders newest first with date, restaurant, app, paid and signed saving', () => {
    const el = card([
      order({ app: 'wolt', restaurant: 'Saiko', paidCents: 2410, savingCents: -90, at: at(2026, 10, 28) }),
      order({ app: 'uber', key: 'uber:00000000000000aa', restaurant: "McDonald's", paidCents: 1840, savingCents: 280, at: at(2026, 11, 4) }),
      order({ restaurant: 'Even', savingCents: 0, at: at(2026, 10, 1) }),
    ]);
    const r = rows(el);
    expect(r[0]!.getAttribute('data-order')).toBe('uber:00000000000000aa');
    for (const part of ['Fri 4 Dec', "McDonald's", 'Uber Eats', 'paid €18.40', '+€2.80']) expect(r[0]!.textContent).toContain(part);
    expect(r[1]!.textContent).toContain('Saiko');
    expect(r[1]!.textContent).toContain('Wolt');
    expect(r[1]!.textContent).toContain('−€0.90');
    expect(r[2]!.textContent).toContain('€0.00');
    expect(r[2]!.textContent).not.toContain('+€0.00');
  });

  it('adds the year to dates of orders from another year', () => {
    const old = order({ restaurant: 'Old', at: at(2025, 11, 3) });
    const el = card([order({ restaurant: 'New', at: at(2026, 11, 3) }), old]);
    const r = rows(el);
    expect(r[0]!.textContent).toContain('Thu 3 Dec');
    expect(r[0]!.textContent).not.toContain('2026');
    expect(r[1]!.textContent).toContain('Wed, 3 Dec 2025');
    expect(el.querySelector(`[data-focus="remove-${old.key}"]`)!.getAttribute('aria-label')).toContain('Wed, 3 Dec 2025');
    const de = card([old], 'de');
    expect(rows(de)[0]!.textContent).toContain('Mi., 3. Dez. 2025');
  });

  it('marks estimated and items-only orders', () => {
    const el = card([order({ approx: true, at: at(2026, 11, 3) }), order({ exact: false, at: at(2026, 11, 2) }), order({ basis: 'items', at: at(2026, 11, 1) }), order({ at: at(2026, 10, 30) })]);
    const r = rows(el);
    for (const row of [r[0]!, r[1]!]) {
      const est = row.querySelector<HTMLElement>(`[title="${O.en.estimateTitle}"]`)!;
      expect(est.textContent).toContain('≈');
      expect(est.querySelector('.sr-only')!.textContent).toContain(O.en.estimateTitle);
    }
    const items = r[2]!.querySelector<HTMLElement>(`[title="${O.en.itemsOnlyTitle}"]`)!;
    expect(items.textContent).toBe(O.en.itemsOnly);
    expect(r[3]!.textContent).not.toContain('≈');
    expect(r[3]!.textContent).not.toContain(O.en.itemsOnly);
  });

  it('shows 20 orders, then Show 20 more', () => {
    const list = Array.from({ length: 45 }, () => order());
    const t = recorder();
    let el = card(list, 'en', { shown: 20 }, t.actions);
    expect(rows(el)).toHaveLength(20);
    const more = el.querySelector<HTMLElement>('[data-focus="savings-more"]')!;
    expect(more.textContent).toBe('Show 20 more');
    click(more);
    expect(t.calls).toEqual(['more']);
    el = card(list, 'en', { shown: 40 });
    expect(rows(el)).toHaveLength(40);
    expect(el.querySelector('[data-focus="savings-more"]')!.textContent).toBe('Show 5 more');
    el = card(list, 'en', { shown: 45 });
    expect(rows(el)).toHaveLength(45);
    expect(el.querySelector('[data-focus="savings-more"]')).toBeNull();
  });

  it('labels each Remove button with restaurant and date and calls remove', () => {
    const o = order({ restaurant: "McDonald's", at: at(2026, 11, 4) });
    const t = recorder();
    const el = card([o], 'en', {}, t.actions);
    const btn = el.querySelector<HTMLButtonElement>(`[data-focus="remove-${o.key}"]`)!;
    expect(btn.textContent).toBe(O.en.removeOrder);
    expect(btn.getAttribute('type')).toBe('button');
    expect(btn.getAttribute('aria-label')).toBe(O.en.removeOrderLabel("McDonald's", 'Fri 4 Dec'));
    expect(btn.getAttribute('aria-label')).toBe("Remove the order at McDonald's on Fri 4 Dec");
    click(btn);
    expect(t.calls).toEqual([`remove ${o.key}`]);
  });

  it('has Export CSV and Forget everything with the local note', () => {
    const t = recorder();
    const el = card([order()], 'en', {}, t.actions);
    const exp = el.querySelector<HTMLElement>('[data-focus="savings-export"]')!;
    const fgt = el.querySelector<HTMLElement>('[data-focus="savings-forget"]')!;
    expect(exp.textContent).toBe(O.en.exportCsv);
    expect(fgt.textContent).toBe(O.en.forgetAll);
    expect(el.textContent).toContain(O.en.savingsLocal);
    click(exp);
    click(fgt);
    expect(t.calls).toEqual(['export', 'ask']);
  });

  it('turns the action row into an in-page confirmation', () => {
    const t = recorder();
    let el = card([order(), order(), order()], 'en', { confirming: true }, t.actions);
    expect(el.textContent).toContain("Forget all 3 orders? This can't be undone.");
    expect(O.en.forgetAsk(3)).toBe("Forget all 3 orders? This can't be undone.");
    const yes = el.querySelector<HTMLElement>('[data-focus="forget-yes"]')!;
    const no = el.querySelector<HTMLElement>('[data-focus="forget-no"]')!;
    expect(yes.textContent).toBe('Forget');
    expect(yes.classList.contains('danger')).toBe(true);
    expect(no.textContent).toBe('Keep');
    expect(el.querySelector('[data-focus="savings-forget"]')).toBeNull();
    expect(el.querySelector('[data-focus="savings-export"]')).toBeNull();
    click(no);
    click(yes);
    expect(t.calls).toEqual(['cancel', 'forget']);
    el = card([order()], 'en', { confirming: true });
    expect(el.textContent).toContain("Forget this order? This can't be undone.");
  });

  it('renders in German', () => {
    const list = fourteen();
    list.unshift(order({ paidCents: 1840, savingCents: 0, at: at(2026, 11, 4) }));
    const el = card(list, 'de');
    expect(el.querySelector('h2')!.textContent).toBe('Deine Ersparnis');
    expect(el.textContent).toContain('43,20 € gespart seit September');
    expect(el.textContent).toContain('bezahlt 18,40 €');
    expect(el.textContent).toContain('Dezember bisher');
    expect(el.textContent).toContain('Fr., 4. Dez.');
    expect(O.de.forgetAsk(1)).toBe('Diese Bestellung vergessen? Das lässt sich nicht rückgängig machen.');
    expect(O.de.forgetAsk(3)).toBe('Alle 3 Bestellungen vergessen? Das lässt sich nicht rückgängig machen.');
    expect(O.de.showMore(5)).toBe('5 weitere anzeigen');
  });
});
