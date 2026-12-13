// Background side of the list badges: matches the restaurants on a list page to the other app from two cached
// snapshots (Wolt restaurant list, Uber Eats feed). Nothing here is per card on the network.
import type { App } from '../compare';
import type { CompareCache } from '../background';
import { listFeeCents } from '../fees';
import { distanceKm, rankBranches, sameBrand, searchBrand } from '../match/branch';
import { normalizeName } from '../match/normalize';
import { HttpError, type Venue } from '../model';
import type { PairStore } from '../pairs';
import { classifyError } from '../health/classify';
import type { Failure } from '../health/types';
import { NoUberAddress, type UberFeed, type UberLocation } from '../ubereats/client';
import type { WoltClient } from '../wolt/client';
import { woltVenueBrand } from '../wolt/parse';
import { createBackoff, type BackoffState } from './backoff';
import type { ListFacts, ListPlace, ListResult, WoltList } from './types';

/** Kept here (not imported from background.ts, which imports this module): the compare cache's lifetime. */
const LIST_TTL_MS = 10 * 60_000;
/** Most cards answered per request. */
export const MAX_BATCH = 40;
/** On Wolt pages, a complete Uber feed proves "Only on Wolt" only when both apps deliver to about the same place. */
const SAME_ADDRESS_KM = 1;

type Point = { lat: number; lon: number };
type BusyEndpoint = 'wolt restaurants' | 'uber getFeedV1';

export type ListBadgesRequest = {
  type: 'list-badges';
  home: App;
  cards: { id: string; name: string }[];
  woltAddr: Point | null;
  /** the page's language (its URL): Uber's feed deal text comes in it */
  lang: 'en' | 'de';
};

export type ListBadgesResponse =
  /**
   * final: the Uber feed has been read to its end (the Wolt list is read in one go). Until then only matches are
   * answered; "none" and "unknown" wait as "pending", and the page asks again.
   */
  | { kind: 'ok'; results: Record<string, ListResult>; awayComplete: boolean; final: boolean }
  | { kind: 'busy'; retryInMs: number; endpoint: BusyEndpoint }
  | { kind: 'no-uber-address' }
  | { kind: 'error'; failure: Failure };

type Snap<T> = { key: string; at: number; value: T };

/** What survives a service-worker restart (an MV3 worker stops after about 30 s idle). */
export interface ListState {
  backoff: Partial<Record<BusyEndpoint, BackoffState>>;
  wolt?: Snap<WoltList>;
  uber?: Snap<UberFeed>;
}

