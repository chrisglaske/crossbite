// Content script: detects menu pages (incl. SPA navigation) through a site adapter, marks the site's item cards
// with the cheaper app, drives the floating order widget, and shows the checkout heads-up.
import type { CompareRequest, CompareResponse, DismissRequest, OpenSettingsRequest, RecallRequest, RememberRequest } from './background';
import { headsUpFor, type HeadsUpEntry } from './headsUp';
import { mountHeadsUpNote } from './panel/headsUpNote';
import { applyFilter, clearFilter, effectiveFilter, type Filter } from './panel/filters';
import { DEFAULT_PREFS, loadPrefs, newVisit, onCart, savePrefs, type PrefStore, type Prefs, type Visit } from './panel/prefs';
import type { PanelState } from './panel/state';
import { mountWidget } from './panel/widget';
import { widgetView } from './panel/widgetModel';
import type { Comparison } from './compare';
import { cartSaving, priceCart } from './deals';
import { applyMarkers, clearMarkers, MARKER_ATTR } from './panel/markers';
import { langFromUrl } from './panel/strings';
import { DEFAULT_SETTINGS, LAST_LANG_KEY, loadSettings, parseSettings, SETTINGS_KEY, type Settings } from './settings';
import type { SiteAdapter } from './site/types';
import { uberSite } from './site/uber';
import { woltSite } from './site/wolt';

const NO_ANSWER: PanelState = { kind: 'error', message: 'No answer from the extension', code: 'no-answer' };
/** Chrome cuts off content scripts of a reloaded extension; their calls fail with "Extension context invalidated." */
const errorState = (e: unknown): PanelState =>
  e instanceof Error
    ? /context invalidated/i.test(e.message)
      ? { kind: 'error', message: e.message, code: 'reload' }
      : { kind: 'error', message: e.message }
    : NO_ANSWER;

/** Where the user's settings come from: loaded once, then pushed on every change. */
export interface SettingsSource {
  load(): Promise<Settings>;
  onChange(cb: (s: Settings) => void): void;
}

