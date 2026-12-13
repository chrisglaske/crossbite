// One badge per restaurant card, in the inline tags' look (shadow DOM, the other app's mark, then the text).
// Applying is idempotent (a badge that is already right is not touched), so our writes can't loop a MutationObserver.
import { away, type App } from '../compare';
import { MARK, TAG_STYLE, type Mark } from '../panel/markers';
import { TOKENS, type Theme } from '../panel/theme';
import type { Badge } from './badge';
import type { ListCardRef } from './cards';

export const BADGE_ATTR = 'data-wuc';
const BADGE = 'list-badge';
const KEY_ATTR = 'data-wuc-key';
const SEL = `[${BADGE_ATTR}="${BADGE}"]`;
const LIST_STYLE = ':host { margin: 4px 0 0; align-self: flex-start; }';

/** Tag class per tone: the away / home app's soft colours, else the muted look. */
function toneClass(badge: Badge, home: App): string {
  if (badge.tone === 'away') return away(home);
  if (badge.tone === 'home') return home;
  return 'same';
}

const markFor = (badge: Badge, home: App): Mark => MARK[badge.kind === 'only-home' ? home : away(home)];
const keyOf = (badge: Badge, theme: Theme, mark: Mark) => `${mark.letter}|${badge.tone}|${theme}|${badge.text}|${badge.label}`;

function makeHost(doc: Document, badge: Badge, home: App, theme: Theme, mark: Mark, key: string): HTMLElement {
  const host = doc.createElement('span');
  host.setAttribute(BADGE_ATTR, BADGE);
  host.setAttribute(KEY_ATTR, key);
  host.dataset.theme = theme;
  const shadow = host.attachShadow({ mode: 'open' });
  const style = doc.createElement('style');
  style.textContent = `:host { ${TOKENS[theme]} }${TAG_STYLE}${LIST_STYLE}`;
  const tag = doc.createElement('span');
  tag.className = `tag ${toneClass(badge, home)}`;
  tag.setAttribute('role', 'img');
  tag.setAttribute('aria-label', badge.label);
  tag.title = badge.label;
  const u = doc.createElement('span');
  u.className = mark.cls;
  u.setAttribute('aria-hidden', 'true');
  u.textContent = mark.letter;
  tag.append(u, badge.text);
  shadow.append(style, tag);
  return host;
}

/** Shows `badge` on the card (after its fee / time row, else at its end); null removes the card's badge. */
export function applyBadge(card: ListCardRef, badge: Badge | null, home: App, theme: Theme, doc: Document): void {
  const { el, anchor } = card;
  const existing = [...el.querySelectorAll(SEL)];
  const mark = badge && markFor(badge, home);
  const want = badge && mark && keyOf(badge, theme, mark);
  const placed = (b: Element) => (anchor ? b.previousElementSibling === anchor : b.parentElement === el);
  if (want && existing.length === 1 && existing[0]!.getAttribute(KEY_ATTR) === want && placed(existing[0]!)) return;

  for (const b of existing) b.remove();
  if (!badge || !mark || !want) return;
  const host = makeHost(doc, badge, home, theme, mark, want);
  if (anchor) anchor.after(host);
  else el.append(host);
}

export function clearBadges(doc: Document): void {
  for (const el of doc.querySelectorAll(SEL)) el.remove();
}
