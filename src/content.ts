// Content script: detects menu pages (incl. SPA navigation) through a site adapter, marks the site's item cards
// with the cheaper app, drives the floating order widget, and shows the checkout heads-up.
import type { CompareRequest, CompareResponse, DismissRequest, OpenSettingsRequest, RecallRequest, RememberRequest } from './background';
import { checkoutComparison, headsUpFor, orderSavingCents, type HeadsUpEntry } from './headsUp';
import { mountHeadsUpNote } from './panel/headsUpNote';
import { applyFilter, clearFilter, effectiveFilter, type Filter } from './panel/filters';
import { DEFAULT_PREFS, loadPrefs, newVisit, onCart, savePrefs, type PrefStore, type Prefs, type Visit } from './panel/prefs';
import type { PanelState } from './panel/state';
import { isPanelTabRequest, tabAnswer, type TabAnswer } from './panel/tabAnswer';
import { mountWidget } from './panel/widget';
import { watchTheme } from './panel/themeWatch';
import { widgetView } from './panel/widgetModel';
import type { App, Comparison } from './compare';
import { EMPTY_MEMORY, FEES_KEY, feeStore, parseFeeMemory, type CheckoutFees, type FeeMemory } from './feeMemory';
import { cartSaving, priceCart } from './deals';
import { applyMarkers, clearMarkers, MARKER_ATTR } from './panel/markers';
import { langFromUrl, type Lang } from './panel/strings';
import { DEFAULT_SETTINGS, LAST_LANG_KEY, loadSettings, parseSettings, SETTINGS_KEY, type Settings } from './settings';
import type { SiteAdapter } from './site/types';
import { uberSite } from './site/uber';
import { venueSlugFromUrl, woltListAddr, woltSite } from './site/wolt';
import { failureForCode } from './health/classify';
import { healthStatusStore, type CheckoutRecord, type CompareRecord } from './health/status';
import { matches, parseStars, STARS_KEY, starStore, type Star } from './stars';
import { savingsStore, type PendingOrder } from './savings';
import { startListBadges } from './list/controller';
import type { ListBadgesRequest, ListBadgesResponse } from './list/service';

const NO_ANSWER: PanelState = { kind: 'error', message: 'No answer from the extension', code: 'no-answer' };
/** Chrome cuts off content scripts of a reloaded extension; their calls fail with "Extension context invalidated." */
const errorState = (e: unknown): PanelState =>
  e instanceof Error
    ? /context invalidated/i.test(e.message)
      ? { kind: 'error', message: e.message, code: 'reload' }
      : { kind: 'error', message: e.message }
    : NO_ANSWER;

/** Where the content script reports what it saw for the "Is Crossbite working?" check (fire-and-forget). */
export interface HealthRecorder {
  compare(app: App, r: CompareRecord): void;
  checkout(app: App, r: CheckoutRecord): void;
}

/** Where the user's settings come from: loaded once, then pushed on every change. */
export interface SettingsSource {
  load(): Promise<Settings>;
  onChange(cb: (s: Settings) => void): void;
}

/** The fee memory: loaded once, then pushed on every change; `learn` stores one checkout's fee lines. */
export interface FeeSource {
  load(): Promise<FeeMemory>;
  learn(app: App, fees: CheckoutFees, at: number): Promise<void>;
  onChange(cb: (m: FeeMemory) => void): void;
}

/** The starred restaurants: listed once, then pushed on every change; the content script adds, removes and refreshes. */
export interface StarSource {
  list(): Promise<Star[]>;
  add(c: Comparison, now: number): Promise<'added' | 'full'>;
  remove(c: Comparison): Promise<void>;
  refresh(c: Comparison, now: number): Promise<void>;
  onChange(cb: (stars: Star[]) => void): void;
}

/** Where placed orders are counted (chrome.storage.local); every call is fire-and-forget. */
export interface SavingsSink {
  setPending(p: PendingOrder): Promise<void>;
  dropPending(app: App): Promise<void>;
  confirm(app: App, orderId: string, now: number): Promise<unknown>;
}

/** A pending order is rewritten at least this often while its checkout still matches, so it doesn't age out. */
const PENDING_REFRESH_MS = 5 * 60_000;

