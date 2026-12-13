import { ParseError, type BranchCandidate, type Deal, type MenuItem, type Promotion, type ServiceFeeTier, type Venue } from '../model';
import { guards, isObj, type Obj } from '../json';
import { singlePriceCents } from '../fees';
import { percentOff, reducesPrice } from './price';
import { normalizeName } from '../match/normalize';
import type { Lang } from '../panel/strings';
import type { Eta, ListPlace, WoltList } from '../list/types';

/** What the Wolt venue page shows the signed-in user (read from the DOM by the content script). */
export interface WoltPageInfo {
  hasMembership: boolean | null;
  feeText: string | null;
}

const { obj, arr, str, int } = guards('Wolt');

function brandFromName(name: string): string {
  return name.split(/ - | \| /)[0]!.trim();
}

function parseItem(raw: unknown, i: number): MenuItem {
  const it = obj(raw, `items[${i}]`);
  const item: MenuItem = {
    id: str(it.id, `items[${i}].id`),
    name: str(it.name, `items[${i}].name`),
    priceCents: int(it.price, `items[${i}].price`),
    available: it.disabled_info == null,
  };
  if (it.original_price != null) item.originalPriceCents = int(it.original_price, `items[${i}].original_price`);
  return item;
}

function parsePromotions(dynVenue: Obj): Promotion[] {
  const seen = new Map<string, Promotion>();
  for (const b of arr(dynVenue.banners ?? [], 'venue.banners')) {
    if (!isObj(b) || b.type !== 'discount' || !isObj(b.discount)) continue;
    const title = str(b.discount.formatted_text, 'banner.discount.formatted_text');
    if (!seen.has(title)) seen.set(title, { title, memberOnly: b.discount.show_wolt_plus === true ? 'wolt_plus' : null });
  }
  return [...seen.values()];
}

/** Minutes since Monday 00:00 in the given IANA time zone (browser time zone when absent or unknown). */
function minuteOfWeek(now: Date, timeZone: string | null): number {
  const fmt = (tz?: string) =>
    new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(now);
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = fmt(timeZone ?? undefined);
  } catch {
    parts = fmt();
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const day = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(get('weekday'));
  return day * 1440 + Number(get('hour')) * 60 + Number(get('minute'));
}

/** One deal per item: a later deal replaces an earlier one only when the earlier one is member-only and the later is not. */
function keepDeal(out: Record<string, Deal>, id: string, deal: Deal): void {
  const existing = out[id];
  if (!existing || (existing.memberOnly != null && deal.memberOnly == null)) out[id] = deal;
}

/** Item deals by item id from the dynamic endpoint's venue_raw.discounts. Skips takeaway-only deals and deals outside their weekly time windows; ignores categories and basket conditions. */
function parseItemDeals(dyn: Obj, now: Date, timeZone: string | null): Record<string, Deal> {
  const out: Record<string, Deal> = {};
  const raw = isObj(dyn.venue_raw) ? dyn.venue_raw.discounts : null;
  if (!Array.isArray(raw)) return out;
  for (const d of raw) {
    if (!isObj(d) || !isObj(d.effects)) continue;
    const cond = isObj(d.conditions) ? d.conditions : {};
    if (Array.isArray(cond.delivery_methods) && !cond.delivery_methods.includes('homedelivery')) continue;
    const windows = cond.weekly_time_restrictions;
    if (Array.isArray(windows) && windows.length > 0) {
      const t = minuteOfWeek(now, timeZone);
      if (!windows.some((w) => isObj(w) && typeof w.start === 'number' && typeof w.end === 'number' && t >= w.start && t < w.end)) continue;
    }
    const badge = isObj(d.condition_item_badge) && typeof d.condition_item_badge.text === 'string' ? d.condition_item_badge.text : null;
    const title = isObj(d.description) && typeof d.description.title === 'string' ? d.description.title : null;
    const label = badge || title;
    if (!label) continue;
    const memberOnly = cond.has_wolt_plus === true ? 'wolt_plus' : null;
    const ids = (x: unknown): string[] => {
      const items = isObj(x) && isObj(x.include) ? x.include.items : null;
      return Array.isArray(items) ? items.filter((i): i is string => typeof i === 'string') : [];
    };
    const free = d.effects.free_items;
    if (isObj(free) && Number.isInteger(free.buy) && Number.isInteger(free.get) && (free.buy as number) > 0 && (free.get as number) > 0) {
      const deal: Deal = { kind: 'buyXgetY', buy: free.buy as number, get: free.get as number, label, memberOnly };
      if (Number.isInteger(free.max_uses) && (free.max_uses as number) > 0) deal.maxUses = free.max_uses as number;
      for (const id of ids(free)) keepDeal(out, id, deal);
    }
    const disc = d.effects.item_discount;
    if (isObj(disc) && typeof disc.fraction === 'number' && disc.fraction > 0 && disc.fraction < 1) {
      const deal: Deal = { kind: 'percent', percent: Math.round(disc.fraction * 100), label, memberOnly };
      for (const id of ids(disc)) keepDeal(out, id, deal);
    }
  }
  return out;
}

