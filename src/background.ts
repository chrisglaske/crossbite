// Background service worker: answers 'compare' and 'list-badges' messages from the content script.
import { ParseError, type Venue } from './model';
import { buildComparison, type App, type BranchOption, type Comparison } from './compare';
import { AMBIGUOUS_KM, rankBranches, searchBrand, type RankedBranch } from './match/branch';
import { pairStore, type Pair, type PairStore } from './pairs';
import { syncStarPairs } from './starPairs';
import { parseStars, STARS_KEY } from './stars';
import { woltPlusStore, type WoltPlusStore } from './membership';
import { createUberClient, NoUberAddress } from './ubereats/client';
import { createWoltClient, WoltBusy, type WoltClient } from './wolt/client';
import type { WoltPageInfo } from './wolt/parse';
import type { WoltMenuRead } from './wolt/dom';
import { mergeWoltMenu } from './wolt/merge';
import { headsUpStore, type HeadsUpEntry } from './headsUp';
import { applyBadge, badgeFor, loadUpdate, refreshUpdate } from './updates';
import { classifyError } from './health/classify';
import type { Failure } from './health/types';
import { createListService, isListBadgesRequest } from './list/service';

export const CACHE_MS = 10 * 60_000;
export const UPDATE_HINT = 'Wolt or Uber Eats changed their data format — this extension may need an update.';

export type WoltCompareRequest = {
  type: 'compare';
  home: 'wolt';
  slug: string;
  url: string;
  /** Wolt+ pill and fee text read from the venue page */
  page: WoltPageInfo;
  /** Wolt delivery address (from the page's own venue request), null if unknown */
  woltAddr: { lat: number; lon: number } | null;
  /** item prices/deals, cart and cart deals as the venue page shows them */
  woltMenu: WoltMenuRead;
  /** Uber Eats store id the user chose */
  pick?: string;
};

export type UberCompareRequest = {
  type: 'compare';
  home: 'uber';
  /** Uber Eats store uuid */
  storeId: string;
  url: string;
  /** Wolt venue slug the user chose */
  pick?: string;
};

export type CompareRequest = WoltCompareRequest | UberCompareRequest;

export type OpenSettingsRequest = { type: 'open-settings' };

export type RememberRequest = { type: 'heads-up-remember'; entry: Omit<HeadsUpEntry, 'dismissed'> };
export type RecallRequest = { type: 'heads-up-recall'; key: string };
export type DismissRequest = { type: 'heads-up-dismiss'; key: string };
export type HeadsUpRequest = RememberRequest | RecallRequest | DismissRequest;

/** Page to open after an install event; only a fresh install gets the welcome. */
export function welcomeUrlFor(reason: string, version: string, previousVersion?: string): string | null {
  if (reason === 'install') return 'options.html?welcome=1';
  // A plain reload of an unpacked extension also reports 'update': only a real version change counts.
  if (reason === 'update' && previousVersion !== version) return `options.html?updated=${encodeURIComponent(version)}`;
  return null;
}

export type CompareResponse =
  | { kind: 'result'; comparison: Comparison }
  | { kind: 'no-uber-address' }
  | { kind: 'no-branch'; home: App; venue: Venue }
  | { kind: 'error'; message: string; code?: 'no-answer' | 'reload' | 'update' | 'busy'; failure?: Failure };

/** What the network told us (cached); on Wolt pages the page menu is merged in fresh on every request. */
type Lookup =
  | {
      kind: 'found';
      wolt: Venue;
      uber: Venue;
      branch: { distanceKm: number; ambiguous: boolean };
      uberLoc: { lat: number; lon: number };
      awayId: string;
      candidates: BranchOption[];
    }
  | { kind: 'no-branch'; venue: Venue };

export interface CacheEntry {
  at: number;
  lookup: Lookup;
}

export interface CompareCache {
  get(key: string): CacheEntry | undefined;
  set(key: string, entry: CacheEntry): void;
  delete(key: string): void;
}

