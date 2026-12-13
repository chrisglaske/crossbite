// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readListCards, type ListCardRef } from '../../src/list/cards';

// Real card DOM captured 2026-12-13 (see tests/fixtures/README.md): Wolt discovery carousel, "see all" grid, promo
// tile and category row; Wolt search; Uber Eats feed carousels and grid.
const fixture = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');
const woltHtml = fixture('tests/fixtures/wolt/discovery-cards.html');
const woltSearchHtml = fixture('tests/fixtures/wolt/search-cards.html');
const uberHtml = fixture('tests/fixtures/ubereats/feed-cards.html');

const byName = (refs: ListCardRef[], name: string) => refs.find((r) => r.name === name)!;

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('readListCards: Wolt', () => {
  it('one ref per restaurant card; the promo tile without a title or meta row is skipped', () => {
    document.body.innerHTML = woltHtml;
    expect(readListCards('wolt', document).map((r) => r.id)).toEqual([
      'mcdonalds-am-ostbahnhof',
      'ngoc-chau-restaurant',
      'choppaluna',
      'saiko-sushi-steglitz-berlin',
      'pasta-36-1',
      'risa-chicken-steglitz',
    ]);
  });

  it('discovery carousel card: the li holding the image and title links, with time, fee and deal', () => {
    document.body.innerHTML = woltHtml;
    const mc = byName(readListCards('wolt', document), "McDonald's Am Ostbahnhof");
    expect(mc.el.tagName).toBe('LI');
    expect(mc.page).toEqual({ eta: { minMinutes: 45, maxMinutes: 55 }, feeCents: 0, deal: '2 for 1 deal' });
    expect(mc.anchor?.textContent).toBe('7.645-55 min€0.00');
    // the badge goes after the row's wrapper, on its own line under the title link (seen live: inside the wrapper,
    // a flex row, it was squeezed beside the fee and cut off)
    expect(mc.anchor?.parentElement?.querySelector('[data-test-id="venue-title"]')).not.toBeNull();
    const ngoc = byName(readListCards('wolt', document), 'Ngoc Chau Restaurant');
    expect(ngoc.page).toEqual({ eta: { minMinutes: 60, maxMinutes: 70 }, feeCents: 0, deal: null });
  });

  it('a closed card: fee read, opening hours are not a deal (deal unknown), no time', () => {
    document.body.innerHTML = woltHtml;
    const ref = byName(readListCards('wolt', document), 'Choppora');
    expect(ref.page).toEqual({ feeCents: 0 });
    expect('deal' in ref.page).toBe(false);
  });

  it('"see all" grid card: the Sponsored label is not a deal, the fee is read', () => {
    document.body.innerHTML = woltHtml;
    const refs = readListCards('wolt', document);
    expect(byName(refs, 'Saiko Sushi Steglitz').page).toEqual({ eta: { minMinutes: 60, maxMinutes: 70 }, feeCents: 0, deal: '2 for 1 deal' });
    expect(byName(refs, 'Pasta 36').page).toEqual({ eta: { minMinutes: 55, maxMinutes: 65 }, feeCents: 299, deal: 'Buy 2, Pay for 1' });
  });

  it('category row: the whole-card link holds title, meta and deal; menu-item prices are not the fee', () => {
    document.body.innerHTML = woltHtml;
    const risa = byName(readListCards('wolt', document), 'Risa Chicken - Steglitz');
    expect(risa.page).toEqual({ eta: { minMinutes: 40, maxMinutes: 50 }, feeCents: 0, deal: '2 for 1 deal' });
    expect(risa.anchor?.querySelector('h4') ?? risa.anchor).toSatisfy((el: Element | null | undefined) => el?.tagName === 'H4');
  });

  it('search card: name from the overlay link, deal from the offer pill, the hero dish is not a deal', () => {
    document.body.innerHTML = woltSearchHtml;
    const [ref] = readListCards('wolt', document);
    expect(ref!.id).toBe('hotways-yorkstrasse');
    expect(ref!.name).toBe("Hotway's");
    expect(ref!.page).toEqual({ eta: { minMinutes: 55, maxMinutes: 65 }, feeCents: 0, deal: '20% off selected items' });
  });

  it('a fee range on a card is unknown', () => {
    document.body.innerHTML = woltHtml;
    const li = [...document.querySelectorAll('li')].find((l) => l.textContent!.includes('Ngoc Chau'))!;
    const fee = [...li.querySelectorAll('span')].find((s) => s.textContent === '€0.00' && s.childElementCount === 0)!;
    fee.textContent = '€0.00 - €2.49';
    const ref = byName(readListCards('wolt', document), 'Ngoc Chau Restaurant');
    expect('feeCents' in ref.page).toBe(false);
  });

  it('a link outside any restaurant card is skipped', () => {
    document.body.innerHTML = '<p><a href="https://wolt.com/de/deu/berlin/restaurant/crvsh">CRVSH.</a></p>';
    expect(readListCards('wolt', document)).toEqual([]);
  });

  it('shop cards (/venue/) are not read', () => {
    document.body.innerHTML = woltHtml.replaceAll('/restaurant/ngoc-chau-restaurant', '/venue/ngoc-chau-restaurant');
    expect(readListCards('wolt', document).map((r) => r.id)).not.toContain('ngoc-chau-restaurant');
  });
});

