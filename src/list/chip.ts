// The "Better on <other app> (N)" chip: a fixed toggle button; pressed, the caller fades the other cards.
import { TOKENS, type Theme } from '../panel/theme';

export const CHIP_ATTR = 'data-wuc';
const CHIP = 'list-chip';

const STYLE = `
:host { all: initial; position: fixed; right: 16px; bottom: 16px; z-index: 2147483000; }
button {
  display: inline-flex; align-items: center; gap: 6px; cursor: pointer;
  padding: 8px 14px; border-radius: 999px; border: 1px solid var(--wuc-rule);
  background: var(--wuc-raised); color: var(--wuc-ink);
  font: 650 13px/1.3 system-ui, -apple-system, "Segoe UI", sans-serif; font-variant-numeric: tabular-nums;
  box-shadow: 0 4px 14px rgba(0,0,0,.18);
}
button[aria-pressed="true"] { background: var(--wuc-ink); color: var(--wuc-raised); border-color: var(--wuc-ink); }
button:focus-visible { outline: 2px solid var(--wuc-wolt); outline-offset: 2px; }
@media (prefers-reduced-motion: no-preference) {
  :host { transition: opacity .15s; }
  button { transition: background .15s, color .15s; }
}
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
`;

export interface Chip {
  render(text: string, title: string, on: boolean, theme: Theme): void;
  /** Fades the chip out (and lets clicks through to the cards under it) while the page scrolls. */
  setScrolling(scrolling: boolean): void;
  destroy(): void;
}

export function mountChip(doc: Document, opts: { onToggle(on: boolean): void }): Chip {
  const host = doc.createElement('div');
  host.setAttribute(CHIP_ATTR, CHIP);
  const shadow = host.attachShadow({ mode: 'open' });
  const style = doc.createElement('style');
  const button = doc.createElement('button');
  button.type = 'button';
  button.setAttribute('aria-pressed', 'false');
  // Screen readers hear the chip appear and its count change, without moving focus.
  const status = doc.createElement('span');
  status.className = 'sr';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  shadow.append(style, button, status);
  let theme: Theme | null = null;

  const toggle = () => {
    const on = button.getAttribute('aria-pressed') !== 'true';
    button.setAttribute('aria-pressed', String(on));
    opts.onToggle(on);
  };
  button.addEventListener('click', toggle);
  // Enter and Space on a focused button also fire click in browsers; handle them here and stop the default so a
  // press toggles exactly once.
  button.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    toggle();
  });

  return {
    render(text, title, on, t) {
      // First in the page: keyboard users reach it without tabbing past every card (it is fixed bottom-right).
      if (!host.isConnected) doc.body.prepend(host);
      if (theme !== t) {
        theme = t;
        host.dataset.theme = t;
        style.textContent = `:host { ${TOKENS[t]} }${STYLE}`;
      }
      if (button.textContent !== text) button.textContent = text;
      if (status.textContent !== text) status.textContent = text;
      if (button.title !== title) button.title = title;
      if (button.getAttribute('aria-pressed') !== String(on)) button.setAttribute('aria-pressed', String(on));
    },
    setScrolling(scrolling) {
      // Inline on the host so page styles can't undo it; the shadow style only adds the motion-safe transition.
      host.toggleAttribute('data-scrolling', scrolling);
      host.style.opacity = scrolling ? '0' : '';
      host.style.pointerEvents = scrolling ? 'none' : '';
    },
    destroy() {
      host.remove();
    },
  };
}