export function startContentScript(deps: {
  /** the delivery site this page belongs to: URLs, page reads, cards and anchors */
  site: SiteAdapter;
  doc: Document;
  send: (req: CompareRequest) => Promise<CompareResponse>;
  onUrlChange: (cb: (url: string) => void) => void;
  initialUrl: string;
  /** fires when the page changed (cards rendered, cart changed) */
  onPageChange: (cb: () => void) => void;
  /** fires when the page may have switched light/dark (OS preference or the site's own theme attributes) */
  onThemeChange?: (cb: () => void) => void;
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
  /** what each app charged at checkout (chrome.storage.local): loaded once, pushed on change, added to at checkout */
  fees?: FeeSource | null;
  /** records the last comparison and checkout read per app (chrome.storage.local) */
  health?: HealthRecorder | null;
  /** hands over how to answer the toolbar panel's question about this tab */
  onPanelAsk?: (answer: (lang: Lang) => TabAnswer) => void;
  /** starred restaurants (chrome.storage.local); without it the widget shows no star */
  stars?: StarSource | null;
  /** counts placed orders: a pending order at checkout, saved when the order tracking page opens */
  savings?: SavingsSink | null;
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
  /** the panel state last rendered (or about to be); the toolbar panel's answer is built from it */
  let shown: PanelState | null = null;
  /** the starred restaurants as last listed or pushed */
  let stars: Star[] = [];
  let starsPushed = false;
  /** the last star click found 50 stars already; cleared by a new comparison or any star change */
  let starsFull = false;
  let lastLangWritten: string | null = null;
  /** the last cart sent to remember(), so re-renders don't resend it */
  let rememberedKey: string | null = null;
  /** what each app charged at earlier checkouts; prices the fees */
  let feeMemory: FeeMemory = EMPTY_MEMORY;
  let feeMemoryPushed = false;
  /** the checkout visit whose fee lines are watched: its URL (no query) and the last reading learned */
  let feeWatch: { url: string; last: string | null; learned: boolean; recorded: boolean; cartOk: boolean } | null = null;

  /** the checkout visit in progress: the recalled entry, the shown note and whether the user closed it */
  type CheckoutVisit = {
    key: string; entry: HeadsUpEntry | null; dismissed: boolean; note: ReturnType<typeof mountHeadsUpNote> | null; noteKey: string | null;
    /** the last pending order written this visit (without `at`) and when */
    pendingJson?: string; pendingAt?: number;
    /** the recall has answered (the entry may still be null: no comparison for this checkout) */
    recalled?: boolean;
    /** this visit already dropped the app's pending order and wrote none since */
    dropped?: boolean;
  };
  let checkout = null as CheckoutVisit | null;
  let pageKey: string | null = null;
  /** order ids already confirmed in this document */
  const confirmed = new Set<string>();

  /** Savings calls run one after another (a pending write lands before a confirm); no failure reaches the page. */
  let savingsChain: Promise<unknown> = Promise.resolve();
  const queueSavings = (f: (s: SavingsSink) => Promise<unknown> | undefined) => {
    const sink = deps.savings;
    if (!sink) return;
    savingsChain = savingsChain.then(() => f(sink)).catch(() => {});
  };

  /**
   * Keep a pending order while the checkout cart matches the comparison and shows a total. A readable cart that
   * doesn't match (another store, no comparison, an edited cart) drops the app's pending order, so an earlier
   * checkout's total and saving can't be counted for this order.
   */
  const syncPending = (c: CheckoutVisit, cartNow: { name: string; qty: number }[] | null, storeName: string | null | undefined) => {
    if (!deps.savings) return;
    const now = (deps.now ?? Date.now)();
    const entry = checkoutComparison(c.entry, cartNow, now, storeName);
    if (!entry) {
      if (cartNow && !c.dropped) {
        c.dropped = true;
        c.pendingJson = c.pendingAt = undefined;
        queueSavings((s) => s.dropPending(site.app));
      }
      return;
    }
    let paidCents: number | null = null;
    try {
      paidCents = site.readCheckoutTotal(deps.doc);
    } catch {
      paidCents = null;
    }
    if (paidCents == null || !(paidCents > 0)) return;
    const restaurant = (entry.storeName ?? storeName ?? '').slice(0, 120);
    if (!restaurant) return;
    const body: Omit<PendingOrder, 'at'> = {
      app: site.app, restaurant, paidCents, savingCents: orderSavingCents(entry), basis: entry.basis ?? 'all-in',
      exact: entry.exact, approx: entry.approx === true,
    };
    const json = JSON.stringify(body);
    if (json === c.pendingJson && c.pendingAt != null && now - c.pendingAt < PENDING_REFRESH_MS) return;
    c.pendingJson = json;
    c.pendingAt = now;
    c.dropped = false;
    const p: PendingOrder = { ...body, at: now };
    queueSavings((s) => s.setPending(p));
  };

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
    // Before the recall answers, a missing entry means "not known yet", not "no comparison".
    if (c.recalled) syncPending(c, cartNow, storeName);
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
    onStar(on: boolean) {
      const c = comparison;
      const src = deps.stars;
      if (!c || !src) return;
      const now = (deps.now ?? Date.now)();
      void Promise.resolve()
        .then(() => (on ? src.add(c, now) : src.remove(c).then(() => 'added' as const)))
        .then((r) => {
          starsFull = r === 'full';
          return src.list();
        })
        .then((next) => {
          stars = next;
          showResult(true);
        })
        .catch(() => {
          // storage gone (extension reloaded): the star stays as it was
        });
    },
    onDismissHint() {
      prefs.hintSeen = true;
      savePrefsNow();
      showResult(true);
    },
  };

  /** The star's state for a result (undefined without a star source, so no button); nothing for other states. */
  const starUi = (state: PanelState): { starred?: boolean; starsFull?: boolean } => {
    if (state.kind !== 'result' || !deps.stars) return {};
    const c = state.comparison;
    return { starred: stars.some((s) => matches(s, c)), starsFull };
  };

  const renderState = (state: PanelState) => {
    shown = state;
    if (!widget) return;
    if (state.kind !== 'result') message = state;
    widget.setHidden(site.dialogOpen(deps.doc));
    const lang = site.lang(settings, currentUrl);
    const ui = { collapsed, hint: !prefs.hintSeen, tags: settings.tags, ...starUi(state) };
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
    const read = site.readCart();
    // A cart that isn't known yet renders like an empty one; only the auto-open tells the two apart.
    const lines = read ?? [];
    const total = site.readCartTotal();
    ({ visit, collapsed } = onCart(visit, collapsed, read == null ? null : read.length === 0));
    const cart = priceCart(lines, comparison, total, feeMemory);
    // The heads-up is keyed by home and id, so the same id on the other app never collides.
    if (lines.length > 0 && currentSlug) {
      const saving = cartSaving(cart);
      const awayUrl = site.app === 'wolt' ? comparison.uber.url : comparison.wolt.url;
      const storeName = site.app === 'wolt' ? comparison.wolt.name : comparison.uber.name;
      // A branch switch can keep the saving but changes the link: it counts as a new entry.
      const rKey = JSON.stringify([currentSlug, lines, saving.verdict, saving.savingsCents, saving.exact, saving.basis, saving.approx, awayUrl, storeName]);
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
          approx: saving.approx,
          awayUrl,
          storeName,
        });
      }
    }
    const key = JSON.stringify([lines, total, theme, lang, filter, collapsed, prefs.hintSeen, settings.tags, feeMemory, starUi({ kind: 'result', comparison, cart })]);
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

  const feeMemoryChanged = (next: FeeMemory) => {
    feeMemory = next;
    showResult(true);
  };
  void Promise.resolve()
    .then(() => deps.fees?.load())
    .then(
      (loaded) => {
        if (loaded && !feeMemoryPushed) feeMemoryChanged(loaded); // a newer pushed value beats a slow initial load
      },
      () => {
        // storage gone (extension reloaded): price with starting guesses
      },
    );
  deps.fees?.onChange((next) => {
    feeMemoryPushed = true;
    feeMemoryChanged(next);
  });

  /** Read the checkout's fee lines (page only) and learn them when they are new for this visit. */
  function readFees(): boolean {
    const w = feeWatch;
    if (!w) return false;
    let f: CheckoutFees | null;
    try {
      f = site.readCheckoutFees(deps.doc);
    } catch {
      f = null;
    }
    if (!f) return false;
    w.learned = true;
    const json = JSON.stringify(f);
    if (json !== w.last) {
      w.last = json;
      void Promise.resolve()
        .then(() => deps.fees?.learn(site.app, f, (deps.now ?? Date.now)()))
        .catch(() => {});
    }
    return true;
  }

  /**
   * Follow the URL: a new checkout visit (query ignored) starts a watch that reads at once and then every 250 ms for up
   * to 5 s until the summary is in; the same checkout keeps its watch; any other page ends it.
   */
  function syncFeeWatch(url: string) {
    if (!deps.fees || !site.isCheckout(url)) {
      feeWatch = null;
      return;
    }
    const base = url.split(/[?#]/)[0]!;
    if (feeWatch?.url === base) return;
    const w: NonNullable<typeof feeWatch> = (feeWatch = { url: base, last: null, learned: false, recorded: false, cartOk: false });
    const deadline = Date.now() + 5000;
    const poll = () => {
      if (feeWatch !== w) return; // left this checkout visit: nothing recorded
      // fee behaviour as before: read until the first reading, never again by the poll after that
      const feesDone = w.learned || readFees();
      const cartOk = cartReadable();
      const late = Date.now() > deadline;
      // On Uber the cart comes from an async draft read, often after the fee lines: wait for both, up to the deadline.
      if ((feesDone && cartOk) || late) return recordCheckout(w, cartOk);
      setTimeout(poll, 250);
    };
    poll();
  }

  function cartReadable(): boolean {
    try {
      return site.readCheckoutCart(deps.doc) != null;
    } catch {
      return false;
    }
  }

  function recordCheckout(w: NonNullable<typeof feeWatch>, cartOk: boolean) {
    w.recorded = true;
    w.cartOk = cartOk;
    try {
      deps.health?.checkout(site.app, { at: (deps.now ?? Date.now)(), cart: cartOk, fees: w.learned });
    } catch {
      // orphaned tab after an extension reload: nothing to record
    }
  }

  /**
   * A draft read slower than the 5 s watch still brings the cart (and the checkout note) later in the same visit:
   * correct the "unreadable" record once, so settings doesn't contradict what the user saw.
   */
  function recheckLateCart() {
    const w = feeWatch;
    if (w?.recorded && !w.cartOk && cartReadable()) recordCheckout(w, true);
  }

  const starsChanged = (next: Star[]) => {
    stars = next;
    showResult(true);
  };
  void Promise.resolve()
    .then(() => deps.stars?.list())
    .then(
      (loaded) => {
        if (loaded && !starsPushed) starsChanged(loaded); // a newer pushed list beats a slow initial load
      },
      () => {
        // storage gone (extension reloaded): no stars shown
      },
    );
  try {
    deps.stars?.onChange((next) => {
      starsPushed = true;
      starsFull = false;
      starsChanged(next);
    });
  } catch {
    // orphaned tab after an extension reload: no star changes to follow
  }

  /** Update the starred snapshot of this restaurant (if starred) once per comparison. */
  function refreshStar(c: Comparison) {
    const src = deps.stars;
    if (!src) return;
    void Promise.resolve()
      .then(() => src.refresh(c, (deps.now ?? Date.now)()))
      .catch(() => {});
  }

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

  /** Report the outcome of the current comparison; never lets a recorder problem reach the page. */
  function recordCompare(res: CompareResponse | undefined) {
    const at = (deps.now ?? Date.now)();
    let r: CompareRecord;
    if (res?.kind === 'result') {
      const c = res.comparison;
      r = { at, outcome: 'ok', restaurant: site.app === 'wolt' ? c.wolt.name : c.uber.name };
      const slug = venueSlugFromUrl(c.wolt.url);
      if (slug) r.woltVenue = { slug, name: c.wolt.name };
    } else if (res?.kind === 'no-branch') r = { at, outcome: 'no-branch', restaurant: res.venue.name };
    else if (res?.kind === 'no-uber-address') r = { at, outcome: 'no-uber-address' };
    else if (res?.kind === 'error') r = { at, outcome: 'error', failure: res.failure ?? failureForCode(res.code) };
    else r = { at, outcome: 'error', failure: failureForCode('no-answer') };
    try {
      deps.health?.compare(site.app, r);
    } catch {
      // orphaned tab after an extension reload: nothing to record
    }
  }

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
          recordCompare(res);
          if (res?.kind === 'result') {
            comparison = res.comparison;
            starsFull = false;
            refreshStar(res.comparison);
            showResult(true);
          } else renderState(res ?? NO_ANSWER);
        },
        (e: unknown) => {
          if (!current()) return;
          const state = errorState(e);
          // a reloaded extension has no storage left to record into
          if (state.kind !== 'error' || state.code !== 'reload') recordCompare(undefined);
          renderState(state);
        },
      );
  }

  /** What the page is: a menu page, a checkout (of a known store) or neither. */
  const keyOf = (slug: string | null, checkoutSlug: string | null) => (slug ? `venue:${slug}` : checkoutSlug ? `checkout:${checkoutSlug}` : null);
  const pageKeyOf = (url: string) => keyOf(site.storeId(url), site.checkoutId(url));

  function handle(url: string) {
    // Before the page-key check: an Uber checkout's key stays null until its draft is read, but its fees can be read now.
    syncFeeWatch(url);
    const prevUrl = currentUrl;
    currentUrl = url;
    // Before the page-key check too: a tracking page's key is null, like the start, so it would return early.
    const orderId = site.orderId(url);
    if (orderId && !confirmed.has(orderId)) {
      confirmed.add(orderId);
      const now = (deps.now ?? Date.now)();
      queueSavings((s) => s.confirm(site.app, orderId, now));
    }
    // Back from checkout to a menu page of this app: the user went to change the cart.
    if (url !== prevUrl && site.isCheckout(prevUrl) && site.storeId(url)) queueSavings((s) => s.dropPending(site.app));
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
      shown = null;
      widget?.destroy();
      widget = null;
      if (checkoutSlug && deps.recall) {
        const hKey = `${site.app}:${checkoutSlug}`;
        const c: CheckoutVisit = (checkout = { key: hKey, entry: null, dismissed: false, note: null, noteKey: null });
        void Promise.all([Promise.resolve().then(() => deps.recall!(hKey)).catch(() => null), waitForCheckoutCart(current)]).then(([entry]) => {
          if (!current()) return;
          c.entry = entry;
          c.recalled = true;
          syncNote();
        }).catch(() => {});
      }
      return;
    }
    widget ??= mountWidget(deps.doc, handlers, (d) => site.widgetAnchor(d));
    renderState({ kind: 'loading', home: site.app });

    request(url, undefined);
  }

  try {
    deps.onPanelAsk?.((lang) => tabAnswer(site.app, currentSlug ? shown : null, lang));
  } catch {
    // orphaned tab after an extension reload: the panel says to reload this tab
  }
  deps.onUrlChange(handle);
  // A theme switch changes no cards or cart, so the page observer misses it: redraw widget, tags and note now.
  // The render key holds the theme, so unrelated <body> style flips (a site's modal locking scroll) redraw nothing.
  deps.onThemeChange?.(() => {
    if (comparison) showResult(false);
    else if (widget) renderState(message);
    syncNote();
  });
  deps.onPageChange(() => {
    if (feeWatch) {
      readFees();
      recheckLateCart();
    }
    // Uber's checkout store is known only once its draft orders are read: then the page becomes that store's checkout.
    if (pageKeyOf(currentUrl) !== pageKey) return handle(currentUrl);
    showResult(false);
    if (checkout?.recalled) syncNote();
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
    return { site: { ...woltSite(seen), onPageChange: observePage }, seen };
  };
  const wolt = location.hostname === 'www.ubereats.com' ? null : woltPage();
  // Uber's cart comes from its own draft-orders API (same-origin, the user's cookies), so its site wraps page changes.
  const site = wolt ? wolt.site : uberSite({ fetch: (url, init) => fetch(new URL(url, location.origin), init), pageChanges: observePage });

  // One URL poller and one page-change source, fanned out to the menu script and the list badges.
  const urlCbs: ((url: string) => void)[] = [];
  const pageCbs: (() => void)[] = [];
  site.onPageChange(() => {
    for (const cb of pageCbs) cb();
  });
  {
    let last = location.href;
    const check = () => {
      if (location.href !== last) {
        last = location.href;
        for (const cb of urlCbs) cb(last);
      }
    };
    setInterval(check, 500);
    addEventListener('popstate', check);
  }
  const onUrlChange = (cb: (url: string) => void) => void urlCbs.push(cb);
  const onPageChange = (cb: () => void) => void pageCbs.push(cb);
  // One theme watcher (OS preference + <html>/<body> theme attributes), fanned out to the widget and the list badges.
  const themeCbs: (() => void)[] = [];
  watchTheme(document, window, () => {
    for (const cb of themeCbs) cb();
  });
  const onThemeChange = (cb: () => void) => void themeCbs.push(cb);

  const settings: SettingsSource = {
    load: () => loadSettings(chrome.storage.sync),
    onChange: (cb) =>
      chrome.storage.onChanged.addListener((ch, area) => {
        if (area === 'sync' && ch[SETTINGS_KEY]) cb(parseSettings(ch[SETTINGS_KEY].newValue));
      }),
  };

  startContentScript({
    site,
    doc: document,
    initialUrl: location.href,
    prefs: chrome.storage.local,
    settings,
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
    fees: (() => {
      const fees = feeStore(chrome.storage.local);
      return {
        load: () => fees.load(),
        learn: async (app, f, at) => {
          try {
            await fees.learn(app, f, at);
          } catch {
            // orphaned tab after an extension reload: nothing to store
          }
        },
        onChange: (cb) =>
          chrome.storage.onChanged.addListener((ch, area) => {
            if (area === 'local' && ch[FEES_KEY]) cb(parseFeeMemory(ch[FEES_KEY].newValue));
          }),
      };
    })(),
    savings: (() => {
      const store = savingsStore(chrome.storage.local);
      return {
        setPending: async (p) => {
          try {
            await store.setPending(p);
          } catch {
            // orphaned tab after an extension reload: nothing to store
          }
        },
        dropPending: async (app) => {
          try {
            await store.dropPending(app);
          } catch {
            // orphaned tab after an extension reload: nothing to drop
          }
        },
        confirm: async (app, id, now) => {
          try {
            return await store.confirm(app, id, now);
          } catch {
            return 'none'; // orphaned tab after an extension reload
          }
        },
      };
    })(),
    health: (() => {
      const status = healthStatusStore(chrome.storage.local);
      return {
        compare: (app, r) => {
          try {
            status.recordCompare(app, r).catch(() => {});
          } catch {
            // orphaned tab after an extension reload: nothing to record
          }
        },
        checkout: (app, r) => {
          try {
            status.recordCheckout(app, r).catch(() => {});
          } catch {
            // orphaned tab after an extension reload: nothing to record
          }
        },
      };
    })(),
    stars: (() => {
      const store = starStore(chrome.storage.local);
      return {
        list: () => store.list(),
        add: (c, now) => store.add(c, now),
        remove: (c) => store.remove(c),
        refresh: (c, now) => store.refresh(c, now),
        onChange: (cb) =>
          chrome.storage.onChanged.addListener((ch, area) => {
            if (area === 'local' && ch[STARS_KEY]) cb(parseStars(ch[STARS_KEY].newValue));
          }),
      };
    })(),
    onPanelAsk: (answer) => {
      try {
        chrome.runtime.onMessage.addListener((m: unknown, sender, send) => {
          try {
            if (sender.id !== chrome.runtime.id || !isPanelTabRequest(m)) return false;
            send(answer(m.lang));
          } catch {
            // orphaned tab after an extension reload: no answer, the panel says to reload this tab
          }
          return false;
        });
      } catch {
        // orphaned tab after an extension reload: nothing to listen to
      }
    },
    send: (req) => chrome.runtime.sendMessage<CompareRequest, CompareResponse>(req),
    onPageChange,
    onThemeChange,
    onUrlChange,
  });

  startListBadges({
    app: site.app,
    doc: document,
    initialUrl: location.href,
    onUrlChange,
    onPageChange,
    onThemeChange,
    send: async (req) => {
      try {
        return (await chrome.runtime.sendMessage<ListBadgesRequest, ListBadgesResponse>(req)) ?? { kind: 'error', failure: { cls: 'no-answer' } };
      } catch {
        return { kind: 'error', failure: { cls: 'reload' } }; // orphaned tab after an extension reload
      }
    },
    settings,
    lang: site.lang,
    theme: site.theme,
    woltAddr: () => (wolt ? woltListAddr(location.href, document.cookie, wolt.seen) : null),
    health: (() => {
      const status = healthStatusStore(chrome.storage.local);
      return {
        list: (app, r) => {
          try {
            status.recordList(app, r).catch(() => {});
          } catch {
            // orphaned tab after an extension reload: nothing to record
          }
        },
      };
    })(),
  });
}