export function memoryCache(map = new Map<string, CacheEntry>()): CompareCache {
  return { get: (key) => map.get(key), set: (key, e) => void map.set(key, e), delete: (key) => void map.delete(key) };
}

type Area = Pick<chrome.storage.StorageArea, 'get' | 'set'>;

function memoryArea(): Area {
  const m = new Map<string, unknown>();
  return {
    get: async (key: string) => ({ [key]: m.get(key) }),
    set: async (items: Record<string, unknown>) => {
      for (const [k, v] of Object.entries(items)) m.set(k, v);
    },
  } as unknown as Area;
}

export interface CompareDeps {
  /** only the calls a comparison makes (the health probes use the clients directly) */
  wolt: Pick<WoltClient, 'venue' | 'search'>;
  uber: Pick<ReturnType<typeof createUberClient>, 'location' | 'search' | 'store'>;
  now: () => number;
  cache?: CompareCache;
  pairs?: PairStore;
  woltPlus?: WoltPlusStore;
}

const defaultCache = memoryCache();
const defaultPairs = pairStore(memoryArea());
const defaultWoltPlus = woltPlusStore(memoryArea());

const toOption = (r: RankedBranch): BranchOption => ({ id: r.branch.id, name: r.branch.name, distanceKm: r.distanceKm, url: r.branch.url });

/** The user's chosen pair if its away branch is still a candidate, else the nearest (never stored). */
async function choose(
  home: App,
  homeId: string,
  ranked: RankedBranch[],
  pairs: PairStore,
): Promise<{ picked: RankedBranch; ambiguous: boolean } | null> {
  const [best, second] = ranked;
  if (!best) return null;
  const stored = await pairs.forHome(home, homeId);
  const storedId = stored?.chosen ? (home === 'wolt' ? stored.uber : stored.wolt) : null;
  const hit = storedId != null ? ranked.find((r) => r.branch.id === storedId) : undefined;
  if (hit) return { picked: hit, ambiguous: false };
  return { picked: best, ambiguous: second != null && second.distanceKm - best.distanceKm <= AMBIGUOUS_KM };
}

/** The Uber store with the brand Wolt is searched by (see searchBrand). */
function withSearchBrand(uber: Venue): Venue {
  const brand = searchBrand(uber.brand, uber.name);
  return brand === uber.brand ? uber : { ...uber, brand };
}

/** The answer for an error that escaped handleCompare (the listener's last resort). */
export function compareErrorResponse(e: unknown): CompareResponse {
  return { kind: 'error', message: String(e), failure: classifyError(e) };
}

type LookupFailure = Extract<CompareResponse, { kind: 'error' }> | { kind: 'no-uber-address' };
const isFailure = (r: Lookup | LookupFailure): r is LookupFailure => r.kind === 'error' || r.kind === 'no-uber-address';

/** Lookups still running, per compare cache (so separate caches, as in tests, never share). */
const running = new WeakMap<CompareCache, Map<string, Promise<Lookup | LookupFailure>>>();
function runningFor(cache: CompareCache): Map<string, Promise<Lookup | LookupFailure>> {
  let m = running.get(cache);
  if (!m) running.set(cache, (m = new Map()));
  return m;
}

/**
 * Drops a cached comparison and disowns a lookup still running for it: that run read the pairs before they changed, so
 * it still answers its own askers but neither caches its result nor answers later asks.
 */
function forget(cache: CompareCache, key: string): void {
  cache.delete(key);
  runningFor(cache).delete(key);
}

