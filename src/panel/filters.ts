// Filter: fade the home app's item cards outside the chosen bucket (nothing is hidden).
import type { Comparison } from '../compare';
import { h } from './dom';
import type { CardRef } from '../site/types';
import { bucketCounts, itemBucket } from './markers';

export type Filter = 'all' | 'uber' | 'wolt' | 'missing';

export const FADE_ATTR = 'data-wuc-fade';
const FADE_CSS = `[${FADE_ATTR}]{opacity:.28!important;transition:opacity .15s}@media (prefers-reduced-motion: reduce){[${FADE_ATTR}]{transition:none!important}}`;
const STYLE_SEL = 'style[data-wuc="filter-style"]';

const docOf = (root: ParentNode): Document => ((root as Node).ownerDocument ?? (root as Document));

function setFaded(el: Element, fade: boolean): void {
  if (el.hasAttribute(FADE_ATTR) !== fade) {
    if (fade) el.setAttribute(FADE_ATTR, '');
    else el.removeAttribute(FADE_ATTR);
  }
}

function ensureStyle(doc: Document): void {
  const head = doc.head;
  if (head && !head.querySelector(STYLE_SEL)) head.append(h(doc, 'style', { 'data-wuc': 'filter-style' }, FADE_CSS));
}

/** Fades (true) or unfades (false) each element; shared by the menu filter and the list chip. */
export function fadeElements(doc: Document, els: Iterable<[Element, boolean]>): void {
  ensureStyle(doc);
  for (const [el, fade] of els) setFaded(el, fade);
}

/** Removes every fade and the fade style. */
export function clearFades(doc: Document): void {
  for (const el of doc.querySelectorAll(`[${FADE_ATTR}]`)) el.removeAttribute(FADE_ATTR);
  doc.querySelector(STYLE_SEL)?.remove();
}

// Writes an attribute only when its state is wrong, so our writes can't loop a MutationObserver.
export function applyFilter(cards: CardRef[], c: Comparison, filter: Filter, doc: Document): void {
  if (filter === 'all') {
    for (const el of doc.querySelectorAll(`[${FADE_ATTR}]`)) el.removeAttribute(FADE_ATTR);
    return;
  }
  fadeElements(doc, cards.map(({ el, name }): [Element, boolean] => [el, (name ? itemBucket(name, c) : null) !== filter]));
}

export function clearFilter(root: ParentNode): void {
  for (const el of root.querySelectorAll(`[${FADE_ATTR}]`)) el.removeAttribute(FADE_ATTR);
  docOf(root).querySelector(STYLE_SEL)?.remove();
}

export function segments(c: Comparison): { filter: Filter; count: number }[] {
  const counts = bucketCounts(c);
  const all: { filter: Filter; count: number }[] = [
    { filter: 'all', count: 0 },
    { filter: 'uber', count: counts.uber },
    { filter: 'wolt', count: counts.wolt },
    { filter: 'missing', count: counts.missing },
  ];
  return all.filter((s) => s.filter === 'all' || s.count > 0);
}

export function effectiveFilter(c: Comparison, f: Filter): Filter {
  return segments(c).some((s) => s.filter === f) ? f : 'all';
}
