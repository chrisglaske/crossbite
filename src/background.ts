// Background service worker: answers 'compare' messages from the content script.
import { ParseError, type Venue } from './model';
import { buildComparison, type Comparison } from './compare';
import { pickBranch } from './match/branch';
import { createUberClient, NoUberAddress } from './ubereats/client';
import { createWoltClient, type WoltClient } from './wolt/client';
import type { WoltPageInfo } from './wolt/parse';
import type { WoltMenuRead } from './wolt/dom';
import { mergeWoltMenu } from './wolt/merge';
import { headsUpStore, type HeadsUpEntry } from './headsUp';

export const CACHE_MS = 10 * 60_000;
export const UPDATE_HINT = 'Wolt or Uber Eats changed their data format — this extension may need an update.';

export type CompareRequest = {
  type: 'compare';
  slug: string;
  url: string;
  /** Wolt+ pill and fee text read from the venue page */
  page: WoltPageInfo;
  /** Wolt delivery address (from the page's own venue request), null if unknown */
  woltAddr: { lat: number; lon: number } | null;
  /** item prices/deals, cart and cart deals as the venue page shows them */
  woltMenu: WoltMenuRead;
};

export type OpenSettingsRequest = { type: 'open-settings' };

export type RememberRequest = { type: 'heads-up-remember'; entry: Omit<HeadsUpEntry, 'dismissed'> };
export type RecallRequest = { type: 'heads-up-recall'; slug: string };
export type DismissRequest = { type: 'heads-up-dismiss'; slug: string };
export type HeadsUpRequest = RememberRequest | RecallRequest | DismissRequest;

/** Page to open after an install event; only a fresh install gets the welcome. */
export function welcomeUrlFor(reason: string): string | null {
  return reason === 'install' ? 'options.html?welcome=1' : null;
}

export type CompareResponse =
  | { kind: 'result'; comparison: Comparison }
  | { kind: 'no-uber-address' }
  | { kind: 'no-branch'; wolt: Venue }
  | { kind: 'error'; message: string; code?: 'no-answer' | 'reload' | 'update' };

/** What the network told us (cached); the page menu is merged in fresh on every request. */
type Lookup =
  | { kind: 'found'; wolt: Venue; uber: Venue; pick: NonNullable<ReturnType<typeof pickBranch>>; uberLoc: { lat: number; lon: number } }
  | { kind: 'no-branch'; wolt: Venue };

export interface CacheEntry {
  at: number;
  lookup: Lookup;
}

export interface CompareCache {
  get(slug: string): CacheEntry | undefined;
  set(slug: string, entry: CacheEntry): void;
}

export function memoryCache(map = new Map<string, CacheEntry>()): CompareCache {
  return { get: (slug) => map.get(slug), set: (slug, e) => void map.set(slug, e) };
}

export interface CompareDeps {
  wolt: WoltClient;
  uber: ReturnType<typeof createUberClient>;
  now: () => number;
  cache?: CompareCache;
}

const defaultCache = memoryCache();

export async function handleCompare(req: CompareRequest, deps: CompareDeps): Promise<CompareResponse> {
  const cache = deps.cache ?? defaultCache;
  const hit = cache.get(req.slug);
  let lookup: Lookup;
  if (hit?.lookup && deps.now() - hit.at <= CACHE_MS) {
    lookup = hit.lookup;
  } else {
    try {
      const uberLoc = await deps.uber.location();
      if (uberLoc === NoUberAddress) return { kind: 'no-uber-address' };
      const wolt = await deps.wolt.venue(req.slug, req.url, req.woltAddr ?? uberLoc, req.page);
      const pick = pickBranch(wolt, await deps.uber.search(wolt.brand));
      lookup = pick
        ? { kind: 'found', wolt, pick, uber: await deps.uber.store(pick.branch.id), uberLoc }
        : { kind: 'no-branch', wolt };
    } catch (e) {
      if (e instanceof ParseError) return { kind: 'error', message: UPDATE_HINT, code: 'update' };
      return { kind: 'error', message: e instanceof Error ? e.message : String(e) };
    }
    cache.set(req.slug, { at: deps.now(), lookup });
  }

  const wolt = mergeWoltMenu(lookup.wolt, req.woltMenu);
  if (lookup.kind === 'no-branch') return { kind: 'no-branch', wolt };
  return { kind: 'result', comparison: buildComparison(wolt, lookup.uber, lookup.pick, req.woltAddr, lookup.uberLoc) };
}

/** In-memory cache mirrored to chrome.storage.session so it survives service-worker restarts. */
async function sessionCache(): Promise<CompareCache> {
  // v2: entries hold lookups, not finished comparisons
  const KEY = 'compareCache.v2';
  const stored = (await chrome.storage.session.get(KEY))[KEY] as Record<string, CacheEntry> | undefined;
  const map = new Map(Object.entries(stored ?? {}));
  return {
    get: (slug) => map.get(slug),
    set(slug, entry) {
      map.set(slug, entry);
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
  const r = m as { type?: unknown; slug?: unknown; entry?: unknown };
  if (r.type === 'heads-up-remember') return typeof r.entry === 'object' && r.entry !== null;
  return (r.type === 'heads-up-recall' || r.type === 'heads-up-dismiss') && typeof r.slug === 'string';
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  // A new version must not serve what an older one cached.
  chrome.runtime.onInstalled.addListener((details) => {
    void chrome.storage.session.clear();
    const url = welcomeUrlFor(details.reason);
    if (url) void chrome.tabs.create({ url: chrome.runtime.getURL(url) });
  });
  chrome.action.onClicked.addListener(() => void chrome.runtime.openOptionsPage());
  const cacheReady = sessionCache();
  const deps = {
    wolt: createWoltClient(fetch.bind(globalThis)),
    uber: createUberClient(fetch.bind(globalThis), async (name) => {
      const c = await chrome.cookies.get({ url: 'https://www.ubereats.com/', name });
      return c?.value ?? null;
    }),
    now: () => Date.now(),
  };
  const headsUp = headsUpStore(chrome.storage.session);
  chrome.runtime.onMessage.addListener((msg: unknown, _sender, sendResponse) => {
    if (isHeadsUpRequest(msg)) {
      if (msg.type === 'heads-up-recall') {
        void headsUp.recall(msg.slug).then(sendResponse, () => sendResponse(null));
        return true; // async response
      }
      void (msg.type === 'heads-up-remember' ? headsUp.remember(msg.entry) : headsUp.dismiss(msg.slug)).catch(() => {});
      return false;
    }
    if (isOpenSettingsRequest(msg)) {
      void chrome.runtime.openOptionsPage();
      return false;
    }
    if (!isCompareRequest(msg)) return false;
    void cacheReady
      .then((cache) => handleCompare(msg, { ...deps, cache }))
      .then(sendResponse, (e: unknown) => sendResponse({ kind: 'error', message: String(e) }));
    return true; // async response
  });
}
