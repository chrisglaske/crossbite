// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { mountPopup, type PopupDeps, type SavingsSummary } from '../../src/popup/page';
import { P } from '../../src/popup/strings';
import { DEFAULT_SETTINGS, type Settings } from '../../src/settings';
import type { TabAnswer } from '../../src/panel/tabAnswer';
import type { Lang } from '../../src/panel/strings';
import { starKey, type SideDeal, type Star } from '../../src/stars';
import type { UpdateState } from '../../src/updates';

const flush = () => new Promise((r) => setTimeout(r, 0));
const never = <T>() => new Promise<T>(() => {});
const NOW = new Date(2026, 11, 12, 12).getTime();

function setup(over: Partial<PopupDeps> = {}, settings: Partial<Settings> = {}) {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('lang');
  const calls: string[] = [];
  const deps: PopupDeps = {
    doc: document,
    settings: async () => ({ ...DEFAULT_SETTINGS, ...settings }),
    lastWoltLang: async () => undefined,
    activeTabUrl: async () => undefined,
    uiLang: 'en-US',
    prefersDark: false,
    now: () => NOW,
    tab: async () => ({ kind: 'elsewhere' }),
    savings: { load: async () => null },
    savingsUrl: 'chrome-extension://x/options.html#savings',
    stars: { list: async () => [], removeKey: async () => {} },
    updates: { running: '1.0.0', stored: async () => null, load: async () => null },
    openTab: async (url) => {
      calls.push(`open ${url}`);
    },
    openSettings: async () => {
      calls.push('settings');
    },
    close: () => calls.push('close'),
    ...over,
  };
  return { deps, calls };
}

const text = (sel: string) => document.querySelector(sel)?.textContent ?? '';
const click = (el: Element) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

const RESULT: TabAnswer = {
  kind: 'result',
  app: 'wolt',
  restaurant: 'Saiko Ramen',
  kicker: 'Your order, everything included',
  verdict: { text: 'Uber Eats is €4.10 cheaper', app: 'uber', appName: 'Uber Eats' },
  times: [
    { app: 'wolt', name: 'Wolt', text: '25–35 min', faster: true },
    { app: 'uber', name: 'Uber Eats', text: '30–40 min', faster: false },
  ],
};

