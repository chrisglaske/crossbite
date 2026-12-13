// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startListBadges } from '../../src/list/controller';
import type { ListBadgesRequest, ListBadgesResponse } from '../../src/list/service';
import type { ListFacts, ListResult } from '../../src/list/types';
import { DEFAULT_SETTINGS, type Settings } from '../../src/settings';
import type { Lang } from '../../src/panel/strings';

const LIST = 'https://wolt.com/en/deu/berlin/discovery/restaurants';
const LIST2 = 'https://wolt.com/en/deu/berlin/search?q=burger';
const MENU = 'https://wolt.com/en/deu/berlin/restaurant/r-1';

// The real Wolt "see all" grid card shape (tests/fixtures/wolt/discovery-cards.html), cut down.
const card = (i: number, fee = '1,29 €', eta = '35–45 Min.', meta = true) => {
  const href = `https://wolt.com/en/deu/berlin/restaurant/r-${i}`;
  const row = meta ? `<div><div><span><span>${eta}</span></span><span><span>${fee}</span></span></div></div>` : '';
  return (
    `<li data-card="r-${i}"><div><div><a aria-hidden="true" href="${href}"><span></span></a></div>` +
    `<div><a data-test-id="venueCard.r-${i}" href="${href}"><div><div data-test-id="venue-title">Place ${i}</div></div></a>${row}</div></div></li>`
  );
};
const render = (n: number) => {
  document.body.innerHTML = `<ul>${Array.from({ length: n }, (_, i) => card(i)).join('')}</ul>`;
};
const cardEl = (i: number) => document.querySelector(`[data-card="r-${i}"]`)!;
const badgeText = (i: number) => cardEl(i).querySelector('[data-wuc="list-badge"]')?.shadowRoot?.textContent ?? null;
const badges = () => document.querySelectorAll('[data-wuc="list-badge"]');
const chipButton = () => document.querySelector('[data-wuc="list-chip"]')?.shadowRoot?.querySelector('button') ?? null;
const faded = () => [...document.querySelectorAll('[data-wuc-fade]')];

const away = (o: Partial<{ feeCents: number | null; eta: { minMinutes: number; maxMinutes: number } | null; delivering: boolean }> = {}) => ({
  delivering: true,
  eta: { minMinutes: 35, maxMinutes: 45 },
  feeCents: null as number | null,
  deal: undefined,
  id: 'u',
  name: 'U',
  url: 'https://www.ubereats.com/store/x/u',
  ...o,
});
const match = (o: Parameters<typeof away>[0] = {}, home: ListFacts | null = null): ListResult => ({
  kind: 'match',
  away: away(o),
  home,
});
const FASTER = (): ListResult => match({ eta: { minMinutes: 10, maxMinutes: 20 } }); // 25 min faster there
const ALSO = (): ListResult => match();

type Pending = { req: ListBadgesRequest; resolve(r: ListBadgesResponse): void; reject(e: unknown): void };

function harness(o: { url?: string; settings?: Settings | null; answer?: (req: ListBadgesRequest) => ListBadgesResponse | null; woltAddr?: { lat: number; lon: number } | null; theme?: () => 'light' | 'dark' } = {}) {
  const urlCbs: ((u: string) => void)[] = [];
  const themeCbs: (() => void)[] = [];
  const pageCbs: (() => void)[] = [];
  const sent: Pending[] = [];
  let settingsCb: ((s: Settings) => void) | null = null;
  let ioCb: ((v: Element[]) => void) | null = null;
  const watched = new Set<Element>();
  const health = { list: vi.fn() };
  const answer = o.answer ?? null;
  const settings = o.settings === undefined ? DEFAULT_SETTINGS : o.settings;
  startListBadges({
    app: 'wolt',
    doc: document,
    initialUrl: o.url ?? LIST,
    onUrlChange: (cb) => void urlCbs.push(cb),
    onPageChange: (cb) => void pageCbs.push(cb),
    send: (req) =>
      new Promise<ListBadgesResponse>((resolve, reject) => {
        const a = answer?.(req);
        if (a) return resolve(a);
        sent.push({ req, resolve, reject });
      }),
    settings: settings ? { load: async () => settings, onChange: (cb) => void (settingsCb = cb) } : null,
    lang: (): Lang => 'en',
    theme: o.theme ?? (() => 'light'),
    onThemeChange: (cb) => void themeCbs.push(cb),
    woltAddr: () => (o.woltAddr === undefined ? { lat: 52.46, lon: 13.32 } : o.woltAddr),
    observe: (cb) => {
      ioCb = cb;
      return {
        watch: (el) => void watched.add(el),
        disconnect: () => watched.clear(),
      };
    },
    health,
  });
  return {
    sent,
    health,
    watched,
    /** marks these cards visible (only the ones the controller watches fire) */
    show(...idx: number[]) {
      ioCb?.(idx.map(cardEl).filter((el) => watched.has(el)));
    },
    page() {
      for (const cb of pageCbs) cb();
    },
    go(url: string) {
      for (const cb of urlCbs) cb(url);
    },
    themeChanged() {
      for (const cb of themeCbs) cb();
    },
    setSettings(s: Settings) {
      settingsCb?.(s);
    },
    /** answers the oldest pending request */
    async reply(fn: (req: ListBadgesRequest) => ListBadgesResponse) {
      const p = sent.shift()!;
      p.resolve(fn(p.req));
      await vi.advanceTimersByTimeAsync(0);
    },
  };
}

