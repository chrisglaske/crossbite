// "Your savings" on the settings page: the total, one bar per month, the counted orders (remove one at a time), CSV
// export and "Forget everything" with an in-page confirmation. Pure rendering: the page owns state and storage.
import { APP_NAME } from '../health/strings';
import { h } from '../panel/dom';
import { money, type Lang } from '../panel/strings';
import { monthTotals, summarize, type MonthTotal, type SavedOrder } from '../savings';
import { O } from './strings';

/** How many orders the list shows at first and adds per "Show more". */
export const ORDERS_PAGE = 20;

export interface SavingsCardState {
  /** null = not loaded yet: heading and intro only, never the empty-state sentence */
  orders: SavedOrder[] | null;
  /** how many orders the list shows */
  shown: number;
  /** the action row is the "Forget everything?" confirmation */
  confirming: boolean;
}

export interface SavingsActions {
  remove(key: string): void;
  showMore(): void;
  exportCsv(): void;
  askForget(): void;
  cancelForget(): void;
  forget(): void;
}

export const SAVINGS_STYLE = `
.savings-head:focus { outline: none; }
.savings-head:focus-visible { outline: 2px solid var(--wuc-wolt); outline-offset: 2px; }
.savings h3 { font-size: 13px; font-weight: 650; color: var(--wuc-muted); margin: 16px 0 6px; }
.savings .intro { font-size: 13px; margin-bottom: 10px; }
.savings .total { font-size: 17px; font-weight: 700; }
.months { list-style: none; margin: 0; padding: 0; }
.months li { display: grid; grid-template-columns: 9.5em 1fr 5.5em; align-items: center; gap: 10px; padding: 3px 0; font-size: 13px; }
.months .amt { text-align: right; }
.months .none { color: var(--wuc-muted); }
.track { display: grid; grid-template-columns: 1fr; height: 10px; }
.track.two { grid-template-columns: 1fr 1fr; }
.track .half { display: flex; height: 100%; }
.track.two .half.neg { justify-content: flex-end; border-right: 1px solid var(--wuc-rule); }
.bar { display: block; height: 100%; border-radius: 3px; background: var(--wuc-ink); opacity: .75; }
.bar.neg { background: var(--wuc-bad); opacity: 1; }
.orders { list-style: none; margin: 0; padding: 0; }
.orders li { display: grid; grid-template-columns: 6.5em 1fr auto auto auto; align-items: baseline; gap: 4px 10px; padding: 7px 0;
  border-bottom: 1px solid var(--wuc-rule); font-size: 13px; }
.orders li:last-child { border-bottom: 0; }
.orders .what { min-width: 0; font-size: 15px; }
.orders .tag { color: var(--wuc-muted); font-size: 13px; }
.orders .save { font-weight: 650; text-align: right; }
.orders .save.neg { color: var(--wuc-bad); }
.savings .more { margin-top: 8px; }
.danger { border: 0; border-radius: 11px; padding: 10px 16px; font-weight: 680; cursor: pointer; background: var(--wuc-bad); color: var(--wuc-on-bad); }
.confirm { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 14px; }
.confirm p { flex: 1 1 100%; font-weight: 650; }
.savings .local { font-size: 13px; margin-top: 10px; }
`;

const signed = (cents: number, lang: Lang) => (cents > 0 ? '+' : '') + money(cents, lang);

