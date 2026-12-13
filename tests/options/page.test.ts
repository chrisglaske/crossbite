// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { mountOptions, type OptionsDeps } from '../../src/options/page';
import { O } from '../../src/options/strings';
import { tryUrl, UBER_URL, type SetupStatus } from '../../src/options/setup';
import { DEFAULT_SETTINGS, type Settings } from '../../src/settings';
import type { UpdateState } from '../../src/updates';
import type { CheckRun } from '../../src/health/types';
import { buildReport } from '../../src/health/report';
import type { SavedOrder } from '../../src/savings';

const flush = () => new Promise((r) => setTimeout(r, 0));

function setup(over: Partial<OptionsDeps> = {}, status: SetupStatus = { address: true, signedIn: true }) {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('data-theme');
  const listeners: (() => void)[] = [];
  const saved: Settings[] = [];
  const opened: string[] = [];
  let stored: Settings = { ...DEFAULT_SETTINGS };
  const deps: OptionsDeps = {
    doc: document,
    welcome: false,
    settings: {
      load: async () => ({ ...stored }),
      save: async (s) => {
        stored = s;
        saved.push(s);
      },
    },
    setup: { check: async () => status, onChange: (cb) => listeners.push(cb) },
    lastWoltLang: async () => undefined,
    uiLang: 'en-US',
    prefersDark: false,
    openTab: (url) => opened.push(url),
    updates: { running: '0.2.0', updatedTo: null, load: async () => null, checkNow: async () => null, reload: () => {} },
    health: { run: async () => [], copy: async () => {}, meta: { version: '0.3.0', chrome: '131' } },
    savings: { list: async () => [], remove: async () => {}, forget: async () => {}, onChange: () => {}, download: () => {} },
    now: () => new Date(2026, 11, 12, 20).getTime(),
    hash: '',
    ...over,
  };
  return { deps, listeners, saved, opened };
}

const row = (name: RegExp) =>
  [...document.querySelectorAll<HTMLElement>('[data-row]')].find((r) => name.test(r.textContent ?? ''))!;
const radio = (group: string, label: string) =>
  [...document.querySelectorAll<HTMLInputElement>(`input[name="${group}"]`)].find((i) => i.closest('label')?.textContent?.trim() === label)!;

