// Uber Eats store page DOM: the item cards and where a card's tag goes.
import type { CardRef } from '../site/types';

const CARD = '[data-testid^="store-item-"]';
const TEXT = '[data-testid="rich-text"]';

/** Item cards: name = first rich-text (whitespace-collapsed); anchor = the price row (parent of the second rich-text). */
export function readUberCards(root: ParentNode): CardRef[] {
  return [...root.querySelectorAll(CARD)].map((el) => {
    const texts = el.querySelectorAll(TEXT);
    const name = (texts[0]?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const anchor = texts[1]?.parentElement ?? null;
    return { el, name, anchor };
  });
}

/** True once at least one item card is on the page. */
export const hasUberCards = (root: ParentNode): boolean => root.querySelector(CARD) != null;
