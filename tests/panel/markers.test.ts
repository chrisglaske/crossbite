// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { normalizeName } from '../../src/match/normalize';
import { applyMarkers, bucketCounts, clearMarkers, itemBucket, itemMarker, MARKER_ATTR as TAG_ATTR } from '../../src/panel/markers';
import { cardName, woltSite } from '../../src/site/wolt';
import { buildComparison, type Comparison } from '../../src/compare';
import type { MenuItem, Venue } from '../../src/model';

const html = readFileSync(resolve(process.cwd(), 'tests/fixtures/wolt/menu-cards.html'), 'utf8');

const item = (id: string, name: string, priceCents: number, extra: Partial<MenuItem> = {}): MenuItem => ({ id, name, priceCents, available: true, ...extra });
const venue = (platform: Venue['platform'], items: MenuItem[]): Venue => ({
  platform,
  id: platform,
  name: 'Falafel Baba',
  brand: 'Falafel Baba',
  url: 'https://x',
  address: '',
  lat: 52.46,
  lon: 13.32,
  items,
  promotions: [],
  deliveryFee: null,
  hasMembership: true,
});
const here = { lat: 52.46, lon: 13.32 };
const bogo = { kind: 'buyXgetY', buy: 1, get: 1, label: '2 für 1', memberOnly: null } as const;

const comparison = buildComparison(
  venue('wolt', [
    item('w1', 'Falafel Sandwich', 700),
    item('w2', 'Baba Teller', 1920),
    item('w3', 'Falafel Teller', 1275),
    item('w4', 'Halloumi Sandwich', 800),
    item('w5', 'Ayran', 300),
    item('w8', 'Pita', 400),
    item('w6', 'Big Mac', 999, { available: false }),
    item('w7', 'Hummus', 500),
  ]),
  venue('ubereats', [
    item('u1', 'Falafel Sandwich', 1000, { deal: bogo }),
    item('u2', 'Baba Teller', 1920),
    item('u8', 'Pita', 400),
    item('u3', 'Falafel Teller', 1200, { deal: { kind: 'other', label: 'Gratis Dip', memberOnly: null } }),
    item('u4', 'Halloumi Sandwiches Spezial', 850),
    item('u5', 'Ayran', 300, { available: false }),
    item('u7', 'Hummus', 500, { deal: { kind: 'percent', percent: 20, label: '20% Rabatt', memberOnly: null } }),
  ]),
  { distanceKm: 0, ambiguous: false },
  here,
  here,
);

