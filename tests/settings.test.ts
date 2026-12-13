// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  pageLang,
  popupLang,
  pageTheme,
  parseSettings,
  saveSettings,
  uberLang,
  uberTheme,
  woltLang,
  woltTheme,
} from '../src/settings';
import type { PrefStore } from '../src/panel/prefs';

beforeEach(() => {
  document.body.removeAttribute('style');
});

describe('parseSettings', () => {
  it('falls back to defaults for junk', () => {
    for (const raw of [undefined, null, [], 'x', { tags: 'yes', lang: 'fr', theme: 3 }]) {
      expect(parseSettings(raw)).toEqual(DEFAULT_SETTINGS);
    }
  });
  it('keeps valid fields and drops extras', () => {
    expect(parseSettings({ tags: false, lang: 'de', theme: 'dark', extra: 1 })).toEqual({
      tags: false,
      badges: true,
      lang: 'de',
      theme: 'dark',
    });
  });
  it('fills missing fields', () => {
    expect(parseSettings({ lang: 'en' })).toEqual({ tags: true, badges: true, lang: 'en', theme: 'auto' });
  });
  it('defaults badges to true and keeps a stored false', () => {
    expect(DEFAULT_SETTINGS.badges).toBe(true);
    expect(parseSettings({}).badges).toBe(true);
    expect(parseSettings({ badges: 'no' }).badges).toBe(true);
    expect(parseSettings({ badges: false }).badges).toBe(false);
  });
});

describe('loadSettings / saveSettings', () => {
  it('loads defaults without a store or when get rejects', async () => {
    expect(await loadSettings(null)).toEqual(DEFAULT_SETTINGS);
    const bad: PrefStore = { get: () => Promise.reject(new Error('x')), set: async () => {} };
    expect(await loadSettings(bad)).toEqual(DEFAULT_SETTINGS);
  });
  it('loads stored settings', async () => {
    const store: PrefStore = {
      get: async () => ({ 'settings.v1': { tags: false } }),
      set: async () => {},
    };
    expect((await loadSettings(store)).tags).toBe(false);
  });
  it('saves under settings.v1 and swallows errors', async () => {
    const calls: Record<string, unknown>[] = [];
    const store: PrefStore = { get: async () => ({}), set: async (i) => void calls.push(i) };
    const s = { tags: false, badges: false, lang: 'de' as const, theme: 'light' as const };
    await saveSettings(store, s);
    expect(calls).toEqual([{ 'settings.v1': s }]);
    const bad: PrefStore = { get: async () => ({}), set: () => Promise.reject(new Error('x')) };
    await expect(saveSettings(bad, s)).resolves.toBeUndefined();
  });
});

describe('woltLang', () => {
  it('follows the URL on auto, else the override', () => {
    const url = 'https://wolt.com/de/deu/berlin/restaurant/x';
    expect(woltLang(DEFAULT_SETTINGS, url)).toBe('de');
    expect(woltLang({ ...DEFAULT_SETTINGS, lang: 'en' }, url)).toBe('en');
  });
});

describe('woltTheme', () => {
  it('uses the override or the page', () => {
    document.body.style.backgroundColor = 'rgb(255, 255, 255)';
    expect(woltTheme({ ...DEFAULT_SETTINGS, theme: 'dark' }, document)).toBe('dark');
    document.body.style.backgroundColor = 'rgb(14, 16, 24)';
    expect(woltTheme(DEFAULT_SETTINGS, document)).toBe('dark');
  });
});

describe('uberLang', () => {
  it('follows the Uber path language on auto, else the override', () => {
    expect(uberLang(DEFAULT_SETTINGS, 'https://www.ubereats.com/de/store/x/yLFd8iClUf694JV5MBGF-A')).toBe('de');
    expect(uberLang(DEFAULT_SETTINGS, 'https://www.ubereats.com/gb/store/x/yLFd8iClUf694JV5MBGF-A')).toBe('en');
    expect(uberLang({ ...DEFAULT_SETTINGS, lang: 'en' }, 'https://www.ubereats.com/de/store/x/y')).toBe('en');
  });
});

describe('uberTheme', () => {
  it('uses the override or the page', () => {
    document.body.style.backgroundColor = 'rgb(255, 255, 255)';
    expect(uberTheme({ ...DEFAULT_SETTINGS, theme: 'dark' }, document)).toBe('dark');
    expect(uberTheme(DEFAULT_SETTINGS, document)).toBe('light');
    document.body.style.backgroundColor = 'rgb(14, 16, 24)';
    expect(uberTheme(DEFAULT_SETTINGS, document)).toBe('dark');
  });
});

describe('pageLang', () => {
  it('resolves override, last Wolt language, then UI language', () => {
    expect(pageLang({ ...DEFAULT_SETTINGS, lang: 'de' }, 'en', 'en-US')).toBe('de');
    expect(pageLang(DEFAULT_SETTINGS, 'en', 'de')).toBe('en');
    expect(pageLang(DEFAULT_SETTINGS, 'xx', 'de-AT')).toBe('de');
    expect(pageLang(DEFAULT_SETTINGS, undefined, 'en-US')).toBe('en');
  });
});

describe('popupLang', () => {
  it('EN Uber /de-en/ → en, even when the last Wolt language was de', () => {
    expect(popupLang(DEFAULT_SETTINGS, 'https://www.ubereats.com/de-en/store/x/abc', 'de', 'de-DE')).toBe('en');
  });

  it('Wolt /de/ → de', () => {
    expect(popupLang(DEFAULT_SETTINGS, 'https://wolt.com/de/deu/berlin/restaurant/x', 'en', 'en-US')).toBe('de');
    expect(popupLang(DEFAULT_SETTINGS, 'https://www.ubereats.com/de/feed', 'en', 'en-US')).toBe('de');
  });

  it('non-app tab → last Wolt language, then the browser UI', () => {
    expect(popupLang(DEFAULT_SETTINGS, 'https://example.com/de/', 'en', 'de-DE')).toBe('en');
    expect(popupLang(DEFAULT_SETTINGS, 'https://ubereats.com/de-en/', 'de', 'en-US')).toBe('de'); // not the app's origin
    expect(popupLang(DEFAULT_SETTINGS, undefined, undefined, 'de-AT')).toBe('de');
    expect(popupLang(DEFAULT_SETTINGS, 'not a url', undefined, 'en-US')).toBe('en');
  });

  it("override 'de' wins on /de-en/", () => {
    expect(popupLang({ ...DEFAULT_SETTINGS, lang: 'de' }, 'https://www.ubereats.com/de-en/store/x/abc', 'en', 'en-US')).toBe('de');
  });
});

describe('pageTheme', () => {
  it('uses the override or the system preference', () => {
    expect(pageTheme(DEFAULT_SETTINGS, true)).toBe('dark');
    expect(pageTheme({ ...DEFAULT_SETTINGS, theme: 'light' }, true)).toBe('light');
  });
});