describe('mountPopup: page, this tab, savings, settings', () => {
  it('renders every section while the tab and update check are still pending', async () => {
    const t = setup({ tab: never, updates: { running: '1.0.0', stored: async () => null, load: never } });
    void mountPopup(t.deps);
    await flush();
    expect(text('[data-tab]')).toContain(P.en.checkingTab);
    expect(document.querySelector('[data-saved]')).not.toBeNull();
    expect(document.querySelector('[data-yours]')).not.toBeNull();
    expect(document.querySelector('[data-settings]')).not.toBeNull();
    expect((document.querySelector('[data-update]') as HTMLElement).hidden).toBe(true);
  });

  it('announces sections that fill in late: this tab, saved and the update notice', async () => {
    const t = setup({ tab: never, updates: { running: '1.0.0', stored: async () => null, load: never } });
    void mountPopup(t.deps);
    await flush();
    const live = (el: Element | null | undefined) => el?.closest('[aria-live="polite"]');
    const tabLive = live(document.querySelector('[data-tab] .card p'));
    expect(tabLive).toBeTruthy();
    expect(tabLive!.textContent).toBe(P.en.checkingTab);
    expect(live(document.querySelector('[data-saved] .card p'))).toBeTruthy();
    // the update card's live wrapper is in the page from the start, so the card is announced when it appears
    const card = document.querySelector('[data-update]')!;
    expect(live(card)).toBe(card.parentElement);
    expect(live(card)!.closest('main')).toBeTruthy();
  });

  it('a rejected tab answer shows the reload hint', async () => {
    const t = setup({ tab: async () => Promise.reject(new Error('gone')) });
    await mountPopup(t.deps);
    expect(text('[data-tab]')).toContain(P.en.reload);
  });

  it('a message link opens in a new tab and closes the panel', async () => {
    const t = setup({
      tab: async () => ({
        kind: 'message',
        app: 'uber',
        lead: 'Uber Eats has no delivery address for you yet.',
        rest: ', then reload this page.',
        link: { href: 'https://www.ubereats.com/de', text: 'Set your address on Uber Eats' },
      }),
    });
    await mountPopup(t.deps);
    const a = document.querySelector('[data-tab] a')!;
    expect(a.textContent).toBe('Set your address on Uber Eats');
    click(a);
    await flush();
    expect(t.calls).toEqual(['open https://www.ubereats.com/de', 'close']);
  });

  it('closes after the open call settles even when it fails', async () => {
    const t = setup({ openSettings: async () => Promise.reject(new Error('no')) });
    await mountPopup(t.deps);
    click(document.querySelector('[data-settings]')!);
    await flush();
    expect(t.calls).toEqual(['close']);
  });

  it('sets language, theme and title', async () => {
    const t = setup({}, { lang: 'de', theme: 'dark' });
    await mountPopup(t.deps);
    expect(document.documentElement.lang).toBe('de');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(text('h1')).toBe('Crossbite');
    expect(document.title).toBe('Crossbite');
    expect(text('[data-tab]')).toContain(P.de.thisTab);
  });

  it('follows the last Wolt language on auto', async () => {
    const t = setup({ lastWoltLang: async () => 'de' });
    await mountPopup(t.deps);
    expect(document.documentElement.lang).toBe('de');
  });

  it('falls back to defaults when settings fail to load', async () => {
    const t = setup({ settings: async () => Promise.reject(new Error('x')), prefersDark: true });
    await mountPopup(t.deps);
    expect(document.documentElement.lang).toBe('en');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('orders the sections', async () => {
    const t = setup();
    await mountPopup(t.deps);
    const order = [...document.querySelectorAll('[data-update], [data-tab], [data-saved], [data-yours], [data-settings]')].map(
      (e) => [...e.attributes].find((a) => a.name.startsWith('data-'))!.name,
    );
    expect(order).toEqual(['data-settings', 'data-update', 'data-tab', 'data-saved', 'data-yours']);
    expect(document.querySelector('header [data-settings]')).not.toBeNull();
    expect(text('footer')).toContain(P.en.unofficial);
  });

  it('renders in the tab\'s language and asks the tab in it', async () => {
    const asked: Lang[] = [];
    const t = setup({
      activeTabUrl: async () => 'https://www.ubereats.com/de-en/store/mcdonalds/abc',
      lastWoltLang: async () => 'de',
      uiLang: 'de-DE',
      tab: async (lang) => {
        asked.push(lang);
        return { kind: 'elsewhere' };
      },
    });
    await mountPopup(t.deps);
    expect(document.documentElement.lang).toBe('en');
    expect(text('[data-tab]')).toContain(P.en.thisTab);
    expect(asked).toEqual(['en']);
  });

  it('a German Wolt tab gives German even after an English Wolt visit', async () => {
    const asked: Lang[] = [];
    const t = setup({
      activeTabUrl: async () => 'https://wolt.com/de/deu/berlin/restaurant/x',
      lastWoltLang: async () => 'en',
      tab: async (lang) => {
        asked.push(lang);
        return { kind: 'elsewhere' };
      },
    });
    await mountPopup(t.deps);
    expect(document.documentElement.lang).toBe('de');
    expect(asked).toEqual(['de']);
  });

  it('an unreadable active tab falls back to the last Wolt language', async () => {
    const t = setup({ activeTabUrl: async () => Promise.reject(new Error('x')), lastWoltLang: async () => 'de' });
    await mountPopup(t.deps);
    expect(document.documentElement.lang).toBe('de');
  });

  it('gear button in header with aria-label "Settings"/"Einstellungen" opens settings and closes', async () => {
    for (const [lang, label] of [['en', 'Settings'], ['de', 'Einstellungen']] as const) {
      const t = setup({}, { lang });
      await mountPopup(t.deps);
      const gear = document.querySelector<HTMLButtonElement>('header button[data-settings]')!;
      expect(gear).not.toBeNull();
      expect(gear.getAttribute('aria-label')).toBe(label);
      expect(gear.title).toBe(label);
      expect(gear.type).toBe('button');
      expect(gear.querySelector('svg')).not.toBeNull();
      expect(gear.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
      click(gear);
      await flush();
      expect(t.calls).toEqual(['settings', 'close']);
    }
  });

  it('footer has no Settings link', async () => {
    const t = setup();
    await mountPopup(t.deps);
    expect(document.querySelector('footer [data-settings]')).toBeNull();
    expect(document.querySelector('footer button')).toBeNull();
    expect(text('footer')).not.toContain(P.en.settings);
  });

  it('gear is in the first viewport with 5 stars and the update card', async () => {
    const stars = Array.from({ length: 5 }, (_, i) => star(i, i));
    const t = setup({
      stars: { list: async () => stars, removeKey: async () => {} },
      updates: { running: '1.0.0', stored: async () => UPD('1.1.0'), load: async () => null },
    });
    await mountPopup(t.deps);
    const main = document.querySelector('main')!;
    const header = main.firstElementChild!;
    expect(header.tagName).toBe('HEADER');
    expect(header.querySelector('[data-settings]')).not.toBeNull();
    const gear = document.querySelector('[data-settings]')!;
    // the gear comes before every star row and the update card in document order
    for (const el of document.querySelectorAll('[data-update], [data-star]')) {
      expect(gear.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(document.querySelectorAll('[data-star]')).toHaveLength(5);
    expect((document.querySelector('[data-update]') as HTMLElement).hidden).toBe(false);
  });

  it('shows "Checking this tab…" until the tab answers', async () => {
    let answer!: (a: TabAnswer) => void;
    const t = setup({ tab: () => new Promise((r) => (answer = r)) });
    const done = mountPopup(t.deps);
    await flush();
    expect(text('[data-tab]')).toContain(P.en.checkingTab);
    answer({ kind: 'elsewhere' });
    await done;
    expect(text('[data-tab]')).not.toContain(P.en.checkingTab);
    expect(text('[data-tab]')).toContain(P.en.elsewhere);
  });

  it.each<[TabAnswer, string]>([
    [{ kind: 'elsewhere' }, P.en.elsewhere],
    [{ kind: 'reload', app: 'wolt' }, P.en.reload],
    [{ kind: 'browse', app: 'wolt' }, P.en.browse('Uber Eats')],
    [{ kind: 'browse', app: 'uber' }, P.en.browse('Wolt')],
    [{ kind: 'loading', app: 'uber' }, P.en.loading('Wolt')],
  ])('shows the hint for %o', async (answer, hint) => {
    const t = setup({ tab: async () => answer });
    await mountPopup(t.deps);
    expect(text('[data-tab-body]')).toBe(hint);
  });

  it('shows a message with its lead in bold', async () => {
    const t = setup({ tab: async () => ({ kind: 'message', app: 'wolt', lead: 'Not on Uber Eats', rest: ' nearby.', link: null }) });
    await mountPopup(t.deps);
    expect(text('[data-tab] b')).toBe('Not on Uber Eats');
    expect(text('[data-tab-body]')).toBe('Not on Uber Eats nearby.');
  });

  it('shows the result: restaurant on app, kicker, verdict with the app name coloured, times', async () => {
    const t = setup({ tab: async () => RESULT });
    await mountPopup(t.deps);
    expect(text('[data-tab] h3')).toBe('Saiko Ramen on Wolt');
    expect(text('[data-kicker]')).toBe('Your order, everything included');
    expect(text('[data-verdict]')).toBe('Uber Eats is €4.10 cheaper');
    const app = document.querySelector('[data-verdict] span.app.uber')!;
    expect(app.textContent).toBe('Uber Eats');
    expect(text('[data-times]')).toBe('Wolt 25–35 min (faster) · Uber Eats 30–40 min');
    expect(text('[data-times] strong')).toBe('Wolt 25–35 min');
  });

  it('hides the verdict and times lines when the answer has none', async () => {
    const t = setup({ tab: async () => ({ ...RESULT, verdict: null, times: null }) as TabAnswer });
    await mountPopup(t.deps);
    expect(document.querySelector('[data-verdict]')).toBeNull();
    expect(document.querySelector('[data-times]')).toBeNull();
  });

  it('the faster time has a screen-reader word', async () => {
    const t = setup({ tab: async () => RESULT });
    await mountPopup(t.deps);
    expect(text('[data-times] .sr-only')).toBe(' (faster)');
    const d = setup({ tab: async () => RESULT }, { lang: 'de' });
    await mountPopup(d.deps);
    expect(text('[data-times] .sr-only')).toBe(' (schneller)');
  });

  it('asks the tab in the panel language', async () => {
    const tab = vi.fn(async (_lang: Lang): Promise<TabAnswer> => ({ kind: 'elsewhere' }));
    const t = setup({ tab }, { lang: 'de' });
    await mountPopup(t.deps);
    expect(tab).toHaveBeenCalledWith('de');
  });

  it('shows the savings empty state', async () => {
    const t = setup();
    await mountPopup(t.deps);
    expect(text('[data-saved]')).toContain(P.en.saved);
    expect(text('[data-saved]')).toContain(P.en.savedEmpty);
  });

  it('shows the empty state when savings fail to load', async () => {
    const t = setup({ savings: { load: async () => Promise.reject(new Error('x')) } });
    await mountPopup(t.deps);
    expect(text('[data-saved]')).toContain(P.en.savedEmpty);
  });

  it('shows a savings summary', async () => {
    const s: SavingsSummary = { totalCents: 4320, orders: 14, onCheaperApp: 9, since: new Date(2026, 8, 3).getTime() };
    const t = setup({ savings: { load: async () => s } });
    await mountPopup(t.deps);
    expect(text('[data-saved] .amount')).toBe('€43.20');
    expect(text('[data-saved]')).toContain('14 orders, 9 of them on the cheaper app');
    expect(text('[data-saved]')).toContain('since September');
    expect(text('[data-saved]')).not.toContain(P.en.savedEmpty);
    expect(text('[data-saved]')).not.toContain(P.en.paidMore);
  });

  it('adds the year to an older month and words a negative total', async () => {
    const s: SavingsSummary = { totalCents: -250, orders: 1, onCheaperApp: 0, since: new Date(2025, 9, 3).getTime() };
    const t = setup({ savings: { load: async () => s } });
    await mountPopup(t.deps);
    expect(text('[data-saved] .amount')).toBe('−€2.50');
    expect(text('[data-saved]')).toContain('since October 2025');
    expect(text('[data-saved]')).toContain('1 order, 0 of them on the cheaper app');
    expect(text('[data-saved]')).toContain(P.en.paidMore);
  });

  it('words the summary in German', async () => {
    const s: SavingsSummary = { totalCents: 4320, orders: 14, onCheaperApp: 9, since: new Date(2026, 8, 3).getTime() };
    const t = setup({ savings: { load: async () => s } }, { lang: 'de' });
    await mountPopup(t.deps);
    expect(text('[data-saved] .amount')).toBe('43,20 €');
    expect(text('[data-saved]')).toContain('seit September');
  });

  it('links a filled summary to the savings section in settings', async () => {
    const s: SavingsSummary = { totalCents: 4320, orders: 14, onCheaperApp: 9, since: new Date(2026, 8, 3).getTime() };
    const t = setup({ savings: { load: async () => s } });
    await mountPopup(t.deps);
    await flush();
    const link = document.querySelector<HTMLAnchorElement>('[data-saved] a[data-see-all]')!;
    expect(link.textContent).toBe(P.en.seeAll);
    expect(link.getAttribute('href')).toBe('chrome-extension://x/options.html#savings');
    click(link);
    await flush();
    expect(t.calls).toEqual(['open chrome-extension://x/options.html#savings', 'close']);
  });

  it('shows no See all link in the empty state', async () => {
    const t = setup();
    await mountPopup(t.deps);
    expect(document.querySelector('[data-see-all]')).toBeNull();
  });

  it('says See all in German', async () => {
    const s: SavingsSummary = { totalCents: 4320, orders: 14, onCheaperApp: 9, since: new Date(2026, 8, 3).getTime() };
    const t = setup({ savings: { load: async () => s } }, { lang: 'de' });
    await mountPopup(t.deps);
    expect(text('[data-saved] a[data-see-all]')).toBe('Alle ansehen');
  });

  it('words the empty state so pricier orders count too', () => {
    expect(P.en.savedEmpty).toBe(
      "Nothing counted yet. Compare your cart in Crossbite's card, then order as usual: what you saved, or paid extra, adds up here.",
    );
    expect(P.de.savedEmpty).toBe(
      'Noch nichts gezählt. Vergleiche deinen Warenkorb in der Crossbite-Karte und bestell wie gewohnt: Was du sparst oder mehr zahlst, wird hier zusammengezählt.',
    );
  });

  it('Settings opens the settings page and closes the panel', async () => {
    let settle!: () => void;
    const t = setup();
    t.deps.openSettings = () =>
      new Promise<void>((r) => {
        t.calls.push('settings');
        settle = r;
      });
    await mountPopup(t.deps);
    const btn = document.querySelector('[data-settings]')!;
    expect(btn.getAttribute('aria-label')).toBe(P.en.settings);
    click(btn);
    await flush();
    expect(t.calls).toEqual(['settings']);
    settle();
    await flush();
    expect(t.calls).toEqual(['settings', 'close']);
  });

  it('every control has a name and is reachable by Tab', async () => {
    const t = setup({
      tab: async () => ({ kind: 'message', app: 'uber', lead: 'a', rest: 'b', link: { href: 'https://www.ubereats.com/de', text: 'Set it' } }),
    });
    await mountPopup(t.deps);
    const controls = [...document.querySelectorAll<HTMLElement>('button, a')];
    expect(controls.length).toBeGreaterThan(0);
    for (const c of controls) {
      expect((c.textContent ?? '').trim() || c.getAttribute('aria-label')).toBeTruthy();
      expect(c.getAttribute('tabindex')).not.toBe('-1');
      if (c.tagName === 'A') expect(c.getAttribute('href')).toBeTruthy();
      if (c.tagName === 'BUTTON') expect(c.getAttribute('type')).toBe('button');
    }
  });
});

const DAY = 86_400_000;
const NONE: SideDeal = { cart: null, itemDeals: 0, freeDelivery: false };
const star = (n: number, seenAgo = 0, deals: { wolt?: SideDeal; uber?: SideDeal } = {}): Star => ({
  wolt: { slug: `place-${n}`, name: n === 1 ? 'Saiko Ramen' : `Place ${n}`, url: `https://wolt.com/de/deu/berlin/restaurant/place-${n}` },
  uber: { id: `uber-${n}`, name: `Uber place ${n}`, url: `https://www.ubereats.com/de/store/place-${n}/uber-${n}` },
  starredAt: NOW - 10 * DAY,
  seenAt: NOW - seenAgo,
  deals: { wolt: deals.wolt ?? NONE, uber: deals.uber ?? NONE },
});

function starSetup(initial: Star[], over: Partial<PopupDeps> = {}, settings: Partial<Settings> = {}) {
  let stored = [...initial];
  const removed: string[] = [];
  const t = setup(
    {
      stars: {
        list: async () => [...stored],
        removeKey: async (key) => {
          removed.push(key);
          stored = stored.filter((s) => starKey(s) !== key);
        },
      },
      ...over,
    },
    settings,
  );
  return { ...t, removed };
}

const rows = () => [...document.querySelectorAll<HTMLElement>('[data-yours] li[data-star]')];
const removeBtn = (i: number) => rows()[i]!.querySelector<HTMLButtonElement>('button[data-remove]')!;

const UPD = (version: string, ok = true): UpdateState => ({
  checkedAt: NOW,
  ok,
  latest: { version, pageUrl: `https://github.com/chrisglaske/crossbite/releases/tag/v${version}`, downloadUrl: `https://github.com/chrisglaske/crossbite/releases/download/v${version}/crossbite.zip` },
});

describe('mountPopup: your restaurants', () => {
  it('shows the empty list text', async () => {
    const t = starSetup([]);
    await mountPopup(t.deps);
    expect(text('[data-yours]')).toContain(P.en.yours);
    expect(text('[data-yours]')).toContain(P.en.yoursEmpty);
    expect(text('[data-yours]')).not.toContain(P.en.yoursNote);
  });

  it('lists stars newest seen first with name, both apps and when seen', async () => {
    const t = starSetup([
      star(1, 2 * DAY, { uber: { cart: { percent: 25, amountOffCents: null, minTotalCents: 2000 }, itemDeals: 0, freeDelivery: false } }),
      star(2, 0),
    ]);
    await mountPopup(t.deps);
    expect(rows().map((r) => r.getAttribute('data-star'))).toEqual(['place-2|uber-2', 'place-1|uber-1']);
    const second = rows()[1]!.textContent ?? '';
    expect(second).toContain('Saiko Ramen');
    expect(second).toContain('Wolt');
    expect(second).toContain('Uber Eats');
    expect(second).toContain('No deals');
    expect(second).toContain('25% off from €20');
    expect(second).toContain('Seen 2 days ago');
    expect(rows()[0]!.textContent).toContain('Seen today');
    expect(text('[data-yours]').split(P.en.yoursNote)).toHaveLength(2);
  });

  it('colours a side with a deal and mutes "No deals"', async () => {
    const t = starSetup([star(1, 0, { wolt: { cart: null, itemDeals: 0, freeDelivery: true } })]);
    await mountPopup(t.deps);
    const deals = [...rows()[0]!.querySelectorAll('.deal')];
    expect(deals[0]!.className).toContain('wolt');
    expect(deals[0]!.textContent).toBe('Free delivery');
    expect(deals[1]!.className).toContain('none');
    expect(deals[1]!.textContent).toBe('No deals');
  });

  it('app names open that restaurant in a new tab and close the panel', async () => {
    const s = star(1);
    const t = starSetup([s]);
    await mountPopup(t.deps);
    const links = [...rows()[0]!.querySelectorAll('a')];
    expect(links.map((a) => a.textContent)).toEqual(['Wolt', 'Uber Eats']);
    click(links[1]!);
    await flush();
    expect(t.calls).toEqual([`open ${s.uber.url}`, 'close']);
  });

  it('app links are named for screen readers', async () => {
    const t = starSetup([star(1)]);
    await mountPopup(t.deps);
    const links = [...rows()[0]!.querySelectorAll('a')];
    expect(links[0]!.getAttribute('aria-label')).toBe('Open Saiko Ramen on Wolt');
    expect(links[1]!.getAttribute('aria-label')).toBe('Open Saiko Ramen on Uber Eats');
  });

  it('Remove has a name with the restaurant', async () => {
    const t = starSetup([star(1)]);
    await mountPopup(t.deps);
    expect(removeBtn(0).textContent).toContain(P.en.remove);
    expect(removeBtn(0).getAttribute('aria-label')).toBe('Remove Saiko Ramen from your restaurants');
  });

  it('Remove removes the star and moves focus to the next row', async () => {
    const t = starSetup([star(1, 0), star(2, DAY), star(3, 2 * DAY)]);
    await mountPopup(t.deps);
    removeBtn(0).focus();
    click(removeBtn(0));
    await flush();
    expect(t.removed).toEqual(['place-1|uber-1']);
    expect(rows()).toHaveLength(2);
    expect(document.activeElement).toBe(removeBtn(0));
    expect(rows()[0]!.getAttribute('data-star')).toBe('place-2|uber-2');
  });

  it('removing the last row moves focus to the previous one, then to the heading', async () => {
    const t = starSetup([star(1, 0), star(2, DAY)]);
    await mountPopup(t.deps);
    click(removeBtn(1));
    await flush();
    expect(rows()).toHaveLength(1);
    expect(document.activeElement).toBe(removeBtn(0));
    click(removeBtn(0));
    await flush();
    expect(rows()).toHaveLength(0);
    const heading = document.querySelector('[data-yours] h2')!;
    expect(heading.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(heading);
    expect(text('[data-yours]')).toContain(P.en.yoursEmpty);
  });

  it('keeps the row when removing fails', async () => {
    const t = starSetup([star(1), star(2, DAY)], {});
    t.deps.stars.removeKey = async () => Promise.reject(new Error('quota'));
    await mountPopup(t.deps);
    click(removeBtn(0));
    await flush();
    expect(rows()).toHaveLength(2);
  });

  it('drops the removed row when re-listing fails after a removal', async () => {
    const t = starSetup([star(1), star(2, DAY)]);
    await mountPopup(t.deps);
    t.deps.stars.list = async () => Promise.reject(new Error('x'));
    click(removeBtn(0));
    await flush();
    expect(rows().map((r) => r.getAttribute('data-star'))).toEqual(['place-2|uber-2']);
    expect(document.activeElement).toBe(removeBtn(0));
  });

  it('shows the empty list text when stars fail to load', async () => {
    const t = starSetup([], { stars: { list: async () => Promise.reject(new Error('x')), removeKey: async () => {} } });
    await mountPopup(t.deps);
    expect(text('[data-yours]')).toContain(P.en.yoursEmpty);
  });

  it('words the list in German', async () => {
    const t = starSetup([star(1, DAY)], {}, { lang: 'de' });
    await mountPopup(t.deps);
    expect(text('[data-yours]')).toContain(P.de.yours);
    expect(rows()[0]!.textContent).toContain('Gestern gesehen');
    expect(rows()[0]!.textContent).toContain('Keine Angebote');
    expect(removeBtn(0).getAttribute('aria-label')).toBe('Saiko Ramen aus deinen Restaurants entfernen');
  });
});

describe('mountPopup: update notice', () => {
  it('shows no update card when up to date or unknown', async () => {
    for (const load of [async () => null, async () => UPD('1.0.0'), async () => UPD('0.9.0')]) {
      const t = setup({ updates: { running: '1.0.0', stored: async () => null, load } });
      await mountPopup(t.deps);
      const card = document.querySelector<HTMLElement>('[data-update]')!;
      expect(card.hidden).toBe(true);
      expect(card.textContent).toBe('');
    }
  });

  it('shows no card when the update check fails', async () => {
    const t = setup({ updates: { running: '1.0.0', stored: async () => null, load: async () => Promise.reject(new Error('offline')) } });
    await mountPopup(t.deps);
    expect(document.querySelector<HTMLElement>('[data-update]')!.hidden).toBe(true);
  });

  it('shows the update card first when a newer version is known', async () => {
    const t = setup({ updates: { running: '1.0.0', stored: async () => null, load: async () => UPD('1.0.1') } });
    await mountPopup(t.deps);
    const card = document.querySelector<HTMLElement>('[data-update]')!;
    expect(card.hidden).toBe(false);
    expect(card.parentElement!.previousElementSibling?.tagName).toBe('HEADER');
    expect(card.textContent).toContain('Update');
    expect(text('[data-update] .big')).toBe('Crossbite v1.0.1 is out');
    expect(card.textContent).toContain('You have v1.0.0');
  });

  it('the update card arrives late without moving focus or the other sections', async () => {
    let answer!: (s: UpdateState) => void;
    const t = starSetup([star(1)], { updates: { running: '1.0.0', stored: async () => null, load: () => new Promise((r) => (answer = r)) } });
    const done = mountPopup(t.deps);
    await flush();
    const tab = document.querySelector('[data-tab]');
    const yours = document.querySelector('[data-yours]');
    removeBtn(0).focus();
    const focused = document.activeElement;
    answer(UPD('1.0.1'));
    await done;
    const card = document.querySelector<HTMLElement>('[data-update]')!;
    expect(card.hidden).toBe(false);
    expect(card.parentElement!.previousElementSibling?.tagName).toBe('HEADER');
    expect(document.querySelector('[data-tab]')).toBe(tab);
    expect(document.querySelector('[data-yours]')).toBe(yours);
    expect(document.activeElement).toBe(focused);
  });

  it('shows the stored newer release at once, before the update check answers', async () => {
    const t = setup({ updates: { running: '1.0.0', stored: async () => UPD('1.0.1'), load: never } });
    void mountPopup(t.deps);
    await flush();
    const card = document.querySelector<HTMLElement>('[data-update]')!;
    expect(card.hidden).toBe(false);
    expect(text('[data-update] .big')).toBe('Crossbite v1.0.1 is out');
  });

  it('a check that finds the same release keeps the card and its focus', async () => {
    let answer!: (s: UpdateState) => void;
    const t = setup({ updates: { running: '1.0.0', stored: async () => UPD('1.0.1'), load: () => new Promise((r) => (answer = r)) } });
    const done = mountPopup(t.deps);
    await flush();
    const download = document.querySelector<HTMLButtonElement>('[data-update] button')!;
    download.focus();
    answer(UPD('1.0.1'));
    await done;
    expect(document.querySelector('[data-update] button')).toBe(download);
    expect(document.activeElement).toBe(download);
  });

  it('a check that finds an even newer release replaces the stored one', async () => {
    const t = setup({ updates: { running: '1.0.0', stored: async () => UPD('1.0.1'), load: async () => UPD('1.0.2') } });
    await mountPopup(t.deps);
    expect(text('[data-update] .big')).toBe('Crossbite v1.0.2 is out');
  });

  it('a failed stored read still lets the check fill the card', async () => {
    const t = setup({ updates: { running: '1.0.0', stored: async () => Promise.reject(new Error('gone')), load: async () => UPD('1.0.1') } });
    await mountPopup(t.deps);
    expect(text('[data-update] .big')).toBe('Crossbite v1.0.1 is out');
  });

  it('Download opens the zip and How to update opens settings', async () => {
    const u = UPD('1.0.1');
    const t = setup({ updates: { running: '1.0.0', stored: async () => null, load: async () => u } });
    await mountPopup(t.deps);
    const [download, howTo] = [...document.querySelectorAll<HTMLButtonElement>('[data-update] button')];
    expect(download!.textContent).toBe('Download v1.0.1');
    expect(howTo!.textContent).toBe(P.en.howTo);
    click(download!);
    await flush();
    expect(t.calls).toEqual([`open ${u.latest!.downloadUrl}`, 'close']);
    click(howTo!);
    await flush();
    expect(t.calls).toEqual([`open ${u.latest!.downloadUrl}`, 'close', 'settings', 'close']);
  });

  it('German update card', async () => {
    const t = setup({ updates: { running: '1.0.0', stored: async () => null, load: async () => UPD('1.0.1') } }, { lang: 'de' });
    await mountPopup(t.deps);
    expect(text('[data-update] .big')).toBe('Crossbite v1.0.1 ist da');
    expect(text('[data-update]')).toContain('Du hast v1.0.0');
    expect(text('[data-update]')).toContain('v1.0.1 herunterladen');
    expect(text('[data-update]')).toContain('So aktualisierst du');
  });

  it('every control in a full panel has a name and is reachable by Tab', async () => {
    const t = starSetup([star(1), star(2)], { updates: { running: '1.0.0', stored: async () => null, load: async () => UPD('1.0.1') } });
    await mountPopup(t.deps);
    for (const c of document.querySelectorAll<HTMLElement>('button, a')) {
      expect((c.textContent ?? '').trim() || c.getAttribute('aria-label')).toBeTruthy();
      expect(c.getAttribute('tabindex')).not.toBe('-1');
    }
  });
});
