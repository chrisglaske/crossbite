// Entry for options.html: wires the page to chrome.* APIs.
import { LAST_LANG_KEY, loadSettings, saveSettings } from '../settings';
import { mountOptions } from './page';
import { checkSetup, SETUP_COOKIES, UBER_URL } from './setup';
import { applyBadge, badgeFor, refreshUpdate } from '../updates';
import { defaultRegistry } from '../health/checks';
import { chromeMajor } from '../health/report';
import { healthStatusStore } from '../health/status';
import { feeStore } from '../feeMemory';
import { createWoltClient } from '../wolt/client';
import { createUberClient } from '../ubereats/client';
import { SAVINGS_KEY, savingsStore } from '../savings';

const running = chrome.runtime.getManifest().version;
const refresh = async (force: boolean) => {
  const s = await refreshUpdate({ store: chrome.storage.local, fetch: fetch.bind(globalThis), now: () => Date.now() }, { force });
  applyBadge(chrome.action, badgeFor(s, running));
  return s;
};

const getCookie = async (name: string) => (await chrome.cookies.get({ url: UBER_URL, name }))?.value ?? null;

// Health checks: read-only requests only (one Wolt assortment GET, one Uber draft-orders read) plus local records.
const healthCtx = {
  getCookie,
  wolt: createWoltClient(fetch.bind(globalThis)),
  uber: createUberClient(fetch.bind(globalThis), getCookie),
  status: healthStatusStore(chrome.storage.local),
  fees: feeStore(chrome.storage.local),
  now: () => Date.now(),
  settings: { load: () => loadSettings(chrome.storage.sync) },
};
const registry = defaultRegistry();
const savings = savingsStore(chrome.storage.local);

/** Starts a download of a file built in the page (no downloads permission): a Blob URL on a temporary link. */
function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  // revoked a second later, once the download has started
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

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
  updates: {
    running,
    updatedTo: new URLSearchParams(location.search).get('updated'),
    load: () => refresh(false),
    checkNow: () => refresh(true),
    reload: () => chrome.runtime.reload(),
  },
  health: {
    run: () => registry.run(healthCtx),
    copy: (text) => navigator.clipboard.writeText(text),
    meta: { version: running, chrome: chromeMajor(navigator.userAgent) },
  },
  savings: {
    list: () => savings.list(),
    remove: (key) => savings.remove(key),
    forget: () => savings.forget(),
    onChange(cb) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && changes[SAVINGS_KEY]) cb();
      });
    },
    download,
  },
  now: () => Date.now(),
  hash: location.hash,
});
