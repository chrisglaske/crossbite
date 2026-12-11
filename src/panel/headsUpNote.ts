// Checkout note: a small fixed card telling the user the cart they just priced is cheaper on Uber Eats.
import type { HeadsUpView } from '../headsUp';
import { h } from './dom';
import { money, S, type Lang } from './strings';
import { TOKENS, type Theme } from './theme';

const STYLE = `
:host { all: initial; position: fixed; top: 80px; left: 50%; transform: translateX(-50%); z-index: 2147483000; display: block;
  max-width: min(480px, calc(100vw - 32px)); font: 14px/1.45 -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif;
  color: var(--wuc-ink); }
* { box-sizing: border-box; }
.note { display: flex; align-items: center; gap: 10px; padding: 8px 8px 8px 14px; border-radius: 14px;
  background: var(--wuc-raised); border: 1px solid var(--wuc-rule); box-shadow: 0 10px 30px rgba(0,0,0,.25); }
.txt { min-width: 0; overflow-wrap: anywhere; }
.txt b { font-weight: 700; color: var(--wuc-uber-ink); }
a { color: var(--wuc-wolt-ink); white-space: nowrap; font-weight: 600; }
button { font: inherit; color: var(--wuc-muted); cursor: pointer; flex: none; width: 26px; height: 26px; border: 0; border-radius: 8px; background: transparent; }
button:hover { background: var(--wuc-page); }
button:focus-visible, a:focus-visible { outline: 2px solid var(--wuc-wolt); outline-offset: 2px; }
`;

export function mountHeadsUpNote(doc: Document, view: HeadsUpView, lang: Lang, theme: Theme, onDismiss: () => void): { destroy(): void } {
  const t = S[lang];
  const host = h(doc, 'div', { 'data-wuc': 'heads-up', 'data-theme': theme });
  const root = host.attachShadow({ mode: 'open' });
  const style = h(doc, 'style');
  style.textContent = `:host { ${TOKENS[theme]} }${STYLE}`;
  const link = h(doc, 'a', { href: view.uberUrl, target: '_blank', rel: 'noopener' }, t.openUber);
  const close = h(doc, 'button', { type: 'button', 'aria-label': t.dismiss }, '✕');
  const destroy = () => host.remove();
  close.addEventListener('click', () => {
    destroy();
    onDismiss();
  });
  const amount = money(view.savingsCents, lang);
  const text = view.basis === 'items' ? t.headsUpItems(amount) : t.headsUp(amount, view.exact);
  root.append(style, h(doc, 'div', { class: 'note', role: 'status', 'aria-live': 'polite' }, h(doc, 'span', { class: 'txt' }, text, ' '), link, close));
  doc.body.append(host);
  return { destroy };
}