describe('itemMarker', () => {
  it('tags the Uber Eats price on every known available item', () => {
    expect(itemMarker('Falafel Sandwich', comparison, 'en')).toEqual({ tone: 'wolt', text: '€10.00 · 2-for-1', label: 'Uber Eats: €10.00 · 2-for-1' });
    expect(itemMarker('Falafel Teller', comparison, 'en')).toEqual({ tone: 'uber', text: '€12.00', label: 'Uber Eats: €12.00' });
    expect(itemMarker('Baba Teller', comparison, 'en')).toEqual({ tone: 'same', text: 'Same', label: 'Uber Eats: same price' });
    expect(itemMarker('Pita', comparison, 'en')).toEqual({ tone: 'same', text: 'Same', label: 'Uber Eats: same price' });
    expect(itemMarker('Hummus', comparison, 'en')).toEqual({ tone: 'same', text: 'Same · 20% off', label: 'Uber Eats: same price · 20% off' });
    expect(itemMarker('Halloumi Sandwich', comparison, 'en')).toEqual({ tone: 'maybe', text: '≈ €8.50?', label: 'Maybe on Uber Eats: Halloumi Sandwiches Spezial €8.50' });
  });
  it('same price with an Uber 2-for-1 shows the deal', () => {
    const c = buildComparison(
      venue('wolt', [item('w1', 'Pizza', 700)]),
      venue('ubereats', [item('u1', 'Pizza', 700, { deal: bogo })]),
      { distanceKm: 0, ambiguous: false }, here, here,
    );
    expect(itemMarker('Pizza', c, 'en')!.text).toBe('Same · 2-for-1');
  });
  it('same price with an other-kind deal shows plain Same', () => {
    const c = buildComparison(
      venue('wolt', [item('w1', 'Pizza', 700)]),
      venue('ubereats', [item('u1', 'Pizza', 700, { deal: { kind: 'other', label: 'Gratis Dip', memberOnly: null } })]),
      { distanceKm: 0, ambiguous: false }, here, here,
    );
    expect(itemMarker('Pizza', c, 'en')).toEqual({ tone: 'same', text: 'Same', label: 'Uber Eats: same price' });
  });
  it('says when the item is sold out on Uber Eats', () => {
    expect(itemMarker('Ayran', comparison, 'en')).toEqual({ tone: 'missing', text: 'Sold out on Uber Eats', label: 'Sold out on Uber Eats' });
  });
  it('says when the item is not on Uber Eats', () => {
    const c = { ...comparison, matches: comparison.matches.filter((m) => m.wolt.name !== 'Baba Teller') };
    expect(itemMarker('Baba Teller', c, 'en')).toEqual({ tone: 'missing', text: 'Not on Uber Eats', label: 'Not on Uber Eats' });
  });
  it('gives no marker for unknown or unavailable Wolt items', () => {
    expect(itemMarker('Big Mac', comparison, 'en')).toBeNull();
    expect(itemMarker('Something else', comparison, 'en')).toBeNull();
  });
  it('uses German copy on de', () => {
    expect(itemMarker('Falafel Sandwich', comparison, 'de')!.text).toBe('10,00 € · 2 für 1');
    expect(itemMarker('Falafel Teller', comparison, 'de')!.text).toBe('12,00 €');
    expect(itemMarker('Baba Teller', comparison, 'de')!.text).toBe('Gleich');
    expect(itemMarker('Baba Teller', comparison, 'de')!.label).toBe('Uber Eats: gleicher Preis');
    expect(itemMarker('Halloumi Sandwich', comparison, 'de')).toMatchObject({ text: '≈ 8,50 €?', label: 'Vielleicht bei Uber Eats: Halloumi Sandwiches Spezial 8,50 €' });
    expect(itemMarker('Ayran', comparison, 'de')!.text).toBe('Bei Uber Eats ausverkauft');
  });
});

describe('itemBucket / bucketCounts', () => {
  it('buckets items by who is cheaper', () => {
    expect(itemBucket('Falafel Sandwich', comparison)).toBe('wolt');
    expect(itemBucket('Falafel Teller', comparison)).toBe('uber');
    expect(itemBucket('Baba Teller', comparison)).toBe('same');
    expect(itemBucket('Halloumi Sandwich', comparison)).toBe('maybe');
    expect(itemBucket('Ayran', comparison)).toBe('missing');
    expect(itemBucket('Big Mac', comparison)).toBeNull();
    expect(itemBucket('Nope', comparison)).toBeNull();
  });
  it('bucketCounts counts sold-out as missing and skips unavailable Wolt items', () => {
    expect(bucketCounts(comparison)).toEqual({ uber: 1, wolt: 1, same: 3, missing: 1, maybe: 1 });
  });
});

