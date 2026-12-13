// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { isOwnMutation, startContentScript } from '../src/content';
import type { SiteAdapter } from '../src/site/types';
import { woltSite } from '../src/site/wolt';
import { uberSite } from '../src/site/uber';
import { MARKER_ATTR as TAG_ATTR } from '../src/panel/markers';
import type { CompareRequest, CompareResponse } from '../src/background';
import type { PrefStore } from '../src/panel/prefs';
import { buildComparison } from '../src/compare';
import { DEFAULT_SETTINGS, type Settings } from '../src/settings';
import type { FeeSource, HealthRecorder, SavingsSink, SettingsSource, StarSource } from '../src/content';
import { PENDING_KEY, SAVINGS_KEY, parseSavings, savingsStore, type PendingOrder } from '../src/savings';
import { STARS_KEY, starFromComparison, starStore, type Star } from '../src/stars';
import { readFileSync } from 'node:fs';
import { S } from '../src/panel/strings';
import type { HeadsUpEntry } from '../src/headsUp';
import type { Venue } from '../src/model';
import { EMPTY_MEMORY, type FeeMemory } from '../src/feeMemory';
import { tabAnswer, type TabAnswer } from '../src/panel/tabAnswer';
import { priceCart } from '../src/deals';
import type { Lang } from '../src/panel/strings';
import { handleCompare, memoryCache } from '../src/background';
import { pairStore } from '../src/pairs';
import { woltPlusStore } from '../src/membership';

const EMPTY_MENU = { items: [], cart: [], cartTotalCents: null, cartDeals: [] };
const A = 'https://wolt.com/de/deu/berlin/restaurant/mcdonalds-berlin-schlossstr';
const B = 'https://wolt.com/de/deu/berlin/restaurant/falafel-baba';
const EN = 'https://wolt.com/en/deu/berlin/restaurant/mcdonalds-berlin-schlossstr';

/** The real Wolt adapter with the page reads faked: the request comes without polling, the cart from the test. */
const fakeSite = (over: Partial<SiteAdapter> = {}): SiteAdapter => ({
  ...woltSite([]),
  compareRequest: async (slug, url, pick) => ({
    type: 'compare', home: 'wolt', slug, url, page: { hasMembership: null, feeText: null },
    woltAddr: slug === 'falafel-baba' ? { lat: 1, lon: 2 } : null, woltMenu: EMPTY_MENU, ...(pick === undefined ? {} : { pick }),
  }),
  readCart: () => [],
  readCartTotal: () => null,
  readCheckoutCart: () => null,
  readCheckoutTotal: () => null,
  ...over,
});

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
}

const flush = () => new Promise((r) => setTimeout(r, 0));
const widgetEl = () => document.querySelector('[data-wuc="widget"]');
const root = () => widgetEl()?.shadowRoot ?? null;
const widgetText = () => root()?.querySelector('section')?.textContent?.replace(/\s+/g, ' ') ?? null;
const OURS = '[data-wuc]';

/** In-memory chrome.storage.local stand-in that records every write. */
function memoryStore(initial: Record<string, unknown> = {}) {
  const data: Record<string, unknown> = { ...initial };
  const writes: Record<string, unknown>[] = [];
  return {
    data,
    writes,
    get: async (key: string) => (key in data ? { [key]: data[key] } : {}),
    set: async (items: Record<string, unknown>) => {
      writes.push(structuredClone(items));
      Object.assign(data, structuredClone(items));
    },
  };
}

const cmp = (names: [string, number, number][], woltExtra: Partial<Venue> = {}) =>
  buildComparison(
    { platform: 'wolt', id: 'w', name: 'McD', brand: "McDonald's", url: A, address: '', lat: 52.46, lon: 13.32,
      items: names.map(([n, w], i) => ({ id: `w${i}`, name: n, priceCents: w, available: true })), promotions: [], deliveryFee: null, hasMembership: true, ...woltExtra },
    { platform: 'ubereats', id: 'u', name: 'McD U', brand: "McDonald's", url: 'https://www.ubereats.com/x', address: '', lat: 52.46, lon: 13.32,
      items: names.map(([n, , u], i) => ({ id: `u${i}`, name: n, priceCents: u, available: true })), promotions: [], deliveryFee: null, hasMembership: true },
    { distanceKm: 0, ambiguous: false }, null, { lat: 52.46, lon: 13.32 },
  );
const comparison = cmp([['Big Mac', 999, 949]]);

const card = (name: string) => {
  const el = document.createElement('div');
  el.setAttribute('data-test-id', 'horizontal-item-card');
  el.innerHTML = `<h3 data-test-id="horizontal-item-card-header">${name}</h3><span data-test-id="horizontal-item-card-price">9,99 €</span>`;
  document.body.append(el);
  return el;
};
const tagsIn = (el: ParentNode) => el.querySelectorAll(`[${TAG_ATTR}]`).length;
const isOpen = () => root()?.querySelector('.card') != null;
const collapseBtn = () => root()!.querySelector<HTMLElement>('.card .x')!;
const radios = () => [...root()!.querySelectorAll<HTMLElement>('[role="radio"]')];
const hintBtn = () => root()?.querySelector<HTMLElement>('.hint .ok') ?? null;

