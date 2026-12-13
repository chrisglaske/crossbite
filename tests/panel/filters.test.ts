// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { applyFilter, clearFilter, effectiveFilter, segments } from '../../src/panel/filters';
import { buildComparison } from '../../src/compare';
import type { Venue } from '../../src/model';
import { woltSite } from '../../src/site/wolt';

const base = (platform: Venue['platform']): Venue => ({
  platform, id: platform, name: 'X', brand: 'X', url: 'https://x', address: '', lat: 0, lon: 0,
  items: [], promotions: [], deliveryFee: null, hasMembership: null,
});
const it_ = (id: string, name: string, priceCents: number) => ({ id, name, priceCents, available: true });
const wolt: Venue = { ...base('wolt'), items: [it_('w1', 'Falafel Teller', 900), it_('w2', 'Falafel Sandwich', 500), it_('w3', 'Baba Teller', 700), it_('w4', 'Ayran', 250)] };
const uber: Venue = { ...base('ubereats'), items: [it_('u1', 'Falafel Teller', 800), it_('u2', 'Falafel Sandwich', 600), it_('u3', 'Baba Teller', 700)] };
const comparison = () => buildComparison(wolt, uber, { distanceKm: 0, ambiguous: false }, null, { lat: 0, lon: 0 });

const card = (n: string) => `<div data-test-id="horizontal-item-card"><h3 data-test-id="horizontal-item-card-header">${n}</h3></div>`;
const section = (...n: string[]) => `<section data-test-id="MenuSection">${n.map(card).join('')}</section>`;
const faded = (el: Element) => el.hasAttribute('data-wuc-fade');
const cards = () => [...document.querySelectorAll('[data-test-id="horizontal-item-card"]')];

beforeEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = section('Falafel Teller', 'Falafel Sandwich') + section('Baba Teller') + card('Ayran');
});

describe('filters', () => {
  it('fades the chosen bucket\'s complement, per filter', () => {
    const c = comparison();
    applyFilter(woltSite([]).cards(document), c, 'missing', document);
    expect(cards().map(faded)).toEqual([true, true, true, false]);
    applyFilter(woltSite([]).cards(document), c, 'wolt', document);
    expect(cards().map(faded)).toEqual([true, false, true, true]);
  });

  it('a card Wolt re-renders is filtered on the next apply', () => {
    const c = comparison();
    applyFilter(woltSite([]).cards(document), c, 'uber', document);
    document.body.insertAdjacentHTML('afterbegin', section('Baba Teller'));
    expect(faded(document.querySelector('[data-test-id="horizontal-item-card"]')!)).toBe(false);
    applyFilter(woltSite([]).cards(document), c, 'uber', document);
    expect(cards().map(faded)).toEqual([true, false, true, true, true]);
  });

  it('applyFilter fades only cards outside the filter and leaves sections alone', () => {
    const c = comparison();
    applyFilter(woltSite([]).cards(document), c, 'uber', document);
    expect(cards().map(faded)).toEqual([false, true, true, true]);
    expect([...document.querySelectorAll('[data-test-id="MenuSection"]')].some((s) => s.attributes.length > 1)).toBe(false);
    const css = document.head.querySelector('style[data-wuc="filter-style"]')!.textContent!;
    expect(css).toContain('[data-wuc-fade]{opacity:.28!important;transition:opacity .15s}');
    expect(css).toContain('@media (prefers-reduced-motion: reduce){[data-wuc-fade]{transition:none!important}}');
  });

  it('applyFilter twice writes nothing the second time', () => {
    const c = comparison();
    applyFilter(woltSite([]).cards(document), c, 'uber', document);
    const mo = new MutationObserver(() => {});
    mo.observe(document, { attributes: true, childList: true, subtree: true });
    applyFilter(woltSite([]).cards(document), c, 'uber', document);
    expect(mo.takeRecords()).toHaveLength(0);
  });

  it("applyFilter 'all' removes marks", () => {
    const c = comparison();
    applyFilter(woltSite([]).cards(document), c, 'uber', document);
    applyFilter(woltSite([]).cards(document), c, 'all', document);
    expect(cards().some(faded)).toBe(false);
  });

  it('fades the given cards by their given names', () => {
    document.body.innerHTML = '<p id="a">?</p><p id="b">?</p>';
    const a = document.querySelector('#a')!;
    const b = document.querySelector('#b')!;
    applyFilter([{ el: a, name: 'Falafel Teller', anchor: null }, { el: b, name: 'Ayran', anchor: null }], comparison(), 'uber', document);
    expect([faded(a), faded(b)]).toEqual([false, true]);
    expect(document.head.querySelector('style[data-wuc="filter-style"]')).not.toBeNull();
    applyFilter([], comparison(), 'all', document);
    expect([faded(a), faded(b)]).toEqual([false, false]);
  });

  it('segments lists all first, then non-empty buckets', () => {
    expect(segments(comparison())).toEqual([
      { filter: 'all', count: 0 }, { filter: 'uber', count: 1 }, { filter: 'wolt', count: 1 }, { filter: 'missing', count: 1 },
    ]);
  });

  it('effectiveFilter falls back to all when the segment is empty', () => {
    const c = buildComparison(wolt, { ...uber, items: [it_('u1', 'Falafel Teller', 800)] }, { distanceKm: 0, ambiguous: false }, null, { lat: 0, lon: 0 });
    expect(effectiveFilter(c, 'wolt')).toBe('all');
    expect(effectiveFilter(c, 'uber')).toBe('uber');
    expect(effectiveFilter(c, 'all')).toBe('all');
  });

  it('clearFilter removes marks and the style', () => {
    applyFilter(woltSite([]).cards(document), comparison(), 'wolt', document);
    clearFilter(document);
    expect(document.querySelectorAll('[data-wuc-fade]')).toHaveLength(0);
    expect(document.head.querySelector('style[data-wuc="filter-style"]')).toBeNull();
  });
});

describe('home-aware counts', () => {
  it('counts buckets over the home menu', () => {
    const c = { ...comparison(), home: 'uber' as const };
    // Uber home items: Falafel Teller (uber cheaper), Falafel Sandwich (wolt cheaper), Baba Teller (same)
    expect(segments(c)).toEqual([
      { filter: 'all', count: 0 },
      { filter: 'uber', count: 1 },
      { filter: 'wolt', count: 1 },
    ]);
  });
});

describe('fadeElements / clearFades', () => {
  it('fadeElements sets and clears data-wuc-fade and injects the style once', async () => {
    const { fadeElements, clearFades } = await import('../../src/panel/filters');
    document.head.innerHTML = '';
    document.body.innerHTML = '<div id="a"></div><div id="b"></div>';
    const a = document.getElementById('a')!;
    const b = document.getElementById('b')!;
    fadeElements(document, [[a, true], [b, false]]);
    fadeElements(document, [[a, true], [b, true]]);
    expect(a.hasAttribute('data-wuc-fade')).toBe(true);
    expect(b.hasAttribute('data-wuc-fade')).toBe(true);
    expect(document.head.querySelectorAll('style[data-wuc="filter-style"]')).toHaveLength(1);
    fadeElements(document, [[b, false]]);
    expect(b.hasAttribute('data-wuc-fade')).toBe(false);
    clearFades(document);
    expect(a.hasAttribute('data-wuc-fade')).toBe(false);
    expect(document.head.querySelector('style[data-wuc="filter-style"]')).toBeNull();
  });
});