/** What the network says about this restaurant (both venues, the branch), or why it can't be told. */
async function findLookup(req: CompareRequest, deps: CompareDeps, pairs: PairStore, woltPlus: WoltPlusStore): Promise<Lookup | LookupFailure> {
  let lookup: Lookup;
  try {
    const uberLoc = await deps.uber.location();
    if (uberLoc === NoUberAddress) return { kind: 'no-uber-address' };
    if (req.home === 'wolt') {
      const wolt = await deps.wolt.venue(req.slug, req.url, req.woltAddr ?? uberLoc, req.page);
      if (wolt.hasMembership != null) await woltPlus.set(wolt.hasMembership, deps.now());
      const ranked = rankBranches(wolt, await deps.uber.search(wolt.brand));
      const chosen = await choose('wolt', req.slug, ranked, pairs);
      lookup = chosen
        ? {
            kind: 'found',
            wolt,
            uber: await deps.uber.store(chosen.picked.branch.id),
            branch: { distanceKm: chosen.picked.distanceKm, ambiguous: chosen.ambiguous },
            uberLoc,
            awayId: chosen.picked.branch.id,
            candidates: ranked.map(toOption),
          }
        : { kind: 'no-branch', venue: wolt };
    } else {
      const uber = await deps.uber.store(req.storeId);
      const searched = withSearchBrand(uber);
      const ranked = rankBranches(searched, await deps.wolt.search(searched.brand, uberLoc));
      const chosen = await choose('uber', req.storeId, ranked, pairs);
      if (!chosen) {
        lookup = { kind: 'no-branch', venue: searched };
      } else {
        const { branch } = chosen.picked;
        const wolt = await deps.wolt.venue(branch.id, branch.url, uberLoc, { hasMembership: await woltPlus.get(), feeText: null });
        // A remembered member's own Wolt fee can't be read here: Wolt's API quotes the non-member fee. Keep it,
        // flagged, so deals.ts counts it as an estimate (≈) below the Wolt+ threshold and guesses €0 above it.
        lookup = {
          kind: 'found',
          wolt: wolt.hasMembership === true ? { ...wolt, deliveryFeeQuotedForNonMember: true } : wolt,
          uber,
          branch: { distanceKm: chosen.picked.distanceKm, ambiguous: chosen.ambiguous },
          uberLoc,
          awayId: branch.id,
          candidates: ranked.map(toOption),
        };
      }
    }
  } catch (e) {
    const failure = classifyError(e);
    if (e instanceof ParseError) return { kind: 'error', message: UPDATE_HINT, code: 'update', failure };
    if (e instanceof WoltBusy) return { kind: 'error', message: e.message, code: 'busy', failure };
    return { kind: 'error', message: e instanceof Error ? e.message : String(e), failure };
  }
  return lookup;
}

export async function handleCompare(req: CompareRequest, deps: CompareDeps): Promise<CompareResponse> {
  const cache = deps.cache ?? defaultCache;
  const pairs = deps.pairs ?? defaultPairs;
  const woltPlus = deps.woltPlus ?? defaultWoltPlus;
  const home: App = req.home;
  const homeId = req.home === 'wolt' ? req.slug : req.storeId;
  const key = `${home}:${homeId}`;

  try {
    if (req.pick) {
      const away: App = home === 'wolt' ? 'uber' : 'wolt';
      // The other side's cached comparisons (the picked one, and the one this restaurant was paired with) are stale now.
      const before = await pairs.forHome(home, homeId);
      if (before) forget(cache, `${away}:${home === 'wolt' ? before.uber : before.wolt}`);
      await pairs.save(home === 'wolt' ? { wolt: homeId, uber: req.pick, chosen: true } : { wolt: req.pick, uber: homeId, chosen: true });
      forget(cache, `${away}:${req.pick}`);
    }
  } catch (e) {
    return { kind: 'error', message: e instanceof Error ? e.message : String(e), failure: classifyError(e) };
  }

  const hit = cache.get(key);
  let lookup: Lookup;
  if (hit?.lookup && deps.now() - hit.at <= CACHE_MS && !(req.pick && hit.lookup.kind === 'found' && hit.lookup.awayId !== req.pick)) {
    lookup = hit.lookup;
  } else {
    // One lookup per restaurant at a time: an ask while one runs (a second tab, a reload, a re-ask) joins it. A branch
    // pick never joins (it must read its own branch) but becomes the running one, so an older run neither answers
    // later asks nor overwrites the cache with the branch from before the pick.
    const runs = runningFor(cache);
    let run = req.pick ? undefined : runs.get(key);
    if (!run) {
      const mine: Promise<Lookup | LookupFailure> = findLookup(req, deps, pairs, woltPlus).then(
        (r) => {
          if (runs.get(key) === mine) {
            runs.delete(key);
            if (!isFailure(r)) cache.set(key, { at: deps.now(), lookup: r });
          }
          return r;
        },
        (e: unknown) => {
          if (runs.get(key) === mine) runs.delete(key);
          throw e;
        },
      );
      runs.set(key, mine);
      run = mine;
    }
    const r = await run;
    if (isFailure(r)) return r;
    lookup = r;
  }

  if (lookup.kind === 'no-branch') return { kind: 'no-branch', home, venue: lookup.venue };
  if (req.home === 'uber') {
    return { kind: 'result', comparison: buildComparison(lookup.wolt, lookup.uber, lookup.branch, null, lookup.uberLoc, 'uber', lookup.candidates, lookup.awayId) };
  }
  const wolt = mergeWoltMenu(lookup.wolt, req.woltMenu);
  return { kind: 'result', comparison: buildComparison(wolt, lookup.uber, lookup.branch, req.woltAddr, lookup.uberLoc, 'wolt', lookup.candidates, lookup.awayId) };
}

