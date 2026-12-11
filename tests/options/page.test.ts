// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { mountOptions, type OptionsDeps } from '../../src/options/page';
import { O } from '../../src/options/strings';
import { tryUrl, UBER_URL, type SetupStatus } from '../../src/options/setup';
import { DEFAULT_SETTINGS, type Settings } from '../../src/settings';
import type { UpdateState } from '../../src/updates';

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