export interface ListServiceDeps {
  wolt: Pick<WoltClient, 'list'>;
  uber: { location(): Promise<UberLocation | typeof NoUberAddress>; feed(lang: 'en' | 'de'): Promise<UberFeed> };
  pairs: PairStore;
  cache: CompareCache;
  now: () => number;
  /** Keeps the 429 pauses and both snapshots across worker restarts (chrome.storage.session in the background). */
  persist?: { load(): Promise<unknown>; save(state: ListState): void };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const finite = (v: unknown) => typeof v === 'number' && Number.isFinite(v);

export function isListBadgesRequest(m: unknown): m is ListBadgesRequest {
  if (!isObj(m) || m.type !== 'list-badges') return false;
  if (m.home !== 'wolt' && m.home !== 'uber') return false;
  if (m.lang !== 'en' && m.lang !== 'de') return false;
  if (!Array.isArray(m.cards) || !m.cards.every((c) => isObj(c) && typeof c.id === 'string' && typeof c.name === 'string')) return false;
  return m.woltAddr === null || (isObj(m.woltAddr) && finite(m.woltAddr.lat) && finite(m.woltAddr.lon));
}

/**
 * Wolt places labelled for an Uber store's brand (its title: the feed has no chain name). A place gets the title
 * as its brand when Wolt's rule says so (woltVenueBrand with the title as hint, e.g. "Domino's Berlin Steglitz"),
 * or when the place's own brand starts the title ("McDonald's" for "McDonald's Titania Palast").
 */
export function labelForBrand(list: WoltList, hint: string): ListPlace[] {
  const nh = normalizeName(hint);
  return list.places.map((p) => {
    const brand = woltVenueBrand(p.name, list.city, hint);
    const nb = normalizeName(brand);
    const prefix = brand !== hint && nb !== '' && (nh === nb || nh.startsWith(`${nb} `));
    return { ...p, brand: prefix ? hint : brand };
  });
}

const firstWord = (s: string) => normalizeName(s).split(' ')[0] ?? '';

const facts = (p: ListPlace): ListFacts => ({ delivering: p.delivering, eta: p.eta, feeCents: p.feeCents, deal: p.deal });

/**
 * A compare-path venue's fee by the list rules: a conditional or range label ("0 € Liefergebühr für 15 € oder
 * mehr") is unknown, and so is a member's fee (member delivery depends on the basket, as in the compare path).
 */
function venueFee(v: Venue): number | null {
  if (v.hasMembership === true || !v.deliveryFee) return null;
  return listFeeCents(v.deliveryFee.label);
}

/** The venue's deal for this user: member-only promotions count only for a member; unknown membership = unknown. */
function venueDeal(v: Venue): string | null | undefined {
  const usable = v.promotions.find((p) => p.memberOnly == null || v.hasMembership === true);
  if (usable) return usable.title;
  // the venue's own promotions are complete: an empty list is a known "no deal"
  return v.promotions.length > 0 && v.hasMembership == null ? undefined : null;
}

/**
 * Fills only the fields the snapshot left unknown, from a venue the compare path read in full. The Uber store read is
 * German (matching needs German names), so on English pages it never fills the deal text.
 */
function fillFrom(f: ListFacts, v: Venue, lang: 'en' | 'de'): ListFacts {
  const germanText = v.platform === 'ubereats' && lang === 'en';
  return {
    ...f,
    feeCents: f.feeCents ?? venueFee(v),
    eta: f.eta ?? v.eta ?? null,
    deal: f.deal !== undefined || germanText ? f.deal : venueDeal(v),
  };
}

const isObjState = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const backoffFrom = (v: unknown): BackoffState | null =>
  isObjState(v) && finite(v.fails) && finite(v.until) ? { fails: v.fails as number, until: v.until as number } : null;
const snapFrom = <T>(v: unknown): Snap<T> | undefined =>
  isObjState(v) && typeof v.key === 'string' && finite(v.at) && isObjState(v.value) ? (v as Snap<T>) : undefined;
/** Feed reads that would store the same snapshot (a re-ask while no new page came in). */
const sameFeed = (a: UberFeed, b: UberFeed) => a.done === b.done && a.complete === b.complete && a.stores.length === b.stores.length;
const roundKey = (p: Point) => `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`;

export function createListService(deps: ListServiceDeps): { handle(req: ListBadgesRequest): Promise<ListBadgesResponse> } {
  let backoff = { 'wolt restaurants': createBackoff({ now: deps.now }), 'uber getFeedV1': createBackoff({ now: deps.now }) };
  const snaps: { wolt?: Snap<WoltList>; uber?: Snap<UberFeed> } = {};
  /** snapshot reads still running, per kind and key */
  const reads = new Map<string, Promise<unknown>>();

  // Restores the pauses and snapshots a stopped worker left (once, before the first answer).
  const restored = (async () => {
    if (!deps.persist) return;
    try {
      const st = await deps.persist.load();
      if (!isObjState(st)) return;
      const b = isObjState(st.backoff) ? st.backoff : {};
      backoff = {
        'wolt restaurants': createBackoff({ now: deps.now, from: backoffFrom(b['wolt restaurants']) }),
        'uber getFeedV1': createBackoff({ now: deps.now, from: backoffFrom(b['uber getFeedV1']) }),
      };
      snaps.wolt = snapFrom<WoltList>(st.wolt);
      snaps.uber = snapFrom<UberFeed>(st.uber);
      // kept before reads became progressive: those were whole reads
      if (snaps.uber && typeof snaps.uber.value.done !== 'boolean') snaps.uber = { ...snaps.uber, value: { ...snaps.uber.value, done: true } };
    } catch {
      // nothing kept: start fresh
    }
  })();

  function save() {
    try {
      deps.persist?.save({
        backoff: { 'wolt restaurants': backoff['wolt restaurants'].state(), 'uber getFeedV1': backoff['uber getFeedV1'].state() },
        ...snaps,
      });
    } catch {
      // storage unavailable: memory only
    }
  }

  /** One snapshot per rounded location, kept 10 minutes (across worker restarts when persisted). */
  async function snapshot<K extends 'wolt' | 'uber'>(
    kind: K,
    key: string,
    endpoint: BusyEndpoint,
    read: () => Promise<NonNullable<(typeof snaps)[K]>['value']>,
  ): Promise<NonNullable<(typeof snaps)[K]>['value']> {
    const hit = snaps[kind];
    const fresh = hit != null && hit.key === key && deps.now() - hit.at <= LIST_TTL_MS;
    // A feed still loading is read again: the client answers from the pages it has read since, with no new request.
    const loading = fresh && kind === 'uber' && (hit.value as UberFeed).done === false;
    if (fresh && !loading) return hit.value;
    // One read per snapshot key at a time: a request arriving while one runs (a second tab, the next batch) joins it.
    const id = `${kind}|${key}`;
    const running = reads.get(id);
    if (running) return running as Promise<NonNullable<(typeof snaps)[K]>['value']>;
    const mine = (async () => {
      try {
        const value = await through(endpoint, read);
        const changed = !loading || !sameFeed(hit.value as UberFeed, value as UberFeed);
        (snaps as Record<string, unknown>)[kind] = { key, at: loading ? hit.at : deps.now(), value };
        if (changed) save();
        return value;
      } finally {
        reads.delete(id);
      }
    })();
    reads.set(id, mine);
    return mine;
  }

  function busy(): ListBadgesResponse | null {
    const w = backoff['wolt restaurants'].blockedFor();
    const u = backoff['uber getFeedV1'].blockedFor();
    if (!w && !u) return null;
    return w >= u ? { kind: 'busy', retryInMs: w, endpoint: 'wolt restaurants' } : { kind: 'busy', retryInMs: u, endpoint: 'uber getFeedV1' };
  }

  /** Runs one snapshot read through its backoff; a 429 starts or extends the pause. */
  async function through<T>(endpoint: BusyEndpoint, read: () => Promise<T>): Promise<T> {
    try {
      const v = await read();
      if (backoff[endpoint].state().fails > 0) {
        backoff[endpoint].ok();
        save();
      }
      return v;
    } catch (e) {
      if (e instanceof HttpError && e.status === 429) {
        backoff[endpoint].fail429();
        save();
      }
      throw e;
    }
  }

  /** The user's picks as home id → away id, read once per request (not once per card). */
  async function storedPicks(home: App): Promise<Map<string, string>> {
    const picks = new Map<string, string>();
    for (const p of await deps.pairs.all()) {
      if (!p.chosen) continue;
      const [homeId, awayId] = home === 'wolt' ? [p.wolt, p.uber] : [p.uber, p.wolt];
      if (!picks.has(homeId)) picks.set(homeId, awayId);
    }
    return picks;
  }

  function matchOne(
    home: App,
    card: { id: string; name: string },
    homePlaces: Map<string, ListPlace>,
    woltList: WoltList,
    feed: ListPlace[],
    awayComplete: boolean,
    address: Point,
    lang: 'en' | 'de',
    picks: Map<string, string>,
  ): ListResult {
    const own = homePlaces.get(card.id);
    const brand = home === 'wolt' ? (own?.brand ?? woltVenueBrand(card.name, woltList.city)) : searchBrand('', own?.name ?? card.name);
    const away = home === 'wolt' ? feed : labelForBrand(woltList, brand);

    const pairedId = picks.get(card.id) ?? null;
    let hit: ListPlace | undefined;
    if (pairedId != null) {
      // The user's pick wins; when its branch isn't in the snapshot, say nothing rather than describe another one.
      hit = away.find((p) => p.id === pairedId);
      if (!hit) return { kind: 'unknown' };
    } else {
      // Both snapshots keep closed and out-of-range places (for "Closed on … now"): a delivering branch comes first.
      const near = (pool: ListPlace[]): ListPlace | undefined =>
        own
          ? (rankBranches({ brand, lat: own.lat, lon: own.lon }, pool)[0]?.branch as ListPlace | undefined)
          : pool.filter((p) => sameBrand(brand, p)).sort((a, b) => distanceKm(address, a) - distanceKm(address, b))[0];
      hit = near(away.filter((p) => p.delivering));
      // Where the restaurant is isn't known: only a delivering place surely serves this address, so a closed one
      // must be within the branch distance of the address.
      hit ??= own ? near(away) : (rankBranches({ brand, ...address }, away)[0]?.branch as ListPlace | undefined);
    }
    if (!hit) {
      // On Uber pages, only a restaurant the feed lists outside the shops row can be "Only on Uber Eats": Crossbite
      // reads Wolt's restaurants, not its shops, and Uber marks no shop otherwise.
      if (home === 'uber' && (!own || own.shop)) return { kind: 'unknown' };
      const word = firstWord(brand);
      const loose = word !== '' && away.some((p) => firstWord(p.name) === word);
      return awayComplete && !loose ? { kind: 'none' } : { kind: 'unknown' };
    }

    let awayFacts = facts(hit);
    let homeFacts = own ? facts(own) : null;
    const cached = deps.cache.get(`${home}:${card.id}`);
    if (cached && deps.now() - cached.at <= LIST_TTL_MS && cached.lookup.kind === 'found' && cached.lookup.awayId === hit.id) {
      const { wolt, uber } = cached.lookup;
      awayFacts = fillFrom(awayFacts, home === 'wolt' ? uber : wolt, lang);
      if (homeFacts) homeFacts = fillFrom(homeFacts, home === 'wolt' ? wolt : uber, lang);
    }
    return { kind: 'match', away: { ...awayFacts, id: hit.id, name: hit.name, url: hit.url }, home: homeFacts };
  }

  return {
    async handle(req) {
      try {
        await restored;
        const uberLoc = await deps.uber.location();
        if (uberLoc === NoUberAddress) return { kind: 'no-uber-address' };
        const blocked = busy();
        if (blocked) return blocked;
        const woltAt = req.woltAddr ?? { lat: uberLoc.lat, lon: uberLoc.lon };
        const [w, u] = await Promise.allSettled([
          snapshot('wolt', roundKey(woltAt), 'wolt restaurants', () => deps.wolt.list(woltAt)),
          snapshot('uber', `${roundKey(uberLoc)}|${req.lang}`, 'uber getFeedV1', () => deps.uber.feed(req.lang)),
        ]);
        const nowBusy = busy();
        if (nowBusy) return nowBusy;
        if (w.status === 'rejected') throw w.reason;
        if (u.status === 'rejected') throw u.reason;
        const woltList = w.value;
        const feed = u.value;

        const homePlaces = new Map((req.home === 'wolt' ? woltList.places : feed.stores).map((p) => [p.id, p]));
        // The Wolt list holds every venue for the area. The feed is complete only when read to its end, and only
        // proves something about the Wolt address when Uber delivers to about the same place.
        const awayComplete = req.home === 'wolt' ? feed.complete && distanceKm(uberLoc, woltAt) <= SAME_ADDRESS_KM : true;
        const address = req.home === 'wolt' ? woltAt : { lat: uberLoc.lat, lon: uberLoc.lon };
        const picks = await storedPicks(req.home);
        const results: Record<string, ListResult> = {};
        for (const card of req.cards.slice(0, MAX_BATCH)) {
          results[card.id] = matchOne(req.home, card, homePlaces, woltList, feed.stores, awayComplete, address, req.lang, picks);
        }
        // Provisional while the feed loads: a match stands, but "only on …" and "can't tell" may change with the
        // next page, so those cards show nothing yet.
        const final = feed.done;
        if (!final) {
          for (const [id, r] of Object.entries(results)) if (r.kind !== 'match') results[id] = { kind: 'pending' };
        }
        return { kind: 'ok', results, awayComplete, final };
      } catch (e) {
        return { kind: 'error', failure: classifyError(e) };
      }
    },
  };
}