export interface StarPairDeps {
  /** chrome.storage.local, where stars.v1 lives */
  local: Pick<chrome.storage.StorageArea, 'get'>;
  onChanged: Pick<typeof chrome.storage.onChanged, 'addListener'>;
  pairs: PairStore;
  cache: () => Promise<CompareCache>;
}

/**
 * Keeps star-made pairs in step with the stars: once at worker start (also the migration for older stars) and on every
 * stars.v1 change. Runs one sync at a time; a changed pair drops both sides' cached comparisons, so the next compare
 * (and the list badges, which read pairs and the compare cache) use the new pair. Resolves after the first sync.
 */
export function watchStarPairs(deps: StarPairDeps): Promise<void> {
  let chain: Promise<void> = Promise.resolve();
  const sync = () => {
    chain = chain
      .then(async () => {
        const stars = parseStars((await deps.local.get(STARS_KEY))[STARS_KEY]);
        const changed: Pair[] = [];
        await syncStarPairs(stars, deps.pairs, (p) => changed.push(p));
        if (changed.length === 0) return;
        const cache = await deps.cache();
        for (const p of changed) {
          forget(cache, `wolt:${p.wolt}`);
          forget(cache, `uber:${p.uber}`);
        }
      })
      .catch(() => {});
    return chain;
  };
  deps.onChanged.addListener((changes, area) => {
    if (area === 'local' && STARS_KEY in changes) void sync();
  });
  return sync();
}

/** In-memory cache mirrored to chrome.storage.session so it survives service-worker restarts. */
async function sessionCache(): Promise<CompareCache> {
  // v3: keyed by home:id, lookups carry candidates
  const KEY = 'compareCache.v3';
  const stored = (await chrome.storage.session.get(KEY))[KEY] as Record<string, CacheEntry> | undefined;
  const map = new Map(Object.entries(stored ?? {}));
  return {
    get: (slug) => map.get(slug),
    set(slug, entry) {
      map.set(slug, entry);
      void chrome.storage.session.set({ [KEY]: Object.fromEntries(map) });
    },
    delete(slug) {
      if (!map.delete(slug)) return;
      void chrome.storage.session.set({ [KEY]: Object.fromEntries(map) });
    },
  };
}

function isCompareRequest(m: unknown): m is CompareRequest {
  return typeof m === 'object' && m !== null && (m as { type?: unknown }).type === 'compare';
}

