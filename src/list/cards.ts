// Restaurant cards on a list page: the place each card links to, its name, where a badge goes, and the delivery
// fee / time / deal the card itself shows (the home side's only source of fee and deal on Wolt).
// Card shapes were captured live on 2026-12-13 (tests/fixtures: wolt/discovery-cards.html, wolt/search-cards.html,
// ubereats/feed-cards.html); facts are read by shape and data-test ids, never by class names.
import type { App } from '../compare';
import { listFeeCents } from '../fees';
import { etaFromText } from '../ubereats/parse';
import type { ListFacts } from './types';
import { listCardId } from './urls';

export interface ListCardRef {
  el: Element;
  id: string;
  name: string;
  /** the card's fee / time row; the badge goes after it. null = append at the card end */
  anchor: Element | null;
  page: Partial<ListFacts>;
}

const OWN = '[data-wuc], [data-wuc-tag]';
// A fee cell: an amount with a currency or a fee word ("1,29 €", "€0.00", "0 € Liefergebühr", "Delivery fee is 2,00 €.").
const FEE = /€|liefergebühr|delivery/i;
// Opening-hours / status lines that sit where a deal would ("Opens tomorrow 10:00 AM", "Schedule now").
const NOT_A_DEAL = /\d{1,2}[:.]\d{2}|schedule|opens|closed|geschlossen|öffnet|planen|vorbestell/i;
// How far up from a link a card may reach (real cards sit 3 to 8 levels above their links: Wolt image links are deep).
const MAX_UP = 10;

const W_TITLE = '[data-test-id="venue-title"], [data-test-id="configurable-compact-venue-info-card-title"]';
const W_ROW_LINK = 'a[data-test-id^="VenueWindowShoppingCarousel"]';
const W_SEARCH = '[data-testid="store-card-container"]';
const U_LINK = 'a[data-testid="store-card"]';
// Uber's "Stores near you" carousel lists shops (pharmacies, pet shops); Crossbite only reads Wolt's restaurants.
const U_SHOPS = 'a[data-testid="view-all-button"][href*="FeaturedStores"]';

const text = (el: Element): string => (el.textContent ?? '').replace(/\s+/g, ' ').trim();
const hasLetter = (s: string) => /\p{L}/u.test(s);

/** Elements with text and no element children, outside our own nodes, in document order. */
function leaves(root: Element): Element[] {
  return [...root.querySelectorAll('*')].filter((el) => el.childElementCount === 0 && text(el) !== '' && !el.closest(OWN));
}

const after = (a: Element, b: Element) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

interface Meta {
  anchor: Element | null;
  page: Partial<ListFacts>;
  /** the row (or fee cell) the facts came from; deals are looked for after it */
  end: Element | null;
}

/**
 * Time and fee inside `region`: the first "35-45 min" text, then the smallest box around it that also holds a fee
 * cell (Wolt: the rating · time · fee row; Uber: the info column). Without a time, the first fee cell alone.
 */
function readMeta(region: Element): Meta {
  const all = leaves(region).filter((el) => !el.closest('button'));
  const feeOf = (els: Element[]) => {
    for (const el of els) {
      if (!FEE.test(text(el))) continue;
      const cents = listFeeCents(text(el));
      if (cents != null) return { el, cents };
    }
    return null;
  };
  const etaLeaf = all.find((el) => etaFromText(text(el)) != null);
  if (!etaLeaf) {
    const fee = feeOf(all.filter((el) => FEE.test(text(el))));
    // a fee cell that names an amount but can't be read (a range) still counts as the row
    const feeCell = fee?.el ?? all.find((el) => FEE.test(text(el)) && /\d/.test(text(el))) ?? null;
    return { anchor: null, page: fee ? { feeCents: fee.cents } : {}, end: feeCell };
  }
  const page: Partial<ListFacts> = { eta: etaFromText(text(etaLeaf)) };
  let row: Element = etaLeaf.parentElement && region.contains(etaLeaf.parentElement) ? etaLeaf.parentElement : etaLeaf;
  for (let box: Element | null = etaLeaf.parentElement, i = 0; box && region.contains(box) && i < 4; box = box.parentElement, i++) {
    const cells = all.filter((el) => el !== etaLeaf && box!.contains(el) && FEE.test(text(el)) && /\d/.test(text(el)));
    if (cells.length) {
      row = box;
      const fee = feeOf(cells);
      if (fee) page.feeCents = fee.cents;
      break;
    }
  }
  // Lift the anchor out of wrappers that hold only the row (Wolt wraps it in a flex row; a badge put inside would be
  // squeezed beside the fee), so the badge gets its own line.
  let anchor: Element = row;
  while (anchor.parentElement && anchor.parentElement !== region && region.contains(anchor.parentElement) && ownChildren(anchor.parentElement) === 1) {
    anchor = anchor.parentElement;
  }
  return { anchor, page, end: row };
}

const ownChildren = (el: Element) => [...el.children].filter((c) => !c.matches(OWN)).length;

/** First text after `from` in `region` that reads like a deal; null when there is none, undefined when unsure. */
function dealAfter(region: Element, from: Element | null, skip: Element[]): string | null | undefined {
  for (const el of leaves(region)) {
    if (from && (from.contains(el) || !after(from, el))) continue;
    if (skip.some((s) => s.contains(el)) || el.closest('button, [role="button"]')) continue;
    const t = text(el);
    if (!hasLetter(t)) continue;
    return NOT_A_DEAL.test(t) ? undefined : t;
  }
  return null;
}