describe('startContentScript', () => {
  let navigate: (url: string) => void;
  let cartChanged: () => void;
  let cart: { name: string; qty: number }[];
  let requests: { req: CompareRequest; d: ReturnType<typeof deferred<CompareResponse>> }[];

  beforeEach(() => {
    document.body.innerHTML = '';
    requests = [];
    cart = [];
  });

  let emit: (s: Settings) => void;
  /** a settings source that answers with `initial` and lets the test push changes */
  const source = (initial: Settings = DEFAULT_SETTINGS): SettingsSource => ({ load: async () => initial, onChange: (cb) => (emit = cb) });

  function start(
    initialUrl: string,
    prefs?: PrefStore | null,
    settings?: SettingsSource | null,
    openSettings?: () => void,
    extra: Partial<Parameters<typeof startContentScript>[0]> = {},
    siteOver: Partial<SiteAdapter> = {},
  ) {
    startContentScript({
      doc: document,
      initialUrl,
      prefs,
      settings,
      openSettings,
      ...extra,
      site: fakeSite({ readCart: () => cart, ...siteOver }),
      onUrlChange: (cb) => (navigate = cb),
      onPageChange: (cb) => (cartChanged = cb),
      send: (req) => {
        const d = deferred<CompareResponse>();
        requests.push({ req, d });
        return d.promise;
      },
    });
  }

  it('requests a comparison for the venue and shows loading', async () => {
    start(A);
    await flush();
    expect(requests.map((r) => r.req)).toEqual([
      { type: 'compare', home: 'wolt', slug: 'mcdonalds-berlin-schlossstr', url: A, page: { hasMembership: null, feeText: null }, woltAddr: null, woltMenu: EMPTY_MENU },
    ]);
    expect(widgetText()).toContain('Uber Eats wird geprüft…');
  });

  it('ignores stale responses after navigation', async () => {
    start(A);
    await flush();
    navigate(B);
    await flush();
    expect(widgetText()).toContain('Uber Eats wird geprüft…');
    requests[0]!.d.resolve({ kind: 'error', message: 'stale A' });
    await flush();
    expect(widgetText()).not.toContain('stale A');
    expect(widgetText()).toContain('Uber Eats wird geprüft…');
    requests[1]!.d.resolve({ kind: 'error', message: 'fresh B' });
    await flush();
    expect(widgetText()).toContain('fresh B');
    expect((requests[1]!.req as { woltAddr: unknown }).woltAddr).toEqual({ lat: 1, lon: 2 });
  });

  it('does not re-request when the URL changes within the same venue', async () => {
    start(A);
    await flush();
    navigate(`${A}/itemid-abc`);
    await flush();
    expect(requests).toHaveLength(1);
  });

  it('removes the widget on non-venue pages', async () => {
    start(A);
    await flush();
    expect(widgetEl()).not.toBeNull();
    navigate('https://wolt.com/de/deu/berlin');
    await flush();
    expect(document.querySelectorAll(OURS)).toHaveLength(0);
    requests[0]!.d.resolve({ kind: 'error', message: 'late' });
    await flush();
    expect(document.querySelectorAll(OURS)).toHaveLength(0);
  });

  it('shows nothing when starting on a non-venue page', async () => {
    start('https://wolt.com/de/deu/berlin');
    await flush();
    expect(document.querySelectorAll(OURS)).toHaveLength(0);
    expect(requests).toHaveLength(0);
  });

  it('shows an error when the worker call fails', async () => {
    start(A);
    await flush();
    (requests[0]!.d as unknown as { resolve: (v: unknown) => void }).resolve(undefined);
    await flush();
    expect(widgetText()).toContain('Keine Antwort von der Erweiterung');
  });

  it('asks to reload the page after the extension was updated', async () => {
    startContentScript({
      doc: document,
      initialUrl: A,
      onUrlChange: () => {},
      onPageChange: () => {},
      site: fakeSite(),
      send: () => Promise.reject(new Error('Extension context invalidated.')),
    });
    await flush();
    await flush();
    expect(widgetText()).toContain('Die Erweiterung wurde aktualisiert. Lade diese Seite neu, um Preise zu vergleichen.');
    expect(widgetText()).not.toContain('context invalidated');
  });

  describe('recording the comparison for the health check', () => {
    let health: { compare: Mock<HealthRecorder['compare']>; checkout: Mock<HealthRecorder['checkout']> };
    beforeEach(() => {
      health = { compare: vi.fn<HealthRecorder['compare']>(), checkout: vi.fn<HealthRecorder['checkout']>() };
    });

    it('records a found comparison with the home name and the Wolt venue', async () => {
      start(A, null, null, undefined, { health, now: () => 1000 });
      await flush();
      requests[0]!.d.resolve({ kind: 'result', comparison });
      await flush();
      expect(health.compare).toHaveBeenCalledTimes(1);
      expect(health.compare).toHaveBeenCalledWith('wolt', { at: 1000, outcome: 'ok', restaurant: 'McD', woltVenue: { slug: 'mcdonalds-berlin-schlossstr', name: 'McD' } });
    });

    it('leaves out the Wolt venue when its URL has no slug', async () => {
      start(A, null, null, undefined, { health, now: () => 1000 });
      await flush();
      requests[0]!.d.resolve({ kind: 'result', comparison: { ...comparison, wolt: { ...comparison.wolt, url: 'https://example.com/x' } } });
      await flush();
      expect(health.compare).toHaveBeenCalledWith('wolt', { at: 1000, outcome: 'ok', restaurant: 'McD' });
    });

    it('records no-branch, no-uber-address and errors with their failure', async () => {
      const venue = { ...comparison.wolt, name: 'Falafel Baba' } as unknown as Venue;
      const answers: [CompareResponse, unknown][] = [
        [{ kind: 'no-branch', home: 'wolt', venue }, { at: 5, outcome: 'no-branch', restaurant: 'Falafel Baba' }],
        [{ kind: 'no-uber-address' }, { at: 5, outcome: 'no-uber-address' }],
        [{ kind: 'error', message: 'x', code: 'update', failure: { cls: 'data-changed', endpoint: 'wolt venue' } }, { at: 5, outcome: 'error', failure: { cls: 'data-changed', endpoint: 'wolt venue' } }],
        [{ kind: 'error', message: 'x', code: 'busy' }, { at: 5, outcome: 'error', failure: { cls: 'rate-limited' } }],
      ];
      for (const [answer, record] of answers) {
        health.compare.mockClear();
        document.body.innerHTML = '';
        requests = [];
        start(A, null, null, undefined, { health, now: () => 5 });
        await flush();
        requests[0]!.d.resolve(answer);
        await flush();
        expect(health.compare).toHaveBeenCalledTimes(1);
        expect(health.compare).toHaveBeenCalledWith('wolt', record);
      }
    });

    it('records no-answer when the worker gives nothing', async () => {
      start(A, null, null, undefined, { health, now: () => 5 });
      await flush();
      (requests[0]!.d as unknown as { resolve: (v: unknown) => void }).resolve(undefined);
      await flush();
      expect(health.compare).toHaveBeenCalledWith('wolt', { at: 5, outcome: 'error', failure: { cls: 'no-answer' } });
    });

    it('records no-answer when the send fails, and nothing after a reload', async () => {
      const run = async (err: Error) => {
        document.body.innerHTML = '';
        startContentScript({
          doc: document, initialUrl: A, onUrlChange: () => {}, onPageChange: () => {}, site: fakeSite(), health, now: () => 5,
          send: () => Promise.reject(err),
        });
        await flush();
        await flush();
      };
      await run(new Error('Extension context invalidated.'));
      expect(health.compare).not.toHaveBeenCalled();
      await run(new Error('Could not establish connection'));
      expect(health.compare).toHaveBeenCalledWith('wolt', { at: 5, outcome: 'error', failure: { cls: 'no-answer' } });
    });

    it('does not record a stale answer', async () => {
      start(A, null, null, undefined, { health });
      await flush();
      navigate(B);
      await flush();
      requests[0]!.d.resolve({ kind: 'result', comparison });
      await flush();
      expect(health.compare).not.toHaveBeenCalled();
    });

    it('keeps working when the recorder throws', async () => {
      health.compare.mockImplementation(() => {
        throw new Error('orphaned');
      });
      start(A, null, null, undefined, { health });
      await flush();
      requests[0]!.d.resolve({ kind: 'result', comparison });
      await flush();
      expect(widgetText()).toContain('günstiger bei Uber Eats');
    });
  });

  it('prices the cart once the result arrives', async () => {
    start(A);
    await flush();
    cart = [{ name: 'Big Mac', qty: 1 }];
    cartChanged();
    await flush();
    expect(widgetText()).toContain('Uber Eats wird geprüft…');
    expect(widgetText()).not.toContain('0,50 €');
    requests[0]!.d.resolve({ kind: 'result', comparison });
    await flush();
    expect(widgetText()).toContain(S.de.kickerItems);
    expect(root()!.querySelector('.big')!.textContent).toBe('Uber Eats ist 0,50 € günstiger');
  });

  describe('branch switcher', () => {
    const withBranches = () => {
      const c = cmp([['Big Mac', 999, 949]]);
      return { ...c, awayBranchId: 'u1', candidates: [
        { id: 'u1', name: 'Branch One', distanceKm: 0.4, url: c.uber.url },
        { id: 'u2', name: 'Branch Two', distanceKm: 2.9, url: 'https://www.ubereats.com/store/two' },
      ] };
    };
    const changeBtn = () => root()!.querySelector<HTMLElement>('.chg')!;

    it('picking a branch re-requests with pick and re-renders', async () => {
      start(A);
      await flush();
      requests[0]!.d.resolve({ kind: 'result', comparison: withBranches() });
      await flush();
      expect(isOpen()).toBe(true);
      changeBtn().click();
      const rows = [...root()!.querySelectorAll<HTMLElement>('.branches button')];
      expect(rows).toHaveLength(2);
      rows[1]!.click();
      await flush();
      expect(requests).toHaveLength(2);
      expect(requests[1]!.req).toMatchObject({ type: 'compare', home: 'wolt', slug: 'mcdonalds-berlin-schlossstr', url: A, pick: 'u2' });
      expect(widgetText()).toContain('Uber Eats wird geprüft…');
      requests[1]!.d.resolve({ kind: 'result', comparison: { ...withBranches(), uber: { ...withBranches().uber, name: 'Branch Two' } } });
      await flush();
      expect(isOpen()).toBe(true);
      expect(root()!.querySelector<HTMLElement>('.branches')!.hidden).toBe(true);
      expect(widgetText()).toContain('Verglichen mit Branch Two');
    });

    it('a late answer for a pick does not overwrite a newer request', async () => {
      start(A);
      await flush();
      const c = withBranches();
      requests[0]!.d.resolve({ kind: 'result', comparison: c });
      await flush();
      changeBtn().click();
      root()!.querySelectorAll<HTMLElement>('.branches button')[1]!.click();
      await flush();
      expect(requests).toHaveLength(2);
      navigate(B); // a newer request supersedes the pending pick
      await flush();
      expect(requests).toHaveLength(3);
      requests[1]!.d.resolve({ kind: 'result', comparison: { ...c, uber: { ...c.uber, name: 'Stale Branch' } } });
      await flush();
      expect(widgetText()).not.toContain('Stale Branch');
      expect(widgetText()).toContain('Uber Eats wird geprüft…');
      requests[2]!.d.resolve({ kind: 'error', message: 'fresh B' });
      await flush();
      expect(widgetText()).toContain('fresh B');
      expect(widgetText()).not.toContain('Stale Branch');
    });
  });

  describe('checkout heads-up note', () => {
    const CHECKOUT = `${A}/checkout`;
    const KEY = 'wolt:mcdonalds-berlin-schlossstr';
    const entry = (over: Partial<HeadsUpEntry> = {}): HeadsUpEntry => ({
      key: KEY, home: 'wolt', at: 1000, lines: [{ name: 'Big Mac', qty: 2 }], verdict: 'uber', savingsCents: 340, exact: true, basis: 'all-in',
      awayUrl: 'https://www.ubereats.com/store/x/abc', dismissed: false, ...over,
    });
    let checkoutCart: { name: string; qty: number }[] | null;
    let dismissed: string[];
    let recalls: string[];
    const noteEl = () => document.querySelector<HTMLElement>('[data-wuc="heads-up"]');
    const begin = async (url: string, recalled: HeadsUpEntry | null, extra: Partial<Parameters<typeof startContentScript>[0]> = {}, siteOver: Partial<SiteAdapter> = {}) => {
      dismissed = [];
      recalls = [];
      start(url, undefined, source(), undefined, {
        now: () => 2000,
        recall: async (key) => (recalls.push(key), recalled),
        dismiss: (key) => dismissed.push(key),
        ...extra,
      }, { readCheckoutCart: () => checkoutCart, ...siteOver });
      await vi.advanceTimersByTimeAsync(0);
    };
    beforeEach(() => {
      vi.useFakeTimers();
      checkoutCart = [{ name: 'Big Mac', qty: 2 }];
    });
    afterEach(() => vi.useRealTimers());

    it('shows the note on a checkout page with a matching cheaper-on-Uber entry, and no widget', async () => {
      await begin(CHECKOUT, entry());
      expect(recalls).toEqual([KEY]);
      expect(noteEl()!.shadowRoot!.textContent).toContain('3,40 € günstiger');
      expect(widgetEl()).toBeNull();
      expect(requests).toHaveLength(0);
    });

    it('shows the Same price strip for a matching same entry', async () => {
      await begin(CHECKOUT, entry({ verdict: 'same', savingsCents: 0 }));
      expect(noteEl()!.shadowRoot!.textContent).toContain('Gleicher Preis');
      expect(noteEl()!.shadowRoot!.querySelector('a')).toBeNull();
    });

    it('shows the Wolt cheaper strip with the absolute amount for a wolt entry', async () => {
      await begin(CHECKOUT, entry({ verdict: 'wolt', savingsCents: -150 }));
      const amount = noteEl()!.shadowRoot!.querySelector('.amount')!.textContent!;
      expect(amount).toBe('1,50 € günstiger');
      expect(amount).not.toMatch(/[-−]/);
    });

    it('remounts with the new variant when the verdict changes for the same cart', async () => {
      const e = entry({ verdict: 'same', savingsCents: 0 });
      await begin(CHECKOUT, e);
      expect(noteEl()!.shadowRoot!.textContent).toContain('Gleicher Preis');
      e.verdict = 'uber';
      e.savingsCents = 340;
      cartChanged();
      await vi.advanceTimersByTimeAsync(0);
      expect(document.querySelectorAll('[data-wuc="heads-up"]')).toHaveLength(1);
      expect(noteEl()!.shadowRoot!.textContent).toContain('3,40 € günstiger');
      expect(noteEl()!.shadowRoot!.querySelector('a')).not.toBeNull();
    });

    it('shows nothing and raises no unhandled rejection when reading the checkout cart throws', async () => {
      const unhandled = vi.fn();
      process.on('unhandledRejection', unhandled);
      try {
        await begin(CHECKOUT, entry(), {}, { readCheckoutCart: () => { throw new Error('boom'); } });
        await vi.advanceTimersByTimeAsync(6000);
        vi.useRealTimers();
        await flush();
        expect(noteEl()).toBeNull();
        expect(unhandled.mock.calls.map((c) => String((c[0] as Error)?.stack))).toEqual([]);
      } finally {
        process.off('unhandledRejection', unhandled);
      }
    });

    it('shows the items-only wording for an items-basis entry', async () => {
      await begin(CHECKOUT, entry({ basis: 'items' }));
      expect(noteEl()!.shadowRoot!.textContent).toContain('Nur Artikel verglichen');
    });

    it('shows nothing when the checkout cart differs', async () => {
      checkoutCart = [{ name: 'Big Mac', qty: 3 }];
      await begin(CHECKOUT, entry());
      expect(noteEl()).toBeNull();
    });

    it('shows nothing when nothing was remembered', async () => {
      await begin(CHECKOUT, null);
      expect(noteEl()).toBeNull();
      expect(widgetEl()).toBeNull();
    });

    it('waits for the cart to render, and gives up after 5 s', async () => {
      checkoutCart = null;
      await begin(CHECKOUT, entry());
      await vi.advanceTimersByTimeAsync(2000);
      expect(noteEl()).toBeNull();
      checkoutCart = [{ name: 'Big Mac', qty: 2 }];
      await vi.advanceTimersByTimeAsync(500);
      expect(noteEl()).not.toBeNull();
    });

    it('stops polling after 5 s', async () => {
      checkoutCart = null;
      const reads = vi.fn(() => checkoutCart);
      await begin(CHECKOUT, entry(), {}, { readCheckoutCart: reads });
      await vi.advanceTimersByTimeAsync(6000);
      const n = reads.mock.calls.length;
      await vi.advanceTimersByTimeAsync(3000);
      expect(reads.mock.calls.length).toBe(n);
      expect(noteEl()).toBeNull();
    });

    it('dismiss tells the store, removes the note and keeps it away this visit', async () => {
      await begin(CHECKOUT, entry());
      noteEl()!.shadowRoot!.querySelector('button')!.click();
      expect(dismissed).toEqual([KEY]);
      expect(noteEl()).toBeNull();
      cartChanged();
      await vi.advanceTimersByTimeAsync(0);
      expect(noteEl()).toBeNull();
    });

    it('removes the note when the cart changes at checkout, and brings it back when it matches again', async () => {
      await begin(CHECKOUT, entry());
      checkoutCart = [{ name: 'Big Mac', qty: 1 }];
      cartChanged();
      expect(noteEl()).toBeNull();
      checkoutCart = [{ name: 'Big Mac', qty: 2 }];
      cartChanged();
      expect(noteEl()).not.toBeNull();
      expect(recalls).toEqual([KEY]);
    });

    describe('placement in the Summary card', () => {
      const summary = readFileSync('tests/fixtures/wolt/checkout-summary.html', 'utf8');
      const payBlock = () => document.querySelector('[data-test-id="SendOrderButton"]')!.parentElement!.parentElement!.parentElement!.parentElement!;
      const addSummary = () => document.body.insertAdjacentHTML('beforeend', summary);

      it('mounts directly before the pay block', async () => {
        addSummary();
        await begin(CHECKOUT, entry());
        expect(payBlock().previousElementSibling).toBe(noteEl());
        expect(noteEl()!.shadowRoot!.querySelector('style')!.textContent).not.toContain('position: fixed');
      });

      it('falls back to the fixed position when there is no summary', async () => {
        await begin(CHECKOUT, entry());
        expect(noteEl()!.parentElement).toBe(document.body);
        expect(noteEl()!.shadowRoot!.querySelector('style')!.textContent).toContain('top: 80px');
      });

      it('moves into the card once the summary renders after the note', async () => {
        await begin(CHECKOUT, entry());
        expect(noteEl()!.parentElement).toBe(document.body);
        addSummary();
        cartChanged();
        expect(document.querySelectorAll('[data-wuc="heads-up"]')).toHaveLength(1);
        expect(payBlock().previousElementSibling).toBe(noteEl());
      });

      it('re-inserts the note when Wolt re-renders the summary and drops it', async () => {
        addSummary();
        await begin(CHECKOUT, entry());
        payBlock().parentElement!.remove(); // Wolt drops the whole summary, our node with it
        addSummary();
        cartChanged();
        expect(document.querySelectorAll('[data-wuc="heads-up"]')).toHaveLength(1);
        expect(payBlock().previousElementSibling).toBe(noteEl());
      });

      it('falls back to the fixed position when the summary disappears', async () => {
        addSummary();
        await begin(CHECKOUT, entry());
        payBlock().parentElement!.remove();
        cartChanged();
        expect(document.querySelectorAll('[data-wuc="heads-up"]')).toHaveLength(1);
        expect(noteEl()!.parentElement).toBe(document.body);
      });

      it('does not remount on repeated page changes of a stable page', async () => {
        addSummary();
        await begin(CHECKOUT, entry());
        const first = noteEl();
        cartChanged();
        cartChanged();
        expect(noteEl()).toBe(first);
        expect(payBlock().previousElementSibling).toBe(first);
      });
    });

    it('re-mounts with the new language when settings change', async () => {
      await begin(CHECKOUT, entry());
      emit({ ...DEFAULT_SETTINGS, lang: 'en' });
      expect(noteEl()!.shadowRoot!.textContent).toContain('€3.40 cheaper');
      expect(document.querySelectorAll('[data-wuc="heads-up"]')).toHaveLength(1);
    });

    it('leaving checkout for the venue page removes the note and mounts the widget', async () => {
      const c = card('Mystery');
      await begin(A, null);
      requests[0]!.d.resolve({ kind: 'result', comparison });
      await vi.advanceTimersByTimeAsync(0);
      radios()[1]!.click();
      expect(c.hasAttribute('data-wuc-fade')).toBe(true);
      navigate(CHECKOUT);
      expect(widgetEl()).toBeNull();
      expect(c.hasAttribute('data-wuc-fade')).toBe(false);
      await vi.advanceTimersByTimeAsync(0);
      navigate(A);
      expect(noteEl()).toBeNull();
      expect(widgetEl()).not.toBeNull();
    });

    it('a recall that lands after leaving checkout shows nothing', async () => {
      const d = deferred<HeadsUpEntry | null>();
      await begin(CHECKOUT, null, { recall: () => d.promise });
      navigate('https://wolt.com/de/deu/berlin');
      d.resolve(entry());
      await vi.advanceTimersByTimeAsync(0);
      expect(noteEl()).toBeNull();
    });

    it('a failing recall shows nothing', async () => {
      await begin(CHECKOUT, null, { recall: () => Promise.reject(new Error('gone')) });
      expect(noteEl()).toBeNull();
    });
  });

  describe('counting a placed order', () => {
    const CHECKOUT = `${A}/checkout`;
    const TRACKING = 'https://wolt.com/de/me/order-tracking/5f1e0a2b3c4d5e6f7a8b9c0d';
    const NOW = new Date(2026, 11, 12, 20).getTime();
    const recalled = (over: Partial<HeadsUpEntry> = {}): HeadsUpEntry => ({
      key: 'wolt:mcdonalds-berlin-schlossstr', home: 'wolt', at: NOW - 60_000, lines: [{ name: 'Big Mac', qty: 1 }], verdict: 'uber',
      savingsCents: 230, exact: true, basis: 'all-in', awayUrl: 'https://www.ubereats.com/x', storeName: 'McD', dismissed: false, ...over,
    });
    let clock: number;
    let total: number | null;
    let checkoutCart: { name: string; qty: number }[] | null;
    let mem: ReturnType<typeof savingsMemory>;
    let calls: string[];
    /** chrome.storage.local stand-in with remove, for the savings store */
    const savingsMemory = (initial: Record<string, unknown> = {}) => {
      const m = memoryStore(initial);
      return { ...m, remove: async (keys: string | string[]) => { for (const k of [keys].flat()) delete m.data[k]; } };
    };
    /** the real savings store as the sink, recording each call */
    const sinkOf = (m: ReturnType<typeof savingsMemory>): SavingsSink => {
      const s = savingsStore(m);
      return {
        setPending: (p) => (calls.push(`set:${p.paidCents}:${p.at}`), s.setPending(p)),
        dropPending: (app) => (calls.push(`drop:${app}`), s.dropPending(app)),
        confirm: (app, id, now) => (calls.push(`confirm:${app}`), s.confirm(app, id, now)),
      };
    };
    const settle = async () => {
      for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 2));
    };
    const pendingWolt = () => (mem.data[PENDING_KEY] as Record<string, PendingOrder> | undefined)?.wolt;
    const savedOrders = () => parseSavings(mem.data[SAVINGS_KEY]);
    const begin = async (url: string, entry: HeadsUpEntry | null = recalled(), savings: SavingsSink | null = sinkOf(mem)) => {
      start(url, undefined, source(), undefined, { recall: async () => entry, savings, now: () => clock }, {
        readCheckoutCart: () => checkoutCart,
        readCheckoutTotal: () => total,
      });
      await settle();
    };
    beforeEach(() => {
      clock = NOW;
      total = 1999;
      checkoutCart = [{ name: 'Big Mac', qty: 1 }];
      mem = savingsMemory();
      calls = [];
    });

    it('keeps a pending order while the checkout cart matches the comparison', async () => {
      await begin(CHECKOUT);
      expect(pendingWolt()).toMatchObject({ app: 'wolt', restaurant: 'McD', paidCents: 1999, savingCents: -230, basis: 'all-in', exact: true, approx: false, at: NOW });
      expect(savedOrders()).toEqual([]);
    });

    it('writes no pending order when the checkout cart does not match', async () => {
      checkoutCart = [{ name: 'Big Mac', qty: 2 }];
      await begin(CHECKOUT);
      expect(calls.filter((c) => c.startsWith('set'))).toEqual([]);
      expect(pendingWolt()).toBeUndefined();
    });

    it('a later checkout with no comparison drops an earlier pending order', async () => {
      const B_CHECKOUT = 'https://wolt.com/de/deu/berlin/restaurant/other-place/checkout';
      mem = savingsMemory({ [PENDING_KEY]: { wolt: { app: 'wolt', restaurant: 'McD', paidCents: 1999, savingCents: -230, basis: 'all-in', exact: true, approx: false, at: NOW - 3 * 60_000 } } });
      checkoutCart = [{ name: 'Pizza', qty: 1 }];
      await begin(B_CHECKOUT, null);
      expect(calls).toContain('drop:wolt');
      navigate(TRACKING);
      await settle();
      expect(savedOrders()).toEqual([]);
    });

    it('a later checkout of another store drops an earlier pending order', async () => {
      mem = savingsMemory({ [PENDING_KEY]: { wolt: { app: 'wolt', restaurant: 'McD', paidCents: 1999, savingCents: -230, basis: 'all-in', exact: true, approx: false, at: NOW - 3 * 60_000 } } });
      start(CHECKOUT, undefined, source(), undefined, { recall: async () => recalled(), savings: sinkOf(mem), now: () => clock }, {
        readCheckoutCart: () => checkoutCart,
        readCheckoutTotal: () => total,
        checkoutStoreName: () => 'Burger Place',
      });
      await settle();
      navigate(TRACKING);
      await settle();
      expect(savedOrders()).toEqual([]);
    });

    it('a cart edited at checkout drops the pending order', async () => {
      await begin(CHECKOUT);
      expect(pendingWolt()).toBeDefined();
      checkoutCart = [{ name: 'Big Mac', qty: 2 }];
      cartChanged();
      await settle();
      expect(pendingWolt()).toBeUndefined();
      navigate(TRACKING);
      await settle();
      expect(savedOrders()).toEqual([]);
    });

    it('a cart that matches again after an edit writes the pending order again', async () => {
      await begin(CHECKOUT);
      checkoutCart = [{ name: 'Big Mac', qty: 2 }];
      cartChanged();
      await settle();
      checkoutCart = [{ name: 'Big Mac', qty: 1 }];
      cartChanged();
      await settle();
      expect(pendingWolt()!.paidCents).toBe(1999);
      expect(calls).toEqual([`set:1999:${NOW}`, 'drop:wolt', `set:1999:${NOW}`]);
    });

    it('an unreadable checkout cart keeps the pending order', async () => {
      await begin(CHECKOUT);
      checkoutCart = null;
      cartChanged();
      await settle();
      expect(pendingWolt()).toBeDefined();
      expect(calls).toEqual([`set:1999:${NOW}`]);
    });

    it('writes nothing when the checkout total is unreadable', async () => {
      total = null;
      await begin(CHECKOUT);
      total = 0;
      cartChanged();
      await settle();
      expect(calls).toEqual([]);
    });

    it('writes nothing when the total reader throws', async () => {
      start(CHECKOUT, undefined, source(), undefined, { recall: async () => recalled(), savings: sinkOf(mem), now: () => clock }, {
        readCheckoutCart: () => checkoutCart,
        readCheckoutTotal: () => { throw new Error('layout changed'); },
      });
      await settle();
      expect(calls).toEqual([]);
    });

    it('a changed checkout total rewrites the pending order', async () => {
      await begin(CHECKOUT);
      total = 2099;
      cartChanged();
      await settle();
      expect(pendingWolt()!.paidCents).toBe(2099);
      cartChanged();
      await settle();
      expect(calls).toEqual([`set:1999:${NOW}`, `set:2099:${NOW}`]);
    });

    it('refreshes the pending order after 5 minutes on the same checkout', async () => {
      await begin(CHECKOUT);
      clock = NOW + 4 * 60_000;
      cartChanged();
      await settle();
      expect(calls).toHaveLength(1);
      clock = NOW + 5 * 60_000;
      cartChanged();
      await settle();
      expect(calls).toEqual([`set:1999:${NOW}`, `set:1999:${NOW + 5 * 60_000}`]);
      expect(pendingWolt()!.at).toBe(NOW + 5 * 60_000);
    });

    it('a pending write still in flight lands before the confirm', async () => {
      const gate = deferred<void>();
      const real = sinkOf(mem);
      const late: SavingsSink = { ...real, setPending: async (p) => { await gate.promise; await real.setPending(p); } };
      await begin(CHECKOUT, recalled(), late);
      navigate(TRACKING);
      await settle();
      expect(calls).toEqual([]);
      gate.resolve();
      await settle();
      expect(calls).toEqual([`set:1999:${NOW}`, 'confirm:wolt']);
      expect(savedOrders()).toHaveLength(1);
      expect(pendingWolt()).toBeUndefined();
    });

    it('a dismissed note still counts the order', async () => {
      await begin(CHECKOUT, recalled({ dismissed: true }));
      expect(document.querySelector('[data-wuc="heads-up"]')).toBeNull();
      expect(pendingWolt()!.paidCents).toBe(1999);
    });

    it('skips the order when no restaurant name is known', async () => {
      start(CHECKOUT, undefined, source(), undefined, { recall: async () => recalled({ storeName: undefined }), savings: sinkOf(mem), now: () => clock }, {
        readCheckoutCart: () => checkoutCart,
        readCheckoutTotal: () => total,
      });
      await settle();
      expect(calls).toEqual([]);
    });

    it('counts the order when the checkout hands over to the tracking page', async () => {
      await begin(CHECKOUT);
      clock = NOW + 2 * 60_000;
      navigate(TRACKING);
      await settle();
      const [o] = savedOrders();
      expect(savedOrders()).toHaveLength(1);
      expect(o).toMatchObject({ app: 'wolt', restaurant: 'McD', paidCents: 1999, savingCents: -230, otherCents: 1769, at: NOW + 2 * 60_000 });
      expect(pendingWolt()).toBeUndefined();
      expect(JSON.stringify(mem.data)).not.toContain('5f1e0a2b3c4d5e6f7a8b9c0d');
    });

    it('confirms an order id once per page and never twice across reloads', async () => {
      await begin(CHECKOUT);
      navigate(TRACKING);
      await settle();
      cartChanged();
      navigate(TRACKING);
      cartChanged();
      await settle();
      expect(calls.filter((c) => c.startsWith('confirm'))).toHaveLength(1);
      // a reload of the tracking page: a new content script, same storage
      document.body.innerHTML = '';
      await begin(TRACKING);
      expect(savedOrders()).toHaveLength(1);
    });

    it('a fresh page load on a tracking URL confirms the stored pending order', async () => {
      mem = savingsMemory({ [PENDING_KEY]: { wolt: { app: 'wolt', restaurant: 'McD', paidCents: 1999, savingCents: -230, basis: 'all-in', exact: true, approx: false, at: NOW - 3 * 60_000 } } });
      await begin(TRACKING, null);
      expect(savedOrders()).toHaveLength(1);
      expect(savedOrders()[0]!.paidCents).toBe(1999);
    });

    it('going back to the menu drops the pending order', async () => {
      await begin(CHECKOUT);
      expect(pendingWolt()).toBeDefined();
      navigate(A);
      await settle();
      expect(pendingWolt()).toBeUndefined();
      expect(calls).toContain('drop:wolt');
    });

    it('another page after checkout keeps the pending order', async () => {
      await begin(CHECKOUT);
      navigate('https://wolt.com/de/me/order-history');
      await settle();
      expect(pendingWolt()).toBeDefined();
      expect(calls).toEqual([`set:1999:${NOW}`]);
    });

    it('a tracking URL with no fresh pending order saves nothing', async () => {
      mem = savingsMemory({ [PENDING_KEY]: { wolt: { app: 'wolt', restaurant: 'McD', paidCents: 1999, savingCents: -230, basis: 'all-in', exact: true, approx: false, at: NOW - 46 * 60_000 } } });
      await begin(TRACKING, null);
      expect(savedOrders()).toEqual([]);
      mem = savingsMemory();
      document.body.innerHTML = '';
      await begin(TRACKING, null);
      expect(savedOrders()).toEqual([]);
    });

    it('never lets a savings error reach the page', async () => {
      const throwing: SavingsSink = {
        setPending: () => { throw new Error('context invalidated'); },
        dropPending: () => Promise.reject(new Error('context invalidated')),
        confirm: () => Promise.reject(new Error('context invalidated')),
      };
      await begin(CHECKOUT, recalled(), throwing);
      expect(document.querySelector('[data-wuc="heads-up"]')).not.toBeNull();
      navigate(A);
      navigate(CHECKOUT);
      navigate(TRACKING);
      await settle();
      expect(document.querySelector('[data-wuc="widget"]')).toBeNull();
    });
  });

  describe('learning fees at checkout', () => {
    const SUMMARY = readFileSync('tests/fixtures/wolt/checkout-summary.html', 'utf8');
    const WOLT_FEES = { subtotalCents: 3097, serviceCents: 149, smallOrderCents: 0, deliveryCents: 0, otherCents: 0, totalCents: 3246, member: true };
    let learn: ReturnType<typeof vi.fn<FeeSource['learn']>>;
    let pushMemory: (m: FeeMemory) => void;
    const fees = (loaded: FeeMemory = EMPTY_MEMORY) => ({
      load: async () => loaded,
      learn,
      onChange: (cb: (m: FeeMemory) => void) => (pushMemory = cb),
    });
    beforeEach(() => {
      vi.useFakeTimers();
      learn = vi.fn<FeeSource['learn']>(async () => {});
    });
    afterEach(() => vi.useRealTimers());

    it('learns the Wolt checkout fees once per visit', async () => {
      document.body.innerHTML = SUMMARY;
      start(`${EN}/checkout`, undefined, source(), undefined, { fees: fees(), now: () => 777 });
      await vi.advanceTimersByTimeAsync(0);
      expect(learn).toHaveBeenCalledTimes(1);
      expect(learn).toHaveBeenCalledWith('wolt', WOLT_FEES, 777);
      cartChanged();
      await vi.advanceTimersByTimeAsync(1000);
      expect(learn).toHaveBeenCalledTimes(1); // same reading, not learned again
    });

    it('waits for a summary that renders late', async () => {
      start(`${EN}/checkout`, undefined, source(), undefined, { fees: fees() });
      await vi.advanceTimersByTimeAsync(300);
      expect(learn).not.toHaveBeenCalled();
      document.body.innerHTML = SUMMARY;
      await vi.advanceTimersByTimeAsync(300);
      expect(learn).toHaveBeenCalledTimes(1);
    });

    it('learns again when the checkout changes to another reading', async () => {
      document.body.innerHTML = SUMMARY;
      start(`${EN}/checkout`, undefined, source(), undefined, { fees: fees() });
      await vi.advanceTimersByTimeAsync(0);
      const rows = [...document.querySelectorAll('[data-test-id="AmountRow"]')];
      const sub = rows.find((r) => r.querySelector('dt')?.textContent?.trim() === 'Item subtotal')!;
      sub.querySelector('dd div')!.textContent = '€20.97';
      const spans = document.querySelectorAll('[data-test-id="PricePickerTotalRow"] span');
      spans[spans.length - 1]!.textContent = '€22.46';
      cartChanged();
      await vi.advanceTimersByTimeAsync(0);
      expect(learn).toHaveBeenCalledTimes(2);
      expect(learn.mock.calls[1]![1]).toMatchObject({ subtotalCents: 2097, totalCents: 2246 });
    });

    it('learns nothing from a checkout that does not add up', async () => {
      document.body.innerHTML = SUMMARY;
      const spans = document.querySelectorAll('[data-test-id="PricePickerTotalRow"] span');
      spans[spans.length - 1]!.textContent = '€40.00';
      start(`${EN}/checkout`, undefined, source(), undefined, { fees: fees() });
      await vi.advanceTimersByTimeAsync(6000);
      cartChanged();
      await vi.advanceTimersByTimeAsync(0);
      expect(learn).not.toHaveBeenCalled();
    });

    it('learns nothing on menu pages', async () => {
      document.body.innerHTML = SUMMARY;
      start(EN, undefined, source(), undefined, { fees: fees() });
      await vi.advanceTimersByTimeAsync(6000);
      cartChanged();
      await vi.advanceTimersByTimeAsync(0);
      expect(learn).not.toHaveBeenCalled();
    });

    it('survives a fee reader that throws and a learn that rejects', async () => {
      learn = vi.fn<FeeSource['learn']>(async () => {
        throw new Error('storage gone');
      });
      document.body.innerHTML = SUMMARY;
      start(`${EN}/checkout`, undefined, source(), undefined, { fees: fees() }, { readCheckoutFees: () => { throw new Error('bad page'); } });
      await vi.advanceTimersByTimeAsync(6000);
      expect(learn).not.toHaveBeenCalled();
      document.body.innerHTML = SUMMARY;
      start(`${EN}/checkout`, undefined, source(), undefined, { fees: fees() });
      await vi.advanceTimersByTimeAsync(0);
      expect(learn).toHaveBeenCalledTimes(1);
    });

    describe('recording the checkout read for the health check', () => {
      const CHECKOUT = readFileSync('tests/fixtures/wolt/checkout.html', 'utf8');
      let health: { compare: Mock<HealthRecorder['compare']>; checkout: Mock<HealthRecorder['checkout']> };
      beforeEach(() => {
        health = { compare: vi.fn<HealthRecorder['compare']>(), checkout: vi.fn<HealthRecorder['checkout']>() };
      });

      it('records one checkout read per visit from the Wolt checkout fixtures', async () => {
        document.body.innerHTML = CHECKOUT + SUMMARY;
        start(`${EN}/checkout`, undefined, source(), undefined, { fees: fees(), health, now: () => 777 }, { readCheckoutCart: woltSite([]).readCheckoutCart });
        await vi.advanceTimersByTimeAsync(0);
        cartChanged();
        await vi.advanceTimersByTimeAsync(6000);
        expect(health.checkout).toHaveBeenCalledTimes(1);
        expect(health.checkout).toHaveBeenCalledWith('wolt', { at: 777, cart: true, fees: true });
      });

      it('records an unreadable checkout after the 5 s watch', async () => {
        start(`${EN}/checkout`, undefined, source(), undefined, { fees: fees(), health, now: () => 777 });
        await vi.advanceTimersByTimeAsync(4900);
        expect(health.checkout).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(400);
        expect(health.checkout).toHaveBeenCalledTimes(1);
        expect(health.checkout).toHaveBeenCalledWith('wolt', { at: 777, cart: false, fees: false });
      });

      it('waits for a checkout cart that arrives after the fee lines (Uber-style)', async () => {
        document.body.innerHTML = SUMMARY;
        let cartReady = false;
        start(`${EN}/checkout`, undefined, source(), undefined, { fees: fees(), health, now: () => 777 }, {
          readCheckoutCart: () => (cartReady ? [{ name: 'Big Mac', qty: 1 }] : null),
        });
        await vi.advanceTimersByTimeAsync(1000);
        expect(health.checkout).not.toHaveBeenCalled();
        expect(learn).toHaveBeenCalledTimes(1);
        cartReady = true;
        await vi.advanceTimersByTimeAsync(300);
        expect(health.checkout).toHaveBeenCalledTimes(1);
        expect(health.checkout).toHaveBeenCalledWith('wolt', { at: 777, cart: true, fees: true });
        await vi.advanceTimersByTimeAsync(6000);
        expect(health.checkout).toHaveBeenCalledTimes(1);
        expect(learn).toHaveBeenCalledTimes(1);
      });

      it('corrects a late "unreadable" record once the cart arrives after the 5 s watch (slow Uber draft read)', async () => {
        document.body.innerHTML = SUMMARY;
        let cartReady = false;
        start(`${EN}/checkout`, undefined, source(), undefined, { fees: fees(), health, now: () => 777 }, {
          readCheckoutCart: () => (cartReady ? [{ name: 'Big Mac', qty: 1 }] : null),
        });
        await vi.advanceTimersByTimeAsync(5500);
        expect(health.checkout).toHaveBeenCalledTimes(1);
        expect(health.checkout).toHaveBeenLastCalledWith('wolt', { at: 777, cart: false, fees: true });
        cartChanged(); // a page change with the cart still missing: nothing new
        await vi.advanceTimersByTimeAsync(0);
        expect(health.checkout).toHaveBeenCalledTimes(1);
        cartReady = true;
        cartChanged();
        await vi.advanceTimersByTimeAsync(0);
        expect(health.checkout).toHaveBeenCalledTimes(2);
        expect(health.checkout).toHaveBeenLastCalledWith('wolt', { at: 777, cart: true, fees: true });
        cartChanged();
        await vi.advanceTimersByTimeAsync(0);
        expect(health.checkout).toHaveBeenCalledTimes(2);
      });

      it('counts a cart reader that throws as unreadable', async () => {
        document.body.innerHTML = SUMMARY;
        start(`${EN}/checkout`, undefined, source(), undefined, { fees: fees(), health, now: () => 777 }, {
          readCheckoutCart: () => {
            throw new Error('bad page');
          },
        });
        await vi.advanceTimersByTimeAsync(6000);
        expect(health.checkout).toHaveBeenCalledTimes(1);
        expect(health.checkout).toHaveBeenCalledWith('wolt', { at: 777, cart: false, fees: true });
      });

      it('records nothing when the checkout is left before the record', async () => {
        start(`${EN}/checkout`, undefined, source(), undefined, { fees: fees(), health });
        await vi.advanceTimersByTimeAsync(1000);
        navigate(EN);
        await vi.advanceTimersByTimeAsync(6000);
        expect(health.checkout).not.toHaveBeenCalled();
      });
    });

    it('prices the cart with the learned memory and re-renders when it changes', async () => {
      const fee = { feeCents: 199, minOrderCents: null, label: '€1.99' };
      const base = cmp([['Big Mac', 999, 949]], { deliveryFee: fee });
      const allIn = { ...base, uber: { ...base.uber, deliveryFee: fee } };
      const seen = (subtotalCents: number) => [{ subtotalCents, serviceCents: 149, smallOrderCents: 0, deliveryCents: 199, otherCents: 0, totalCents: subtotalCents + 348, member: true, at: 1 }];
      const learned: FeeMemory = { wolt: seen(1998), uber: seen(1898) };
      start(A, undefined, source(), undefined, { fees: fees(learned) });
      await vi.advanceTimersByTimeAsync(0);
      cart = [{ name: 'Big Mac', qty: 2 }];
      requests[0]!.d.resolve({ kind: 'result', comparison: allIn });
      await vi.advanceTimersByTimeAsync(0);
      expect(widgetText()).not.toContain('≈');
      pushMemory(EMPTY_MEMORY);
      await vi.advanceTimersByTimeAsync(0);
      expect(widgetText()).toContain('≈');
      expect(learn).not.toHaveBeenCalled();
    });
  });

  describe('remembering the priced cart', () => {
    type Entry = Parameters<NonNullable<Parameters<typeof startContentScript>[0]['remember']>>[0];
    let remembered: Entry[];
    const begin = async () => {
      remembered = [];
      start(A, undefined, source(), undefined, { remember: (e) => remembered.push(e), now: () => 1234 });
      await flush();
    };

    it('remembers a non-empty cart priced cheaper on Uber Eats', async () => {
      await begin();
      cart = [{ name: 'Big Mac', qty: 2 }];
      cartChanged();
      requests[0]!.d.resolve({ kind: 'result', comparison });
      await flush();
      expect(remembered).toHaveLength(1);
      expect(remembered[0]).toMatchObject({
        key: 'wolt:mcdonalds-berlin-schlossstr',
        home: 'wolt',
        at: 1234,
        lines: [{ name: 'Big Mac', qty: 2 }],
        verdict: 'uber',
        awayUrl: comparison.uber.url,
        storeName: 'McD',
        exact: expect.any(Boolean),
      });
      expect(remembered[0]!.savingsCents).toBeGreaterThan(0);
    });

    it('remembers the widget figure when Wolt cart deals flip an items-only result', async () => {
      const deal = { label: '20% ab 25€', percent: 20, amountOffCents: null, minTotalCents: 2500, memberOnly: null };
      const dealt = cmp([['Big Mac', 1500, 1400]], { cartDeals: [deal] });
      await begin();
      cart = [{ name: 'Big Mac', qty: 2 }];
      requests[0]!.d.resolve({ kind: 'result', comparison: dealt });
      await flush();
      expect(remembered).toHaveLength(1);
      expect(remembered[0]).toMatchObject({ verdict: 'wolt', savingsCents: -400, exact: true, basis: 'items' });
    });

    it('does not send again when only the render changes', async () => {
      await begin();
      cart = [{ name: 'Big Mac', qty: 1 }];
      requests[0]!.d.resolve({ kind: 'result', comparison });
      await flush();
      emit({ ...DEFAULT_SETTINGS, theme: 'light' });
      await flush();
      cartChanged();
      await flush();
      expect(remembered).toHaveLength(1);
    });

    const mixed = cmp([['Big Mac', 999, 949], ['Fries', 300, 400]]);

    it('sends again when the cart changes on the same venue', async () => {
      await begin();
      cart = [{ name: 'Big Mac', qty: 1 }];
      requests[0]!.d.resolve({ kind: 'result', comparison: mixed });
      await flush();
      expect(remembered).toHaveLength(1);
      cart = [{ name: 'Big Mac', qty: 3 }];
      cartChanged();
      await flush();
      expect(remembered).toHaveLength(2);
      expect(remembered[1]!.lines).toEqual([{ name: 'Big Mac', qty: 3 }]);
      expect(remembered[1]!.savingsCents).toBeGreaterThan(remembered[0]!.savingsCents);
    });

    it('overwrites an uber verdict with wolt when the cart flips, without navigating', async () => {
      await begin();
      cart = [{ name: 'Big Mac', qty: 1 }];
      requests[0]!.d.resolve({ kind: 'result', comparison: mixed });
      await flush();
      expect(remembered.map((e) => e.verdict)).toEqual(['uber']);
      cart = [{ name: 'Fries', qty: 1 }];
      cartChanged();
      await flush();
      expect(remembered.map((e) => e.verdict)).toEqual(['uber', 'wolt']);
      expect(remembered[1]!.savingsCents).toBeLessThanOrEqual(0);
    });

    it('sends an identical cart again after leaving and returning to the venue', async () => {
      await begin();
      cart = [{ name: 'Big Mac', qty: 1 }];
      requests[0]!.d.resolve({ kind: 'result', comparison: mixed });
      await flush();
      navigate(B);
      await flush();
      navigate(A);
      await flush();
      requests.at(-1)!.d.resolve({ kind: 'result', comparison: mixed });
      await flush();
      expect(remembered).toHaveLength(2);
    });

    it('sends again with the new link when a branch switch keeps the same saving', async () => {
      await begin();
      cart = [{ name: 'Big Mac', qty: 1 }];
      const TWO = 'https://www.ubereats.com/store/two';
      const branches = { ...comparison, awayBranchId: 'u1', candidates: [
        { id: 'u1', name: 'Branch One', distanceKm: 0.4, url: comparison.uber.url },
        { id: 'u2', name: 'Branch Two', distanceKm: 2.9, url: TWO },
      ] };
      requests[0]!.d.resolve({ kind: 'result', comparison: branches });
      await flush();
      root()!.querySelector<HTMLElement>('.chg')!.click();
      root()!.querySelectorAll<HTMLElement>('.branches button')[1]!.click();
      await flush();
      requests[1]!.d.resolve({ kind: 'result', comparison: { ...branches, awayBranchId: 'u2', uber: { ...branches.uber, url: TWO } } });
      await flush();
      expect(remembered.map((e) => e.awayUrl)).toEqual([comparison.uber.url, TWO]);
      expect(remembered[1]!.savingsCents).toBe(remembered[0]!.savingsCents);
    });

    it('remembers whether the saving was an estimate', async () => {
      const fee = { feeCents: 199, minOrderCents: null, label: '€1.99' };
      const base = cmp([['Big Mac', 999, 949]], { deliveryFee: fee });
      const allIn = { ...base, uber: { ...base.uber, deliveryFee: fee } };
      await begin();
      cart = [{ name: 'Big Mac', qty: 2 }];
      requests[0]!.d.resolve({ kind: 'result', comparison: allIn });
      await flush();
      expect(remembered).toHaveLength(1);
      expect(remembered[0]).toMatchObject({ basis: 'all-in', approx: true, exact: false });
    });

    it('does not send for an empty cart', async () => {
      await begin();
      requests[0]!.d.resolve({ kind: 'result', comparison });
      await flush();
      cartChanged();
      await flush();
      expect(remembered).toHaveLength(0);
    });
  });

  it('re-prices on cart change without a new request', async () => {
    start(A);
    await flush();
    requests[0]!.d.resolve({ kind: 'result', comparison });
    await flush();
    expect(widgetText()).toContain('Auf dieser Karte');
    cart = [{ name: 'Big Mac', qty: 2 }];
    cartChanged();
    await flush();
    expect(root()!.querySelector('.big')!.textContent).toBe('Uber Eats ist 1,00 € günstiger');
    expect(requests).toHaveLength(1);
  });

  it('tags cards when the result arrives', async () => {
    const c = card('Big Mac');
    start(A);
    await flush();
    expect(tagsIn(c)).toBe(0);
    requests[0]!.d.resolve({ kind: 'result', comparison });
    await flush();
    expect(tagsIn(c)).toBe(1);
  });

  it('re-tags on page change', async () => {
    start(A);
    await flush();
    requests[0]!.d.resolve({ kind: 'result', comparison });
    await flush();
    const later = card('Big Mac');
    cartChanged();
    expect(tagsIn(later)).toBe(1);
  });

  it('does not re-render the widget when the cart is unchanged', async () => {
    start(A);
    await flush();
    requests[0]!.d.resolve({ kind: 'result', comparison });
    await flush();
    const big = root()!.querySelector('.big');
    let mutations = 0;
    const mo = new MutationObserver((r) => (mutations += r.length));
    mo.observe(root()!, { childList: true, subtree: true, characterData: true, attributes: true });
    document.body.append(document.createElement('i'));
    cartChanged();
    await flush();
    expect(mutations).toBe(0);
    expect(root()!.querySelector('.big')).toBe(big);
    cart = [{ name: 'Big Mac', qty: 1 }];
    cartChanged();
    await flush();
    mo.disconnect();
    expect(mutations).toBeGreaterThan(0);
    expect(root()!.querySelector('.big')).toBe(big);
    expect(big!.textContent).toBe('Uber Eats ist 0,50 € günstiger');
  });

  it('places the widget on every page change, even when nothing else changed', async () => {
    start(A);
    await flush();
    requests[0]!.d.resolve({ kind: 'result', comparison });
    await flush();
    const host = widgetEl() as HTMLElement;
    expect(host.style.bottom).toBe('16px');
    const btn = document.createElement('button');
    btn.setAttribute('data-test-id', 'cart-view-button');
    btn.getBoundingClientRect = () => ({ left: 0, right: 2000, top: 700, bottom: 760, width: 2000, height: 60, x: 0, y: 700, toJSON() {} }) as DOMRect;
    document.body.append(btn);
    cartChanged(); // Wolt's cart button appeared after our render; cart unchanged
    expect(host.style.bottom).toBe(`${innerHeight - 700 + 12}px`);
  });

  describe('hides while a Wolt dialog is open', () => {
    const dialog = (attrs: Record<string, string> = {}) => {
      const d = document.createElement('div');
      d.setAttribute('role', 'dialog');
      d.setAttribute('aria-modal', 'true');
      for (const [k, v] of Object.entries(attrs)) d.setAttribute(k, v);
      document.body.append(d);
      return d;
    };
    const shown = async () => {
      start(A);
      await flush();
      requests[0]!.d.resolve({ kind: 'result', comparison });
      await flush();
      return widgetEl() as HTMLElement;
    };

    it('hides on a page change with a dialog and shows again when it closes', async () => {
      const host = await shown();
      expect(host.hidden).toBe(false);
      const d = dialog();
      cartChanged();
      expect(host.hidden).toBe(true);
      d.remove();
      cartChanged();
      expect(host.hidden).toBe(false);
    });

    it('hides during loading too', async () => {
      start(A);
      await flush();
      const host = widgetEl() as HTMLElement;
      dialog();
      cartChanged();
      expect(host.hidden).toBe(true);
    });

    it('ignores dialogs that are not shown', async () => {
      const host = await shown();
      dialog({ hidden: '' });
      dialog({ 'aria-hidden': 'true' });
      dialog({ style: 'display: none' });
      cartChanged();
      expect(host.hidden).toBe(false);
    });
  });

  it('places the widget on page changes in a message state too', async () => {
    start(A);
    await flush();
    requests[0]!.d.resolve({ kind: 'error', message: 'nope' });
    await flush();
    const host = widgetEl() as HTMLElement;
    expect(host.style.bottom).toBe('16px');
    const btn = document.createElement('button');
    btn.setAttribute('data-test-id', 'cart-view-button');
    btn.getBoundingClientRect = () => ({ left: 0, right: 2000, top: 700, bottom: 760, width: 2000, height: 60, x: 0, y: 700, toJSON() {} }) as DOMRect;
    document.body.append(btn);
    cartChanged();
    expect(host.style.bottom).toBe(`${innerHeight - 700 + 12}px`);
  });

  it('clears tags when leaving a venue', async () => {
    card('Big Mac');
    start(A);
    await flush();
    requests[0]!.d.resolve({ kind: 'result', comparison });
    await flush();
    expect(tagsIn(document)).toBe(1);
    navigate(B);
    expect(tagsIn(document)).toBe(0);
    cartChanged();
    expect(tagsIn(document)).toBe(0);
    navigate('https://wolt.com/de/deu/berlin');
    expect(tagsIn(document)).toBe(0);
  });

  it('nothing of ours is inserted after the venue header', async () => {
    document.body.innerHTML = '<div data-test-id="venue-content-header.root"></div><div data-test-id="MenuSection"></div>';
    start(A);
    await flush();
    requests[0]!.d.resolve({ kind: 'result', comparison });
    await flush();
    const header = document.querySelector('[data-test-id="venue-content-header.root"]')!;
    expect(header.nextElementSibling?.getAttribute('data-test-id')).toBe('MenuSection');
    expect([...document.body.querySelectorAll(OURS)].map((e) => e.getAttribute('data-wuc'))).toEqual(['widget']);
  });

  it('leaving a venue removes the widget and fade marks', async () => {
    const c = card('Mystery');
    start(A);
    await flush();
    requests[0]!.d.resolve({ kind: 'result', comparison });
    await flush();
    radios()[1]!.click(); // Uber cheaper
    expect(c.hasAttribute('data-wuc-fade')).toBe(true);
    navigate('https://wolt.com/de/deu/berlin');
    expect(document.querySelectorAll(OURS)).toHaveLength(0);
    expect(document.querySelectorAll('[data-wuc-fade]')).toHaveLength(0);
  });

  it('checkout is not a venue page: removes the widget and fade marks', async () => {
    const c = card('Mystery');
    start(A);
    await flush();
    requests[0]!.d.resolve({ kind: 'result', comparison });
    await flush();
    radios()[1]!.click();
    expect(c.hasAttribute('data-wuc-fade')).toBe(true);
    navigate(`${A}/checkout`);
    expect(document.querySelectorAll(OURS)).toHaveLength(0);
    expect(document.querySelectorAll('[data-wuc-fade]')).toHaveLength(0);
  });

  it('a filter click updates the radio group in the same tick', async () => {
    start(A);
    await flush();
    requests[0]!.d.resolve({ kind: 'result', comparison });
    await flush();
    radios()[1]!.click();
    expect(radios().map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'true']);
    expect(radios().map((r) => r.getAttribute('tabindex'))).toEqual(['-1', '0']);
  });

  it('starts open on the first visit and saves collapsed when the user collapses', async () => {
    const store = memoryStore();
    start(A, store);
    await flush();
    requests[0]!.d.resolve({ kind: 'result', comparison });
    await flush();
    expect(isOpen()).toBe(true);
    collapseBtn().click();
    expect(isOpen()).toBe(false);
    await flush();
    expect(store.writes).toEqual([{ 'widgetPrefs.v1': { collapsed: true, hintSeen: false } }]);
  });

  it('a collapsed widget opens once when the cart fills, and stays collapsed after the user collapses again', async () => {
    const store = memoryStore({ 'widgetPrefs.v1': { collapsed: true, hintSeen: true } });
    start(A, store);
    await flush();
    requests[0]!.d.resolve({ kind: 'result', comparison });
    await flush();
    expect(isOpen()).toBe(false);
    cart = [{ name: 'Big Mac', qty: 1 }];
    cartChanged();
    expect(isOpen()).toBe(true);
    await flush();
    expect(store.writes).toEqual([]); // the auto-open is not a preference
    collapseBtn().click();
    expect(isOpen()).toBe(false);
    cart = [{ name: 'Big Mac', qty: 2 }];
    cartChanged();
    expect(isOpen()).toBe(false);
    cart = [];
    cartChanged();
    cart = [{ name: 'Big Mac', qty: 1 }];
    cartChanged();
    expect(isOpen()).toBe(false);
  });

  it('the auto-open lasts one visit: the next venue starts collapsed again until its cart fills', async () => {
    const store = memoryStore({ 'widgetPrefs.v1': { collapsed: true, hintSeen: true } });
    start(A, store);
    await flush();
    requests[0]!.d.resolve({ kind: 'result', comparison });
    await flush();
    cart = [{ name: 'Big Mac', qty: 1 }];
    cartChanged();
    expect(isOpen()).toBe(true);
    cart = [];
    navigate(B);
    await flush();
    requests[1]!.d.resolve({ kind: 'result', comparison });
    await flush();
    expect(isOpen()).toBe(false);
    cart = [{ name: 'Big Mac', qty: 1 }];
    cartChanged();
    expect(isOpen()).toBe(true);
    await flush();
    expect(store.writes).toEqual([]);
  });

  it('restored Uber cart arriving late (null, null, [lines]) → stays collapsed', async () => {
    let read: { name: string; qty: number }[] | null = null;
    const store = memoryStore({ 'widgetPrefs.v1': { collapsed: true, hintSeen: true } });
    start(A, store, undefined, undefined, {}, { readCart: () => read });
    await flush();
    requests[0]!.d.resolve({ kind: 'result', comparison });
    await flush();
    expect(isOpen()).toBe(false);
    cartChanged(); // still not known
    expect(isOpen()).toBe(false);
    read = [{ name: 'Big Mac', qty: 1 }]; // the cart from an earlier visit arrives
    cartChanged();
    expect(isOpen()).toBe(false);
    expect(root()!.querySelector('.pill, button')).not.toBeNull();
    read = [{ name: 'Big Mac', qty: 2 }];
    cartChanged();
    expect(isOpen()).toBe(false);
    expect(store.writes).toEqual([]);
  });

  it('cart never known → never opens, no throw', async () => {
    const store = memoryStore({ 'widgetPrefs.v1': { collapsed: true, hintSeen: true } });
    start(A, store, undefined, undefined, {}, { readCart: () => null });
    await flush();
    requests[0]!.d.resolve({ kind: 'result', comparison });
    await flush();
    expect(() => cartChanged()).not.toThrow();
    expect(isOpen()).toBe(false);
    expect(widgetEl()).not.toBeNull();
  });

  it('a cart known empty, then filled, still opens once', async () => {
    let read: { name: string; qty: number }[] | null = null;
    const store = memoryStore({ 'widgetPrefs.v1': { collapsed: true, hintSeen: true } });
    start(A, store, undefined, undefined, {}, { readCart: () => read });
    await flush();
    requests[0]!.d.resolve({ kind: 'result', comparison });
    await flush();
    read = [];
    cartChanged();
    expect(isOpen()).toBe(false);
    read = [{ name: 'Big Mac', qty: 1 }];
    cartChanged();
    expect(isOpen()).toBe(true);
  });

  it('a choice made before storage answers is kept', async () => {
    const got = deferred<Record<string, unknown>>();
    const store: PrefStore = { get: () => got.promise, set: async () => {} };
    start(A, store);
    await flush();
    requests[0]!.d.resolve({ kind: 'result', comparison });
    await flush();
    collapseBtn().click();
    got.resolve({ 'widgetPrefs.v1': { collapsed: false, hintSeen: false } });
    await flush();
    expect(isOpen()).toBe(false);
  });

  it('venue change clears the filter and fading, and re-arms auto-open', async () => {
    const c = card('Mystery');
    start(A, memoryStore());
    await flush();
    requests[0]!.d.resolve({ kind: 'result', comparison });
    await flush();
    radios()[1]!.click();
    expect(c.hasAttribute('data-wuc-fade')).toBe(true);
    collapseBtn().click();
    cart = [{ name: 'Big Mac', qty: 1 }];
    cartChanged(); // A's auto-open: was empty → filled
    collapseBtn().click();
    cart = [];
    cartChanged();
    navigate(B);
    expect(c.hasAttribute('data-wuc-fade')).toBe(false);
    expect(widgetText()).toContain('Uber Eats wird geprüft…');
    expect(document.querySelectorAll('[data-wuc="widget"]')).toHaveLength(1);
    await flush();
    requests[1]!.d.resolve({ kind: 'result', comparison });
    await flush();
    expect(isOpen()).toBe(false);
    cart = [{ name: 'Big Mac', qty: 1 }];
    cartChanged();
    expect(isOpen()).toBe(true);
    expect(document.querySelectorAll('[data-wuc-fade]')).toHaveLength(0);
    expect(radios()[0]!.getAttribute('aria-checked')).toBe('true');
  });

  describe('settings', () => {
    const shown = async (url = A, store: PrefStore | null = memoryStore()) => {
      start(url, store, source());
      await flush();
      requests[0]!.d.resolve({ kind: 'result', comparison });
      await flush();
    };
    const tagText = (el: Element) => el.querySelector(`[${TAG_ATTR}]`)!.shadowRoot!.textContent;

    it('tags off clears an active filter and the tags', async () => {
      const mystery = card('Mystery');
      const mac = card('Big Mac');
      await shown();
      radios()[1]!.click();
      expect(mystery.hasAttribute('data-wuc-fade')).toBe(true);
      emit({ ...DEFAULT_SETTINGS, tags: false });
      await flush();
      expect(document.querySelectorAll('[data-wuc-fade]')).toHaveLength(0);
      expect(tagsIn(mac)).toBe(0);
      expect(radios()).toHaveLength(0);
      emit({ ...DEFAULT_SETTINGS, tags: true });
      await flush();
      expect(tagsIn(mac)).toBe(1);
      expect(radios().length).toBeGreaterThan(0);
      expect(radios()[0]!.getAttribute('aria-checked')).toBe('true');
    });

    it('a settings change while loading applies to the result', async () => {
      const mac = card('Big Mac');
      start(A, memoryStore(), source());
      await flush();
      emit({ ...DEFAULT_SETTINGS, tags: false });
      await flush();
      requests[0]!.d.resolve({ kind: 'result', comparison });
      await flush();
      expect(tagsIn(mac)).toBe(0);
      expect(radios()).toHaveLength(0);
    });

    it('a pushed settings change wins over a slower initial load', async () => {
      const mac = card('Big Mac');
      let release!: (s: Settings) => void;
      const slow: SettingsSource = { load: () => new Promise<Settings>((r) => (release = r)), onChange: (cb) => (emit = cb) };
      start(A, memoryStore(), slow);
      await flush();
      emit({ ...DEFAULT_SETTINGS, tags: false });
      release(DEFAULT_SETTINGS); // the stale initial load lands after the push
      await flush();
      requests[0]!.d.resolve({ kind: 'result', comparison });
      await flush();
      expect(tagsIn(mac)).toBe(0);
    });

    it('a language change re-renders the loading state, without a new request', async () => {
      start(EN, memoryStore(), source());
      await flush();
      expect(widgetText()).toContain('Checking Uber Eats…');
      emit({ ...DEFAULT_SETTINGS, lang: 'de' });
      await flush();
      expect(widgetText()).toContain('Uber Eats wird geprüft…');
      expect(requests).toHaveLength(1);
    });

    it('lang override applies to widget and tags', async () => {
      const mac = card('Big Mac');
      await shown(EN);
      expect(root()!.querySelector('.k')!.textContent).toBe(S.en.menuKicker);
      const before = tagText(mac);
      emit({ ...DEFAULT_SETTINGS, lang: 'de' });
      await flush();
      expect(root()!.querySelector('.k')!.textContent).toBe(S.de.menuKicker);
      expect(tagText(mac)).not.toBe(before);
      expect(tagText(mac)).toContain('9,49');
      expect(requests).toHaveLength(1);
    });

    it('theme override applies', async () => {
      document.body.style.background = 'rgb(20, 20, 20)';
      await shown();
      emit({ ...DEFAULT_SETTINGS, theme: 'light' });
      await flush();
      expect(widgetEl()!.getAttribute('data-theme')).toBe('light');
      document.body.style.background = '';
    });

    it('theme change re-renders widget with dark tokens', async () => {
      let themeChanged!: () => void;
      const mac = card('Big Mac');
      start(A, memoryStore(), source(), undefined, { onThemeChange: (cb) => (themeChanged = cb) });
      await flush();
      requests[0]!.d.resolve({ kind: 'result', comparison });
      await flush();
      expect(widgetEl()!.getAttribute('data-theme')).toBe('light');
      const tagTheme = () => mac.querySelector(`[${TAG_ATTR}]`)!.getAttribute('data-theme');
      expect(tagTheme()).toBe('light');
      document.body.style.background = 'rgb(20, 20, 20)';
      themeChanged();
      await flush();
      expect(widgetEl()!.getAttribute('data-theme')).toBe('dark');
      expect(tagTheme()).toBe('dark');
      expect(requests).toHaveLength(1);
      document.body.style.background = '';
    });

    it('remembers the last Wolt language', async () => {
      const store = memoryStore();
      await shown(A, store);
      expect(store.writes.filter((w) => 'lastWoltLang.v1' in w)).toEqual([{ 'lastWoltLang.v1': 'de' }]);
      navigate(B);
      await flush();
      expect(store.writes.filter((w) => 'lastWoltLang.v1' in w)).toHaveLength(1);
      navigate(EN);
      await flush();
      expect(store.writes.filter((w) => 'lastWoltLang.v1' in w).pop()).toEqual({ 'lastWoltLang.v1': 'en' });
    });
  });

  it('renders with defaults when the store rejects', async () => {
    const store: PrefStore = { get: () => Promise.reject(new Error('gone')), set: () => Promise.reject(new Error('gone')) };
    start(A, store);
    await flush();
    requests[0]!.d.resolve({ kind: 'result', comparison });
    await flush();
    expect(isOpen()).toBe(true);
    expect(hintBtn()).not.toBeNull();
    collapseBtn().click();
    await flush();
    expect(isOpen()).toBe(false);
  });

  it('renders before storage answers, then applies the stored prefs', async () => {
    const got = deferred<Record<string, unknown>>();
    const store: PrefStore = { get: () => got.promise, set: async () => {} };
    start(A, store);
    await flush();
    expect(widgetText()).toContain('Uber Eats wird geprüft…');
    requests[0]!.d.resolve({ kind: 'result', comparison });
    await flush();
    expect(isOpen()).toBe(true);
    got.resolve({ 'widgetPrefs.v1': { collapsed: true, hintSeen: true } });
    await flush();
    expect(isOpen()).toBe(false);
  });

  it("the hint's settings link calls openSettings", async () => {
    const openSettings = vi.fn();
    start(A, memoryStore(), null, openSettings);
    await flush();
    requests[0]!.d.resolve({ kind: 'result', comparison });
    await flush();
    const link = [...root()!.querySelectorAll<HTMLElement>('.hint button')].find((b) => b.textContent === 'Einstellungen')!;
    link.click();
    expect(openSettings).toHaveBeenCalledTimes(1);
    expect(hintBtn()).not.toBeNull();
  });

  it('hint dismissal is saved and stays dismissed on the next venue', async () => {
    const store = memoryStore();
    start(A, store);
    await flush();
    requests[0]!.d.resolve({ kind: 'result', comparison });
    await flush();
    expect(widgetText()).toContain('Jeder Artikel zeigt seinen Uber-Eats-Preis.');
    hintBtn()!.click();
    expect(hintBtn()).toBeNull();
    await flush();
    expect(store.data['widgetPrefs.v1']).toEqual({ collapsed: false, hintSeen: true });
    navigate(B);
    await flush();
    requests[1]!.d.resolve({ kind: 'result', comparison });
    await flush();
    expect(isOpen()).toBe(true);
    expect(hintBtn()).toBeNull();
  });
  describe('answering the toolbar panel', () => {
    let ask: (lang: Lang) => TabAnswer;
    const onPanelAsk = (a: (lang: Lang) => TabAnswer) => (ask = a);

    it('answers browse on a non-restaurant page', () => {
      start('https://wolt.com/de/deu/berlin', null, null, undefined, { onPanelAsk });
      expect(ask('en')).toEqual({ kind: 'browse', app: 'wolt' });
    });

    it('answers loading while the comparison runs', async () => {
      start(A, null, null, undefined, { onPanelAsk });
      await flush();
      expect(ask('de')).toEqual({ kind: 'loading', app: 'wolt' });
    });

    it('answers the result with the cart verdict in the asked language', async () => {
      cart = [{ name: 'Big Mac', qty: 1 }];
      start(EN, null, null, undefined, { onPanelAsk });
      await flush();
      requests[0]!.d.resolve({ kind: 'result', comparison });
      await flush();
      const expected = tabAnswer('wolt', { kind: 'result', comparison, cart: priceCart(cart, comparison, null, EMPTY_MEMORY) }, 'de');
      expect(expected.kind).toBe('result');
      expect(ask('de')).toEqual(expected); // German answer although the page (EN) renders English
    });

    it('answers the message for no-branch', async () => {
      start(A, null, null, undefined, { onPanelAsk });
      await flush();
      const venue = { ...comparison.wolt, name: 'Falafel Baba' } as unknown as Venue;
      requests[0]!.d.resolve({ kind: 'no-branch', home: 'wolt', venue });
      await flush();
      const a = ask('en');
      expect(a.kind).toBe('message');
      expect(a.kind === 'message' && a.lead).toBe(S.en.noBranchTitle);
    });

    it('answers browse again after leaving the restaurant', async () => {
      start(A, null, null, undefined, { onPanelAsk });
      await flush();
      requests[0]!.d.resolve({ kind: 'result', comparison });
      await flush();
      navigate('https://wolt.com/de/deu/berlin');
      expect(ask('en')).toEqual({ kind: 'browse', app: 'wolt' });
    });
  });
  describe('stars', () => {
    let emitStars: (s: Star[]) => void;
    /** a star source over an in-memory store, with spies and a manual push */
    const starSource = (initial: Star[] = []) => {
      const mem = memoryStore(initial.length ? { [STARS_KEY]: initial } : {});
      const store = starStore(mem);
      return {
        mem,
        list: vi.fn(() => store.list()),
        add: vi.fn((c: typeof comparison, n: number) => store.add(c, n)),
        remove: vi.fn((c: typeof comparison) => store.remove(c)),
        refresh: vi.fn((c: typeof comparison, n: number) => store.refresh(c, n)),
        onChange: (cb: (s: Star[]) => void) => {
          emitStars = cb;
        },
      } satisfies StarSource & { mem: unknown };
    };
    const starBtn = () => root()!.querySelector<HTMLElement>('.head .star')!;
    const pressed = () => starBtn().getAttribute('aria-pressed');
    async function showComparison(stars: StarSource | null, c = comparison) {
      start(A, null, null, undefined, { stars, now: () => 7 });
      await flush();
      requests[0]!.d.resolve({ kind: 'result', comparison: c });
      await flush();
      await flush();
    }

    it('shows an unfilled star on a result', async () => {
      await showComparison(starSource());
      expect(starBtn().hidden).toBe(false);
      expect(pressed()).toBe('false');
    });

    it('has no star without a star source', async () => {
      await showComparison(null);
      expect(starBtn().hidden).toBe(true);
    });

    it('stars and unstars the restaurant', async () => {
      const src = starSource();
      await showComparison(src);
      starBtn().click();
      await flush();
      await flush();
      const list = await src.list();
      expect(list.map((s) => s.wolt.slug)).toEqual(['mcdonalds-berlin-schlossstr']);
      expect(pressed()).toBe('true');
      starBtn().click();
      await flush();
      await flush();
      expect(await src.list()).toEqual([]);
      expect(pressed()).toBe('false');
    });

    it('shows the star filled on the paired restaurant from the other app', async () => {
      const other = starFromComparison(comparison, 1)!;
      const star = { ...other, wolt: { ...other.wolt, slug: 'another-branch', url: 'https://wolt.com/de/deu/berlin/restaurant/another-branch' } };
      await showComparison(starSource([star]), { ...comparison, home: 'uber' });
      expect(pressed()).toBe('true');
    });

    it('leaves the star unfilled on a sibling branch that pairs with the same store', async () => {
      const other = starFromComparison(comparison, 1)!;
      const star = { ...other, wolt: { ...other.wolt, slug: 'another-branch', url: 'https://wolt.com/de/deu/berlin/restaurant/another-branch' } };
      const src = starSource([star]);
      await showComparison(src, { ...comparison, home: 'wolt' });
      expect(pressed()).toBe('false');
      expect((await src.list()).map((s) => s.wolt.slug)).toEqual(['another-branch']);
    });

    it('refreshes the star once per comparison, not per cart change', async () => {
      const src = starSource([starFromComparison(comparison, 1)!]);
      await showComparison(src);
      expect(src.refresh).toHaveBeenCalledTimes(1);
      expect(src.refresh).toHaveBeenCalledWith(comparison, 7);
      cart = [{ name: 'Big Mac', qty: 1 }];
      cartChanged();
      cart = [{ name: 'Big Mac', qty: 2 }];
      cartChanged();
      cartChanged();
      await flush();
      expect(src.refresh).toHaveBeenCalledTimes(1);
      navigate(B);
      await flush();
      navigate(A);
      await flush();
      requests[2]!.d.resolve({ kind: 'result', comparison });
      await flush();
      expect(src.refresh).toHaveBeenCalledTimes(2);
    });

    it('follows star changes from elsewhere', async () => {
      await showComparison(starSource([starFromComparison(comparison, 1)!]));
      expect(pressed()).toBe('true');
      emitStars([]);
      expect(pressed()).toBe('false');
      expect(requests).toHaveLength(1);
    });

    it('says the list is full and stays unstarred', async () => {
      const src = starSource();
      src.add.mockResolvedValue('full');
      await showComparison(src);
      starBtn().click();
      await flush();
      await flush();
      expect(starBtn().getAttribute('aria-label')).toBe(S.de.starsFull);
      expect(pressed()).toBe('false');
    });

    it('a failing star source never breaks the widget', async () => {
      const boom = () => Promise.reject(new Error('gone'));
      const rejecting: StarSource = { list: boom, add: boom, remove: boom, refresh: boom, onChange: () => {} };
      await showComparison(rejecting);
      expect(starBtn().hidden).toBe(false);
      starBtn().click();
      await flush();
      expect(widgetText()).toContain('Uber Eats');
      document.body.innerHTML = '';
      requests = [];
      const thrower = () => {
        throw new Error('orphaned');
      };
      const throwing: StarSource = { list: thrower, add: thrower, remove: thrower, refresh: thrower, onChange: thrower };
      await showComparison(throwing);
      expect(starBtn().hidden).toBe(false);
      expect(() => starBtn().click()).not.toThrow();
      expect(widgetText()).toContain('Uber Eats');
    });

    it('a pushed star list beats a slow initial list', async () => {
      const slow = deferred<Star[]>();
      const src = starSource();
      src.list.mockReturnValueOnce(slow.promise);
      await showComparison(src);
      emitStars([starFromComparison(comparison, 1)!]);
      expect(pressed()).toBe('true');
      slow.resolve([]);
      await flush();
      expect(pressed()).toBe('true');
    });
  });
});

