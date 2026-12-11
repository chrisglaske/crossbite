import { ParseError, type BranchCandidate, type Deal, type MenuItem, type Promotion, type Venue } from '../model';
import { guards, isObj, type Obj } from '../json';
import { singlePriceCents } from '../fees';
import { percentOff, reducesPrice } from './price';
import { normalizeName } from '../match/normalize';
import type { Lang } from '../panel/strings';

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

/**
 * Wolt JSON → Venue.
 * venueJson: static endpoint; menuJson: assortment endpoint; feeJson: dynamic endpoint.
 * page: membership + fee text as the page shows them; the public API cannot know them.
 */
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
  const items = arr(obj(menuJson, 'assortment').items, 'assortment.items').map(parseItem).map((item) => {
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

/**
 * Venues from Wolt's search that deliver to the searched address and are open.
 * Search results carry no brand, so it is the searched `brand` when the venue name starts with it,
 * else the name up to the city word ("McDonald's Berlin Schloßstraße" in berlin -> "McDonald's").
 */
export function parseWoltSearch(json: unknown, lang: Lang = 'de', brand?: string): BranchCandidate[] {
  const root = obj(json, 'search');
  const city = str(root.city, 'search.city');
  const cityWord = new RegExp(`\\s${city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`, 'i');
  // An Uber store title ("Domino's Berlin Steglitz") names the branch after the city; match on the part before it.
  const hintCut = brand ? brand.search(cityWord) : -1;
  const nb = brand ? normalizeName(hintCut > 0 ? brand.slice(0, hintCut) : brand) : '';
  const out: BranchCandidate[] = [];
  arr(root.sections, 'search.sections').forEach((sec, i) => {
    const s = obj(sec, `sections[${i}]`);
    // One malformed venue among hundreds must not fail the compare: skip it (only the root and sections throw).
    for (const it of arr(s.items ?? [], `sections[${i}].items`)) {
      if (typeof it !== 'object' || it === null) continue;
      const v = (it as Record<string, unknown>).venue;
      if (typeof v !== 'object' || v === null) continue;
      const { delivers, online, name, slug, location: loc } = v as Record<string, unknown>;
      if (delivers !== true || online !== true) continue;
      if (typeof name !== 'string' || !name || typeof slug !== 'string' || !slug || !Array.isArray(loc)) continue;
      const lat = Number(loc[1]);
      const lon = Number(loc[0]);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      const nn = normalizeName(name);
      const cut = name.search(cityWord);
      const candBrand = brand && nb && (nn === nb || nn.startsWith(`${nb} `)) ? brand : cut > 0 ? name.slice(0, cut).trim() : brandFromName(name);
      out.push({
        id: slug,
        name,
        brand: candBrand,
        lat,
        lon,
        url: `https://wolt.com/${lang}/deu/${city}/restaurant/${slug}`,
      });
    }
  });
  return out;
}
