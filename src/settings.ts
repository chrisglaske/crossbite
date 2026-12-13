import type { PrefStore } from './panel/prefs';
import { type Lang, langFromUrl } from './panel/strings';
import { type Theme, themeOf } from './panel/theme';

export type LangSetting = 'auto' | Lang;
export type ThemeSetting = 'auto' | Theme;

export interface Settings {
  tags: boolean;
  /** badges on restaurant list pages */
  badges: boolean;
  lang: LangSetting;
  theme: ThemeSetting;
}

export const DEFAULT_SETTINGS: Settings = { tags: true, badges: true, lang: 'auto', theme: 'auto' };

export const SETTINGS_KEY = 'settings.v1';
export const LAST_LANG_KEY = 'lastWoltLang.v1';

export function parseSettings(raw: unknown): Settings {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ...DEFAULT_SETTINGS };
  const s = raw as Record<string, unknown>;
  return {
    tags: typeof s.tags === 'boolean' ? s.tags : DEFAULT_SETTINGS.tags,
    badges: typeof s.badges === 'boolean' ? s.badges : DEFAULT_SETTINGS.badges,
    lang: s.lang === 'auto' || s.lang === 'en' || s.lang === 'de' ? s.lang : DEFAULT_SETTINGS.lang,
    theme: s.theme === 'auto' || s.theme === 'light' || s.theme === 'dark' ? s.theme : DEFAULT_SETTINGS.theme,
  };
}

export async function loadSettings(store: PrefStore | null): Promise<Settings> {
  if (!store) return { ...DEFAULT_SETTINGS };
  try {
    const stored = (await Promise.resolve().then(() => store.get(SETTINGS_KEY)))?.[SETTINGS_KEY];
    return parseSettings(stored);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(store: PrefStore | null, s: Settings): Promise<void> {
  if (!store) return;
  try {
    await Promise.resolve().then(() => store.set({ [SETTINGS_KEY]: s }));
  } catch {
    // Storage can vanish mid-session (extension reloaded); settings are best effort.
  }
}

/** Language for Wolt pages: the override, else follow the Wolt URL. */
export function woltLang(s: Settings, url: string): Lang {
  return s.lang === 'auto' ? langFromUrl(url) : s.lang;
}

/** Theme for Wolt pages: the override, else follow the page. */
export function woltTheme(s: Settings, doc: Document): Theme {
  return s.theme === 'auto' ? themeOf(doc) : s.theme;
}

/** Language for Uber Eats pages: the override, else follow the Uber URL (path segment `de` → de, else en). */
export function uberLang(s: Settings, url: string): Lang {
  return s.lang === 'auto' ? langFromUrl(url) : s.lang;
}

/** Theme for Uber Eats pages: the override, else follow the page. */
export function uberTheme(s: Settings, doc: Document): Theme {
  return s.theme === 'auto' ? themeOf(doc) : s.theme;
}

/** Language for extension pages: the override, else the last Wolt language, else the UI language. */
export function pageLang(s: Settings, lastWolt: unknown, uiLang: string): Lang {
  if (s.lang !== 'auto') return s.lang;
  if (lastWolt === 'en' || lastWolt === 'de') return lastWolt;
  return uiLang.toLowerCase().startsWith('de') ? 'de' : 'en';
}

/** Origins whose pages carry the language in the path, as the widget reads it (content script match origins). */
const APP_ORIGINS = new Set(['https://wolt.com', 'https://www.ubereats.com']);

/**
 * The toolbar panel's language: the override; on auto, the active Wolt or Uber Eats tab's language (as its widget
 * shows it, so /de-en/ is English); for any other tab the extension pages' rule (pageLang).
 */
export function popupLang(s: Settings, tabUrl: string | undefined, lastWolt: unknown, uiLang: string): Lang {
  if (s.lang !== 'auto') return s.lang;
  let origin: string | null = null;
  try {
    origin = tabUrl ? new URL(tabUrl).origin : null;
  } catch {
    origin = null;
  }
  if (origin && APP_ORIGINS.has(origin)) return langFromUrl(tabUrl!);
  return pageLang(s, lastWolt, uiLang);
}

export function pageTheme(s: Settings, prefersDark: boolean): Theme {
  if (s.theme !== 'auto') return s.theme;
  return prefersDark ? 'dark' : 'light';
}
