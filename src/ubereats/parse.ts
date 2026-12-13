import type { BranchCandidate, MenuItem, Promotion, Venue } from '../model';
import type { ListPlace } from '../list/types';
import { listFeeCents } from '../fees';
import { guards, isObj, priceTextToCents, type Obj } from '../json';

const { obj, arr, str, num } = guards('Uber Eats');

export const UBER_ORIGIN = 'https://www.ubereats.com';

/** Store link as Uber Eats builds it: /store/<slug>/<uuid bytes as base64url>. */
export function uberStoreUrl(slug: string, uuid: string): string {
  const hex = uuid.replace(/-/g, '');
  const bytes = hex.match(/../g)!.map((h) => String.fromCharCode(parseInt(h, 16)));
  const id = btoa(bytes.join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${UBER_ORIGIN}/store/${slug}/${id}`;
}

function data(json: unknown): Obj {
  return obj(obj(json, 'response').data, 'response.data');
}

function candidate(raw: unknown, at: string): BranchCandidate | null {
  const s = obj(raw, at);
  const marker = s.mapMarker;
  if (!isObj(marker) || typeof marker.latitude !== 'number' || typeof marker.longitude !== 'number') return null;
  return {
    id: str(s.storeUuid, `${at}.storeUuid`),
    name: str(obj(s.title, `${at}.title`).text, `${at}.title.text`),
    brand: '',
    lat: marker.latitude,
    lon: marker.longitude,
    url: UBER_ORIGIN + str(s.actionUrl, `${at}.actionUrl`),
  };
}

/**
 * getSearchFeedV1 → stores with a map position, from single results and carousels
 * (chains' other branches come grouped in a REGULAR_CAROUSEL). Brand is unknown here (''),
 * pickBranch falls back to the name.
 */
export function parseUberSearch(json: unknown): BranchCandidate[] {
  const out = new Map<string, BranchCandidate>();
  const add = (c: BranchCandidate | null) => c && !out.has(c.id) && out.set(c.id, c);
  arr(data(json).feedItems, 'data.feedItems').forEach((f, i) => {
    if (!isObj(f)) return;
    if (f.type === 'REGULAR_STORE') add(candidate(f.store, `feedItems[${i}].store`));
    if (f.type === 'REGULAR_CAROUSEL' && isObj(f.carousel) && Array.isArray(f.carousel.stores)) {
      f.carousel.stores.forEach((s, j) => add(candidate(s, `feedItems[${i}].carousel.stores[${j}]`)));
    }
  });
  return [...out.values()];
}

function catalogItems(d: Obj): Obj[] {
  const out: Obj[] = [];
  const sections = obj(d.catalogSectionsMap, 'data.catalogSectionsMap');
  for (const [key, list] of Object.entries(sections)) {
    for (const sec of arr(list, `catalogSectionsMap.${key}`)) {
      const payload = isObj(sec) && isObj(sec.payload) ? sec.payload.standardItemsPayload : undefined;
      if (!isObj(payload)) continue;
      for (const it of arr(payload.catalogItems, `catalogSectionsMap.${key}.catalogItems`)) {
        out.push(obj(it, `catalogSectionsMap.${key}.catalogItems[]`));
      }
    }
  }
  return out;
}

function buyXGetY(it: Obj): { buy: number; get: number } | null {
  const p = it.itemPromotion;
  if (!isObj(p) || !isObj(p.buyXGetYItemPromotion)) return null;
  const { buyQuantity, getQuantity } = p.buyXGetYItemPromotion;
  return typeof buyQuantity === 'number' && typeof getQuantity === 'number' ? { buy: buyQuantity, get: getQuantity } : null;
}

/** Joined text of a { richTextElements: [{ text: { text: { text } } }] } block, or null. */
function richText(rt: unknown): string | null {
  const els = isObj(rt) ? rt.richTextElements : undefined;
  if (!Array.isArray(els)) return null;
  const text = els
    .map((e) => (isObj(e) && isObj(e.text) && isObj(e.text.text) && typeof e.text.text.text === 'string' ? e.text.text.text : ''))
    .join('')
    .trim();
  return text || null;
}

function deliveryText(d: Obj): string | null {
  const options = isObj(d.modalityInfo) ? d.modalityInfo.modalityOptions : undefined;
  if (!Array.isArray(options)) return null;
  const delivery = options.find((o) => isObj(o) && o.diningMode === 'DELIVERY');
  return isObj(delivery) ? richText(delivery.priceTitleRichText) : null;
}

/** "22,40 €, discounted from 28,00 €" in the price tagline → 2800 */
function discountedFrom(it: Obj): number | null {
  const t = isObj(it.priceTagline) ? it.priceTagline.accessibilityText : undefined;
  const m = typeof t === 'string' ? t.match(/discounted from\s+(\d+(?:[.,]\d{1,2})?)\s*€/i) : null;
  return m ? priceTextToCents(m[1]!) : null;
}

/** "30 % sparen" badge on a discounted item, as a percent. */
function percentBadge(it: Obj): { percent: number; label: string } | null {
  const p = it.promoInfo;
  const content = isObj(p) && isObj(p.promoBadge) ? p.promoBadge.content : undefined;
  const label = isObj(content) ? richText(content.richText) : null;
  const m = label?.match(/(\d+)\s*%\s*sparen/i);
  return m && label ? { percent: Number(m[1]), label } : null;
}

function isUberOne(d: Obj): boolean | null {
  const badge = d.eatsPassExclusionBadge;
  const m = isObj(badge) && isObj(badge.badgeDataWithFallback) ? badge.badgeDataWithFallback.membership : undefined;
  return isObj(m) && m.brandingType === 'UBER_ONE' ? true : null;
}

/**
 * "32–62 Min." → 32..62; "20 Min." → 20..20. Only minutes count: a clock time ("Öffnet um 11:00"), hours
 * ("1–2 Std.") or a scheduled slot is not a delivery time → null.
 */
export function etaFromText(text: string): { minMinutes: number; maxMinutes: number } | null {
  if (/\d:\d/.test(text)) return null;
  const m = text.match(/^\D*?(\d+)(?:\s*[–-]\s*(\d+))?\s*min/i);
  if (!m) return null;
  const min = Number(m[1]);
  return { minMinutes: min, maxMinutes: m[2] ? Number(m[2]) : min };
}

/** fareInfo.serviceFeeCents, else serviceFee in euros; a starting guess only (checkouts charged less). */
function serviceFee(d: Obj): number | null {
  const f = d.fareInfo;
  if (!isObj(f)) return null;
  if (Number.isInteger(f.serviceFeeCents) && (f.serviceFeeCents as number) >= 0) return f.serviceFeeCents as number;
  if (typeof f.serviceFee === 'number' && Number.isFinite(f.serviceFee) && f.serviceFee >= 0) return Math.round(f.serviceFee * 100);
  return null;
}

/** getStoreV1 → Venue. Delivery fee as the store shows it to the signed-in user. */
export function parseUberStore(json: unknown, url: string): Venue {
  const d = data(json);
  const loc = obj(d.location, 'data.location');

  // The same item repeats across sections; only some copies carry the deal badge, so look at all of them.
  const copies = new Map<string, Obj[]>();
  for (const it of catalogItems(d)) {
    const id = str(it.uuid, 'catalogItem.uuid');
    copies.set(id, [...(copies.get(id) ?? []), it]);
  }

  const items: MenuItem[] = [];
  const promotions: Promotion[] = [];
  for (const [id, all] of copies) {
    const it = all[0]!;
    const name = str(it.title, `catalogItem ${id}.title`);
    // discounted prices come fractional (1039.2 for "10,39 €")
    const raw = num(it.price, `catalogItem ${id}.price`);
    const item: MenuItem = { id, name, priceCents: Math.round(raw), available: it.isSoldOut !== true && it.isAvailable !== false };
    const bogo = all.map(buyXGetY).find(Boolean);
    const pct = all.map(percentBadge).find(Boolean);
    const from = all.map(discountedFrom).find((x) => x != null);
    if (bogo) {
      const label = `${bogo.buy + bogo.get} für ${bogo.buy}`;
      item.deal = { kind: 'buyXgetY', buy: bogo.buy, get: bogo.get, label, memberOnly: null };
      promotions.push({ title: `${label}: ${name}`, memberOnly: null });
    } else if (pct && pct.percent < 100) {
      item.deal = { kind: 'percent', percent: pct.percent, label: pct.label, memberOnly: null };
      promotions.push({ title: `${pct.label}: ${name}`, memberOnly: null });
    }
    const original = from ?? (item.deal?.kind === 'percent' ? Math.round(raw / (1 - item.deal.percent / 100)) : undefined);
    if (original != null && original !== item.priceCents) item.originalPriceCents = original;
    items.push(item);
  }

  const feeText = deliveryText(d);
  return {
    platform: 'ubereats',
    id: str(d.uuid, 'data.uuid'),
    name: str(d.title, 'data.title'),
    brand: isObj(d.parentChain) && typeof d.parentChain.name === 'string' ? d.parentChain.name : '',
    url,
    address: typeof loc.streetAddress === 'string' ? loc.streetAddress : '',
    lat: num(loc.latitude, 'location.latitude'),
    lon: num(loc.longitude, 'location.longitude'),
    items,
    promotions,
    deliveryFee: feeText == null ? null : { feeCents: priceTextToCents(feeText), minOrderCents: null, label: feeText },
    hasMembership: isUberOne(d),
    eta: isObj(d.etaRange) && typeof d.etaRange.text === 'string' ? etaFromText(d.etaRange.text) : null,
    serviceFeeCents: serviceFee(d),
  };
}

/** Decoded uev2.loc cookie → session delivery location, or null. */
export function parseUberLocation(json: unknown): { lat: number; lon: number; address: string } | null {
  if (!isObj(json) || typeof json.latitude !== 'number' || typeof json.longitude !== 'number') return null;
  const a = json.address;
  const address = isObj(a) && typeof a.eaterFormattedAddress === 'string' ? a.eaterFormattedAddress : '';
  return { lat: json.latitude, lon: json.longitude, address };
}

const FEE_WORD = /liefergeb(?:ü|ue)hr|delivery fee/i;
const UBER_ONE = /uber\s*one/i;

function metaTexts(s: Obj): string[] {
  return Array.isArray(s.meta) ? s.meta.flatMap((m) => (isObj(m) && typeof m.text === 'string' ? [m.text] : [])) : [];
}

/**
 * A membership line ("0 € Liefergebühr" as badgeType MembershipBenefit with Uber One branding, seen 2026-12-13): its
 * text never names Uber One, and the €0 depends on the basket size, so it says nothing about the plain fee.
 */
function isMemberLine(m: Obj): boolean {
  const b = m.badgeDataWithFallback;
  return m.badgeType === 'MembershipBenefit' || (isObj(b) && (b.type === 'membership' || isObj(b.membership))) || UBER_ONE.test(String(m.text));
}

/** The plain delivery fee a feed store shows (not the Uber One line); null when absent or conditional. */
function feedFee(s: Obj): number | null {
  const fee = Array.isArray(s.meta)
    ? s.meta.find((m) => isObj(m) && typeof m.text === 'string' && !isMemberLine(m) && (m.badgeType === 'FARE' || FEE_WORD.test(m.text)))
    : undefined;
  return isObj(fee) && typeof fee.text === 'string' ? listFeeCents(fee.text) : null;
}

/** The store's tracking payload: isOrderable, storeAvailablityState, etdInfo (getFeedV1, seen 2026-12-13). */
function feedPayload(s: Obj): Obj {
  const t = s.tracking;
  return isObj(t) && isObj(t.storePayload) ? t.storePayload : {};
}

function feedEta(s: Obj): { minMinutes: number; maxMinutes: number } | null {
  const etd = feedPayload(s).etdInfo ?? s.etdInfo;
  const r = isObj(etd) ? etd.dropoffETARange : undefined;
  if (isObj(r) && Number.isFinite(r.min) && Number.isFinite(r.max) && (r.min as number) <= (r.max as number)) {
    return { minMinutes: r.min as number, maxMinutes: r.max as number };
  }
  // The ETD meta line is a range or, more often, only the low end ("59 Min."), which would make Uber look faster.
  for (const t of metaTexts(s)) {
    const eta = etaFromText(t);
    if (eta && eta.maxMinutes > eta.minMinutes) return eta;
  }
  return null;
}

/** Uber's "Stores near you" carousel (shops: pharmacies, pet shops); Uber gives no other shop field. */
function isShopCarousel(f: Obj): boolean {
  const c = f.carousel;
  const t = isObj(f.tracking) && isObj(f.tracking.metaInfo) ? f.tracking.metaInfo.analyticsLabel : undefined;
  if (t === 'FEATURED_STORES') return true;
  return isObj(c) && Array.isArray(c.stores) && c.stores.length > 0 && c.stores.every((s) => isObj(s) && isObj(s.tracking) && isObj(s.tracking.metaInfo) && s.tracking.metaInfo.analyticsLabel === 'FEATURED_STORES');
}

/** Names that always mean a shop (Uber's feed has no shop field). Lowercase, matched as whole words. */
const SURE_SHOP_WORDS = [
  'apotheke', 'pharmacy', 'supermarkt', 'supermarket', 'rewe', 'edeka', 'penny', 'lidl', 'aldi', 'netto', 'kaufland',
  'flink', 'getir', 'gorillas', 'späti', 'spätkauf', 'drogerie', 'dm', 'rossmann', 'blumen', 'flowers', 'tankstelle',
  'bio company', 'denns',
] as const;
/**
 * Words restaurants use too ("Pizza Markt Grill", "Burger Store", "Döner Kiosk"): a shop only when the name has no
 * food word.
 */
const MAYBE_SHOP_WORDS = ['markt', 'market', 'shop', 'store', 'kiosk', 'drinks', 'getränke'] as const;
/** Every shop word, for one place to read and test them. */
export const SHOP_WORDS: readonly string[] = [...SURE_SHOP_WORDS, ...MAYBE_SHOP_WORDS];
/** Food words that make a MAYBE_SHOP_WORDS name a restaurant. */
const FOOD_WORDS = [
  'pizza', 'pizzeria', 'burger', 'burgers', 'grill', 'sushi', 'döner', 'doner', 'kebab', 'kebap', 'imbiss', 'restaurant',
  'küche', 'kitchen', 'bistro', 'café', 'cafe', 'bar', 'curry', 'currywurst', 'pasta', 'noodle', 'noodles', 'ramen',
  'pho', 'chicken', 'falafel', 'poke', 'bowl', 'bowls', 'taco', 'tacos', 'burrito', 'wok', 'steak', 'sandwich',
  'salad', 'salat', 'deli', 'food', 'bakery', 'bäckerei', 'eis', 'gelato', 'crêpes', 'crepes', 'waffle', 'bbq', 'wings',
  'dumpling', 'dumplings', 'bagel', 'bagels', 'breakfast', 'frühstück', 'lunch', 'dinner', 'kantine', 'trattoria',
];
/** Uber's sale signpost on shops ("100+ Artikel im Angebot" / "100+ items on sale", seen live 2026-12-13). */
const SALE_SIGNPOST = /artikel im angebot|items on sale/i;

/** " words of the name " (lowercase, letters and digits only), for whole-word lookups. */
const wordsOf = (s: string) => ` ${s.toLocaleLowerCase('de').split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(' ')} `;
const has = (words: string, w: string) => words.includes(` ${w} `);

/**
 * A feed store that is probably a shop, not a restaurant (Crossbite reads Wolt's restaurants only, so a shop must
 * never be "Only on Uber Eats"): Uber's sale signpost, a sure shop word, or a maybe-shop word without a food word.
 */
export function looksLikeShop(name: string, signposts: string[]): boolean {
  if (signposts.some((t) => SALE_SIGNPOST.test(t))) return true;
  const words = wordsOf(name);
  if (SURE_SHOP_WORDS.some((w) => has(words, w))) return true;
  return MAYBE_SHOP_WORDS.some((w) => has(words, w)) && !FOOD_WORDS.some((w) => has(words, w));
}

const signpostTexts = (s: Obj): string[] =>
  Array.isArray(s.signposts) ? s.signposts.flatMap((p) => (isObj(p) && typeof p.text === 'string' ? [p.text] : [])) : [];

/** First signpost that is a restaurant deal (Uber One upsells are not); null = none (Uber shows deals there). */
function feedDeal(s: Obj): string | null {
  if (!Array.isArray(s.signposts)) return null;
  for (const p of s.signposts) {
    const t = isObj(p) && typeof p.text === 'string' ? p.text.trim() : '';
    if (t && !UBER_ONE.test(t)) return t;
  }
  return null;
}

function feedStore(raw: unknown, at: string): ListPlace | null {
  const c = candidate(raw, at);
  if (!c) return null;
  const s = raw as Obj;
  // Closed, too far, no couriers and "currently unavailable" stores are all listed with isOrderable false; open
  // ones say isOrderable true (their storeAvailablityState reads NOT_ACCEPTING_ORDERS too, so it is no signal).
  const delivering = feedPayload(s).isOrderable !== false;
  const place: ListPlace = { ...c, delivering, eta: delivering ? feedEta(s) : null, feeCents: feedFee(s), deal: feedDeal(s) };
  return looksLikeShop(c.name, signpostTexts(s)) ? { ...place, shop: true } : place;
}

/**
 * getFeedV1 page → restaurants with their delivery fee, time and deal, from single items and carousels
 * (de-duplicated). Stores of the shops carousel get `shop: true` and are listed in `shops` (the caller marks them
 * on other pages too; the carousel also holds some restaurants, so they are kept). `more` = Uber's paging flag, `end` = Uber said there is no more, `next` = the offset to ask for next.
 */
export function parseUberFeed(json: unknown): { stores: ListPlace[]; shops: string[]; more: boolean; end: boolean; next: unknown } {
  const d = data(json);
  const out = new Map<string, ListPlace>();
  const shops = new Set<string>();
  const add = (p: ListPlace | null) => p && !out.has(p.id) && out.set(p.id, p);
  arr(d.feedItems, 'data.feedItems').forEach((f, i) => {
    if (!isObj(f)) return;
    if (f.type === 'REGULAR_STORE') add(feedStore(f.store, `feedItems[${i}].store`));
    if (f.type === 'REGULAR_CAROUSEL' && isObj(f.carousel) && Array.isArray(f.carousel.stores)) {
      const shopRow = isShopCarousel(f);
      f.carousel.stores.forEach((s, j) => {
        const p = feedStore(s, `feedItems[${i}].carousel.stores[${j}]`);
        if (p && shopRow) shops.add(p.id);
        add(p);
      });
    }
  });
  for (const id of shops) out.set(id, { ...out.get(id)!, shop: true });
  const meta = isObj(d.meta) ? d.meta : {};
  return { stores: [...out.values()], shops: [...shops], more: meta.hasMore === true, end: meta.hasMore === false, next: meta.offset };
}
