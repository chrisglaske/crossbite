// Entry for popup.html (the toolbar panel): wires the page to chrome.* APIs. It only reads; it fetches nothing for stars.
import { LAST_LANG_KEY, loadSettings } from '../settings';
import { savingsStore } from '../savings';
import { starStore } from '../stars';
import { applyBadge, badgeFor, loadUpdate, refreshUpdate } from '../updates';
import { mountPopup } from './page';
import { askTab } from './tab';

const running = chrome.runtime.getManifest().version;
/** one query for the active tab: its URL picks the panel's language, then the panel asks it what it compares */
const activeTab = chrome.tabs.query({ active: true, currentWindow: true }).then((tabs) => tabs[0]);

void mountPopup({
  doc: document,
  settings: () => loadSettings(chrome.storage.sync),
  lastWoltLang: async () => (await chrome.storage.local.get(LAST_LANG_KEY))[LAST_LANG_KEY],
  activeTabUrl: async () => (await activeTab)?.url,
  uiLang: chrome.i18n.getUILanguage(),
  prefersDark: matchMedia('(prefers-color-scheme: dark)').matches,
  now: () => Date.now(),
  tab: (lang) =>
    askTab(lang, {
      activeTab: () => activeTab,
      send: (id, req) => chrome.tabs.sendMessage(id, req),
    }),
  savings: { load: () => savingsStore(chrome.storage.local).summary() },
  savingsUrl: chrome.runtime.getURL('options.html#savings'),
  stars: starStore(chrome.storage.local),
  updates: {
    running,
    stored: () => loadUpdate(chrome.storage.local),
    // at most one GitHub call a day (no force), and the badge stays in step
    load: async () => {
      const s = await refreshUpdate({ store: chrome.storage.local, fetch: fetch.bind(globalThis), now: () => Date.now() });
      applyBadge(chrome.action, badgeFor(s, running));
      return s;
    },
  },
  openTab: (url) => chrome.tabs.create({ url }).then(() => {}),
  openSettings: () => chrome.runtime.openOptionsPage(),
  close: () => window.close(),
});
