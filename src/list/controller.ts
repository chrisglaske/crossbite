// Content side of the list badges: watches the restaurant cards on a list page, asks the background about the
// visible ones in small batches (one request at a time), and shows one badge per card plus the "Better on …" chip.
import { away, type App } from '../compare';
import type { SettingsSource } from '../content';
import type { ListRecord } from '../health/status';
import { APP_NAME } from '../health/strings';
import { clearFades, fadeElements } from '../panel/filters';
import { langFromUrl, type Lang } from '../panel/strings';
import type { Theme } from '../panel/theme';
import { DEFAULT_SETTINGS, type Settings } from '../settings';
import { chooseBadge, type Badge } from './badge';
import { readListCards, type ListCardRef } from './cards';
import { mountChip, type Chip } from './chip';
import { applyBadge, clearBadges } from './render';
import { MAX_BATCH, type ListBadgesRequest, type ListBadgesResponse } from './service';
import { L } from './strings';
import type { ListFacts, ListResult } from './types';
import { isUberList, isWoltList } from './urls';

/** Answers are reused in the tab for this long (SPA navigation re-badges at once). */
const RESULT_TTL_MS = 10 * 60_000;
const DEBOUNCE_MS = 250;
/** While the other app's list is still loading, cards without an answer yet are asked again this often. */
const REASK_MS = 3_000;
/** The chip comes back this long after the last scroll event. */
const SCROLL_SETTLE_MS = 500;
/** Shortest wait after busy or an error before asking again. */
const RETRY_MIN_MS = 30_000;

export interface Observe {
  (cb: (visible: Element[]) => void): { watch(el: Element): void; disconnect(): void };
}

/** The real observer: cards within 200 px of the window count as visible. */
const intersectionObserve: Observe = (cb) => {
  const io = new IntersectionObserver(
    (entries) => cb(entries.filter((e) => e.isIntersecting).map((e) => e.target)),
    { rootMargin: '200px 0px' },
  );
  return { watch: (el) => io.observe(el), disconnect: () => io.disconnect() };
};