describe('mountOptions', () => {
  it('shows the welcome header only with welcome', async () => {
    const a = setup({ welcome: true });
    await mountOptions(a.deps);
    expect(document.querySelector('[data-welcome]')).not.toBeNull();
    const b = setup({ welcome: false });
    await mountOptions(b.deps);
    expect(document.querySelector('[data-welcome]')).toBeNull();
  });

  it('ticks the address row and hides its link when set', async () => {
    const t = setup({}, { address: true, signedIn: true });
    await mountOptions(t.deps);
    const r = row(/address/i);
    expect(r.querySelector('[data-mark]')!.getAttribute('aria-label')).toBe('Done');
    expect(r.querySelector('a')).toBeNull();
  });

  it('shows the Open Uber Eats link when not set and opens Uber Eats on click', async () => {
    const t = setup({}, { address: false, signedIn: false });
    await mountOptions(t.deps);
    const r = row(/address/i);
    expect(r.querySelector('[data-mark]')!.getAttribute('aria-label')).toBe('Not done');
    const link = r.querySelector('a')!;
    expect(link.textContent).toBe('Open Uber Eats to set it');
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(t.opened).toEqual([UBER_URL]);
  });

  it('hides the signed-in row when the status is unknown', async () => {
    const t = setup({}, { address: true, signedIn: null });
    await mountOptions(t.deps);
    expect(document.querySelectorAll('[data-row]')).toHaveLength(1);
  });

  it('updates the checklist when cookies change', async () => {
    let ok = false;
    const t = setup({ setup: { check: async () => ({ address: ok, signedIn: ok }), onChange: (cb) => listeners.push(cb) } });
    const listeners = t.listeners;
    await mountOptions(t.deps);
    expect(row(/address/i).querySelector('[data-mark]')!.getAttribute('aria-label')).toBe('Not done');
    ok = true;
    listeners.forEach((cb) => cb());
    await flush();
    expect(row(/address/i).querySelector('[data-mark]')!.getAttribute('aria-label')).toBe('Done');
  });

  it('still renders when the setup check or the last-language read rejects', async () => {
    const t = setup({
      setup: { check: () => Promise.reject(new Error('no cookies api')), onChange: () => {} },
      lastWoltLang: () => Promise.reject(new Error('no storage')),
    });
    await mountOptions(t.deps);
    expect(document.querySelector('[data-try]')).not.toBeNull();
    expect(row(/address/i).querySelector('[data-mark]')!.getAttribute('aria-label')).toBe('Not done');
  });

  it('an older cookie re-check finishing last does not overwrite the newer result', async () => {
    const pending: ((s: SetupStatus) => void)[] = [];
    let first = true;
    const check = () => {
      if (first) {
        first = false;
        return Promise.resolve({ address: false, signedIn: false });
      }
      return new Promise<SetupStatus>((r) => pending.push(r));
    };
    const t = setup({ setup: { check, onChange: (cb) => t.listeners.push(cb) } });
    await mountOptions(t.deps);
    t.listeners.forEach((cb) => cb()); // check A
    t.listeners.forEach((cb) => cb()); // check B
    pending[1]!({ address: true, signedIn: true }); // newer lands first
    await flush();
    pending[0]!({ address: false, signedIn: false }); // older lands last
    await flush();
    expect(row(/address/i).querySelector('[data-mark]')!.getAttribute('aria-label')).toBe('Done');
  });

  it('Try it opens the Wolt search in the page language', async () => {
    const t = setup({ lastWoltLang: async () => 'de' });
    await mountOptions(t.deps);
    document.querySelector<HTMLButtonElement>('[data-try]')!.click();
    expect(t.opened).toEqual([tryUrl('de')]);
  });

  it('saves a toggle immediately', async () => {
    const t = setup();
    await mountOptions(t.deps);
    const box = document.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(box.checked).toBe(true);
    box.click();
    await flush();
    expect(t.saved).toEqual([{ ...DEFAULT_SETTINGS, tags: false }]);
  });

  it('the badges checkbox reflects settings and saves on change', async () => {
    const t = setup({ settings: { load: async () => ({ ...DEFAULT_SETTINGS, badges: false }), save: async (s) => void t.saved.push(s) } });
    await mountOptions(t.deps);
    const box = document.querySelector<HTMLInputElement>('[data-focus="badges"]')!;
    expect(box.checked).toBe(false);
    expect(box.closest('label')!.textContent).toBe('Show badges on restaurant lists');
    box.click();
    await flush();
    expect(t.saved).toEqual([{ ...DEFAULT_SETTINGS, badges: true }]);
  });

  it('the card is headed On Wolt and Uber Eats, with tags then badges', async () => {
    const t = setup();
    await mountOptions(t.deps);
    const card = document.querySelector('[data-focus="badges"]')!.closest('section')!;
    expect(card.querySelector('h2')!.textContent).toBe('On Wolt and Uber Eats');
    expect([...card.querySelectorAll('input')].map((i) => i.getAttribute('data-focus'))).toEqual(['tags', 'badges']);
  });

  it('the card is headed Auf Wolt und Uber Eats in German', async () => {
    const t = setup({ settings: { load: async () => ({ ...DEFAULT_SETTINGS, lang: 'de' }), save: async () => {} } });
    await mountOptions(t.deps);
    const card = document.querySelector('[data-focus="badges"]')!.closest('section')!;
    expect(card.querySelector('h2')!.textContent).toBe('Auf Wolt und Uber Eats');
    expect(card.querySelectorAll('label')[1]!.textContent).toBe('Hinweise in Restaurantlisten zeigen');
  });

  it('shows the Crossbite brand: logo, name and the unofficial line', async () => {
    const t = setup();
    await mountOptions(t.deps);
    expect(document.querySelector('h1')!.textContent).toBe('Crossbite');
    expect(document.title).toBe('Crossbite');
    const logo = document.querySelector('header img[src="icons/icon-32.png"]')!;
    expect(logo.getAttribute('alt')).toBe('');
    expect(document.querySelector('footer')!.textContent).toContain(O.en.unofficial);
    radio('lang', 'Deutsch').click();
    await flush();
    expect(document.querySelector('footer')!.textContent).toContain(O.de.unofficial);
  });

  it('language choice re-renders the page', async () => {
    const t = setup();
    await mountOptions(t.deps);
    expect(document.querySelector('h2')!.textContent).toBe('Setup');
    radio('lang', 'Deutsch').click();
    await flush();
    expect(t.saved.at(-1)).toEqual({ ...DEFAULT_SETTINGS, lang: 'de' });
    expect(document.querySelector('h2')!.textContent).toBe('Einrichtung');
    expect(document.documentElement.lang).toBe('de');
    expect(radio('lang', 'Deutsch').checked).toBe(true);
  });

  it('keeps keyboard focus on the picked option after re-rendering', async () => {
    const t = setup();
    await mountOptions(t.deps);
    const dark = radio('theme', 'Dark');
    dark.focus();
    dark.click();
    await flush();
    expect(document.activeElement).toBe(radio('theme', 'Dark'));
    expect(document.activeElement).not.toBe(dark);
  });

  it('theme follows the setting', async () => {
    const t = setup({ prefersDark: true });
    await mountOptions(t.deps);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    radio('theme', 'Light').click();
    await flush();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(t.saved.at(-1)).toEqual({ ...DEFAULT_SETTINGS, theme: 'light' });
  });

  it('radio groups and the switch have accessible names', async () => {
    const t = setup();
    await mountOptions(t.deps);
    for (const name of ['lang', 'theme']) {
      const fs = document.querySelector(`input[name="${name}"]`)!.closest('fieldset')!;
      expect(fs.querySelector('legend')!.textContent!.trim()).not.toBe('');
    }
    const box = document.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(box.closest('label')!.textContent!.trim()).toBe("Show the other app's price on every item");
  });
});