export function savingsCard(doc: Document, lang: Lang, now: number, state: SavingsCardState, actions: SavingsActions): HTMLElement {
  const t = O[lang];
  const thisYear = new Date(now).getFullYear();
  /** long month name, plus the year when it isn't this year ("September", "October 2025") */
  const monthName = (d: Date) =>
    new Intl.DateTimeFormat(lang, d.getFullYear() === thisYear ? { month: 'long' } : { month: 'long', year: 'numeric' }).format(d);
  /** short order date, plus the year when it isn't this year ("Thu 3 Dec", "Wed 3 Dec 2025") */
  const dateLocale = lang === 'en' ? 'en-GB' : 'de';
  const sameYear = new Intl.DateTimeFormat(dateLocale, { weekday: 'short', day: 'numeric', month: 'short' });
  const otherYear = new Intl.DateTimeFormat(dateLocale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const shortDate = (d: Date) => (d.getFullYear() === thisYear ? sameYear : otherYear).format(d);

  const button = (cls: string, focus: string, text: string, onClick: () => void, attrs: Record<string, string> = {}) => {
    const b = h(doc, 'button', { type: 'button', class: cls, 'data-focus': focus, ...attrs }, text);
    b.addEventListener('click', onClick);
    return b;
  };

  const section = h(
    doc,
    'section',
    { class: 'card savings', id: 'savings', 'data-savings': '' },
    h(doc, 'h2', { class: 'savings-head', tabindex: '-1', 'data-focus': 'savings-head' }, t.savings),
    h(doc, 'p', { class: 'muted intro' }, t.savingsIntro),
  );
  const { orders } = state;
  if (orders === null) return section;
  const sum = summarize(orders);
  if (!sum) {
    section.append(h(doc, 'p', {}, t.savingsEmpty));
    return section;
  }

  const since = monthName(new Date(sum.since));
  section.append(
    h(
      doc,
      'p',
      { class: 'total' },
      sum.totalCents >= 0 ? t.savedSince(money(sum.totalCents, lang), since) : t.paidMoreSince(money(-sum.totalCents, lang), since),
    ),
    h(doc, 'p', {}, t.ordersLine(sum.orders, sum.onCheaperApp)),
    h(doc, 'h3', {}, t.perMonth),
    monthBars(monthTotals(orders, now)),
    h(doc, 'h3', {}, t.orders),
  );

  const list = [...orders].sort((a, b) => b.at - a.at);
  const shown = list.slice(0, Math.max(state.shown, 0));
  section.append(h(doc, 'ul', { class: 'orders', 'data-orders': '' }, ...shown.map(orderRow)));
  const rest = list.length - shown.length;
  if (rest > 0) section.append(h(doc, 'p', { class: 'more' }, button('link', 'savings-more', t.showMore(Math.min(ORDERS_PAGE, rest)), actions.showMore)));

  if (state.confirming) {
    section.append(
      h(
        doc,
        'div',
        { class: 'confirm', 'data-confirm': '' },
        h(doc, 'p', {}, t.forgetAsk(list.length)),
        button('danger', 'forget-yes', t.forgetYes, actions.forget),
        button('plain', 'forget-no', t.forgetNo, actions.cancelForget),
      ),
    );
  } else {
    section.append(
      h(
        doc,
        'div',
        { class: 'btns' },
        button('plain', 'savings-export', t.exportCsv, actions.exportCsv),
        button('plain', 'savings-forget', t.forgetAll, actions.askForget),
      ),
    );
  }
  section.append(h(doc, 'p', { class: 'muted local' }, t.savingsLocal));
  return section;

  function monthBars(months: MonthTotal[]) {
    const max = Math.max(0, ...months.map((m) => Math.abs(m.cents)));
    const two = months.some((m) => m.cents < 0);
    return h(
      doc,
      'ol',
      { class: 'months', 'data-months': '' },
      ...months.map((m) => {
        const name = monthName(m.month);
        const label = m.current ? t.soFar(name) : name;
        const neg = h(doc, 'span', { class: 'half neg' });
        const pos = h(doc, 'span', { class: 'half pos' });
        if (m.cents !== 0 && max > 0) {
          const bar = h(doc, 'span', { class: m.cents < 0 ? 'bar neg' : 'bar' });
          bar.style.width = `${Math.max(2, Math.round((Math.abs(m.cents) / max) * 100))}%`;
          (m.cents < 0 ? neg : pos).append(bar);
        }
        return h(
          doc,
          'li',
          { 'data-month': m.key },
          h(doc, 'span', { class: 'label' }, label),
          h(doc, 'span', { class: two ? 'track two' : 'track', 'aria-hidden': 'true' }, two && neg, pos),
          m.orders === 0 ? h(doc, 'span', { class: 'amt none' }, '–') : h(doc, 'span', { class: 'amt' }, money(m.cents, lang)),
        );
      }),
    );
  }

  function orderRow(o: SavedOrder) {
    const date = shortDate(new Date(o.at));
    const what = h(doc, 'span', { class: 'what' }, h(doc, 'b', {}, o.restaurant), ` · ${APP_NAME[o.app]}`);
    if (o.approx || !o.exact) {
      what.append(
        ' ',
        h(
          doc,
          'span',
          { class: 'tag', title: t.estimateTitle },
          h(doc, 'span', { 'aria-hidden': 'true' }, t.estimate),
          h(doc, 'span', { class: 'sr-only' }, t.estimateTitle),
        ),
      );
    }
    if (o.basis === 'items') what.append(' ', h(doc, 'span', { class: 'tag', title: t.itemsOnlyTitle }, t.itemsOnly));
    return h(
      doc,
      'li',
      { 'data-order': o.key },
      h(doc, 'span', { class: 'muted' }, date),
      what,
      h(doc, 'span', { class: 'muted' }, t.paid(money(o.paidCents, lang))),
      h(doc, 'span', { class: o.savingCents < 0 ? 'save neg' : 'save' }, signed(o.savingCents, lang)),
      button('link', `remove-${o.key}`, t.removeOrder, () => actions.remove(o.key), { 'aria-label': t.removeOrderLabel(o.restaurant, date) }),
    );
  }
}