/** Snapshot facts with what the card shows on top (a fact the card doesn't show never hides the snapshot's). */
function merge(snapshot: ListFacts | null, page: Partial<ListFacts>): Partial<ListFacts> {
  const out: Partial<ListFacts> = { ...(snapshot ?? {}) };
  for (const [k, v] of Object.entries(page) as [keyof ListFacts, never][]) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

export function startListBadges(deps: {
  app: App;
  doc: Document;
  initialUrl: string;
  onUrlChange(cb: (url: string) => void): void;
  onPageChange(cb: () => void): void;
  /** fires when the page may have switched light/dark */
  onThemeChange?(cb: () => void): void;
  send(req: ListBadgesRequest): Promise<ListBadgesResponse>;
  settings: SettingsSource | null;
  lang(s: Settings, url: string): Lang;
  theme(s: Settings, doc: Document): Theme;
  woltAddr(): { lat: number; lon: number } | null;
  observe?: Observe;
  health?: { list(app: App, r: ListRecord): void } | null;
  now?: () => number;
  setTimer?: typeof setTimeout;
  clearTimer?: typeof clearTimeout;
}): void {
  const { app, doc } = deps;
  const now = deps.now ?? (() => Date.now());
  const setTimer = deps.setTimer ?? setTimeout;
  const clearTimer = deps.clearTimer ?? clearTimeout;
  const observe = deps.observe ?? intersectionObserve;
  const isList = app === 'wolt' ? isWoltList : isUberList;
  const awayName = APP_NAME[away(app)];

  let url = deps.initialUrl;
  // Until the settings are loaded nothing shows; without a settings source the defaults apply.
  let settings: Settings | null = deps.settings ? null : DEFAULT_SETTINGS;

  /** per tab, across visits: id → answer; `provisional` answers came from a feed still loading and are asked again */
  const results = new Map<string, { at: number; result: ListResult; provisional: boolean }>();
  const names = new Map<string, string>();
  const queue: string[] = [];
  const inFlight = new Set<string>();
  let sending = false;

  // Per page visit (ends on any URL change or when badges go away).
  let visit = 0;
  let stopped = false;
  let errors = 0;
  let recordedOk = false;
  let chipOn = false;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let reaskTimer: ReturnType<typeof setTimeout> | undefined;
  /** cards answered "pending" or provisionally this visit (the other app's list was still loading); asked again until final */
  const pending = new Set<string>();
  let debounce: ReturnType<typeof setTimeout> | undefined;
  let scrollTimer: ReturnType<typeof setTimeout> | undefined;

  let watcher: ReturnType<Observe> | null = null;
  const watched = new Set<Element>();
  let refs: ListCardRef[] = [];
  let byEl = new Map<Element, ListCardRef>();
  const shown = new Map<Element, Badge>();
  let chip: Chip | null = null;
  /** whether our chip faded cards (the fade attribute and style are shared with the menu widget's filter) */
  let faded = false;

  const active = () => settings != null && settings.badges && isList(url);
  /** an answer recent enough to show (provisional ones included) */
  const fresh = (id: string) => {
    const r = results.get(id);
    return r != null && now() - r.at <= RESULT_TTL_MS;
  };
  /** an answer that needs no asking again: fresh and from the whole list, not a provisional one */
  const settled = (id: string) => fresh(id) && !results.get(id)!.provisional;

  function record(r: Omit<ListRecord, 'at' | 'badges'>) {
    try {
      deps.health?.list(app, { at: now(), badges: shown.size, ...r });
    } catch {
      // orphaned tab after an extension reload: nothing to record
    }
  }

  function clearTimers() {
    clearTimer(retryTimer);
    clearTimer(debounce);
    clearTimer(reaskTimer);
    retryTimer = debounce = reaskTimer = undefined;
  }

  /** Ends the page visit: forgets the queue, the retry state and the chip state. */
  function newVisit() {
    visit++;
    stopped = false;
    errors = 0;
    recordedOk = false;
    chipOn = false;
    queue.length = 0;
    pending.clear();
    clearTimers();
  }

  function teardown() {
    newVisit();
    clearTimer(scrollTimer);
    scrollTimer = undefined;
    watcher?.disconnect();
    watcher = null;
    watched.clear();
    refs = [];
    byEl = new Map();
    shown.clear();
    clearBadges(doc);
    chip?.destroy();
    chip = null;
    unfade();
  }

  /** Clears only fades this controller made, so a menu page's filter survives a settings change. */
  function unfade() {
    if (!faded) return;
    faded = false;
    clearFades(doc);
  }

  function applyFades() {
    if (!chipOn) return unfade();
    faded = true;
    fadeElements(doc, refs.map((r): [Element, boolean] => [r.el, !shown.get(r.el)?.better]));
  }

  function renderAll() {
    if (!active() || !settings) return;
    const lang = deps.lang(settings, url);
    const theme = deps.theme(settings, doc);
    shown.clear();
    for (const ref of refs) {
      const hit = fresh(ref.id) ? results.get(ref.id)!.result : null;
      const badge = hit ? chooseBadge(app, merge(hit.kind === 'match' ? hit.home : null, ref.page), hit, lang) : null;
      applyBadge(ref, badge, app, theme, doc);
      if (badge) shown.set(ref.el, badge);
    }
    if (shown.size > 0) {
      chip ??= mountChip(doc, {
        onToggle: (on) => {
          chipOn = on;
          applyFades();
        },
      });
      // One place can sit in several carousels: count restaurants, not cards.
      const n = new Set(refs.filter((r) => shown.get(r.el)?.better).map((r) => r.id)).size;
      chip.render(L[lang].chip(awayName, n), L[lang].chipTitle(awayName), chipOn, theme);
    }
    applyFades();
  }

  function enqueue(els: Element[]) {
    if (!active()) return;
    for (const el of els) {
      const ref = byEl.get(el);
      if (!ref || settled(ref.id) || inFlight.has(ref.id) || queue.includes(ref.id)) continue;
      names.set(ref.id, ref.name);
      queue.push(ref.id);
    }
    schedule();
  }

  function schedule(ms = DEBOUNCE_MS) {
    if (!queue.length || stopped || retryTimer !== undefined || !active()) return;
    clearTimer(debounce);
    debounce = setTimer(() => {
      debounce = undefined;
      void flush();
    }, ms);
  }

  function retryIn(ms: number) {
    clearTimer(retryTimer);
    retryTimer = setTimer(() => {
      retryTimer = undefined;
      void flush();
    }, Math.max(ms, RETRY_MIN_MS));
  }

  async function flush() {
    if (sending || stopped || retryTimer !== undefined || !active()) return;
    const batch = queue.splice(0, MAX_BATCH).filter((id) => !settled(id));
    if (!batch.length) return;
    const myVisit = visit;
    sending = true;
    for (const id of batch) inFlight.add(id);
    let res: ListBadgesResponse;
    try {
      res = await deps.send({
        type: 'list-badges',
        home: app,
        cards: batch.map((id) => ({ id, name: names.get(id) ?? '' })),
        woltAddr: app === 'wolt' ? deps.woltAddr() : null,
        lang: langFromUrl(url),
      });
    } catch {
      res = { kind: 'error', failure: { cls: 'no-answer' } };
    }
    sending = false;
    for (const id of batch) inFlight.delete(id);

    if (res.kind === 'ok') {
      const at = now();
      for (const id of batch) {
        const result = res.results[id] ?? { kind: 'unknown' };
        // a pending answer is not an answer: never kept, so the card is asked again
        if (result.kind === 'pending') {
          if (myVisit === visit) pending.add(id);
          continue;
        }
        // a match from a feed still loading is shown at once but asked again: a later page can bring a nearer or
        // delivering branch, or the store's own entry with its fee and time
        const provisional = !res.final;
        if (provisional && myVisit === visit) pending.add(id);
        else pending.delete(id);
        results.set(id, { at, result, provisional });
      }
    }
    if (myVisit !== visit || !active()) {
      // The page changed or badges went off while asking: answers are kept and shown on the new page (its cards
      // skipped these ids while they were in flight); the rest is the new visit's business.
      renderAll();
      schedule();
      return;
    }
    switch (res.kind) {
      case 'ok':
        errors = 0;
        renderAll();
        reaskLater();
        if (!recordedOk) {
          recordedOk = true;
          record({ outcome: 'ok' });
        }
        schedule(0);
        return;
      case 'busy':
        queue.unshift(...batch);
        record({ outcome: 'error', failure: { cls: 'rate-limited', endpoint: res.endpoint } });
        retryIn(res.retryInMs);
        return;
      case 'error':
        queue.unshift(...batch);
        if (res.failure.cls !== 'reload') record({ outcome: 'error', failure: res.failure });
        if (++errors >= 2) {
          stopped = true;
          return;
        }
        retryIn(RETRY_MIN_MS);
        return;
      case 'no-uber-address':
        stopped = true;
        return;
    }
  }

  /** Asks again for the pending cards still on the page, once, after REASK_MS (from the feed the worker keeps). */
  function reaskLater() {
    if (!pending.size || reaskTimer !== undefined) return;
    reaskTimer = setTimer(() => {
      reaskTimer = undefined;
      const onPage = new Set(refs.map((r) => r.id));
      for (const id of pending) {
        if (!onPage.has(id) || settled(id) || inFlight.has(id) || queue.includes(id)) continue;
        queue.push(id);
      }
      pending.clear();
      schedule(0);
    }, REASK_MS);
  }

  /** Reads the cards, watches new ones, and re-renders what is known. */
  function scan() {
    if (!active()) return;
    watcher ??= observe(enqueue);
    refs = readListCards(app, doc);
    byEl = new Map(refs.map((r) => [r.el, r]));
    for (const ref of refs) {
      if (watched.has(ref.el)) continue;
      watched.add(ref.el);
      watcher.watch(ref.el);
    }
    renderAll();
  }

  function sync() {
    if (active()) scan();
    else teardown();
  }

  deps.onUrlChange((next) => {
    if (next === url) return;
    url = next;
    teardown();
    sync();
  });
  deps.onPageChange(() => {
    if (active()) scan();
  });
  deps.onThemeChange?.(() => renderAll());
  // The chip covers cards in the bottom-right corner: it steps aside while the page scrolls.
  doc.defaultView?.addEventListener(
    'scroll',
    () => {
      if (!chip) return;
      chip.setScrolling(true);
      clearTimer(scrollTimer);
      scrollTimer = setTimer(() => {
        scrollTimer = undefined;
        chip?.setScrolling(false);
      }, SCROLL_SETTLE_MS);
    },
    { passive: true },
  );

  if (deps.settings) {
    const src = deps.settings;
    try {
      src.onChange((s) => {
        settings = s;
        sync();
      });
      src
        .load()
        .then((s) => {
          settings = s;
          sync();
        })
        .catch(() => {});
    } catch {
      // orphaned tab after an extension reload: no badges
    }
  } else {
    sync();
  }
}