describe('startContentScript on Uber Eats', () => {
  const UA = 'https://www.ubereats.com/de/store/mcdonalds-titania-palast/yLFd8iClUf694JV5MBGF-A';
  const UB = 'https://www.ubereats.com/de/store/other-store/AAAAAAAAAAAAAAAAAAAAAA';
  const CHECKOUT = 'https://www.ubereats.com/de/checkout';
  const PAGE = readFileSync('tests/fixtures/ubereats/store-page.html', 'utf8');
  const DRAFTS = readFileSync('tests/fixtures/ubereats/draft-orders.json', 'utf8');
  const settle = async () => {
    for (let i = 0; i < 6; i++) await flush();
  };
  const venue = (platform: 'wolt' | 'ubereats', prices: [string, number][]): Venue => ({
    platform, id: platform, name: 'McD', brand: "McDonald's", url: platform === 'wolt' ? A : UA, address: '', lat: 52.46, lon: 13.32,
    items: prices.map(([n, p], i) => ({ id: `${platform}${i}`, name: n, priceCents: p, available: true })), promotions: [], deliveryFee: null, hasMembership: true,
  });
  const uberCmp = buildComparison(
    venue('wolt', [['Big Mac®', 999], ['Cheeseburger', 299], ['McDouble® Chili Cheese', 599]]),
    venue('ubereats', [['Big Mac®', 949], ['Cheeseburger', 349], ['McDouble® Chili Cheese', 639]]),
    { distanceKm: 0, ambiguous: false }, null, { lat: 52.46, lon: 13.32 }, 'uber',
  );

  it('store A → store B → checkout → back clears tags, fades and the widget and reruns', async () => {
    document.documentElement.innerHTML = new DOMParser().parseFromString(PAGE, 'text/html').documentElement.innerHTML;
    let url = UA;
    let navigate!: (u: string) => void;
    let pageChanged!: () => void;
    const fetches: string[] = [];
    const requests: { req: CompareRequest; d: ReturnType<typeof deferred<CompareResponse>> }[] = [];
    const remember = vi.fn();
    const site = uberSite({
      doc: document,
      url: () => url,
      fetch: async (u) => {
        fetches.push(u);
        return new Response(DRAFTS, { status: 200 });
      },
      pageChanges: (cb) => (pageChanged = cb),
    });
    startContentScript({
      site,
      doc: document,
      initialUrl: UA,
      remember,
      recall: async () => null,
      onUrlChange: (cb) => (navigate = (u) => cb((url = u))),
      onPageChange: site.onPageChange,
      send: (req) => {
        const d = deferred<CompareResponse>();
        requests.push({ req, d });
        return d.promise;
      },
    });
    const bigMac = document.querySelector('[data-testid^="store-item-fef966de"]')!;

    await settle();
    expect(requests.map((r) => r.req)).toEqual([{ type: 'compare', home: 'uber', storeId: 'c8b15df2-20a5-51fe-bde0-9579301185f8', url: UA }]);
    expect(fetches).toEqual(['/_p/api/getDraftOrdersByEaterUuidV1?localeCode=de']);
    requests[0]!.d.resolve({ kind: 'result', comparison: uberCmp });
    await settle();
    expect(tagsIn(document)).toBe(2); // Big Mac® and McDouble® Chili Cheese are matched cards on the page
    expect(tagsIn(bigMac)).toBe(1);
    expect(root()!.querySelector('tr.row-items th')!.textContent).toContain('3 Artikel'); // the Uber cart from the draft orders (Cheeseburger ×2, McDouble): units, not lines
    radios()[1]!.click();
    expect(document.querySelectorAll('[data-wuc-fade]').length).toBeGreaterThan(0);

    navigate(UB);
    expect(tagsIn(document)).toBe(0);
    expect(document.querySelectorAll('[data-wuc-fade]')).toHaveLength(0);
    expect(widgetText()).toContain('Wolt wird geprüft…'); // loading for store B names the app being checked
    await settle();
    expect(requests[1]!.req).toEqual({ type: 'compare', home: 'uber', storeId: '00000000-0000-0000-0000-000000000000', url: UB });
    requests[1]!.d.resolve({ kind: 'result', comparison: uberCmp });
    await settle();
    expect(tagsIn(document)).toBe(2);
    expect(root()!.querySelector<HTMLElement>('tbody.t-items')!.hidden).toBe(true); // store A's cart is not store B's: menu view

    const before = fetches.length;
    navigate(CHECKOUT);
    expect(tagsIn(document)).toBe(0);
    expect(document.querySelectorAll('[data-wuc-fade]')).toHaveLength(0);
    expect(document.querySelectorAll(OURS)).toHaveLength(0);
    await settle();
    expect(fetches).toHaveLength(before + 1); // entering checkout reads the drafts once
    pageChanged();
    await new Promise((r) => setTimeout(r, 600));
    expect(fetches).toHaveLength(before + 1); // the badge didn't change: no more reads
    expect(document.querySelectorAll(OURS)).toHaveLength(0); // nothing remembered for this cart

    navigate(UA);
    await settle();
    expect(requests).toHaveLength(3);
    expect(requests[2]!.req).toMatchObject({ home: 'uber', url: UA });
    requests[2]!.d.resolve({ kind: 'result', comparison: uberCmp });
    await settle();
    expect(tagsIn(bigMac)).toBe(1);
    expect(root()!.querySelector('tr.row-items th')!.textContent).toContain('3 Artikel');
    expect(remember).toHaveBeenCalledWith(expect.objectContaining({
      key: 'uber:c8b15df2-20a5-51fe-bde0-9579301185f8',
      home: 'uber',
      lines: [{ name: 'McDouble® Chili Cheese', qty: 1 }, { name: 'Cheeseburger', qty: 2 }],
      verdict: 'wolt',
      awayUrl: A,
      storeName: uberCmp.uber.name,
    }));
  });

  describe('learning fees at checkout', () => {
    const CHECKOUT_PAGE = readFileSync('tests/fixtures/ubereats/checkout-page.html', 'utf8');
    const UBER_FEES = { subtotalCents: 1337, serviceCents: 149, smallOrderCents: 0, deliveryCents: 449, otherCents: -36, totalCents: 1899, member: true };
    const run = async (fetch: () => Promise<Response>, url = CHECKOUT) => {
      document.documentElement.innerHTML = new DOMParser().parseFromString(CHECKOUT_PAGE, 'text/html').documentElement.innerHTML;
      const learn = vi.fn(async () => {});
      let pageChanged!: () => void;
      const site = uberSite({ doc: document, url: () => url, fetch, pageChanges: (cb) => (pageChanged = cb) });
      startContentScript({
        site,
        doc: document,
        initialUrl: url,
        now: () => 555,
        recall: async () => null,
        fees: { load: async () => EMPTY_MEMORY, learn, onChange: () => {} },
        onUrlChange: () => {},
        onPageChange: site.onPageChange,
        send: () => new Promise(() => {}),
      });
      await settle();
      return { learn, site, pageChanged: () => pageChanged() };
    };

    it('learns on an Uber checkout before its store is known', async () => {
      const { learn, site } = await run(() => new Promise(() => {}));
      expect(site.checkoutId(CHECKOUT)).toBeNull();
      expect(learn).toHaveBeenCalledTimes(1);
      expect(learn).toHaveBeenCalledWith('uber', UBER_FEES, 555);
    });

    it('learns the Uber checkout once when its page key changes after the draft read', async () => {
      const { learn, site, pageChanged } = await run(async () => new Response(DRAFTS, { status: 200 }));
      expect(site.checkoutId(CHECKOUT)).toBe('c8b15df2-20a5-51fe-bde0-9579301185f8');
      pageChanged();
      await settle();
      expect(learn).toHaveBeenCalledTimes(1);
    });

    it('treats the upsell query as the same checkout visit', async () => {
      const { learn } = await run(() => new Promise(() => {}), `${CHECKOUT}?mod=upsell`);
      expect(learn).toHaveBeenCalledTimes(1);
    });

    it('learns nothing on an Uber store page', async () => {
      const { learn } = await run(() => new Promise(() => {}), UA);
      expect(learn).not.toHaveBeenCalled();
    });
  });

  describe('checkout note', () => {
    const CHECKOUT_PAGE = readFileSync('tests/fixtures/ubereats/checkout-page.html', 'utf8');
    const ID = 'c8b15df2-20a5-51fe-bde0-9579301185f8';
    const noteEl = () => document.querySelector<HTMLElement>('[data-wuc="heads-up"]');
    const entry = (over: Partial<HeadsUpEntry> = {}): HeadsUpEntry => ({
      key: `uber:${ID}`, home: 'uber', at: 1000, lines: [{ name: 'Cheeseburger', qty: 2 }, { name: 'McDouble® Chili Cheese', qty: 1 }],
      verdict: 'wolt', savingsCents: -140, exact: true, basis: 'all-in', awayUrl: A, storeName: "McDonald's Titania Palast", dismissed: false, ...over,
    });
    const run = async (recalled: HeadsUpEntry | null, drafts = DRAFTS, edit: (doc: Document) => void = () => {}) => {
      document.documentElement.innerHTML = new DOMParser().parseFromString(CHECKOUT_PAGE, 'text/html').documentElement.innerHTML;
      edit(document);
      const recalls: string[] = [];
      const dismissed: string[] = [];
      const site = uberSite({
        doc: document,
        url: () => CHECKOUT,
        fetch: async () => new Response(drafts, { status: 200 }),
        pageChanges: () => {},
      });
      startContentScript({
        site,
        doc: document,
        initialUrl: CHECKOUT,
        now: () => 2000,
        recall: async (key) => (recalls.push(key), recalled),
        dismiss: (key) => dismissed.push(key),
        onUrlChange: () => {},
        onPageChange: site.onPageChange,
        send: () => new Promise(() => {}),
      });
      await settle();
      return { recalls, dismissed };
    };

    it('Uber checkout shows the note when the cart matches the remembered one', async () => {
      const { recalls, dismissed } = await run(entry());
      expect(recalls).toEqual([`uber:${ID}`]);
      const note = noteEl()!;
      const summaryBtn = document.querySelectorAll('[data-testid="place-order-btn"]')[1]!;
      expect(summaryBtn.nextElementSibling).toBe(note);
      const root = note.shadowRoot!;
      expect(root.querySelector('.amount')!.textContent).toBe('1,40 € günstiger');
      const a = root.querySelector('a')!;
      expect(a.textContent).toBe('Bei Wolt öffnen ↗');
      expect(a.getAttribute('href')).toBe(A);
      expect(root.querySelector('style')!.textContent).toContain('var(--wuc-wolt-soft)');
      expect(widgetEl()).toBeNull();
      root.querySelector('button')!.click();
      expect(dismissed).toEqual([`uber:${ID}`]);
    });

    it('shows nothing when the Uber cart differs from the remembered one', async () => {
      await run(entry({ lines: [{ name: 'Cheeseburger', qty: 1 }] }));
      expect(noteEl()).toBeNull();
    });

    it("shows nothing when the checkout's store is another store than the remembered one", async () => {
      // The draft orders can point at a store other than the one the summary card shows.
      await run(entry({ storeName: 'Burger King Steglitz' }));
      expect(noteEl()).toBeNull();
    });

    it("shows nothing when the checkout's store name can't be read", async () => {
      await run(entry(), DRAFTS, (doc) => doc.querySelectorAll('a [data-baseweb="typo-labelmedium"]').forEach((el) => el.remove()));
      expect(noteEl()).toBeNull();
    });

    it('asks for nothing and shows nothing when the store is unknown', async () => {
      const { recalls } = await run(entry(), JSON.stringify({ data: { draftOrders: [] } }));
      expect(recalls).toEqual([]);
      expect(noteEl()).toBeNull();
    });
  });

  it('one Uber store page load → wolt.venue called once (initial render, cart read, page changes, a query change)', async () => {
    document.documentElement.innerHTML = new DOMParser().parseFromString(PAGE, 'text/html').documentElement.innerHTML;
    const START = `${UA.replace('/de/', '/de-en/')}?diningMode=DELIVERY`;
    let url = START;
    let navigate!: (u: string) => void;
    let pageChanged!: () => void;
    const venues: string[] = [];
    let sends = 0;
    const area = () => {
      const m = new Map<string, unknown>();
      return { get: async (k: string) => ({ [k]: m.get(k) }), set: async (o: Record<string, unknown>) => void Object.entries(o).forEach(([k, v]) => m.set(k, v)) } as never;
    };
    const deps = {
      now: () => Date.now(),
      cache: memoryCache(),
      pairs: pairStore(area()),
      woltPlus: woltPlusStore(area()),
      wolt: {
        venue: async (slug: string) => (venues.push(slug), await flush(), venue('wolt', [['Big Mac®', 999]])),
        search: async () => [{ id: 'mcd', name: "McDonald's", brand: "McDonald's", lat: 52.46, lon: 13.32, url: A }],
      },
      uber: { location: async () => ({ lat: 52.46, lon: 13.32, address: '' }), search: async () => [], store: async () => ({ ...venue('ubereats', [['Big Mac®', 949]]), name: "McDonald's Titania Palast" }) },
    };
    const site = uberSite({ doc: document, url: () => url, fetch: async () => new Response(DRAFTS, { status: 200 }), pageChanges: (cb) => (pageChanged = cb) });
    startContentScript({
      site,
      doc: document,
      initialUrl: START,
      recall: async () => null,
      onUrlChange: (cb) => (navigate = (u) => cb((url = u))),
      onPageChange: site.onPageChange,
      send: (req) => (sends++, handleCompare(req, deps)),
    });
    for (let i = 0; i < 10; i++) {
      pageChanged();
      await flush();
    }
    navigate(`${START}&ps=1`);
    for (let i = 0; i < 10; i++) {
      pageChanged();
      await flush();
    }
    await settle();
    expect(sends).toBe(1); // the page asks once per visit: the duplicates were on the worker side
    expect(venues).toEqual(['mcd']);
  });
});