const PAGE = 'https://github.com/chrisglaske/crossbite/releases/tag/v0.3.0';
const ZIP = 'https://github.com/chrisglaske/crossbite/releases/download/v0.3.0/crossbite-v0.3.0.zip';
const has = (v: string): UpdateState => ({ checkedAt: 1, ok: true, latest: { version: v, pageUrl: PAGE, downloadUrl: v === '0.3.0' ? ZIP : PAGE } });
const updates = (over: Partial<OptionsDeps['updates']> = {}): OptionsDeps['updates'] => ({
  running: '0.2.0', updatedTo: null, load: async () => null, checkNow: async () => null, reload: () => {}, ...over,
});
const button = (text: RegExp) => [...document.querySelectorAll<HTMLElement>('button, a')].find((b) => text.test(b.textContent ?? ''))!;
const click = (el: HTMLElement) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

describe('update notice', () => {
  it('shows the update card first when a newer release exists', async () => {
    const t = setup({ updates: updates({ load: async () => has('0.3.0') }) });
    await mountOptions(t.deps);
    await flush();
    const card = document.querySelector('[data-update]')!;
    expect(card).not.toBeNull();
    expect(document.querySelector('main section')).toBe(card);
    expect(card.textContent).toContain('Crossbite v0.3.0 is out');
    expect(card.textContent).toContain('You have v0.2.0');
    expect(document.querySelector('[data-uptodate]')).toBeNull();
  });

  it('Download opens the zip and Reload calls reload', async () => {
    const reload = vi.fn();
    const t = setup({ updates: updates({ load: async () => has('0.3.0'), reload }) });
    await mountOptions(t.deps);
    await flush();
    click(button(/Download v0\.3\.0/));
    expect(t.opened).toEqual([ZIP]);
    click(button(/Reload Crossbite/));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("What's new opens the release page", async () => {
    const t = setup({ updates: updates({ load: async () => has('0.3.0') }) });
    await mountOptions(t.deps);
    await flush();
    click(button(/What's new/));
    expect(t.opened).toEqual([PAGE]);
  });

  it('shows the up-to-date line otherwise', async () => {
    const t = setup({ updates: updates({ load: async () => has('0.2.0') }) });
    await mountOptions(t.deps);
    await flush();
    expect(document.querySelector('[data-update]')).toBeNull();
    expect(document.querySelector('[data-uptodate]')!.textContent).toContain("You're up to date (v0.2.0)");
  });

  it('Check now forces a check and shows a found update', async () => {
    const checkNow = vi.fn(async () => has('0.3.0'));
    const t = setup({ updates: updates({ checkNow }) });
    await mountOptions(t.deps);
    await flush();
    click(button(/Check now/));
    expect(document.querySelector('[data-uptodate]')!.textContent).toContain('Checking…');
    await flush();
    expect(checkNow).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[data-update]')).not.toBeNull();
  });

  it('shows Updated to vX after an update', async () => {
    const t = setup({ updates: updates({ running: '0.3.0', updatedTo: '0.3.0', load: async () => has('0.3.0') }) });
    await mountOptions(t.deps);
    await flush();
    const done = document.querySelector('[data-updated]')!;
    expect(done.textContent).toContain('Updated to v0.3.0');
    expect(done.textContent).toContain('Reload any open Wolt or Uber Eats tab');
    expect(document.querySelector('[data-update]')).toBeNull();
  });

  it('German strings', async () => {
    const t = setup({ lastWoltLang: async () => 'de', updates: updates({ load: async () => has('0.3.0') }) });
    await mountOptions(t.deps);
    await flush();
    expect(document.querySelector('[data-update]')!.textContent).toContain('Crossbite v0.3.0 ist da');
  });

  it('load failing says the check failed, not up to date', async () => {
    const t = setup({ updates: updates({ load: async () => { throw new Error('x'); } }) });
    await mountOptions(t.deps);
    await flush();
    const line = document.querySelector('[data-uptodate]')!.textContent!;
    expect(line).toContain("Couldn't check for updates (v0.2.0)");
    expect(line).not.toContain('up to date');
  });

  it('a failed check (rate limit, offline) says so', async () => {
    const failed: UpdateState = { checkedAt: 1, ok: false, latest: null };
    const t = setup({ updates: updates({ load: async () => failed, checkNow: async () => failed }) });
    await mountOptions(t.deps);
    await flush();
    expect(document.querySelector('[data-uptodate]')!.textContent).toContain("Couldn't check for updates (v0.2.0)");
    click(button(/Check now/));
    await flush();
    expect(document.querySelector('[data-uptodate]')!.textContent).toContain("Couldn't check for updates (v0.2.0)");
  });

  it('does not claim up to date before the first answer', async () => {
    const t = setup({ updates: updates({ load: () => new Promise(() => {}) }) });
    await mountOptions(t.deps);
    await flush();
    const line = document.querySelector('[data-uptodate]')!.textContent!;
    expect(line).toContain('Crossbite v0.2.0');
    expect(line).not.toContain('up to date');
  });

  it('German failed-check line', async () => {
    const t = setup({ lastWoltLang: async () => 'de', updates: updates({ load: async () => ({ checkedAt: 1, ok: false, latest: null }) }) });
    await mountOptions(t.deps);
    await flush();
    expect(document.querySelector('[data-uptodate]')!.textContent).toContain('Update-Prüfung gerade nicht möglich (v0.2.0)');
  });
});

describe('Is Crossbite working?', () => {
  const RUNS: CheckRun[] = [
    { id: 'wolt-menu', title: 'titleWoltMenu', result: { state: 'ok', text: { key: 'woltMenuOk', vars: { n: 48, name: 'Falafel Baba' } }, facts: { items: 48 } } },
    { id: 'uber-cart', title: 'titleUberCart', result: { state: 'problem', text: { key: 'cartDataChanged' }, failure: { cls: 'data-changed' } } },
    { id: 'checkout-note', title: 'titleCheckout', result: { state: 'warn', more: [{ key: 'checkoutUnreadable', vars: { app: 'Wolt' } }] } },
    { id: 'fees', title: 'titleFees', result: { state: 'not-yet', text: { key: 'feesCounts', vars: { w: 1, u: 0 } }, facts: { wolt: 1, uber: 0 } } },
  ];
  const OK_RUNS: CheckRun[] = [{ id: 'wolt-menu', title: 'titleWoltMenu', result: { state: 'ok' } }];

  function deferred<T>() {
    let resolve!: (v: T) => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }
  function withHealth(run: () => Promise<CheckRun[]>, copy: (t: string) => Promise<void> = async () => {}, over: Partial<OptionsDeps> = {}, status?: SetupStatus) {
    const runFn = vi.fn(run);
    const copyFn = vi.fn(copy);
    const t = setup({ health: { run: runFn, copy: copyFn, meta: { version: '0.3.0', chrome: '131' } }, ...over }, status);
    return { ...t, run: runFn, copy: copyFn };
  }
  const hrow = (id: string) => document.querySelector<HTMLElement>(`[data-health-row="${id}"]`)!;
  const live = () => document.querySelector<HTMLElement>('[data-health-live]')!;
  const btn = (focus: string) => document.querySelector<HTMLElement>(`[data-focus="${focus}"]`)!;
  const click = (el: HTMLElement) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

  const FEES_NOT_YET: CheckRun[] = [
    { id: 'fees', title: 'titleFees', result: { state: 'not-yet', text: { key: 'feesCounts', vars: { w: 0, u: 0 } }, more: [{ key: 'feesEstimate', vars: { app: 'Wolt' } }] } },
  ];
  const styleText = () => [...document.head.querySelectorAll('style')].map((s) => s.textContent).join('\n');

  it('ends the fees counts with a full stop before the estimate sentence', async () => {
    const t = withHealth(async () => FEES_NOT_YET);
    await mountOptions(t.deps);
    await flush();
    expect(hrow('fees').querySelector('.detail')!.textContent).toBe('Wolt: not yet · Uber Eats: not yet. Until Crossbite sees a checkout on Wolt, its fees there are estimates (≈).');
  });
  it('ends the German fees counts with a full stop too', async () => {
    const t = withHealth(async () => FEES_NOT_YET, undefined, { lastWoltLang: async () => 'de' });
    await mountOptions(t.deps);
    await flush();
    expect(hrow('fees').querySelector('.detail')!.textContent).toBe('Wolt: noch nicht · Uber Eats: noch nicht. Bis Crossbite eine Kasse bei Wolt sieht, sind die Gebühren dort geschätzt (≈).');
  });
  it('does not double a full stop that is already there', async () => {
    const t = withHealth(async () => RUNS);
    await mountOptions(t.deps);
    await flush();
    expect(hrow('checkout-note').querySelector('.detail')!.textContent).not.toContain('..');
  });
  it('puts the health rows in their own wrapper so the last one has no rule', async () => {
    const t = withHealth(async () => RUNS);
    await mountOptions(t.deps);
    await flush();
    const rows = document.querySelector('[data-health] .hrows')!;
    expect(rows.lastElementChild!.getAttribute('data-health-row')).toBe('fees');
    expect(styleText()).toContain('.hrow:last-child { border-bottom: 0; }');
    expect(styleText()).not.toContain('.hrow:last-of-type');
  });

  it('shows a row per check with a labelled mark and its sentence', async () => {
    const t = withHealth(async () => RUNS);
    await mountOptions(t.deps);
    await flush();
    expect(hrow('wolt-menu').textContent).toContain('Wolt menus and prices');
    expect(hrow('wolt-menu').textContent).toContain('Read 48 items at Falafel Baba');
    expect(hrow('wolt-menu').querySelector('[data-mark]')!.getAttribute('aria-label')).toBe('Works');
    expect(hrow('uber-cart').querySelector('[data-mark]')!.getAttribute('aria-label')).toBe('Problem');
    expect(hrow('uber-cart').querySelector('[data-mark]')!.getAttribute('role')).toBe('img');
    expect(hrow('checkout-note').querySelector('[data-mark]')!.getAttribute('aria-label')).toBe('Heads-up');
    expect(hrow('checkout-note').textContent).toContain("Crossbite couldn't read your last Wolt checkout");
    expect(hrow('fees').querySelector('[data-mark]')!.getAttribute('aria-label')).toBe('Not checked yet');
    expect(hrow('fees').textContent).toContain('Wolt: 1 checkout · Uber Eats: not yet');
    expect(document.querySelectorAll('[data-health] [data-row]')).toHaveLength(0);
  });

  it('words relative times from agoMs', async () => {
    const t = withHealth(async () => [
      { id: 'compare-wolt', title: 'titleCompareWolt', result: { state: 'ok', text: { key: 'compareOk', vars: { agoMs: 5 * 60_000, name: 'X' } } } },
    ]);
    await mountOptions(t.deps);
    await flush();
    expect(hrow('compare-wolt').textContent).toContain('Worked 5 minutes ago at X.');
  });

  it('announces checking and then the number of problems', async () => {
    const d = deferred<CheckRun[]>();
    const t = withHealth(() => d.promise);
    await mountOptions(t.deps);
    expect(live().textContent).toBe('Checking…');
    expect(live().getAttribute('aria-live')).toBe('polite');
    d.resolve(RUNS);
    await flush();
    expect(live().textContent).toBe('1 problem found.');
    expect(document.querySelector('[data-health]')!.textContent).toContain('Checked just now');
    const t2 = withHealth(async () => OK_RUNS);
    await mountOptions(t2.deps);
    await flush();
    expect(live().textContent).toBe('All checks passed.');
  });

  it('keeps the live region outside main across re-renders', async () => {
    const d = deferred<CheckRun[]>();
    const t = withHealth(() => d.promise);
    await mountOptions(t.deps);
    const region = live();
    const removed: Node[] = [];
    const mo = new MutationObserver((recs) => recs.forEach((r) => removed.push(...r.removedNodes)));
    mo.observe(document.body, { childList: true });
    const tags = document.querySelector<HTMLInputElement>('[data-focus="tags"]')!;
    tags.click();
    d.resolve(RUNS);
    await flush();
    mo.disconnect();
    expect(live()).toBe(region);
    expect(region.isConnected).toBe(true);
    expect(region.closest('main')).toBeNull();
    expect(removed).not.toContain(region);
    expect(document.querySelectorAll('main')).toHaveLength(1);
  });

  it('keeps Copy report disabled until the first run ends', async () => {
    const d = deferred<CheckRun[]>();
    const t = withHealth(() => d.promise);
    await mountOptions(t.deps);
    expect(btn('health-copy').getAttribute('aria-disabled')).toBe('true');
    click(btn('health-copy'));
    await flush();
    expect(t.copy).not.toHaveBeenCalled();
    d.resolve(RUNS);
    await flush();
    expect(btn('health-copy').hasAttribute('aria-disabled')).toBe(false);
  });

  it('ignores Check again clicks while a run is in flight', async () => {
    const d = deferred<CheckRun[]>();
    const t = withHealth(() => d.promise);
    await mountOptions(t.deps);
    click(btn('health-again'));
    click(btn('health-again'));
    expect(t.run).toHaveBeenCalledTimes(1);
  });

  it('Check again reruns and is aria-disabled while running', async () => {
    const second = deferred<CheckRun[]>();
    let n = 0;
    const t = withHealth(() => (n++ === 0 ? Promise.resolve(RUNS) : second.promise));
    await mountOptions(t.deps);
    await flush();
    btn('health-again').focus();
    click(btn('health-again'));
    expect(btn('health-again').getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement?.getAttribute('data-focus')).toBe('health-again');
    expect(live().textContent).toBe('Checking…');
    // previous results stay visible while running
    expect(hrow('wolt-menu')).not.toBeNull();
    second.resolve(OK_RUNS);
    await flush();
    expect(btn('health-again').hasAttribute('aria-disabled')).toBe(false);
    expect(t.run).toHaveBeenCalledTimes(2);
  });

  it('keeps the previous results when a run rejects', async () => {
    let n = 0;
    const t = withHealth(() => (n++ === 0 ? Promise.resolve(RUNS) : Promise.reject(new Error('x'))));
    await mountOptions(t.deps);
    await flush();
    click(btn('health-again'));
    await flush();
    expect(hrow('uber-cart')).not.toBeNull();
    expect(btn('health-again').hasAttribute('aria-disabled')).toBe(false);
  });

  it('ignores a run that finishes after a newer one', async () => {
    const a = deferred<CheckRun[]>();
    const b = deferred<CheckRun[]>();
    let n = 0;
    const t = withHealth(() => (n++ === 0 ? a.promise : b.promise), undefined, {}, { address: true, signedIn: true });
    let signedIn = true;
    t.deps.setup = { check: async () => ({ address: true, signedIn }), onChange: (cb) => t.listeners.push(cb) };
    await mountOptions(t.deps);
    signedIn = false; // a Setup change starts run B while A is still in flight
    t.listeners.forEach((cb) => cb());
    await flush();
    expect(t.run).toHaveBeenCalledTimes(2);
    b.resolve(OK_RUNS);
    await flush();
    a.resolve(RUNS);
    await flush();
    expect(hrow('uber-cart')).toBeNull();
    expect(hrow('wolt-menu').querySelector('[data-mark]')!.getAttribute('aria-label')).toBe('Works');
  });

  it('copies the report and confirms it', async () => {
    const t = withHealth(async () => RUNS);
    await mountOptions(t.deps);
    await flush();
    click(btn('health-copy'));
    await flush();
    expect(t.copy).toHaveBeenCalledWith(buildReport(RUNS, { version: '0.3.0', chrome: '131', lang: 'en' }));
    expect(live().textContent).toBe('Report copied. It has no addresses, names or order details.');
  });

  it('shows the report in a selectable box when copying fails', async () => {
    const t = withHealth(async () => RUNS, async () => {
      throw new Error('denied');
    });
    await mountOptions(t.deps);
    await flush();
    click(btn('health-copy'));
    await flush();
    const box = document.querySelector<HTMLTextAreaElement>('textarea[data-health-report]')!;
    expect(box.readOnly).toBe(true);
    expect(box.value).toBe(buildReport(RUNS, { version: '0.3.0', chrome: '131', lang: 'en' }));
    expect(document.querySelector('[data-health]')!.textContent).toContain("Couldn't copy. Select the report below and copy it.");
  });

  it('shows a visible confirmation when the copy works', async () => {
    const t = withHealth(async () => RUNS);
    await mountOptions(t.deps);
    await flush();
    click(btn('health-copy'));
    await flush();
    const shown = document.querySelector<HTMLElement>('[data-health-copied]')!;
    expect(shown.textContent).toBe('Report copied. It has no addresses, names or order details.');
    expect(shown.closest('main')).not.toBeNull(); // on the page, not only in the screen-reader live region
    click(btn('health-again'));
    expect(document.querySelector('[data-health-copied]')).toBeNull(); // gone once the results may change
  });

  it('drops an out-of-date report box when the checks run again', async () => {
    let n = 0;
    const t = withHealth(() => Promise.resolve(n++ === 0 ? RUNS : OK_RUNS), async () => {
      throw new Error('denied');
    });
    await mountOptions(t.deps);
    await flush();
    click(btn('health-copy'));
    await flush();
    expect(document.querySelector('textarea[data-health-report]')).not.toBeNull();
    click(btn('health-again'));
    expect(document.querySelector('textarea[data-health-report]')).toBeNull();
    expect(document.querySelector('[data-health]')!.textContent).not.toContain("Couldn't copy");
    await flush();
    expect(document.querySelector('textarea[data-health-report]')).toBeNull();
    click(btn('health-copy'));
    await flush();
    expect(document.querySelector<HTMLTextAreaElement>('textarea[data-health-report]')!.value).toBe(
      buildReport(OK_RUNS, { version: '0.3.0', chrome: '131', lang: 'en' }),
    );
  });

  it('keeps focus and the selection in the report box across a re-render', async () => {
    const t = withHealth(async () => RUNS, async () => {
      throw new Error('denied');
    });
    await mountOptions(t.deps);
    await flush();
    click(btn('health-copy'));
    await flush();
    const box = document.querySelector<HTMLTextAreaElement>('textarea[data-health-report]')!;
    expect(document.activeElement).toBe(box);
    expect([box.selectionStart, box.selectionEnd]).toEqual([0, box.value.length]);
    box.setSelectionRange(2, 7);
    radio('theme', 'Dark').dispatchEvent(new Event('change')); // any re-render, with the box still focused
    const third = document.querySelector<HTMLTextAreaElement>('textarea[data-health-report]')!;
    expect(document.activeElement).toBe(third);
    expect([third.selectionStart, third.selectionEnd]).toEqual([2, 7]);
  });

  it('opens GitHub issues', async () => {
    const t = withHealth(async () => RUNS);
    await mountOptions(t.deps);
    click(btn('health-issues'));
    expect(t.opened).toEqual(['https://github.com/chrisglaske/crossbite/issues']);
  });

  it('renders the Uber link for a problem with link uber', async () => {
    const t = withHealth(async () => [
      { id: 'uber-account', title: 'titleUberAccount', result: { state: 'problem', text: { key: 'signedOut' }, failure: { cls: 'signed-out' }, link: 'uber' } },
    ]);
    await mountOptions(t.deps);
    await flush();
    const a = hrow('uber-account').querySelector<HTMLElement>('[data-focus="health-uber"]')!;
    expect(a.textContent).toBe('Open Uber Eats');
    click(a);
    expect(t.opened).toEqual([UBER_URL]);
  });

  it('speaks German', async () => {
    const t = withHealth(async () => RUNS, undefined, { settings: { load: async () => ({ ...DEFAULT_SETTINGS, lang: 'de' }), save: async () => {} } });
    await mountOptions(t.deps);
    await flush();
    const section = document.querySelector('[data-health]')!;
    expect(section.querySelector('h2')!.textContent).toBe('Funktioniert Crossbite?');
    expect(btn('health-again').textContent).toBe('Erneut prüfen');
    expect(live().textContent).toBe('1 Problem gefunden.');
    expect(hrow('fees').textContent).toContain('Wolt: 1 Kasse · Uber Eats: noch nicht');
  });

  it('drops the spoken summary when the language changes, so it is never left in the old language', async () => {
    const t = withHealth(async () => RUNS);
    await mountOptions(t.deps);
    await flush();
    expect(live().textContent).toBe('1 problem found.');
    radio('lang', 'Deutsch').click();
    expect(live().textContent).not.toBe('1 problem found.');
    expect(live().textContent).toBe('');
    btn('health-again').click();
    await flush();
    expect(live().textContent).toBe('1 Problem gefunden.');
  });

  it('reruns the checks when a cookie change flips the Setup status', async () => {
    let s: SetupStatus = { address: true, signedIn: true };
    const t = withHealth(async () => RUNS);
    t.deps.setup = { check: async () => s, onChange: (cb) => t.listeners.push(cb) };
    await mountOptions(t.deps);
    await flush();
    s = { address: false, signedIn: true };
    t.listeners.forEach((cb) => cb());
    await flush();
    expect(t.run).toHaveBeenCalledTimes(2);
  });

  it('does not rerun the checks when a cookie change leaves the Setup status the same', async () => {
    const t = withHealth(async () => RUNS);
    await mountOptions(t.deps);
    await flush();
    for (let i = 0; i < 3; i++) {
      t.listeners.forEach((cb) => cb());
      await flush();
    }
    expect(t.run).toHaveBeenCalledTimes(1);
  });

  it('renders the page before the checks answer', async () => {
    const t = withHealth(() => new Promise(() => {}));
    await mountOptions(t.deps);
    const section = document.querySelector('[data-health]')!;
    expect(section).not.toBeNull();
    expect(section.textContent).toContain('Checking…');
    expect(document.querySelector('[data-try]')).not.toBeNull();
  });

  it('places the section right after Your savings', async () => {
    const t = withHealth(async () => RUNS);
    await mountOptions(t.deps);
    expect(document.querySelector('[data-savings]')!.nextElementSibling!.hasAttribute('data-health')).toBe(true);
  });
});

describe('Your savings', () => {
  const NOW = new Date(2026, 11, 12, 20).getTime();
  let seq = 0;
  function order(over: Partial<SavedOrder> = {}): SavedOrder {
    seq += 1;
    return {
      key: `wolt:${seq.toString(16).padStart(16, '0')}`,
      app: 'wolt',
      restaurant: `Place ${seq}`,
      paidCents: 2000,
      savingCents: 100,
      otherCents: 2100,
      basis: 'all-in',
      exact: true,
      approx: false,
      at: NOW - seq * 3_600_000,
      ...over,
    };
  }
  /** newest first, like the store */
  const many = (n: number) => Array.from({ length: n }, () => order()).sort((a, b) => b.at - a.at);

  function withSavings(initial: SavedOrder[], over: Partial<OptionsDeps> = {}) {
    let stored = [...initial];
    const calls: string[] = [];
    const downloads: [string, string][] = [];
    const changes: (() => void)[] = [];
    const t = setup({
      savings: {
        list: async () => [...stored],
        remove: async (key) => {
          calls.push(`remove ${key}`);
          stored = stored.filter((o) => o.key !== key);
        },
        forget: async () => {
          calls.push('forget');
          stored = [];
        },
        onChange: (cb) => changes.push(cb),
        download: (name, text) => downloads.push([name, text]),
      },
      ...over,
    });
    return { ...t, calls, downloads, changes, set: (next: SavedOrder[]) => (stored = next) };
  }
  const card = () => document.querySelector<HTMLElement>('[data-savings]')!;
  const btn = (focus: string) => document.querySelector<HTMLElement>(`[data-focus="${focus}"]`)!;
  const click = (el: HTMLElement) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const live = () => document.querySelector<HTMLElement>('[data-health-live]')!;
  const rows = () => [...document.querySelectorAll<HTMLElement>('ul[data-orders] > li')];
  const heading = () => card().querySelector<HTMLElement>('h2')!;

  it('places Your savings after Setup and before Is Crossbite working?', async () => {
    const t = withSavings([]);
    await mountOptions(t.deps);
    await flush();
    const setupCard = document.querySelector('[data-try]')!.closest('section')!;
    expect(setupCard.nextElementSibling).toBe(card());
    expect(card().nextElementSibling!.hasAttribute('data-health')).toBe(true);
  });

  it('focuses the savings heading when opened with #savings', async () => {
    const t = withSavings([order()], { hash: '#savings' });
    await mountOptions(t.deps);
    await flush();
    expect(document.activeElement).toBe(heading());
  });

  it('leaves focus alone without the hash', async () => {
    const t = withSavings([order()]);
    await mountOptions(t.deps);
    await flush();
    expect(document.activeElement).not.toBe(heading());
  });

  it('removes an order, announces it and moves focus to the next Remove', async () => {
    const list = many(3);
    const t = withSavings(list);
    await mountOptions(t.deps);
    await flush();
    click(btn(`remove-${list[0]!.key}`));
    await flush();
    expect(t.calls).toEqual([`remove ${list[0]!.key}`]);
    expect(rows().map((r) => r.getAttribute('data-order'))).toEqual([list[1]!.key, list[2]!.key]);
    expect(live().textContent).toBe(O.en.orderRemoved);
    expect(document.activeElement).toBe(btn(`remove-${list[1]!.key}`));
  });

  it('moves focus to the previous Remove after removing the bottom row', async () => {
    const list = many(2);
    const t = withSavings(list);
    await mountOptions(t.deps);
    await flush();
    click(btn(`remove-${list[1]!.key}`));
    await flush();
    expect(document.activeElement).toBe(btn(`remove-${list[0]!.key}`));
  });

  it('moves focus to the heading after removing the only order', async () => {
    const list = many(1);
    const t = withSavings(list);
    await mountOptions(t.deps);
    await flush();
    click(btn(`remove-${list[0]!.key}`));
    await flush();
    expect(card().textContent).toContain(O.en.savingsEmpty);
    expect(document.activeElement).toBe(heading());
  });

  it('keeps the row when removing fails', async () => {
    const list = many(2);
    const t = withSavings(list);
    t.deps.savings.remove = async () => Promise.reject(new Error('quota'));
    await mountOptions(t.deps);
    await flush();
    click(btn(`remove-${list[0]!.key}`));
    await flush();
    expect(rows()).toHaveLength(2);
    expect(live().textContent).not.toBe(O.en.orderRemoved);
  });

  it('does not flash the empty state while the orders load', async () => {
    const t = withSavings([], { savings: { list: () => new Promise(() => {}), remove: async () => {}, forget: async () => {}, onChange: () => {}, download: () => {} } });
    await mountOptions(t.deps);
    await flush();
    expect(card().textContent).toContain(O.en.savingsIntro);
    expect(card().textContent).not.toContain(O.en.savingsEmpty);
  });

  it('shows 20 more and focuses the first new Remove', async () => {
    const list = many(45);
    const t = withSavings(list);
    await mountOptions(t.deps);
    await flush();
    expect(rows()).toHaveLength(20);
    click(btn('savings-more'));
    await flush();
    expect(rows()).toHaveLength(40);
    expect(document.activeElement).toBe(btn(`remove-${list[20]!.key}`));
  });

  it('exports the CSV in the page language through download()', async () => {
    const t = withSavings(many(2));
    await mountOptions(t.deps);
    await flush();
    click(btn('savings-export'));
    expect(t.downloads).toHaveLength(1);
    expect(t.downloads[0]![0]).toBe('crossbite-savings-2026-12-12.csv');
    expect(t.downloads[0]![1].startsWith('\uFEFFdate,app,')).toBe(true);
  });

  it('exports in German with the German header', async () => {
    const t = withSavings(many(1));
    t.deps.settings.load = async () => ({ ...DEFAULT_SETTINGS, lang: 'de' });
    await mountOptions(t.deps);
    await flush();
    click(btn('savings-export'));
    expect(t.downloads[0]![1].startsWith('\uFEFFDatum;App;')).toBe(true);
  });

  it('asks before forgetting, in the page, with focus on Keep', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => true);
    const t = withSavings(many(3));
    await mountOptions(t.deps);
    await flush();
    click(btn('savings-forget'));
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(card().textContent).toContain(O.en.forgetAsk(3));
    expect(document.activeElement).toBe(btn('forget-no'));
    // Escape on the confirm row closes it and returns to Forget everything
    document.querySelector('[data-confirm]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('[data-confirm]')).toBeNull();
    expect(document.activeElement).toBe(btn('savings-forget'));
    // Keep does the same
    click(btn('savings-forget'));
    click(btn('forget-no'));
    expect(document.querySelector('[data-confirm]')).toBeNull();
    expect(document.activeElement).toBe(btn('savings-forget'));
    expect(t.calls).toEqual([]);
    expect(rows()).toHaveLength(3);
    confirmSpy.mockRestore();
  });

  it('forgets everything after confirming and shows the empty state', async () => {
    const t = withSavings(many(3));
    await mountOptions(t.deps);
    await flush();
    click(btn('savings-forget'));
    click(btn('forget-yes'));
    await flush();
    expect(t.calls).toEqual(['forget']);
    expect(live().textContent).toBe(O.en.forgotten);
    expect(card().textContent).toContain(O.en.savingsEmpty);
    expect(document.activeElement).toBe(heading());
  });

  it('re-renders when the saved orders change elsewhere', async () => {
    const t = withSavings([]);
    await mountOptions(t.deps);
    await flush();
    expect(card().textContent).toContain(O.en.savingsEmpty);
    const o = order({ restaurant: 'Saiko' });
    t.set([o]);
    t.changes.forEach((cb) => cb());
    await flush();
    expect(rows().map((r) => r.getAttribute('data-order'))).toEqual([o.key]);
  });

  it('keeps the page usable when the savings fail to load', async () => {
    const t = withSavings([], { savings: { list: async () => Promise.reject(new Error('x')), remove: async () => {}, forget: async () => {}, onChange: () => {}, download: () => {} } });
    await mountOptions(t.deps);
    await flush();
    expect(card().textContent).toContain(O.en.savingsEmpty);
    expect(document.querySelector('[data-try]')).not.toBeNull();
    expect(document.querySelector('[data-health]')).not.toBeNull();
  });

  it('gives the danger button its own text colour in both themes', async () => {
    const t = withSavings([]);
    await mountOptions(t.deps);
    const css = [...document.head.querySelectorAll('style')].map((s) => s.textContent).join('\n');
    expect(css).toMatch(/data-theme="dark"\][^}]*--wuc-on-bad: #1B1D2A/);
    expect(css).toMatch(/data-theme="light"\][^}]*--wuc-on-bad: #fff/);
    expect(css).toContain('.danger');
  });
});