function isOpenSettingsRequest(m: unknown): m is OpenSettingsRequest {
  return typeof m === 'object' && m !== null && (m as { type?: unknown }).type === 'open-settings';
}

export function isHeadsUpRequest(m: unknown): m is HeadsUpRequest {
  if (typeof m !== 'object' || m === null) return false;
  const r = m as { type?: unknown; key?: unknown; entry?: unknown };
  if (r.type === 'heads-up-remember') return typeof r.entry === 'object' && r.entry !== null;
  return (r.type === 'heads-up-recall' || r.type === 'heads-up-dismiss') && typeof r.key === 'string';
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  // A new version must not serve what an older one cached.
  chrome.runtime.onInstalled.addListener((details) => {
    void chrome.storage.session.clear();
    const url = welcomeUrlFor(details.reason, chrome.runtime.getManifest().version, details.previousVersion);
    if (url) void chrome.tabs.create({ url: chrome.runtime.getURL(url) });
  });
  // Badge from what we already know first (clears offline after an update), then ask GitHub (once a day).
  const running = chrome.runtime.getManifest().version;
  void loadUpdate(chrome.storage.local)
    .then((s) => applyBadge(chrome.action, badgeFor(s, running)))
    .then(() => refreshUpdate({ store: chrome.storage.local, fetch: fetch.bind(globalThis), now: () => Date.now() }))
    .then((s) => applyBadge(chrome.action, badgeFor(s, running)))
    .catch(() => {});
  const cacheReady = sessionCache();
  const deps = {
    wolt: createWoltClient(fetch.bind(globalThis)),
    uber: createUberClient(fetch.bind(globalThis), async (name) => {
      const c = await chrome.cookies.get({ url: 'https://www.ubereats.com/', name });
      return c?.value ?? null;
    }),
    now: () => Date.now(),
    pairs: pairStore(chrome.storage.local),
    woltPlus: woltPlusStore(chrome.storage.local),
  };
  void watchStarPairs({ local: chrome.storage.local, onChanged: chrome.storage.onChanged, pairs: deps.pairs, cache: () => cacheReady });
  const headsUp = headsUpStore(chrome.storage.session);
  // One list service sharing the compare path's clients, so the Wolt list cache is shared. Its 429 pauses and
  // snapshots are mirrored to chrome.storage.session: the worker stops after about 30 s idle.
  const LIST_KEY = 'listState.v1';
  const listPersist = {
    load: async () => (await chrome.storage.session.get(LIST_KEY))[LIST_KEY],
    save: (state: unknown) => void chrome.storage.session.set({ [LIST_KEY]: state }).catch(() => {}),
  };
  const listReady = cacheReady.then((cache) =>
    createListService({ wolt: deps.wolt, uber: deps.uber, pairs: deps.pairs, cache, now: deps.now, persist: listPersist }),
  );
  chrome.runtime.onMessage.addListener((msg: unknown, _sender, sendResponse) => {
    if (isHeadsUpRequest(msg)) {
      if (msg.type === 'heads-up-recall') {
        void headsUp.recall(msg.key).then(sendResponse, () => sendResponse(null));
        return true; // async response
      }
      void (msg.type === 'heads-up-remember' ? headsUp.remember(msg.entry) : headsUp.dismiss(msg.key)).catch(() => {});
      return false;
    }
    if (isOpenSettingsRequest(msg)) {
      void chrome.runtime.openOptionsPage();
      return false;
    }
    if (isListBadgesRequest(msg)) {
      void listReady
        .then((svc) => svc.handle(msg))
        .then(sendResponse, (e: unknown) => sendResponse({ kind: 'error', failure: classifyError(e) }));
      return true; // async response
    }
    if (!isCompareRequest(msg)) return false;
    void cacheReady
      .then((cache) => handleCompare(msg, { ...deps, cache }))
      .then(sendResponse, (e: unknown) => sendResponse(compareErrorResponse(e)));
    return true; // async response
  });
}