export function startContentScript(deps: {
  /** the delivery site this page belongs to: URLs, page reads, cards and anchors */
  site: SiteAdapter;
  doc: Document;
  send: (req: CompareRequest) => Promise<CompareResponse>;
  onUrlChange: (cb: (url: string) => void) => void;
  initialUrl: string;
  /** fires when the page changed (cards rendered, cart changed) */
  onPageChange: (cb: () => void) => void;
  /** where the widget remembers its open state and hint (chrome.storage.local) */
  prefs?: PrefStore | null;
  /** tags, language and theme overrides (chrome.storage.sync) */
  settings?: SettingsSource | null;
  /** opens the extension's settings page */
  openSettings?: () => void;
  /** hands the priced cart to the checkout heads-up (stored by the background worker) */
  remember?: (entry: Omit<HeadsUpEntry, 'dismissed'>) => void;
  /** the entry remembered for this restaurant's checkout, by "<home>:<id>" (stored by the background worker) */
  recall?: (key: string) => Promise<HeadsUpEntry | null>;
  /** the user closed the checkout note ("<home>:<id>") */
  dismiss?: (key: string) => void;
  /** clock for the remembered entry; defaults to Date.now */
  now?: () => number;
}): void {
  const site = deps.site;
  const store = deps.prefs ?? null;
  let widget: ReturnType<typeof mountWidget> | null = null;
  let currentSlug: string | null = null;
  let currentUrl = deps.initialUrl;
  let generation = 0;
  let comparison: Comparison | null = null;
  let filter: Filter = 'all';
  /** the user's saved choices; the auto-open never changes them */
  let prefs: Prefs = { ...DEFAULT_PREFS };
  /** set once the user toggled this session, so a late storage answer doesn't undo it */
  let userChose = false;
  /** what is shown this visit: prefs.collapsed, until the auto-open or a toggle changes it */
  let collapsed = prefs.collapsed;
  let visit: Visit = newVisit();
  /** everything last rendered; the widget re-renders only when one changes */
  let shownKey: string | null = null;
  let settings: Settings = { ...DEFAULT_SETTINGS };
  /** the last panel state that wasn't a result, so a settings change can redraw it */
  let message: PanelState = { kind: 'loading', home: site.app };
  let lastLangWritten: string | null = null;
  /** the last cart sent to remember(), so re-renders don't resend it */
  let rememberedKey: string | null = null;

  /** the checkout visit in progress: the recalled entry, the shown note and whether the user closed it */
  type CheckoutVisit = { key: string; entry: HeadsUpEntry | null; dismissed: boolean; note: ReturnType<typeof mountHeadsUpNote> | null; noteKey: string | null };
  let checkout = null as CheckoutVisit | null;
  let pageKey: string | null = null;

  const hideNote = () => {
    checkout?.note?.destroy();
    if (checkout) checkout.note = checkout.noteKey = null;
  };
  /** Show the note while the checkout cart matches the recalled entry; hide it otherwise. */
  const syncNote = () => {
    const c = checkout;
    if (!c) return;
    let cartNow: { name: string; qty: number }[] | null = null;
    let storeName: string | null | undefined;
    try {
      cartNow = site.readCheckoutCart(deps.doc);
      storeName = site.checkoutStoreName ? site.checkoutStoreName(deps.doc) : undefined;
    } catch {
      // an unreadable checkout page just means no note
      cartNow = null;
    }
    const view = c.dismissed ? null : headsUpFor(c.entry, cartNow, (deps.now ?? Date.now)(), storeName);
    if (!view) return hideNote();
    const lang = site.lang(settings, currentUrl);
    const theme = site.theme(settings, deps.doc);
    const key = JSON.stringify([view, lang, theme]);
    const anchor = site.checkoutAnchor(deps.doc);
    const host = c.note?.host;
    const after = site.checkoutPlace === 'after';
    const placed = host != null && host.isConnected
      && (anchor ? (after ? host.previousElementSibling === anchor : host.nextElementSibling === anchor) : host.parentElement === deps.doc.body);
    if (c.note && c.noteKey === key && placed) return;
    c.note?.destroy();
    c.noteKey = key;
    c.note = mountHeadsUpNote(deps.doc, view, lang, theme, () => {
      c.dismissed = true;
      c.note = c.noteKey = null;
      deps.dismiss?.(c.key);
    }, anchor, site.checkoutPlace ?? 'before');
  };

  /** Poll for the checkout cart (it renders late), as the venue read does: every 250 ms, up to 5 s. */
  async function waitForCheckoutCart(current: () => boolean) {
    const deadline = Date.now() + 5000;
    while (current() && site.readCheckoutCart(deps.doc) == null && Date.now() <= deadline) await new Promise((r) => setTimeout(r, 250));
  }

  const savePrefsNow = () => void savePrefs(store, { ...prefs });

  const handlers = {
    onPickBranch(id: string) {
      request(currentUrl, id);
    },
    onToggle(c: boolean) {
      prefs.collapsed = collapsed = c;
      userChose = true;
      savePrefsNow();
      showResult(true);
    },
    onFilter(f: Filter) {
      filter = f;
      showResult(true);
    },
    onOpenSettings() {
      deps.openSettings?.();
    },
    onDismissHint() {
      prefs.hintSeen = true;
      savePrefsNow();
      showResult(true);
    },
  };

  const renderState = (state: PanelState) => {
    if (!widget) return;
    if (state.kind !== 'result') message = state;
    widget.setHidden(site.dialogOpen(deps.doc));
    const lang = site.lang(settings, currentUrl);
    const ui = { collapsed, hint: !prefs.hintSeen, tags: settings.tags };
    widget.render(widgetView(state, lang, filter, collapsed, settings.tags), ui, lang, site.theme(settings, deps.doc));
  };

  function showResult(force: boolean) {
    if (!widget) return;
    widget.setHidden(site.dialogOpen(deps.doc));
    if (!comparison) {
      widget.place(); // loading and message states: the site's anchor (Wolt's cart button) can still appear
      return;
    }
    const lang = site.lang(settings, currentUrl);
    const theme = site.theme(settings, deps.doc);
    if (settings.tags) {
      const cards = site.cards(deps.doc);
      applyMarkers(cards, comparison, lang, theme, deps.doc);
      applyFilter(cards, comparison, effectiveFilter(comparison, filter), deps.doc);
    } else {
      clearMarkers(deps.doc);
      clearFilter(deps.doc);
      filter = 'all';
    }
    const lines = site.readCart();
    const total = site.readCartTotal();
    ({ visit, collapsed } = onCart(visit, collapsed, lines.length === 0));
    const cart = priceCart(lines, comparison, total);
    // The heads-up is keyed by home and id, so the same id on the other app never collides.
    if (lines.length > 0 && currentSlug) {
      const saving = cartSaving(cart);
      const awayUrl = site.app === 'wolt' ? comparison.uber.url : comparison.wolt.url;
      const storeName = site.app === 'wolt' ? comparison.wolt.name : comparison.uber.name;
      // A branch switch can keep the saving but changes the link: it counts as a new entry.
      const rKey = JSON.stringify([currentSlug, lines, saving.verdict, saving.savingsCents, saving.exact, saving.basis, awayUrl, storeName]);
      if (rKey !== rememberedKey) {
        rememberedKey = rKey;
        deps.remember?.({
          key: `${site.app}:${currentSlug}`,
          home: site.app,
          at: (deps.now ?? Date.now)(),
          lines: lines.map((l) => ({ name: l.name, qty: l.qty })),
          verdict: saving.verdict,
          savingsCents: saving.savingsCents,
          exact: saving.exact,
          basis: saving.basis,
          awayUrl,
          storeName,
        });
      }
    }
    const key = JSON.stringify([lines, total, theme, lang, filter, collapsed, prefs.hintSeen, settings.tags]);
    if (!force && key === shownKey) {
      widget.place();
      return;
    }
    shownKey = key;
    renderState({ kind: 'result', comparison, cart });
  }

  void loadPrefs(store).then((loaded) => {
    prefs = { collapsed: userChose ? prefs.collapsed : loaded.collapsed, hintSeen: prefs.hintSeen || loaded.hintSeen };
    if (!userChose && !visit.autoOpenUsed) collapsed = prefs.collapsed;
    showResult(true);
  });

  let settingsPushed = false;
  const settingsChanged = (next: Settings) => {
    settings = next;
    if (comparison) showResult(true);
    else renderState(message);
    syncNote();
  };
  void deps.settings?.load().then(
    (loaded) => {
      if (!settingsPushed) settingsChanged(loaded); // a newer pushed value beats a slow initial load
    },
    () => {
      // storage gone (extension reloaded): keep defaults
    },
  );
  deps.settings?.onChange((next) => {
    settingsPushed = true;
    settingsChanged(next);
  });

  /** Ask the worker for the comparison of the current venue (optionally against a picked branch); only the newest ask may answer. */
  function request(url: string, pick: string | undefined) {
    const slug = currentSlug;
    if (!slug) return;
    const mine = ++generation;
    const current = () => mine === generation;
    if (pick !== undefined) {
      comparison = null;
      shownKey = null;
    }
    renderState({ kind: 'loading', home: site.app });
    site
      .compareRequest(slug, url, pick)
      .then((req) => (current() ? deps.send(req) : undefined))
      .then(
        (res) => {
          if (!current()) return;
          if (res?.kind === 'result') {
            comparison = res.comparison;
            showResult(true);
          } else renderState(res ?? NO_ANSWER);
        },
        (e: unknown) => current() && renderState(errorState(e)),
      );
  }

  /** What the page is: a menu page, a checkout (of a known store) or neither. */
  const keyOf = (slug: string | null, checkoutSlug: string | null) => (slug ? `venue:${slug}` : checkoutSlug ? `checkout:${checkoutSlug}` : null);
  const pageKeyOf = (url: string) => keyOf(site.storeId(url), site.checkoutId(url));

  function handle(url: string) {
    currentUrl = url;
    const urlLang = langFromUrl(url);
    // The extension pages follow the last Wolt language (pageLang), so only Wolt venue pages write it.
    if (deps.settings && site.app === 'wolt' && site.storeId(url) && urlLang !== lastLangWritten) {
      lastLangWritten = urlLang;
      void Promise.resolve()
        .then(() => store?.set({ [LAST_LANG_KEY]: urlLang }))
        .catch(() => {});
    }
    const slug = site.storeId(url);
    const checkoutSlug = site.checkoutId(url);
    const key = keyOf(slug, checkoutSlug);
    if (key === pageKey) return;
    pageKey = key;
    currentSlug = slug;
    rememberedKey = null;
    comparison = null;
    shownKey = null;
    filter = 'all';
    visit = newVisit();
    collapsed = prefs.collapsed;
    clearFilter(deps.doc);
    clearMarkers(deps.doc);
    hideNote();
    checkout = null;
    const mine = ++generation;
    const current = () => mine === generation;

    if (!slug) {
      widget?.destroy();
      widget = null;
      if (checkoutSlug && deps.recall) {
        const hKey = `${site.app}:${checkoutSlug}`;
        const c: CheckoutVisit = (checkout = { key: hKey, entry: null, dismissed: false, note: null, noteKey: null });
        void Promise.all([Promise.resolve().then(() => deps.recall!(hKey)).catch(() => null), waitForCheckoutCart(current)]).then(([entry]) => {
          if (!current()) return;
          c.entry = entry;
          syncNote();
        }).catch(() => {});
      }
      return;
    }
    widget ??= mountWidget(deps.doc, handlers, (d) => site.widgetAnchor(d));
    renderState({ kind: 'loading', home: site.app });

    request(url, undefined);
  }

  deps.onUrlChange(handle);
  deps.onPageChange(() => {
    // Uber's checkout store is known only once its draft orders are read: then the page becomes that store's checkout.
    if (pageKeyOf(currentUrl) !== pageKey) return handle(currentUrl);
    showResult(false);
    if (checkout?.entry) syncNote();
  });
  handle(deps.initialUrl);
}

