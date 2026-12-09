import type { Deal, MenuItem, Venue } from '../model';
import { normalizeName } from '../match/normalize';
import type { WoltMenuItem, WoltMenuRead } from './dom';
import { percentOff, reducesPrice } from './price';

/** Percent deals mean the price is already reduced; reduce a price the page shows unreduced (member-only deals only for members). */
function reduced<T extends { priceCents: number; originalPriceCents?: number }>(item: T, deal: Deal | undefined, hasMembership: boolean | null): T {
  if (!reducesPrice(deal, hasMembership) || item.originalPriceCents != null) return item;
  return { ...item, originalPriceCents: item.priceCents, priceCents: percentOff(item.priceCents, deal.percent) };
}

/**
 * Overlays what the signed-in page shows (price now, original price, deal) on the API venue; the page wins.
 * A page deal of kind 'other' is just a campaign name, so Wolt's own deal data (API item or venue.itemDeals) stays.
 * Items only the page shows are added: Wolt's public menu can leave most of a big menu out (McDonald's: 139 of 330).
 */
export function mergeWoltMenu(venue: Venue, read: WoltMenuRead): Venue {
  const page = new Map(read.items.map((i) => [normalizeName(i.name), i]));
  const pageById = new Map<string, WoltMenuItem>();
  for (const i of read.items) if (i.id && !pageById.has(i.id)) pageById.set(i.id, i);
  // a card belongs to an API item by id first (renamed or translated items), then by name
  const cardFor = (item: MenuItem) => pageById.get(item.id) ?? page.get(normalizeName(item.name));
  const claimed = new Set(venue.items.map(cardFor).filter((p) => p != null));
  const takenIds = new Set(venue.items.map((i) => i.id));
  const pageOnly: MenuItem[] = [...page].filter(([, p]) => !claimed.has(p)).map(([k, p]) => {
    const realId = p.id && !takenIds.has(p.id) ? p.id : null;
    if (realId) takenIds.add(realId);
    const deal = p.deal && p.deal.kind !== 'other' ? p.deal : (realId ? venue.itemDeals?.[realId] : undefined) ?? p.deal;
    const item: MenuItem = {
      id: realId ?? `page:${k}`,
      name: p.name,
      priceCents: p.priceCents,
      available: true,
      ...(p.depositCents != null ? { depositCents: p.depositCents } : {}),
      ...(p.originalPriceCents != null ? { originalPriceCents: p.originalPriceCents } : {}),
      ...(deal ? { deal } : {}),
    };
    return deal && deal !== p.deal ? reduced(item, deal, venue.hasMembership) : item;
  });
  return {
    ...venue,
    cartDeals: read.cartDeals,
    items: [...venue.items.map((item) => {
      const p = cardFor(item);
      if (!p) return item;
      // Wolt's own price counts the deposit on some drinks: then show the page price plus deposit
      const withDeposit = p.depositCents != null && item.priceCents === p.priceCents + p.depositCents;
      let merged = { ...item, priceCents: withDeposit ? item.priceCents : p.priceCents };
      delete merged.originalPriceCents;
      delete merged.deal;
      if (p.originalPriceCents != null) merged.originalPriceCents = p.originalPriceCents + (withDeposit ? p.depositCents! : 0);
      // the API price already carries the percent deal: keep its original so reduced() stays a no-op
      else if (withDeposit && item.originalPriceCents != null) merged.originalPriceCents = item.originalPriceCents;
      if (p.deal && p.deal.kind !== 'other') {
        merged.deal = p.deal;
      } else if (item.deal) {
        merged.deal = item.deal;
        merged = reduced(merged, item.deal, venue.hasMembership);
      } else if (p.deal) {
        merged.deal = p.deal;
      }
      return merged;
    }), ...pageOnly],
  };
}
