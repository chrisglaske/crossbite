// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Badge } from '../../src/list/badge';
import { readListCards } from '../../src/list/cards';
import { applyBadge, BADGE_ATTR, clearBadges } from '../../src/list/render';

const html = readFileSync(resolve(process.cwd(), 'tests/fixtures/wolt/discovery-cards.html'), 'utf8');
const badge = (b: Partial<Badge> = {}): Badge => ({ kind: 'faster', tone: 'away', text: 'Uber Eats: 15 min faster', label: 'Uber Eats: 15 min faster', better: true, app: 'uber', ...b });
const uberFeed = () => readFileSync(resolve(process.cwd(), 'tests/fixtures/ubereats/feed-cards.html'), 'utf8');
const hosts = () => [...document.querySelectorAll(`[${BADGE_ATTR}="list-badge"]`)];
const shadowText = (el: Element) => el.shadowRoot!.textContent ?? '';

beforeEach(() => {
  document.body.innerHTML = html;
});

describe('applyBadge', () => {
  it('places one shadow host after the anchor with the away mark and text', () => {
    const [card] = readListCards('wolt', document);
    applyBadge(card!, badge(), 'wolt', 'light', document);
    expect(hosts()).toHaveLength(1);
    const host = hosts()[0]!;
    expect(host.previousElementSibling).toBe(card!.anchor);
    const tag = host.shadowRoot!.querySelector('.tag')!;
    expect(tag.getAttribute('aria-label')).toBe('Uber Eats: 15 min faster');
    expect(tag.getAttribute('title')).toBe('Uber Eats: 15 min faster');
    expect(tag.classList.contains('uber')).toBe(true);
    expect(host.shadowRoot!.querySelector('.u')!.textContent).toBe('U');
    expect(shadowText(host)).toContain('Uber Eats: 15 min faster');
  });

  it('on Uber pages a faster badge shows the W mark and a home-better badge the Uber mark', () => {
    document.body.innerHTML = uberFeed();
    const [a, b] = readListCards('uber', document);
    applyBadge(a!, badge({ text: 'Wolt: 42 min faster', label: 'Wolt: 42 min faster', app: 'wolt' }), 'uber', 'light', document);
    applyBadge(b!, badge({ kind: 'home-better', tone: 'home', text: 'Better on Uber Eats', label: 'Better on Uber Eats', better: false, app: 'uber' }), 'uber', 'light', document);
    const [fa, hb] = hosts().map((h) => h.shadowRoot!);
    expect(fa!.querySelector('.u')!.textContent).toBe('W');
    expect(fa!.querySelector('.tag')!.getAttribute('aria-label')).toBe('Wolt: 42 min faster');
    expect(hb!.querySelector('.u')!.textContent).toBe('U');
    expect(hb!.querySelector('.tag')!.getAttribute('aria-label')).toBe('Better on Uber Eats');
    expect(hb!.querySelector('.tag')!.getAttribute('title')).toBe('Better on Uber Eats');
    expect(hb!.querySelector('.tag')!.classList.contains('uber')).toBe(true);
  });

  it('on Wolt pages a home-better badge shows the W mark', () => {
    const [card] = readListCards('wolt', document);
    applyBadge(card!, badge({ kind: 'home-better', tone: 'home', text: 'Better on Wolt', label: 'Better on Wolt', better: false, app: 'wolt' }), 'wolt', 'light', document);
    expect(hosts()[0]!.shadowRoot!.querySelector('.u')!.textContent).toBe('W');
  });

  it('only-home shows the home mark and the home tone', () => {
    const [card] = readListCards('wolt', document);
    applyBadge(card!, badge({ kind: 'only-home', tone: 'home', text: 'Only on Wolt', label: 'Not found on Uber Eats', better: false, app: 'wolt' }), 'wolt', 'light', document);
    const root = hosts()[0]!.shadowRoot!;
    expect(root.querySelector('.u')!.textContent).toBe('W');
    expect(root.querySelector('.tag')!.classList.contains('wolt')).toBe(true);
  });

  it('muted and same tones use the muted look', () => {
    const [card] = readListCards('uber', (document.body.innerHTML = readFileSync(resolve(process.cwd(), 'tests/fixtures/ubereats/feed-cards.html'), 'utf8'), document));
    applyBadge(card!, badge({ kind: 'closed-away', tone: 'muted', text: 'Closed on Wolt now', better: false, app: 'wolt' }), 'uber', 'dark', document);
    const host = hosts()[0]!;
    expect(host.shadowRoot!.querySelector('.u')!.textContent).toBe('W');
    expect(host.shadowRoot!.querySelector('.tag')!.classList.contains('same')).toBe(true);
    expect(host.getAttribute('data-wuc-key')).toBe('W|muted|dark|Closed on Wolt now|Uber Eats: 15 min faster');
  });

  it('a card without an anchor gets the badge appended at its end', () => {
    // a Wolt grid card whose rating · time · fee row is missing
    document.body.innerHTML =
      '<ul><li><div><a data-test-id="venueCard.crvsh" href="https://wolt.com/de/deu/berlin/restaurant/crvsh"><div data-test-id="venue-title">CRVSH.</div></a></div></li></ul>';
    const [card] = readListCards('wolt', document);
    applyBadge(card!, badge(), 'wolt', 'light', document);
    expect(card!.el.lastElementChild!.getAttribute(BADGE_ATTR)).toBe('list-badge');
  });

  it('second render pass adds no nodes and keeps one badge per card', async () => {
    const cards = readListCards('wolt', document);
    for (const c of cards) applyBadge(c, badge(), 'wolt', 'light', document);
    const records: MutationRecord[] = [];
    const mo = new MutationObserver((r) => records.push(...r));
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    for (const c of readListCards('wolt', document)) applyBadge(c, badge(), 'wolt', 'light', document);
    await Promise.resolve();
    records.push(...mo.takeRecords());
    mo.disconnect();
    expect(records).toHaveLength(0);
    expect(hosts()).toHaveLength(cards.length);
  });

  it('a changed badge replaces the old one; null removes it', () => {
    const [card] = readListCards('wolt', document);
    applyBadge(card!, badge(), 'wolt', 'light', document);
    applyBadge(card!, badge({ text: 'Uber Eats: free delivery', label: 'Uber Eats: free delivery' }), 'wolt', 'light', document);
    expect(hosts()).toHaveLength(1);
    expect(shadowText(hosts()[0]!)).toContain('Uber Eats: free delivery');
    applyBadge(card!, badge(), 'wolt', 'dark', document);
    expect(hosts()[0]!.getAttribute('data-theme')).toBe('dark');
    applyBadge(card!, null, 'wolt', 'light', document);
    expect(hosts()).toHaveLength(0);
  });

  it('clearBadges removes every list badge', () => {
    for (const c of readListCards('wolt', document)) applyBadge(c, badge(), 'wolt', 'light', document);
    expect(hosts().length).toBeGreaterThan(1);
    clearBadges(document);
    expect(hosts()).toHaveLength(0);
  });
});
