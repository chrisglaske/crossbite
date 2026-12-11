// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { mountOptions, type OptionsDeps } from '../../src/options/page';
import { O } from '../../src/options/strings';
import { tryUrl, UBER_URL, type SetupStatus } from '../../src/options/setup';
import { DEFAULT_SETTINGS, type Settings } from '../../src/settings';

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
