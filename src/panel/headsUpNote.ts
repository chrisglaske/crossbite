// Checkout note: a small card (inside the checkout's summary card when an anchor is given, else fixed below the header) telling the user how the cart they just priced compares with the other app: cheaper there (its colour, with a link), the same, or cheaper here.
import type { HeadsUpView } from '../headsUp';
import { h } from './dom';
import { money, S, type Lang } from './strings';
import { TOKENS, type Theme } from './theme';

const FIXED = `:host { position: fixed; top: 80px; left: 50%; transform: translateX(-50%); z-index: 2147483000; max-width: min(480px, calc(100vw - 32px)); }
.note { background: var(--wuc-raised); border: 1px solid var(--wuc-rule); box-shadow: 0 10px 30px rgba(0,0,0,.25); }`;
// Spacing lives on .note: Wolt's page CSS overrides margins set on the host from :host.
const INLINE = `:host { position: static; width: 100%; }
.note { margin: 16px 0 4px; }`;

const STYLE = `
:host { all: initial; display: block; font: 14px/1.45 -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif;
  color: var(--wuc-ink); }
* { box-sizing: border-box; }
.note { padding: 10px 14px; border-radius: 14px; background: var(--wuc-uber-soft); }
.line { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; }
.title { font-weight: 700; color: var(--wuc-uber-ink); }
.amount { font-weight: 700; font-size: 18px; color: var(--wuc-uber-ink); font-variant-numeric: tabular-nums; text-align: right; }
.meta { margin-top: 2px; align-items: center; color: var(--wuc-muted); font-size: 12px; }
.acts { display: flex; align-items: center; gap: 6px; flex: none; }
a { color: var(--wuc-uber-ink); white-space: nowrap; font-weight: 600; text-decoration: none; }
a:hover { text-decoration: underline; }
button { font: inherit; color: var(--wuc-muted); cursor: pointer; flex: none; width: 24px; height: 24px; padding: 0; border: 0; border-radius: 8px; background: transparent; }
button:hover { background: rgba(127,127,127,.18); }
button:focus-visible, a:focus-visible { outline: 2px solid var(--wuc-uber-ink); outline-offset: 2px; }
`;
// Wolt blue (Wolt cheaper, or the same price on Wolt): no link on Wolt's own checkout, "Open on Wolt" on Uber's.
const BLUE = `.note { background: var(--wuc-wolt-soft); }
.title, .amount { color: var(--wuc-wolt-ink); }
a { color: var(--wuc-wolt-ink); }
button:focus-visible, a:focus-visible { outline-color: var(--wuc-wolt-ink); }
`;

/**
 * The note on the home app's checkout: the away app cheaper (its colour, the amount and a link to it), the home app
 * cheaper (home colour, reassurance) or the same price (home colour). `place` puts it before or after the anchor.
 */
export function mountHeadsUpNote(
  doc: Document,
  view: HeadsUpView,
  lang: Lang,
  theme: Theme,
  onDismiss: () => void,
  anchor: Element | null = null,
  place: 'before' | 'after' = 'before',
): { destroy(): void; host: HTMLElement } {
  const t = S[lang];
  const home = view.home;
  const away = home === 'wolt' ? 'uber' : 'wolt';
  const v = view.verdict;
  const tint = v === 'same' ? home : v;
  const host = h(doc, 'div', { 'data-wuc': 'heads-up', 'data-theme': theme });
  const root = host.attachShadow({ mode: 'open' });
  const style = h(doc, 'style');
  style.textContent = `:host { ${TOKENS[theme]} }${STYLE}${tint === 'wolt' ? BLUE : ''}${anchor ? INLINE : FIXED}`;
  const awayCheaper = v === away;
  const link = home === 'wolt'
    ? h(doc, 'a', { href: view.awayUrl, target: '_blank', rel: 'noopener', 'aria-label': t.headsUpOpenLabel }, t.headsUpOpen)
    : h(doc, 'a', { href: view.awayUrl, target: '_blank', rel: 'noopener', 'aria-label': t.headsUpOpenWoltLabel }, t.openWolt);
  const close = h(doc, 'button', { type: 'button', 'aria-label': t.dismiss }, '✕');
  const destroy = () => host.remove();
  close.addEventListener('click', () => {
    destroy();
    onDismiss();
  });
  const items = view.basis === 'items';
  const amountText = money(view.savingsCents, lang);
  const appTitle = (app: 'wolt' | 'uber') => (app === 'wolt' ? t.headsUpWoltTitle : t.headsUpTitle);
  const title = appTitle(v === 'same' ? away : v);
  const amount = v === 'same' ? (view.approx ? t.headsUpSameAbout : t.headsUpSame)
    : v === 'wolt' ? t.headsUpWoltAmount(amountText, view.exact, view.approx) : t.headsUpAmount(amountText, view.exact, view.approx);
  const basis = v === 'same' ? (items ? t.headsUpSameBasisItems : t.headsUpSameBasisAll)
    : !awayCheaper ? (home === 'wolt' ? t.headsUpWoltBasis : t.headsUpUberBasis)
    : items ? t.headsUpBasisItems : t.headsUpBasisAll;
  root.append(
    style,
    h(doc, 'div', { class: 'note', role: 'status', 'aria-live': 'polite' },
      h(doc, 'div', { class: 'line' }, h(doc, 'span', { class: 'title' }, title), h(doc, 'span', { class: 'amount' }, amount)),
      h(doc, 'div', { class: 'line meta' }, h(doc, 'span', { class: 'basis' }, basis), h(doc, 'span', { class: 'acts' }, ...(awayCheaper ? [link] : []), close))),
  );
  if (!anchor) doc.body.append(host);
  else if (place === 'after') anchor.after(host);
  else anchor.before(host);
  return { destroy, host };
}
