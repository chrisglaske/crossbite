// Filter: fade Wolt item cards outside the chosen bucket (nothing is hidden).
import type { Comparison } from '../compare';
import { h } from './dom';
import { bucketCounts, cardName, itemBucket, tid } from './markers';

export type Filter = 'all' | 'uber' | 'wolt' | 'missing';

export const FADE_ATTR = 'data-wuc-fade';
const CARD = tid('horizontal-item-card');
const FADE_CSS = `[${FADE_ATTR}]{opacity:.28!important;transition:opacity .15s}@media (prefers-reduced-motion: reduce){[${FADE_ATTR}]{transition:none!important}}`;
const STYLE_SEL = 'style[data-wuc="filter-style"]';

const docOf = (root: ParentNode): Document => ((root as Node).ownerDocument ?? (root as Document));

function setFaded(el: Element, fade: boolean): void {
  if (el.hasAttribute(FADE_ATTR) !== fade) {
    if (fade) el.setAttribute(FADE_ATTR, '');
    else el.removeAttribute(FADE_ATTR);
  }
}

// Writes an attribute only when its state is wrong, so our writes can't loop a MutationObserver.
export function applyFilter(root: ParentNode, c: Comparison, filter: Filter): void {
  if (filter === 'all') {
    for (const el of root.querySelectorAll(`[${FADE_ATTR}]`)) el.removeAttribute(FADE_ATTR);
    return;
  }
  const doc = docOf(root);
  const head = doc.head;
  if (head && !head.querySelector(STYLE_SEL)) head.append(h(doc, 'style', { 'data-wuc': 'filter-style' }, FADE_CSS));
  for (const card of root.querySelectorAll(CARD)) {
    const name = cardName(card);
    setFaded(card, (name ? itemBucket(name, c) : null) !== filter);
  }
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
