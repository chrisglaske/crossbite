// Checkout note: a small card (inside Wolt's Summary card when an anchor is given, else fixed below the header) telling the user how the cart they just priced compares: cheaper on Uber Eats (green, with a link), the same, or cheaper on Wolt (blue).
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
// Same price and Wolt cheaper: Wolt blue, no link.
const BLUE = `.note { background: var(--wuc-wolt-soft); }
.title, .amount { color: var(--wuc-wolt-ink); }
button:focus-visible { outline-color: var(--wuc-wolt-ink); }
`;

export function mountHeadsUpNote(doc: Document, view: HeadsUpView, lang: Lang, theme: Theme, onDismiss: () => void, anchor: Element | null = null): { destroy(): void; host: HTMLElement } {
  const t = S[lang];
  const host = h(doc, 'div', { 'data-wuc': 'heads-up', 'data-theme': theme });
  const root = host.attachShadow({ mode: 'open' });
  const style = h(doc, 'style');
  style.textContent = `:host { ${TOKENS[theme]} }${STYLE}${view.verdict === 'uber' ? '' : BLUE}${anchor ? INLINE : FIXED}`;
  const uber = view.verdict === 'uber';
  const link = h(doc, 'a', { href: view.uberUrl, target: '_blank', rel: 'noopener', 'aria-label': t.headsUpOpenLabel }, t.headsUpOpen);
  const close = h(doc, 'button', { type: 'button', 'aria-label': t.dismiss }, '✕');
  const destroy = () => host.remove();
  close.addEventListener('click', () => {
    destroy();
    onDismiss();
  });
  const items = view.basis === 'items';
  const amountText = money(view.savingsCents, lang);
  const title = view.verdict === 'wolt' ? t.headsUpWoltTitle : t.headsUpTitle;
  const amount = view.verdict === 'same' ? t.headsUpSame : view.verdict === 'wolt' ? t.headsUpWoltAmount(amountText, view.exact) : t.headsUpAmount(amountText, view.exact);
  const basis = view.verdict === 'same' ? (items ? t.headsUpSameBasisItems : t.headsUpSameBasisAll)
    : view.verdict === 'wolt' ? t.headsUpWoltBasis
    : items ? t.headsUpBasisItems : t.headsUpBasisAll;
  root.append(
    style,
    h(doc, 'div', { class: 'note', role: 'status', 'aria-live': 'polite' },
      h(doc, 'div', { class: 'line' }, h(doc, 'span', { class: 'title' }, title), h(doc, 'span', { class: 'amount' }, amount)),
      h(doc, 'div', { class: 'line meta' }, h(doc, 'span', { class: 'basis' }, basis), h(doc, 'span', { class: 'acts' }, ...(uber ? [link] : []), close))),
  );
  if (anchor) anchor.before(host);
  else doc.body.append(host);
  return { destroy, host };
}
