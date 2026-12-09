import type { BranchCandidate, MenuItem, Promotion, Venue } from '../model';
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
  };
}

/** Decoded uev2.loc cookie → session delivery location, or null. */
export function parseUberLocation(json: unknown): { lat: number; lon: number; address: string } | null {
  if (!isObj(json) || typeof json.latitude !== 'number' || typeof json.longitude !== 'number') return null;
  const a = json.address;
  const address = isObj(a) && typeof a.eaterFormattedAddress === 'string' ? a.eaterFormattedAddress : '';
  return { lat: json.latitude, lon: json.longitude, address };
}