function feeLabel(dynVenue: Obj): string | null {
  const header = obj(dynVenue.header, 'venue.header');
  for (const s of arr(header.delivery_method_statuses, 'header.delivery_method_statuses')) {
    if (!isObj(s) || s.delivery_method !== 'DELIVERY') continue;
    for (const m of arr(s.metadata, 'delivery_method_statuses.metadata')) {
      if (isObj(m) && m.meaning === 'DELIVERY_FEE' && typeof m.value === 'string') return m.value;
    }
  }
  return null;
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const nonNegInt = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;

/** {min, max} in minutes, or null. */
function minutes(e: unknown): { minMinutes: number; maxMinutes: number } | null {
  return isObj(e) && finite(e.min) && finite(e.max) ? { minMinutes: e.min, maxMinutes: e.max } : null;
}

/** Delivery time: the homedelivery estimate, else venue_raw.preestimate_total. */
function woltEta(dyn: Obj): { minMinutes: number; maxMinutes: number } | null {
  const configs = isObj(dyn.venue) ? dyn.venue.delivery_configs : undefined;
  const home = Array.isArray(configs) ? configs.find((c) => isObj(c) && c.method === 'homedelivery') : undefined;
  const fromConfig = isObj(home) ? minutes(home.estimate) : null;
  if (fromConfig) return fromConfig;
  return isObj(dyn.venue_raw) ? minutes(dyn.venue_raw.preestimate_total) : null;
}

function deliverySpecs(dyn: Obj): Obj | null {
  return isObj(dyn.venue_raw) && isObj(dyn.venue_raw.delivery_specs) ? dyn.venue_raw.delivery_specs : null;
}

/** Subtotal from which Wolt adds no small-order surcharge. */
function smallOrderFreeFrom(dyn: Obj): number | null {
  const v = deliverySpecs(dyn)?.order_minimum_no_surcharge;
  return Number.isInteger(v) && (v as number) > 0 ? (v as number) : null;
}

/** Non-member service-fee tiers; any bad entry or an empty list → null. */
function serviceFeeTiers(dyn: Obj): ServiceFeeTier[] | null {
  const pricing = deliverySpecs(dyn)?.delivery_pricing;
  const ranges = isObj(pricing) ? pricing.price_ranges : undefined;
  if (!Array.isArray(ranges) || ranges.length === 0) return null;
  const tiers: ServiceFeeTier[] = [];
  for (const r of ranges) {
    if (!isObj(r) || !nonNegInt(r.min) || !nonNegInt(r.max) || !finite(r.a) || !finite(r.b)) return null;
    tiers.push({ minCents: r.min, maxCents: r.max === 0 ? null : r.max, a: r.a, b: r.b });
  }
  return tiers;
}

/**
 * Wolt JSON → Venue.
 * venueJson: static endpoint; menuJson: assortment endpoint; feeJson: dynamic endpoint.
 * page: membership + fee text as the page shows them; the public API cannot know them.
 */
/** The menu items of a Wolt assortment answer (`assortment.items`), without deals. */
export function parseWoltAssortment(menuJson: unknown): MenuItem[] {
  return arr(obj(menuJson, 'assortment').items, 'assortment.items').map(parseItem);
}

/**
 * True when the assortment's categories (incl. subcategories) list item ids its `items` lack, i.e. Wolt sent only
 * part of the menu. Malformed answers or answers without categories count as complete (nothing to compare).
 */
export function assortmentPartial(menuJson: unknown): boolean {
  if (!isObj(menuJson) || !Array.isArray(menuJson.categories) || !Array.isArray(menuJson.items)) return false;
  const have = new Set<string>();
  for (const it of menuJson.items) if (isObj(it) && typeof it.id === 'string') have.add(it.id);
  const missing = (cats: unknown[]): boolean =>
    cats.some(
      (c) =>
        isObj(c) &&
        ((Array.isArray(c.item_ids) && c.item_ids.some((id) => typeof id === 'string' && !have.has(id))) ||
          (Array.isArray(c.subcategories) && missing(c.subcategories))),
    );
  return missing(menuJson.categories);
}

export function parseWoltVenue(
  venueJson: unknown,
  menuJson: unknown,
  feeJson: unknown,
  url: string,
  page: WoltPageInfo = { hasMembership: null, feeText: null },
  now: Date = new Date(),
): Venue {
  const stat = obj(venueJson, 'static');
  const venue = obj(stat.venue, 'static.venue');
  const coords = arr(obj(obj(stat.venue_raw, 'static.venue_raw').location, 'venue_raw.location').coordinates, 'location.coordinates');
  const lon = coords[0];
  const lat = coords[1];
  if (typeof lat !== 'number' || typeof lon !== 'number') throw new ParseError('Wolt: bad venue coordinates');

  const name = str(venue.name, 'venue.name');
  const brand = typeof venue.brand_name === 'string' && venue.brand_name.trim() ? venue.brand_name.trim() : brandFromName(name);

  const dyn = obj(feeJson, 'dynamic');
  const itemDeals = parseItemDeals(dyn, now, typeof venue.timezone === 'string' ? venue.timezone : null);
  const items = parseWoltAssortment(menuJson).map((item) => {
    const deal = itemDeals[item.id];
    if (!deal) return item;
    const withDeal = { ...item, deal };
    if (reducesPrice(deal, page.hasMembership) && item.originalPriceCents == null) {
      withDeal.originalPriceCents = item.priceCents;
      withDeal.priceCents = percentOff(item.priceCents, deal.percent);
    }
    return withDeal;
  });

  const dynVenue = obj(dyn.venue, 'dynamic.venue');
  const apiLabel = feeLabel(dynVenue);
  const minOrder = dyn.order_minimum ?? stat.order_minimum;
  const label = page.feeText ?? apiLabel;

  return {
    platform: 'wolt',
    id: str(venue.id, 'venue.id'),
    name,
    brand,
    url,
    address: str(venue.address, 'venue.address'),
    lat,
    lon,
    items,
    itemDeals,
    promotions: parsePromotions(dynVenue),
    deliveryFee:
      label == null
        ? null
        : {
            feeCents: label == null ? null : singlePriceCents(label),
            minOrderCents: typeof minOrder === 'number' ? minOrder : null,
            label,
          },
    hasMembership: page.hasMembership,
    eta: woltEta(dyn),
    smallOrderFreeFromCents: smallOrderFreeFrom(dyn),
    serviceFeeTiers: serviceFeeTiers(dyn),
    menuPartial: assortmentPartial(menuJson),
  };
}

/** Reads the Wolt+ pill and fee text from the venue page header. */
export function parseWoltHeader(root: ParentNode): WoltPageInfo {
  const header = root.querySelector('[data-test-id="venue-content-header.root"]');
  if (!header) return { hasMembership: null, feeText: null };
  const button = [...header.querySelectorAll('button')].find((b) => /€/.test(b.textContent ?? ''));
  const feeText = button?.textContent?.replace(/\s+/g, ' ').trim() || null;
  return { hasMembership: header.querySelector('img[alt="Wolt+"]') != null, feeText };
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Brand of a Wolt list venue. The list carries no brand, so it is the `hint` (e.g. a searched Uber store title)
 * when the venue name starts with the hint's part before the city word, else the name up to the city word
 * ("McDonald's Berlin Schloßstraße" in berlin -> "McDonald's"), else the name's brand guess.
 */
export function woltVenueBrand(name: string, city: string, hint?: string): string {
  const cityWord = new RegExp(`\\s${escapeRe(city)}(\\s|$)`, 'i');
  // An Uber store title ("Domino's Berlin Steglitz") names the branch after the city; match on the part before it.
  const hintCut = hint ? hint.search(cityWord) : -1;
  const nb = hint ? normalizeName(hintCut > 0 ? hint.slice(0, hintCut) : hint) : '';
  const nn = normalizeName(name);
  if (hint && nb && (nn === nb || nn.startsWith(`${nb} `))) return hint;
  const cut = name.search(cityWord);
  return cut > 0 ? name.slice(0, cut).trim() : brandFromName(name);
}

/** "35-45" -> {35, 45}; else `estimate` minutes as min = max; else null. */
function listEta(range: unknown, estimate: unknown): Eta | null {
  if (typeof range === 'string') {
    const m = range.match(/^\s*(\d+)\s*[-–]\s*(\d+)\s*$/);
    if (!m) return null;
    const lo = Number(m[1]);
    const hi = Number(m[2]);
    return lo <= hi ? { minMinutes: lo, maxMinutes: hi } : null;
  }
  if (typeof estimate === 'number' && Number.isFinite(estimate) && estimate > 0) return { minMinutes: estimate, maxMinutes: estimate };
  return null;
}

/** First promotion text if Wolt ever sends one; the anonymous list has none, which proves nothing (unknown). */
function listDeal(promotions: unknown): string | undefined {
  if (!Array.isArray(promotions)) return undefined;
  for (const p of promotions) {
    if (!isObj(p)) continue;
    for (const t of [p.text, p.title]) if (typeof t === 'string' && t.trim()) return t.trim();
  }
  return undefined;
}

/**
 * Every venue of Wolt's restaurant list (/v1/pages/restaurants), open or not, with what a list badge needs.
 * Malformed venues are skipped (only the root and sections throw). Fee and deal are absent in the anonymous list.
 */
export function parseWoltList(json: unknown, lang: Lang = 'de', brandHint?: string): WoltList {
  const root = obj(json, 'search');
  const city = str(root.city, 'search.city');
  const places: ListPlace[] = [];
  arr(root.sections, 'search.sections').forEach((sec, i) => {
    const s = obj(sec, `sections[${i}]`);
    // One malformed venue among hundreds must not fail the compare: skip it.
    for (const it of arr(s.items ?? [], `sections[${i}].items`)) {
      if (typeof it !== 'object' || it === null) continue;
      const v = (it as Record<string, unknown>).venue;
      if (typeof v !== 'object' || v === null) continue;
      const { delivers, online, name, slug, location: loc } = v as Record<string, unknown>;
      if (typeof name !== 'string' || !name || typeof slug !== 'string' || !slug || !Array.isArray(loc)) continue;
      const lat = Number(loc[1]);
      const lon = Number(loc[0]);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      const fee = (v as Record<string, unknown>).delivery_price_int;
      places.push({
        id: slug,
        name,
        brand: woltVenueBrand(name, city, brandHint),
        lat,
        lon,
        url: `https://wolt.com/${lang}/deu/${city}/restaurant/${slug}`,
        delivering: delivers === true && online === true,
        eta: listEta((v as Record<string, unknown>).estimate_range, (v as Record<string, unknown>).estimate),
        feeCents: typeof fee === 'number' && Number.isInteger(fee) && fee >= 0 ? fee : null,
        deal: listDeal((v as Record<string, unknown>).promotions),
      });
    }
  });
  return { city, places };
}

/**
 * Venues from Wolt's search that deliver to the searched address and are open.
 * Search results carry no brand, so it is the searched `brand` when the venue name starts with it,
 * else the name up to the city word (see woltVenueBrand).
 */
export function parseWoltSearch(json: unknown, lang: Lang = 'de', brand?: string): BranchCandidate[] {
  return parseWoltList(json, lang, brand)
    .places.filter((p) => p.delivering)
    .map(({ id, name, brand: b, lat, lon, url }) => ({ id, name, brand: b, lat, lon, url }));
}