describe('readListCards: Uber Eats', () => {
  it('one ref per store card; the "Stores near you" shops carousel is skipped', () => {
    document.body.innerHTML = uberHtml;
    const refs = readListCards('uber', document);
    expect(refs.map((r) => r.name)).toEqual(['Meet You', 'Pho Bay', "McDonald's Titania Palast", 'KIACHI', 'Yo Shi Sushi Steglitz', 'Hoshi Sushi', 'Sairan']);
  });

  it('grid card: the outer store-card div, id from the link, fee, time and the deal ribbon', () => {
    document.body.innerHTML = uberHtml;
    const mc = byName(readListCards('uber', document), "McDonald's Titania Palast");
    expect(mc.id).toBe('c8b15df2-20a5-51fe-bde0-9579301185f8');
    expect(mc.el.tagName).toBe('DIV');
    expect(mc.el.getAttribute('data-testid')).toBe('store-card');
    // "59 min" is only the low end of Uber's range, and "€0 Delivery Fee" with the Uber One icon is a member price
    expect(mc.page).toEqual({ deal: 'Buy 1, get 1' });
    expect(mc.anchor?.textContent).toContain('59 min');
    expect(mc.anchor?.textContent).toContain('€0 Delivery Fee');
  });

  it('carousel card: the slide, deal ribbon or none', () => {
    document.body.innerHTML = uberHtml;
    const refs = readListCards('uber', document);
    const meet = byName(refs, 'Meet You');
    expect(meet.el.getAttribute('data-testid')).toBe('carousel-slide');
    expect(meet.page).toEqual({ deal: 'Buy 1, get 1' });
    expect(byName(refs, 'Pho Bay').page).toEqual({ deal: null });
  });

  it('fee lines: "Delivery fee is 4,49 €." and the 0,00 € line behind "No Fee"', () => {
    document.body.innerHTML = uberHtml;
    const refs = readListCards('uber', document);
    expect(byName(refs, 'KIACHI').page).toEqual({ feeCents: 449, deal: null });
    expect(byName(refs, 'Yo Shi Sushi Steglitz').page).toEqual({ feeCents: 0, deal: 'Buy 1, get 1' });
  });

  it('a time range on an Uber card is kept; a single number (the low end) is not', () => {
    document.body.innerHTML = uberHtml.replace('<span aria-hidden="true">41 min</span>', '<span aria-hidden="true">40–55 min</span>');
    const refs = readListCards('uber', document);
    expect(byName(refs, 'KIACHI').page.eta).toEqual({ minMinutes: 40, maxMinutes: 55 });
    expect(byName(refs, 'Yo Shi Sushi Steglitz').page).not.toHaveProperty('eta');
  });

  it('not delivering now: no time; "Pick it up" and status lines are not deals', () => {
    document.body.innerHTML = uberHtml;
    const refs = readListCards('uber', document);
    expect(byName(refs, 'Hoshi Sushi').page).toEqual({ deal: 'Buy 1, get 1' });
    expect(byName(refs, 'Sairan').page).toEqual({ deal: null });
  });

  it('tiles without a store link are skipped', () => {
    document.body.innerHTML = `${uberHtml}<div data-testid="store-card"><a href="https://www.ubereats.com/de/category/burgers"><h3>Burger</h3></a></div>`;
    expect(readListCards('uber', document)).toHaveLength(7);
  });

  it('our own badge nodes are never read as a card or a deal', () => {
    document.body.innerHTML = uberHtml;
    const card = byName(readListCards('uber', document), 'Pho Bay').el;
    card.querySelector('picture, div')!.insertAdjacentHTML('afterbegin', '<span data-wuc="list-badge">Deal there: x</span>');
    expect(byName(readListCards('uber', document), 'Pho Bay').page.deal).toBeNull();
  });
});