type Read = { name: string; anchor: Element | null; page: Partial<ListFacts> } | null;

function readWolt(card: Element, link: Element): Read {
  const row = link.closest(W_ROW_LINK);
  if (row) {
    // category row: the link is the whole card; menu items follow it outside the link
    const title = row.querySelector(W_TITLE);
    const meta = readMeta(row);
    const page = { ...meta.page };
    const deal = dealAfter(row, meta.end, title ? [title] : []);
    if (deal !== undefined) page.deal = deal;
    return { name: title ? text(title) : (link.getAttribute('aria-label') ?? ''), anchor: meta.anchor, page };
  }
  const box = card.querySelector(W_SEARCH);
  if (box) {
    // search card: body first, then an empty overlay link named by its aria-label
    const meta = readMeta(box);
    const offer = box.querySelector('[data-testid^="offer:"]');
    const name = link.getAttribute('aria-label')?.trim() || text(box.querySelector('[role="group"]') ?? box);
    return { name, anchor: meta.anchor, page: { ...meta.page, deal: offer ? text(offer) : null } };
  }
  const title = card.querySelector(W_TITLE);
  const titleLink = title?.closest('a');
  if (!title || !titleLink?.parentElement) return null; // promo tiles and links outside a card
  // discovery / grid card: the title link, then the rating · time · fee row, then a deal or opening-hours line
  const region = titleLink.parentElement;
  const meta = readMeta(region);
  const page = { ...meta.page };
  const deal = dealAfter(region, meta.end ?? titleLink, [titleLink]);
  if (deal !== undefined) page.deal = deal;
  return { name: text(title), anchor: meta.anchor, page };
}

/** An icon (img/svg) inside a fee line: Uber marks its Uber One member fee that way (seen 2026-12-13). */
function hasFeeIcon(root: Element): boolean {
  return [...root.querySelectorAll('img, svg')].some((icon) => {
    for (let el = icon.parentElement, i = 0; el && root.contains(el) && i < 3; el = el.parentElement, i++) {
      const t = text(el);
      if (t) return FEE.test(t) && /\d/.test(t);
    }
    return false;
  });
}

function readUber(card: Element, link: Element): Read {
  if (!link.matches(U_LINK) || card.closest('section')?.querySelector(U_SHOPS)) return null;
  const name = text(link.querySelector('h3') ?? link) || (link.getAttribute('aria-label') ?? '');
  // <a store-card><h3/></a><div body><div media (picture, deal ribbon, "Pick it up")/><div info/></div>
  const body = link.nextElementSibling;
  const media = body?.firstElementChild ?? null;
  const info = media?.nextElementSibling ?? null;
  const meta = readMeta(info ?? card);
  const page = { ...meta.page };
  // Uber cards show only the low end of the delivery time ("59 min"); against Wolt's range midpoint that would make
  // Uber look faster, so a single number is no time (the feed's range is used instead).
  if (page.eta && page.eta.minMinutes === page.eta.maxMinutes) delete page.eta;
  // "€0 Delivery Fee" with the Uber One icon is a member price that depends on the basket: unknown, like the feed's.
  if (page.feeCents != null && hasFeeIcon(info ?? card)) delete page.feeCents;
  if (media) {
    const ribbon = leaves(media).find((el) => !el.closest('figcaption') && hasLetter(text(el)));
    page.deal = ribbon ? text(ribbon) : null;
  }
  return { name, anchor: meta.anchor, page };
}

/**
 * The card around a link: the highest ancestor (up to MAX_UP levels, at most the nearest list item) whose place
 * links all go to this one place, so a card's image and title links meet in one card and a neighbour's link marks
 * the edge.
 */
function cardsByLink(app: App, root: ParentNode): Map<Element, { id: string; card: Element }> {
  const doc = (root as Node).ownerDocument ?? (root as Document);
  const placeLinks: { link: Element; id: string }[] = [];
  for (const link of root.querySelectorAll('a[href]')) {
    if (link.closest(OWN)) continue;
    const id = listCardId(app, (link as HTMLAnchorElement).href || link.getAttribute('href') || '');
    if (id) placeLinks.push({ link, id });
  }
  const placesIn = new Map<Element, Set<string>>();
  for (const { link, id } of placeLinks) {
    let el: Element | null = link.parentElement;
    for (let i = 0; el && i <= MAX_UP && el !== doc.body && el !== doc.documentElement; i++, el = el.parentElement) {
      let set = placesIn.get(el);
      if (!set) placesIn.set(el, (set = new Set()));
      set.add(id);
    }
  }
  const out = new Map<Element, { id: string; card: Element }>();
  for (const { link, id } of placeLinks) {
    let card: Element = link;
    let el: Element | null = link.parentElement;
    for (let i = 0; el && i < MAX_UP && placesIn.get(el)?.size === 1; i++, el = el.parentElement) {
      card = el;
      if (el.tagName === 'LI') break; // a list item is one card (Wolt lists and Uber carousels)
    }
    out.set(link, { id, card });
  }
  return out;
}

/** One ref per restaurant card under `root`; tiles without a place link or a readable card are skipped. */
export function readListCards(app: App, root: ParentNode): ListCardRef[] {
  const seen = new Set<Element>();
  const refs: ListCardRef[] = [];
  for (const [link, { id, card }] of cardsByLink(app, root)) {
    if (seen.has(card)) continue;
    const read = app === 'wolt' ? readWolt(card, link) : readUber(card, link);
    if (!read) continue;
    seen.add(card);
    refs.push({ el: card, id, ...read });
  }
  return refs;
}