describe('applyMarkers', () => {
  const tags = () => [...document.querySelectorAll(`[${TAG_ATTR}]`)];
  const tagText = (el: Element) => el.shadowRoot!.querySelector('.tag')!.textContent;
  const cardOf = (name: string) => [...document.querySelectorAll('[data-test-id="horizontal-item-card"]')].find((c) => c.textContent!.includes(name))!;
  const go = (c: Comparison = comparison, lang: 'en' | 'de' = 'en', theme: 'light' | 'dark' = 'light') => applyMarkers(woltSite([]).cards(document), c, lang, theme, document);

  beforeEach(() => {
    document.body.innerHTML = html;
  });

  it('tags every copy of an item', () => {
    go();
    const cards = [...document.querySelectorAll('[data-test-id="horizontal-item-card"]')];
    const sandwiches = cards.filter((c) => c.querySelector('[data-test-id="horizontal-item-card-header"]')!.textContent === 'Falafel Sandwich');
    expect(sandwiches.length).toBeGreaterThan(1);
    for (const card of sandwiches) {
      const t = card.querySelectorAll(`[${TAG_ATTR}]`);
      expect(t).toHaveLength(1);
      expect(tagText(t[0]!)).toBe('U€10.00 · 2-for-1');
      expect(t[0]!.shadowRoot!.querySelector('.tag')!.classList.contains('wolt')).toBe(true);
    }
  });

  it('tags every known available Wolt card exactly once', () => {
    go();
    const known = new Set(comparison.wolt.items.filter((i) => i.available).map((i) => normalizeName(i.name)));
    let n = 0;
    for (const card of document.querySelectorAll('[data-test-id="horizontal-item-card"]')) {
      if (!known.has(normalizeName(cardName(card)))) continue;
      n++;
      expect(card.querySelectorAll(`[${TAG_ATTR}]`), cardName(card)).toHaveLength(1);
    }
    expect(n).toBeGreaterThan(0);
  });

  it('puts the theme tokens in the marker style', () => {
    go(comparison, 'en', 'dark');
    expect(tags()[0]!.shadowRoot!.querySelector('style')!.textContent).toContain('--wuc-uber: #1fc46d');
  });

  it('tags same-price cards too', () => {
    go();
    expect(tagText(cardOf('Baba Teller').querySelector(`[${TAG_ATTR}]`)!)).toBe('USame');
  });

  it('renders the U mark and the tone class, labelled for screen readers', () => {
    go();
    const root = cardOf('Falafel Teller').querySelector(`[${TAG_ATTR}]`)!.shadowRoot!;
    const u = root.querySelector('.u')!;
    expect(u.textContent).toBe('U');
    expect(u.getAttribute('aria-hidden')).toBe('true');
    const tag = root.querySelector('.tag')!;
    expect(tag.classList.contains('uber')).toBe(true);
    expect(tag.getAttribute('aria-label')).toBe('Uber Eats: €12.00');
    expect(tag.getAttribute('role')).toBe('img');
  });

  it('places the marker right after the price', () => {
    const c = { ...comparison, matches: comparison.matches.filter((m) => m.wolt.name !== 'Baba Teller') };
    go(c);
    const tag = cardOf('Baba Teller').querySelector(`[${TAG_ATTR}]`)!;
    expect(tag.previousElementSibling!.getAttribute('data-test-id')).toBe('horizontal-item-card-original-price');
  });

  it('places the marker after the price row when the prices are wrapped (live Wolt markup)', () => {
    const c = { ...comparison, matches: comparison.matches.filter((m) => m.wolt.name !== 'Baba Teller') };
    document.body.innerHTML = `<div data-test-id="horizontal-item-card"><h3 data-test-id="horizontal-item-card-header">Baba Teller</h3>
      <div class="wrap"><p class="row"><span data-test-id="horizontal-item-card-discounted-price">19,20 €</span><span data-test-id="horizontal-item-card-original-price">24,00 €</span></p></div></div>`;
    go(c);
    const tag = document.querySelector(`[${TAG_ATTR}]`)!;
    expect(tag.parentElement!.className).toBe('wrap');
    expect(tag.previousElementSibling!.className).toBe('row');
    const obs = new MutationObserver(() => {});
    obs.observe(document.body, { subtree: true, childList: true, attributes: true });
    go(c);
    expect(obs.takeRecords()).toEqual([]);
  });

  it('does not touch a marker that is already right', () => {
    go();
    const obs = new MutationObserver(() => {});
    obs.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    go();
    expect(obs.takeRecords()).toEqual([]);
    obs.disconnect();
  });

  it('re-renders on a theme or language change', () => {
    go();
    go(comparison, 'en', 'dark');
    expect(tags()[0]!.shadowRoot!.querySelector('style')!.textContent).toContain('#1fc46d');
    go(comparison, 'de', 'dark');
    expect(tagText(cardOf('Falafel Sandwich').querySelector(`[${TAG_ATTR}]`)!)).toBe('U10,00 € · 2 für 1');
    expect(cardOf('Falafel Sandwich').querySelectorAll(`[${TAG_ATTR}]`)).toHaveLength(1);
  });

  it('updates a marker when the comparison changes', () => {
    const c = { ...comparison, matches: comparison.matches.filter((m) => m.wolt.name !== 'Baba Teller') };
    go();
    expect(tagText(cardOf('Baba Teller').querySelector(`[${TAG_ATTR}]`)!)).toBe('USame');
    go(c);
    expect(tagText(cardOf('Baba Teller').querySelector(`[${TAG_ATTR}]`)!)).toBe('UNot on Uber Eats');
    go();
    expect(tagText(cardOf('Baba Teller').querySelector(`[${TAG_ATTR}]`)!)).toBe('USame');
  });

  it('re-adds a marker Wolt removed', () => {
    go();
    const n = tags().length;
    tags()[0]!.remove();
    go();
    expect(tags()).toHaveLength(n);
  });

  it('takes the cards it is given: name and anchor from the site', () => {
    document.body.innerHTML = '<div id="a"><b>price</b><i>x</i></div>';
    const el = document.querySelector('#a')!;
    applyMarkers([{ el, name: 'Falafel Teller', anchor: el.querySelector('b') }], comparison, 'en', 'light', document);
    expect(el.querySelector('b')!.nextElementSibling!.hasAttribute(TAG_ATTR)).toBe(true);
    el.querySelector(`[${TAG_ATTR}]`)!.remove();
    applyMarkers([{ el, name: 'Falafel Teller', anchor: null }], comparison, 'en', 'light', document);
    expect(el.querySelectorAll(`[${TAG_ATTR}]`)).toHaveLength(1);
    expect(el.lastElementChild!.hasAttribute(TAG_ATTR)).toBe(true); // no anchor: appended to the card
    applyMarkers([{ el, name: '', anchor: null }], comparison, 'en', 'light', document);
    expect(el.querySelectorAll(`[${TAG_ATTR}]`)).toHaveLength(0);
  });

  it('clearMarkers removes every marker', () => {
    go();
    expect(tags().length).toBeGreaterThan(0);
    clearMarkers(document);
    expect(tags()).toHaveLength(0);
  });
});