const ok = (fn: (id: string) => ListResult = FASTER) => (req: ListBadgesRequest): ListBadgesResponse => ({
  kind: 'ok',
  awayComplete: true,
  final: true,
  results: Object.fromEntries(req.cards.map((c) => [c.id, fn(c.id)])),
});
/** An answer while Uber's feed is still loading: the given ids match, the rest wait as pending. */
const provisional = (matched: string[]) => (req: ListBadgesRequest): ListBadgesResponse => ({
  kind: 'ok',
  awayComplete: false,
  final: false,
  results: Object.fromEntries(req.cards.map((c) => [c.id, matched.includes(c.id) ? FASTER() : { kind: 'pending' as const }])),
});
const ids = (req: ListBadgesRequest) => req.cards.map((c) => c.id);

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '';
  document.head.innerHTML = '';
});
afterEach(() => {
  vi.useRealTimers();
});

const settle = () => vi.advanceTimersByTimeAsync(300);

describe('startListBadges', () => {
  it('only visible cards are requested', async () => {
    render(10);
    const h = harness();
    await settle();
    expect(h.watched.size).toBe(10);
    h.show(2, 5, 7);
    await settle();
    expect(h.sent).toHaveLength(1);
    expect(ids(h.sent[0]!.req)).toEqual(['r-2', 'r-5', 'r-7']);
    expect(h.sent[0]!.req).toMatchObject({ type: 'list-badges', home: 'wolt', woltAddr: { lat: 52.46, lon: 13.32 } });
    expect(h.sent[0]!.req.cards[0]).toEqual({ id: 'r-2', name: 'Place 2' });
    await h.reply(ok());
    expect(badgeText(2)).toContain('Uber Eats: 25 min faster');
    expect(badgeText(0)).toBeNull();
  });

  it("sends the page's language (from the URL, not the display setting) so Uber's deal text matches the page", async () => {
    render(3);
    const h = harness({ url: 'https://wolt.com/de/discovery' });
    await settle();
    h.show(0);
    await settle();
    expect(h.sent[0]!.req.lang).toBe('de'); // display language is 'en' in this harness
    await h.reply(ok());
    render(3);
    const e = harness({ url: 'https://wolt.com/en/discovery' });
    await settle();
    e.show(1);
    await settle();
    expect(e.sent.at(-1)!.req.lang).toBe('en');
  });

  it('scrolling 200 cards sends batches of at most 40, one at a time, each id once', async () => {
    render(200);
    const h = harness();
    await settle();
    const asked: string[] = [];
    for (let start = 0; start < 200; start += 25) {
      h.show(...Array.from({ length: 25 }, (_, i) => start + i));
      h.show(...Array.from({ length: 25 }, (_, i) => start + i)); // the same cards fire again
      await vi.advanceTimersByTimeAsync(100);
      expect(h.sent.length).toBeLessThanOrEqual(1);
    }
    while (h.sent.length || asked.length < 200) {
      await settle();
      if (!h.sent.length) break;
      expect(h.sent).toHaveLength(1);
      expect(h.sent[0]!.req.cards.length).toBeLessThanOrEqual(40);
      asked.push(...ids(h.sent[0]!.req));
      await h.reply(ok());
    }
    expect(asked).toHaveLength(200);
    expect(new Set(asked).size).toBe(200);
    // scrolling back up asks for nothing more
    h.show(0, 1, 2, 3);
    await settle();
    expect(h.sent).toHaveLength(0);
    expect(badges()).toHaveLength(200);
  });

  it('results are cached for 10 minutes across SPA navigation', async () => {
    render(3);
    const h = harness();
    await settle();
    h.show(0, 1, 2);
    await settle();
    await h.reply(ok());
    expect(badges()).toHaveLength(3);

    h.go(MENU);
    expect(badges()).toHaveLength(0);
    h.go(LIST);
    render(3);
    h.page();
    await settle();
    expect(badges()).toHaveLength(3);
    h.show(0, 1, 2);
    await settle();
    expect(h.sent).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(10 * 60_000 + 1);
    h.go(LIST2);
    render(3);
    h.page();
    await settle();
    h.show(0, 1, 2);
    await settle();
    expect(h.sent).toHaveLength(1);
    expect(ids(h.sent[0]!.req)).toEqual(['r-0', 'r-1', 'r-2']);
  });

  it('busy waits retryInMs (at least 30 s) before asking again', async () => {
    render(2);
    const h = harness();
    await settle();
    h.show(0, 1);
    await settle();
    await h.reply(() => ({ kind: 'busy', retryInMs: 5_000, endpoint: 'uber getFeedV1' }));
    await vi.advanceTimersByTimeAsync(29_000);
    expect(h.sent).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1_500);
    expect(h.sent).toHaveLength(1);
    expect(ids(h.sent[0]!.req)).toEqual(['r-0', 'r-1']);
    await h.reply(() => ({ kind: 'busy', retryInMs: 120_000, endpoint: 'wolt restaurants' }));
    await vi.advanceTimersByTimeAsync(110_000);
    expect(h.sent).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(11_000);
    expect(h.sent).toHaveLength(1);
  });

  it('error waits 30 s, then retries once, and a second error stops asking for this page visit', async () => {
    render(4);
    const h = harness();
    await settle();
    h.show(0, 1);
    await settle();
    await h.reply(() => ({ kind: 'error', failure: { cls: 'network' } }));
    await vi.advanceTimersByTimeAsync(29_000);
    expect(h.sent).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1_500);
    expect(h.sent).toHaveLength(1);
    await h.reply(() => ({ kind: 'error', failure: { cls: 'network' } }));
    h.show(2, 3);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(h.sent).toHaveLength(0);
  });

  it('a send that rejects counts as an error', async () => {
    render(1);
    const h = harness();
    await settle();
    h.show(0);
    await settle();
    h.sent.shift()!.reject(new Error('boom'));
    await vi.advanceTimersByTimeAsync(0);
    expect(h.health.list).toHaveBeenCalledWith('wolt', expect.objectContaining({ outcome: 'error', failure: { cls: 'no-answer' } }));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(h.sent).toHaveLength(1);
  });

  it('no-uber-address stops for this page visit', async () => {
    render(4);
    const h = harness();
    await settle();
    h.show(0, 1);
    await settle();
    await h.reply(() => ({ kind: 'no-uber-address' }));
    h.show(2, 3);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(h.sent).toHaveLength(0);
  });

  it('a URL change starts a new visit', async () => {
    render(4);
    const h = harness();
    await settle();
    h.show(0, 1);
    await settle();
    await h.reply(ok());
    chipButton()!.click();
    expect(faded().length).toBeGreaterThan(0);
    h.show(2);
    await settle();
    await h.reply(() => ({ kind: 'no-uber-address' }));

    h.go(LIST2);
    expect(chipButton()?.getAttribute('aria-pressed') ?? 'false').toBe('false');
    expect(faded()).toHaveLength(0);
    h.page();
    await settle();
    h.show(2, 3);
    await settle();
    expect(h.sent).toHaveLength(1);
    expect(ids(h.sent[0]!.req)).toEqual(['r-2', 'r-3']);
  });

  it('card facts override snapshot facts', async () => {
    document.body.innerHTML = card(0, '1,99 €');
    const h = harness();
    await settle();
    h.show(0);
    await settle();
    // the snapshot says home fee 0 and away fee 0; the card shows 1,99 € here
    await h.reply(ok(() => match({ feeCents: 0 }, { delivering: true, eta: null, feeCents: 0, deal: undefined })));
    expect(badgeText(0)).toContain('Uber Eats: free delivery');
  });

  it('snapshot facts fill what the card does not show', async () => {
    document.body.innerHTML = card(0, '', '', false);
    const h = harness();
    await settle();
    h.show(0);
    await settle();
    await h.reply(ok(() => match({ eta: { minMinutes: 10, maxMinutes: 20 } }, { delivering: true, eta: { minMinutes: 40, maxMinutes: 50 }, feeCents: null, deal: undefined })));
    expect(badgeText(0)).toContain('Uber Eats: 30 min faster');
  });

  it('turning badges off removes everything and stops requests', async () => {
    render(4);
    const h = harness();
    await settle();
    h.show(0, 1);
    await settle();
    await h.reply(ok());
    chipButton()!.click();
    expect(faded().length).toBeGreaterThan(0);
    h.show(2);
    await settle();
    expect(h.sent).toHaveLength(1);

    h.setSettings({ ...DEFAULT_SETTINGS, badges: false });
    expect(badges()).toHaveLength(0);
    expect(chipButton()).toBeNull();
    expect(faded()).toHaveLength(0);
    await h.reply(ok()); // the request already in flight is ignored
    expect(badges()).toHaveLength(0);
    h.show(3);
    h.page();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(h.sent).toHaveLength(0);

    h.setSettings({ ...DEFAULT_SETTINGS, badges: true });
    await settle();
    expect(badges().length).toBeGreaterThan(0);
  });

  it('settings off from the start shows nothing and asks nothing', async () => {
    render(2);
    const h = harness({ settings: { ...DEFAULT_SETTINGS, badges: false } });
    await settle();
    h.show(0, 1);
    await settle();
    expect(h.watched.size).toBe(0);
    expect(h.sent).toHaveLength(0);
  });

  it('leaving the list page clears badges, chip and fades', async () => {
    render(3);
    const h = harness();
    await settle();
    h.show(0, 1);
    await settle();
    await h.reply(ok());
    chipButton()!.click();
    h.go(MENU);
    expect(badges()).toHaveLength(0);
    expect(chipButton()).toBeNull();
    expect(faded()).toHaveLength(0);
    expect(h.watched.size).toBe(0);
  });

  it('a theme change re-renders badges and the chip in the new theme', async () => {
    render(2);
    let theme: 'light' | 'dark' = 'light';
    const h = harness({ theme: () => theme });
    await settle();
    h.show(0, 1);
    await settle();
    await h.reply(ok());
    const badgeHost = () => cardEl(0).querySelector<HTMLElement>('[data-wuc="list-badge"]')!;
    const chipHost = () => document.querySelector<HTMLElement>('[data-wuc="list-chip"]')!;
    expect(badgeHost().dataset.theme).toBe('light');
    expect(chipHost().dataset.theme).toBe('light');
    theme = 'dark';
    h.themeChanged();
    expect(badgeHost().dataset.theme).toBe('dark');
    expect(chipHost().dataset.theme).toBe('dark');
    expect(h.sent).toHaveLength(0);
  });

  it("a settings change on a menu page leaves the menu widget's fades alone", async () => {
    document.body.innerHTML = '<div data-wuc-fade="1">item</div>';
    document.head.innerHTML = '<style data-wuc="filter-style"></style>';
    const h = harness({ url: MENU });
    await settle();
    h.setSettings({ ...DEFAULT_SETTINGS, theme: 'dark' } as Settings);
    h.setSettings({ ...DEFAULT_SETTINGS, badges: false });
    expect(faded()).toHaveLength(1);
    expect(document.querySelector('style[data-wuc="filter-style"]')).not.toBeNull();
  });

  it('an answer that lands after a list-to-list navigation is shown on the new page', async () => {
    render(3);
    const h = harness();
    await settle();
    h.show(0, 1, 2);
    await settle();
    expect(h.sent).toHaveLength(1);
    h.go(LIST2); // same restaurants on the next list page
    await settle();
    h.show(0, 1, 2); // in flight: not asked again
    await settle();
    expect(h.sent).toHaveLength(1);
    await h.reply(ok());
    expect(badges()).toHaveLength(3);
    expect(chipButton()).not.toBeNull();
  });

  it('a menu page gets no list badges', async () => {
    render(3);
    const h = harness({ url: MENU });
    await settle();
    h.page();
    h.show(0, 1, 2);
    await settle();
    expect(h.watched.size).toBe(0);
    expect(h.sent).toHaveLength(0);
    expect(badges()).toHaveLength(0);
  });

  it('the chip appears after the first badge, counts better badges, and fades the rest when pressed', async () => {
    render(4);
    const h = harness();
    await settle();
    expect(chipButton()).toBeNull();
    h.show(0, 1, 2);
    await settle();
    await h.reply(ok((id) => (id === 'r-0' || id === 'r-1' ? FASTER() : ALSO())));
    expect(chipButton()!.textContent).toBe('Better on Uber Eats (2)');
    expect(chipButton()!.title).toBe("Fade restaurants that aren't better on Uber Eats");
    chipButton()!.click();
    expect(faded()).toEqual([cardEl(2), cardEl(3)]);
    // a card badged later follows the pressed state
    h.show(3);
    await settle();
    await h.reply(ok());
    expect(chipButton()!.textContent).toBe('Better on Uber Eats (3)');
    expect(faded()).toEqual([cardEl(2)]);
    chipButton()!.click();
    expect(faded()).toHaveLength(0);
  });

  it('counts each restaurant once when the same place shows on several cards', async () => {
    // Uber and Wolt show one place in several carousels; the chip counts places, not cards.
    document.body.innerHTML = [0, 1, 2].map(() => `<ul>${card(1)}</ul>`).join('') + `<ul>${card(2)}</ul>`;
    const h = harness();
    await settle();
    h.show(1, 2);
    await settle();
    await h.reply(ok());
    expect(badges()).toHaveLength(4);
    expect(chipButton()!.textContent).toBe('Better on Uber Eats (2)');
  });

  it('the chip fades while the page scrolls and comes back 500 ms after the last scroll', async () => {
    render(2);
    const h = harness();
    await settle();
    h.show(0);
    await settle();
    await h.reply(ok());
    const chipHost = () => document.querySelector<HTMLElement>('[data-wuc="list-chip"]')!;
    expect(chipHost().hasAttribute('data-scrolling')).toBe(false);
    window.dispatchEvent(new Event('scroll'));
    expect(chipHost().hasAttribute('data-scrolling')).toBe(true);
    await vi.advanceTimersByTimeAsync(300);
    window.dispatchEvent(new Event('scroll'));
    await vi.advanceTimersByTimeAsync(499);
    expect(chipHost().hasAttribute('data-scrolling')).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(chipHost().hasAttribute('data-scrolling')).toBe(false);
  });

  describe('while the other app is still loading (final: false)', () => {
    it('shows the matches at once and asks again after 3 s for the pending cards only', async () => {
      render(3);
      const h = harness();
      await settle();
      h.show(0, 1, 2);
      await settle();
      await h.reply(provisional(['r-0']));
      expect(badgeText(0)).toContain('Uber Eats: 25 min faster');
      expect(badgeText(1)).toBeNull(); // pending shows nothing, no "checking" state
      await vi.advanceTimersByTimeAsync(2_999);
      expect(h.sent).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(1);
      await settle();
      expect(h.sent).toHaveLength(1);
      // the provisional match is asked again too: it was worked out from part of the feed
      expect(ids(h.sent[0]!.req).sort()).toEqual(['r-0', 'r-1', 'r-2']);
      await h.reply(ok((id) => (id === 'r-0' ? FASTER() : id === 'r-1' ? ALSO() : { kind: 'none' })));
      expect(badgeText(0)).toContain('Uber Eats: 25 min faster');
      expect(badgeText(1)).toContain('Also on Uber Eats');
      expect(badgeText(2)).toContain('Only on Wolt');
    });

    it('a provisional match is not kept as fresh: the final answer replaces it', async () => {
      render(1);
      const h = harness();
      await settle();
      h.show(0);
      await settle();
      await h.reply(provisional(['r-0']));
      expect(badgeText(0)).toContain('Uber Eats: 25 min faster');
      await vi.advanceTimersByTimeAsync(3_000);
      await settle();
      expect(h.sent).toHaveLength(1);
      expect(ids(h.sent[0]!.req)).toEqual(['r-0']);
      // page 3 brought the nearer, delivering branch: a different answer
      await h.reply(ok(() => ALSO()));
      expect(badgeText(0)).toContain('Also on Uber Eats');
      await vi.advanceTimersByTimeAsync(60_000);
      expect(h.sent).toHaveLength(0);
    });

    it('scrolling a provisional match back into view asks for it again', async () => {
      render(2);
      const h = harness();
      await settle();
      h.show(0);
      await settle();
      await h.reply(provisional(['r-0']));
      h.show(0, 1);
      await settle();
      expect(h.sent).toHaveLength(1);
      expect(ids(h.sent[0]!.req).sort()).toEqual(['r-0', 'r-1']);
    });

    it('a final answer ends the asking', async () => {
      render(2);
      const h = harness();
      await settle();
      h.show(0, 1);
      await settle();
      await h.reply(ok());
      await vi.advanceTimersByTimeAsync(10_000);
      expect(h.sent).toHaveLength(0);
    });

    it('leaving the page stops the loop', async () => {
      render(2);
      const h = harness();
      await settle();
      h.show(0, 1);
      await settle();
      await h.reply(provisional([]));
      h.go(MENU);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(h.sent).toHaveLength(0);
    });

    it('a feed that stays incomplete stops being asked once its read is done (final), and never loops after', async () => {
      render(2);
      const h = harness();
      await settle();
      h.show(0, 1);
      await settle();
      await h.reply(provisional([]));
      for (let i = 0; i < 3; i++) {
        await vi.advanceTimersByTimeAsync(3_000);
        await settle();
        expect(h.sent).toHaveLength(1);
        await h.reply(provisional([]));
      }
      await vi.advanceTimersByTimeAsync(3_000);
      await settle();
      // max pages reached with more to come: done, so final; "unknown" is a real answer now
      await h.reply(ok(() => ({ kind: 'unknown' })));
      await vi.advanceTimersByTimeAsync(60_000);
      expect(h.sent).toHaveLength(0);
      h.show(0, 1); // scrolling back asks nothing either
      await settle();
      expect(h.sent).toHaveLength(0);
    });
  });

  it('records health once after the first good batch, after an error, and after busy as rate-limited with its endpoint', async () => {
    render(6);
    const h = harness();
    await settle();
    h.show(0, 1);
    await settle();
    await h.reply(ok());
    expect(h.health.list).toHaveBeenCalledTimes(1);
    expect(h.health.list).toHaveBeenLastCalledWith('wolt', { at: Date.now(), outcome: 'ok', badges: 2 });
    h.show(2);
    await settle();
    await h.reply(ok());
    expect(h.health.list).toHaveBeenCalledTimes(1);

    h.show(3);
    await settle();
    await h.reply(() => ({ kind: 'busy', retryInMs: 1000, endpoint: 'uber getFeedV1' }));
    expect(h.health.list).toHaveBeenLastCalledWith('wolt', {
      at: Date.now(),
      outcome: 'error',
      badges: 3,
      failure: { cls: 'rate-limited', endpoint: 'uber getFeedV1' },
    });
    await vi.advanceTimersByTimeAsync(30_000);
    await h.reply(() => ({ kind: 'error', failure: { cls: 'data-changed', endpoint: 'uber getFeedV1' } }));
    expect(h.health.list).toHaveBeenCalledTimes(3);
    expect(h.health.list).toHaveBeenLastCalledWith('wolt', expect.objectContaining({ outcome: 'error', failure: { cls: 'data-changed', endpoint: 'uber getFeedV1' } }));
  });

  it('no-uber-address is not recorded', async () => {
    render(1);
    const h = harness();
    await settle();
    h.show(0);
    await settle();
    await h.reply(() => ({ kind: 'no-uber-address' }));
    expect(h.health.list).not.toHaveBeenCalled();
  });

  it('cards rendered later are watched on the next page change', async () => {
    render(1);
    const h = harness();
    await settle();
    expect(h.watched.size).toBe(1);
    document.body.insertAdjacentHTML('beforeend', card(1));
    h.page();
    expect(h.watched.size).toBe(2);
  });
});
