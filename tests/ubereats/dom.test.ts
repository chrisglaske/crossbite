// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { readUberCards } from '../../src/ubereats/dom';

const PAGE = readFileSync('tests/fixtures/ubereats/store-page.html', 'utf8');

describe('readUberCards', () => {
  beforeEach(() => {
    document.documentElement.innerHTML = new DOMParser().parseFromString(PAGE, 'text/html').documentElement.innerHTML;
  });

  it('reads one card per store item with its name', () => {
    const cards = readUberCards(document);
    expect(cards).toHaveLength(10);
    expect(cards.map((c) => c.name).slice(0, 3)).toEqual(['Big Mac®', '20 Chicken McNuggets®', 'Doppelpack Menü']);
    expect(cards.every((c) => c.el.getAttribute('data-testid')!.startsWith('store-item-'))).toBe(true);
  });

  it('anchors the tag after the price row', () => {
    for (const c of readUberCards(document)) {
      expect(c.anchor).not.toBeNull();
      const spans = c.anchor!.querySelectorAll('[data-testid="rich-text"]');
      expect(spans[0]!.textContent).toMatch(/€/);
    }
  });

  it('collapses whitespace in names and has no anchor without a price', () => {
    document.body.innerHTML = `<li data-testid="store-item-x"><div><span data-testid="rich-text">  Big
      Mac </span></div></li>`;
    expect(readUberCards(document)).toEqual([{ el: document.querySelector('li'), name: 'Big Mac', anchor: null }]);
  });
});