describe('on an Uber page', () => {
  it('marks the tag with a W on a Wolt-blue square', () => {
    const c = {
      ...buildComparison(
        venue('wolt', [item('w1', 'Big Mac', 599)]),
        venue('ubereats', [item('u1', 'Big Mac', 549)]),
        { distanceKm: 0, ambiguous: false },
        null,
        here,
      ),
      home: 'uber' as const,
    };
    document.body.innerHTML = '<div id="a"><b>€5.49</b></div>';
    const el = document.querySelector('#a')!;
    for (const theme of ['light', 'dark'] as const) {
      applyMarkers([{ el, name: 'Big Mac', anchor: el.querySelector('b') }], c, 'en', theme, document);
      const root = el.querySelector(`[${TAG_ATTR}]`)!.shadowRoot!;
      const mark = root.querySelector('.u')!;
      expect(mark.textContent).toBe('W');
      expect(mark.classList.contains('w')).toBe(true);
      expect(root.querySelector('style')!.textContent).toMatch(/\.u\.w[^{]*\{[^}]*background:\s*#009de0/);
      expect(root.querySelector('style')!.textContent).toMatch(/:host\(\[data-theme="dark"\]\) \.u\.w/);
    }
  });

  it('on an Uber page the tag shows the Wolt price', () => {
    const c = {
      ...buildComparison(
        venue('wolt', [item('w1', 'Big Mac', 599), item('w2', 'Fries', 300, { available: false })]),
        venue('ubereats', [item('u1', 'Big Mac', 549), item('u2', 'McRib', 700), item('u3', 'Fries', 280)]),
        { distanceKm: 0, ambiguous: false },
        null,
        here,
      ),
      home: 'uber' as const,
    };
    expect(itemMarker('Big Mac', c, 'en')).toMatchObject({ tone: 'uber', text: '€5.99' });
    expect(itemMarker('McRib', c, 'en')).toMatchObject({ tone: 'missing', text: 'Not on Wolt' });
    expect(itemMarker('Fries', c, 'en')).toMatchObject({ tone: 'missing', text: 'Sold out on Wolt' });
    expect(itemMarker('McRib', c, 'de')?.text).toBe('Nicht bei Wolt');
    expect(itemBucket('Big Mac', c)).toBe('uber');
  });

  it('labels name Wolt, not Uber Eats', () => {
    const c = {
      ...buildComparison(
        venue('wolt', [item('w1', 'Big Mac', 599, { deal: bogo }), item('w2', 'Ayran', 300), item('w3', 'Halloumi Sandwich', 800)]),
        venue('ubereats', [item('u1', 'Big Mac', 549), item('u2', 'Ayran', 300), item('u3', 'Halloumi Sandwiches Spezial', 850)]),
        { distanceKm: 0, ambiguous: false },
        null,
        here,
      ),
      home: 'uber' as const,
    };
    expect(itemMarker('Big Mac', c, 'en')?.label.startsWith('Wolt: €5.99')).toBe(true);
    expect(itemMarker('Ayran', c, 'en')?.label).toBe('Wolt: same price');
    expect(itemMarker('Ayran', c, 'de')?.label).toBe('Wolt: gleicher Preis');
    expect(itemMarker('Halloumi Sandwiches Spezial', c, 'en')?.label).toBe('Maybe on Wolt: Halloumi Sandwich €8.00');
    expect(itemMarker('Halloumi Sandwiches Spezial', c, 'de')?.label).toBe('Vielleicht bei Wolt: Halloumi Sandwich 8,00 €');
  });
});

describe('partial Wolt menu', () => {
  const build = (partial: boolean, home: 'uber' | 'wolt') => ({
    ...buildComparison(
      { ...venue('wolt', [item('w1', 'Big Mac', 599), item('w2', 'Fries', 300, { available: false }), item('w3', 'Ayran', 300)]), menuPartial: partial },
      { ...venue('ubereats', [item('u1', 'Big Mac', 549), item('u2', 'Cheeseburger', 249), item('u3', 'Fries', 280)]), menuPartial: true },
      { distanceKm: 0, ambiguous: false },
      null,
      here,
    ),
    home,
  });

  it("uber home, Wolt menu partial, no match: \"Can't check on Wolt\", no filter bucket", () => {
    const c = build(true, 'uber');
    expect(itemMarker('Cheeseburger', c, 'en')).toEqual({ tone: 'missing', text: "Can't check on Wolt", label: "Can't check on Wolt" });
    expect(itemMarker('Cheeseburger', c, 'de')?.text).toBe('Auf Wolt nicht prüfbar');
    expect(itemBucket('Cheeseburger', c)).toBeNull();
    expect(bucketCounts(c).missing).toBe(1); // only Fries (sold out on Wolt), not Cheeseburger
    expect(itemMarker('Big Mac', c, 'en')).toMatchObject({ tone: 'uber', text: '€5.99' });
  });

  it('uber home, Wolt menu complete, no match: still "Not on Wolt"', () => {
    const c = build(false, 'uber');
    expect(itemMarker('Cheeseburger', c, 'en')?.text).toBe('Not on Wolt');
    expect(itemBucket('Cheeseburger', c)).toBe('missing');
  });

  it('a sold-out similar item on a partial menu still says "Sold out on Wolt"', () => {
    const c = build(true, 'uber');
    expect(itemMarker('Fries', c, 'en')?.text).toBe('Sold out on Wolt');
    expect(itemBucket('Fries', c)).toBe('missing');
  });

  it('wolt home is unchanged whatever the flags say', () => {
    const c = build(true, 'wolt');
    expect(itemMarker('Ayran', c, 'en')?.text).toBe('Not on Uber Eats');
    expect(itemBucket('Ayran', c)).toBe('missing');
  });
});