describe('isOwnMutation', () => {
  const rec = (target: Node, added: Node[] = [], removed: Node[] = []) =>
    ({ target, addedNodes: added, removedNodes: removed }) as unknown as MutationRecord;

  it('ignores mutations inside our hosts', () => {
    const host = document.createElement('div');
    host.setAttribute('data-wuc', 'widget');
    host.innerHTML = '<p>x</p>';
    document.body.append(host);
    expect(isOwnMutation(rec(host.querySelector('p')!))).toBe(true);
    expect(isOwnMutation(rec(document.body, [host]))).toBe(true);
    expect(isOwnMutation(rec(document.body, [], [host]))).toBe(true);
    expect(isOwnMutation(rec(document.body, [host, document.createElement('b')]))).toBe(false);
  });

  it('treats inserting our host into a Wolt container as our own mutation', () => {
    document.body.innerHTML = '<div id="card"><div id="pay"></div></div>';
    const card = document.querySelector('#card')!;
    const host = document.createElement('div');
    host.setAttribute('data-wuc', 'heads-up');
    card.insertBefore(host, card.firstChild);
    expect(isOwnMutation(rec(card, [host]))).toBe(true);
    expect(isOwnMutation(rec(card, [], [host]))).toBe(true);
  });

  it('ignores mutations from its own markers', () => {
    document.body.innerHTML = '<div id="card"><span data-wuc-tag="x"></span></div>';
    const tag = document.querySelector('[data-wuc-tag]')!;
    const card = document.querySelector('#card')!;
    expect(isOwnMutation(rec(card, [tag]))).toBe(true);
    const removedTag = document.createElement('span');
    removedTag.setAttribute('data-wuc-tag', 'y');
    expect(isOwnMutation(rec(card, [], [removedTag]))).toBe(true);
  });

  it("counts Wolt's own changes", () => {
    document.body.innerHTML = '<div id="card"><span>1</span></div>';
    const card = document.querySelector('#card')!;
    expect(isOwnMutation(rec(card, [document.createElement('b')]))).toBe(false);
    expect(isOwnMutation(rec(card.querySelector('span')!.firstChild!))).toBe(false);
  });
});
