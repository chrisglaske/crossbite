// Content script on wolt.com: detects venue pages (incl. SPA navigation), marks Wolt item cards with the
// cheaper app, and drives the floating order widget.
import type { CompareRequest, CompareResponse, DismissRequest, OpenSettingsRequest, RecallRequest, RememberRequest } from './background';
import { headsUpFor, type HeadsUpEntry } from './headsUp';
import { mountHeadsUpNote } from './panel/headsUpNote';
import { checkoutSlugFromUrl, findSummaryAnchor, readCheckoutCart } from './wolt/checkout';
import { applyFilter, clearFilter, effectiveFilter, type Filter } from './panel/filters';
import { DEFAULT_PREFS, loadPrefs, newVisit, onCart, savePrefs, type PrefStore, type Prefs, type Visit } from './panel/prefs';
import type { PanelState } from './panel/state';
import { mountWidget } from './panel/widget';
import { widgetView } from './panel/widgetModel';
import type { Comparison } from './compare';
import { cartSaving, priceCart } from './deals';
import { applyMarkers, clearMarkers, MARKER_ATTR } from './panel/markers';
import { langFromUrl } from './panel/strings';
import { DEFAULT_SETTINGS, LAST_LANG_KEY, loadSettings, parseSettings, SETTINGS_KEY, woltLang, woltTheme, type Settings } from './settings';
import { parseWoltHeader, type WoltPageInfo } from './wolt/parse';
import { readWoltMenu, type WoltMenuRead } from './wolt/dom';

type Point = { lat: number; lon: number };

export interface PageRead {
  page: WoltPageInfo;
  woltAddr: Point | null;
  woltMenu: WoltMenuRead;
}

/** A Wolt modal that is actually shown (jsdom has no layout, so only the element's own flags count). */
const dialogOpen = (doc: Document): boolean =>
  [...doc.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')].some(
    (d) => !d.hidden && d.getAttribute('aria-hidden') !== 'true' && d.style.display !== 'none',
  );

const NO_ANSWER: PanelState = { kind: 'error', message: 'No answer from the extension', code: 'no-answer' };
/** Chrome cuts off content scripts of a reloaded extension; their calls fail with "Extension context invalidated." */
const errorState = (e: unknown): PanelState =>
  e instanceof Error
    ? /context invalidated/i.test(e.message)
      ? { kind: 'error', message: e.message, code: 'reload' }
      : { kind: 'error', message: e.message }
    : NO_ANSWER;

/** Slug of a Wolt venue page (…/<city>/restaurant/<slug> or …/<city>/venue/<slug>), else null. */
export function venueSlugFromUrl(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.hostname !== 'wolt.com') return null;
  const m = u.pathname.match(/^\/[a-z]{2}\/[a-z]{3}\/[^/]+\/(?:restaurant|venue)\/([^/]+)(\/.*)?$/);
  if (!m || /^\/checkout(\/|$)/.test(m[2] ?? '')) return null; // checkout is not the venue page
  return decodeURIComponent(m[1]!);
}

/** Delivery address from the page's own venue request (…/venue/slug/<slug>/dynamic/?lat&lon), latest wins. */
export function woltAddrFromResources(names: string[], slug: string): Point | null {
  const marker = `/venue/slug/${encodeURIComponent(slug)}/dynamic`;
  for (let i = names.length - 1; i >= 0; i--) {
    if (!names[i]!.includes(marker)) continue;
    const q = new URL(names[i]!).searchParams;
    const lat = Number.parseFloat(q.get('lat') ?? '');
    const lon = Number.parseFloat(q.get('lon') ?? '');
    if (Number.isFinite(lat) && Number.isFinite(lon)) return { lat, lon };
  }
  return null;
}

/** Where the user's settings come from: loaded once, then pushed on every change. */
export interface SettingsSource {
  load(): Promise<Settings>;
  onChange(cb: (s: Settings) => void): void;
}