/** A DOM change made by this extension (our hosts or card markers), which must not trigger a re-render. */
export function isOwnMutation(r: MutationRecord): boolean {
  const ours = (n: Node) => {
    const el = n instanceof Element ? n : n.parentElement;
    return el != null && el.closest(`[data-wuc], [${MARKER_ATTR}]`) != null;
  };
  if (ours(r.target)) return true;
  const changed = [...r.addedNodes, ...r.removedNodes];
  return changed.length > 0 && changed.every(ours);
}

// ---- Real wiring (skipped under tests: no chrome.runtime) ----

if (typeof chrome !== 'undefined' && chrome.runtime?.id) {
  /** The site's own DOM changes: it re-renders cards and the cart in bursts, so debounce 300 ms, but run at least once a second. */
  const observePage = (cb: () => void) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let first = 0;
    const run = () => {
      clearTimeout(timer);
      timer = undefined;
      first = 0;
      cb();
    };
    new MutationObserver((records) => {
      if (records.every(isOwnMutation)) return;
      const now = Date.now();
      if (!first) first = now;
      clearTimeout(timer);
      timer = setTimeout(run, now - first >= 1000 ? 0 : 300);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  };

  const woltPage = () => {
    // Collect request URLs ourselves: the browser's resource buffer fills up on long SPA sessions.
    const seen: string[] = [];
    new PerformanceObserver((list) => seen.push(...list.getEntries().map((e) => e.name))).observe({ type: 'resource', buffered: true });
    return { ...woltSite(seen), onPageChange: observePage };
  };
  // Uber's cart comes from its own draft-orders API (same-origin, the user's cookies), so its site wraps page changes.
  const site = location.hostname === 'www.ubereats.com' ? uberSite({ fetch: (url, init) => fetch(new URL(url, location.origin), init), pageChanges: observePage }) : woltPage();

  startContentScript({
    site,
    doc: document,
    initialUrl: location.href,
    prefs: chrome.storage.local,
    settings: {
      load: () => loadSettings(chrome.storage.sync),
      onChange: (cb) =>
        chrome.storage.onChanged.addListener((ch, area) => {
          if (area === 'sync' && ch[SETTINGS_KEY]) cb(parseSettings(ch[SETTINGS_KEY].newValue));
        }),
    },
    openSettings: () => {
      try {
        chrome.runtime.sendMessage<OpenSettingsRequest>({ type: 'open-settings' }).catch(() => {});
      } catch {
        // orphaned tab after an extension reload: nothing to open
      }
    },
    remember: (entry) => {
      try {
        chrome.runtime.sendMessage<RememberRequest>({ type: 'heads-up-remember', entry }).catch(() => {});
      } catch {
        // orphaned tab after an extension reload: nothing to remember
      }
    },
    recall: async (key) => {
      try {
        return (await chrome.runtime.sendMessage<RecallRequest, HeadsUpEntry | null>({ type: 'heads-up-recall', key })) ?? null;
      } catch {
        return null; // orphaned tab after an extension reload
      }
    },
    dismiss: (key) => {
      try {
        chrome.runtime.sendMessage<DismissRequest>({ type: 'heads-up-dismiss', key }).catch(() => {});
      } catch {
        // orphaned tab after an extension reload: nothing to dismiss
      }
    },
    send: (req) => chrome.runtime.sendMessage<CompareRequest, CompareResponse>(req),
    onPageChange: site.onPageChange,
    onUrlChange: (cb) => {
      let last = location.href;
      const check = () => {
        if (location.href !== last) {
          last = location.href;
          cb(last);
        }
      };
      setInterval(check, 500);
      addEventListener('popstate', check);
    },
  });
}
