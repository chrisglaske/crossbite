// Entry for options.html: wires the page to chrome.* APIs.
import { LAST_LANG_KEY, loadSettings, saveSettings } from '../settings';
import { mountOptions } from './page';
import { checkSetup, SETUP_COOKIES, UBER_URL } from './setup';

const getCookie = async (name: string) => (await chrome.cookies.get({ url: UBER_URL, name }))?.value ?? null;

void mountOptions({
  doc: document,
  welcome: new URLSearchParams(location.search).has('welcome'),
  settings: {
    load: () => loadSettings(chrome.storage.sync),
    save: (s) => saveSettings(chrome.storage.sync, s),
  },
  setup: {
    check: () => checkSetup(getCookie),
    onChange(cb) {
      chrome.cookies.onChanged.addListener(({ cookie }) => {
        if (cookie.domain.endsWith('ubereats.com') && SETUP_COOKIES.includes(cookie.name)) cb();
      });
    },
  },
  lastWoltLang: async () => (await chrome.storage.local.get(LAST_LANG_KEY))[LAST_LANG_KEY],
  uiLang: chrome.i18n.getUILanguage(),
  prefersDark: matchMedia('(prefers-color-scheme: dark)').matches,
  openTab: (url) => void chrome.tabs.create({ url }),
});