export function startContentScript(deps: {
  doc: Document;
  send: (req: CompareRequest) => Promise<CompareResponse>;
  onUrlChange: (cb: (url: string) => void) => void;
  initialUrl: string;
  readPage: (slug: string) => Promise<PageRead>;
  /** fires when the Wolt page changed (cards rendered, cart changed) */
  onPageChange: (cb: () => void) => void;
  readCart: () => { name: string; qty: number }[];
  /** Wolt's cart button total */
  readCartTotal?: () => number | null;
  /** where the widget remembers its open state and hint (chrome.storage.local) */
  prefs?: PrefStore | null;
  /** tags, language and theme overrides (chrome.storage.sync) */
  settings?: SettingsSource | null;
  /** opens the extension's settings page */
  openSettings?: () => void;
  /** hands the priced cart to the checkout heads-up (stored by the background worker) */
  remember?: (entry: Omit<HeadsUpEntry, 'dismissed'>) => void;
  /** the entry remembered for this restaurant's checkout (stored by the background worker) */
  recall?: (slug: string) => Promise<HeadsUpEntry | null>;
  /** the user closed the checkout note */
  dismiss?: (slug: string) => void;
  /** the cart lines on Wolt's checkout page; null while unreadable */
  readCheckoutCart?: () => { name: string; qty: number }[] | null;
  /** clock for the remembered entry; defaults to Date.now */
  now?: () => number;
}): void {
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
  let message: PanelState = { kind: 'loading' };
  let lastLangWritten: string | null = null;
  /** the last cart sent to remember(), so re-renders don't resend it */
  let rememberedKey: string | null = null;

  /** the checkout visit in progress: the recalled entry, the shown note and whether the user closed it */
  type CheckoutVisit = { slug: string; entry: HeadsUpEntry | null; dismissed: boolean; note: ReturnType<typeof mountHeadsUpNote> | null; noteKey: string | null };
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
    try {
      cartNow = deps.readCheckoutCart?.() ?? null;
    } catch {
      // an unreadable checkout page just means no note
    }
    const view = c.dismissed ? null : headsUpFor(c.entry, cartNow, (deps.now ?? Date.now)());
    if (!view) return hideNote();
    const lang = woltLang(settings, currentUrl);
    const theme = woltTheme(settings, deps.doc);
    const key = JSON.stringify([view, lang, theme]);
    const anchor = findSummaryAnchor(deps.doc);
    const host = c.note?.host;
    const placed = host != null && host.isConnected && (anchor ? host.nextElementSibling === anchor : host.parentElement === deps.doc.body);
    if (c.note && c.noteKey === key && placed) return;
    c.note?.destroy();
    c.noteKey = key;
    c.note = mountHeadsUpNote(deps.doc, view, lang, theme, () => {
      c.dismissed = true;
      c.note = c.noteKey = null;
      deps.dismiss?.(c.slug);
    }, anchor);
  };

  /** Poll for the checkout cart (it renders late), as the venue read does: every 250 ms, up to 5 s. */
  async function waitForCheckoutCart(current: () => boolean) {
    const deadline = Date.now() + 5000;
    while (current() && deps.readCheckoutCart?.() == null && Date.now() <= deadline) await new Promise((r) => setTimeout(r, 250));
  }

  const savePrefsNow = () => void savePrefs(store, { ...prefs });

  const handlers = {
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
    widget.setHidden(dialogOpen(deps.doc));
    const lang = woltLang(settings, currentUrl);
    const ui = { collapsed, hint: !prefs.hintSeen, tags: settings.tags };
    widget.render(widgetView(state, lang, filter, collapsed, settings.tags), ui, lang, woltTheme(settings, deps.doc));
  };

  function showResult(force: boolean) {
    if (!widget) return;
    widget.setHidden(dialogOpen(deps.doc));
    if (!comparison) {
      widget.place(); // loading and message states: Wolt's cart button can still appear
      return;
    }
    const lang = woltLang(settings, currentUrl);
    const theme = woltTheme(settings, deps.doc);
    if (settings.tags) {
      applyMarkers(deps.doc, comparison, lang, theme);
      applyFilter(deps.doc, comparison, effectiveFilter(comparison, filter));
    } else {
      clearMarkers(deps.doc);
      clearFilter(deps.doc);
      filter = 'all';
    }
    const lines = deps.readCart();
    const total = deps.readCartTotal?.() ?? null;
    ({ visit, collapsed } = onCart(visit, collapsed, lines.length === 0));
    const cart = priceCart(lines, comparison, total);
    if (lines.length > 0 && currentSlug) {
      const saving = cartSaving(cart);
      const rKey = JSON.stringify([currentSlug, lines, saving.verdict, saving.savingsCents, saving.exact, saving.basis]);
      if (rKey !== rememberedKey) {
        rememberedKey = rKey;
        deps.remember?.({
          slug: currentSlug,
          at: (deps.now ?? Date.now)(),
          lines: lines.map((l) => ({ name: l.name, qty: l.qty })),
          verdict: saving.verdict,
          savingsCents: saving.savingsCents,
          exact: saving.exact,
          basis: saving.basis,
          uberUrl: comparison.uber.url,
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

  function handle(url: string) {
    currentUrl = url;
    const urlLang = langFromUrl(url);
    if (deps.settings && venueSlugFromUrl(url) && urlLang !== lastLangWritten) {
      lastLangWritten = urlLang;
      void Promise.resolve()
        .then(() => store?.set({ [LAST_LANG_KEY]: urlLang }))
        .catch(() => {});
    }
    const slug = venueSlugFromUrl(url);
    const checkoutSlug = checkoutSlugFromUrl(url);
    const key = slug ? `venue:${slug}` : checkoutSlug ? `checkout:${checkoutSlug}` : null;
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
        const c: CheckoutVisit = (checkout = { slug: checkoutSlug, entry: null, dismissed: false, note: null, noteKey: null });
        void Promise.all([Promise.resolve().then(() => deps.recall!(checkoutSlug)).catch(() => null), waitForCheckoutCart(current)]).then(([entry]) => {
          if (!current()) return;
          c.entry = entry;
          syncNote();
        }).catch(() => {});
      }
      return;
    }
    widget ??= mountWidget(deps.doc, handlers);
    renderState({ kind: 'loading' });

    deps
      .readPage(slug)
      .then((r) => (current() ? deps.send({ type: 'compare', home: 'wolt', slug, url, page: r.page, woltAddr: r.woltAddr, woltMenu: r.woltMenu }) : undefined))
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

  deps.onUrlChange(handle);
  deps.onPageChange(() => {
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

function realReadPage(seen: string[]) {
  return async (slug: string): Promise<PageRead> => {
    const deadline = Date.now() + 5000;
    for (;;) {
      const page = parseWoltHeader(document);
      const woltAddr = woltAddrFromResources(seen, slug);
      const woltMenu = readWoltMenu(document);
      if ((page.feeText != null && woltAddr != null && woltMenu.items.length > 0) || Date.now() > deadline) return { page, woltAddr, woltMenu };
      await new Promise((r) => setTimeout(r, 250));
    }
  };
}

if (typeof chrome !== 'undefined' && chrome.runtime?.id) {
  // Collect request URLs ourselves: the browser's resource buffer fills up on long SPA sessions.
  const seen: string[] = [];
  new PerformanceObserver((list) => seen.push(...list.getEntries().map((e) => e.name))).observe({ type: 'resource', buffered: true });

  let lastRead: WoltMenuRead | null = null;
  startContentScript({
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
    recall: async (slug) => {
      try {
        return (await chrome.runtime.sendMessage<RecallRequest, HeadsUpEntry | null>({ type: 'heads-up-recall', slug })) ?? null;
      } catch {
        return null; // orphaned tab after an extension reload
      }
    },
    dismiss: (slug) => {
      try {
        chrome.runtime.sendMessage<DismissRequest>({ type: 'heads-up-dismiss', slug }).catch(() => {});
      } catch {
        // orphaned tab after an extension reload: nothing to dismiss
      }
    },
    readCheckoutCart: () => readCheckoutCart(document),
    readPage: realReadPage(seen),
    send: (req) => chrome.runtime.sendMessage<CompareRequest, CompareResponse>(req),
    // showResult calls readCart then readCartTotal: one pass over the cards serves both.
    readCart: () => (lastRead = readWoltMenu(document)).cart,
    readCartTotal: () => lastRead?.cartTotalCents ?? null,
    onPageChange: (cb) => {
      // Wolt re-renders cards and the cart button in bursts: debounce 300 ms, but run at least once a second.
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
    },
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
