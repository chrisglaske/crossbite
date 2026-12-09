// Reads what the signed-in Wolt venue page shows: item prices and deals, the cart, cart-level deals.
// German and English UI. Selectors verified live 2026-12-08 (see tests/fixtures/wolt/menu-cards.html).
import type { CartDeal, Deal, MemberOnly } from '../model';
import { normalizeName } from '../match/normalize';
import { priceTextToCents } from '../json';
import { percentOff } from './price';

export interface WoltMenuItem {
  /** Wolt's item id, from the card's item-card-content-<id> element; absent when the card has none */
  id?: string;
  name: string;
  priceCents: number;
  originalPriceCents?: number;
  /** "Excl. €2.00 deposit" line under the price; Wolt's own price may or may not include it */
  depositCents?: number;
  deal?: Deal;
}

export interface WoltMenuRead {
  /** one per item (by normalized name), page order */
  items: WoltMenuItem[];
  /** items with qty > 0, once each */
  cart: { name: string; qty: number }[];
  cartTotalCents: number | null;
  cartDeals: CartDeal[];
}

const tid = (id: string) => `[data-test-id="${id}"]`;
const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

export function parseDealBadge(label: string): Deal {
  // "2x hinzufügen, 1 bezahlen" / "Add 2x, pay for 1"
  const bogo = label.match(/(\d+)\s*x\b.*?(\d+)\s*bezahlen/i) ?? label.match(/(\d+)\s*x\b.*?pay\s+for\s+(\d+)/i);
  if (bogo) {
    const total = Number(bogo[1]);
    const pay = Number(bogo[2]);
    if (pay > 0 && total > pay) return { kind: 'buyXgetY', buy: pay, get: total - pay, label, memberOnly: null };
  }
  const pct = label.match(/(\d+)\s*%\s*(?:Rabatt|off)\b/i);
  if (pct) return { kind: 'percent', percent: Number(pct[1]), label, memberOnly: null };
  return { kind: 'other', label, memberOnly: null };
}

const AMOUNT = '(\\d+(?:[.,]\\d+)?)';
/** "20% Rabatt ab 25€ Warenkorb" / "5 € Rabatt ab 20 € Warenkorb" */
const CART_DE = new RegExp(`(?:(\\d+)\\s*%|${AMOUNT}\\s*€)\\s*Rabatt\\s+ab\\s+${AMOUNT}\\s*€(?:\\s*Warenkorb)?`, 'i');
/** "Get 20% off when you spend €25" / "Get €5 off when you spend €20" */
const CART_EN = new RegExp(`(?:(\\d+)\\s*%|€\\s*${AMOUNT})\\s*off\\s+when\\s+you\\s+spend\\s*€\\s*(\\d+(?:[.,]\\d{1,2})?)`, 'i');

export function parseCartDealText(label: string, memberOnly: MemberOnly): CartDeal | null {
  const m = label.match(CART_DE) ?? label.match(CART_EN);
  if (!m) return null;
  return {
    label: m[0].trim(),
    percent: m[1] ? Number(m[1]) : null,
    amountOffCents: m[2] ? priceTextToCents(m[2]) : null,
    minTotalCents: priceTextToCents(m[3]!)!,
    memberOnly,
  };
}

/** Last euro amount in a text ("4 Bestellung ansehen 40,20 €" → 4020, "2View order€7.00" → 700). */
function lastEuro(t: string): number | null {
  const all = [...t.matchAll(/(\d+(?:[.,]\d{1,2})?)\s*€|€\s*(\d+(?:[.,]\d{1,2})?)/g)];
  const last = all[all.length - 1];
  return last ? priceTextToCents((last[1] ?? last[2])!) : null;
}

const DEPOSIT_EN = /Excl\.?\s*€\s*(\d+(?:[.,]\d{1,2})?)\s*deposit/i;
const DEPOSIT_DE = /Zzgl\.?\s*(\d+(?:[.,]\d{1,2})?)\s*€\s*Pfand/i;

/** "Excl. €2.00 deposit (MEHRWEG)" / "Zzgl. 2,00 € Pfand (MEHRWEG)" → 200; other mentions of a deposit → null. */
export function depositFromText(t: string): number | null {
  const flat = t.replace(/\s+/g, ' ');
  const m = flat.match(DEPOSIT_EN) ?? flat.match(DEPOSIT_DE);
  return m ? priceTextToCents(m[1]!) : null;
}

function readCard(card: Element): { item: WoltMenuItem; qty: number } | null {
  const name = text(card.querySelector(tid('horizontal-item-card-header')));
  const discounted = card.querySelector(tid('horizontal-item-card-discounted-price'));
  const priceEl = discounted ?? card.querySelector(tid('horizontal-item-card-price'));
  const priceCents = priceEl ? lastEuro(text(priceEl)) : null;
  if (!name || priceCents == null) return null;

  const item: WoltMenuItem = { name, priceCents };
  const idEl = card.querySelector('[id^="item-card-content-"]');
  const id = idEl?.id.slice('item-card-content-'.length);
  if (id) item.id = id;
  const deposit = depositFromText(text(card));
  if (deposit != null) item.depositCents = deposit;
  const badge = text(card.querySelector(tid('ItemDiscountBadge')));
  if (badge) item.deal = parseDealBadge(badge);

  const original = discounted ? lastEuro(text(card.querySelector(tid('horizontal-item-card-original-price')))) : null;
  if (original != null) {
    item.originalPriceCents = original;
  } else if (item.deal?.kind === 'percent') {
    // badge without a reduced price: Wolt applies it at checkout, so apply it here too
    item.originalPriceCents = priceCents;
    item.priceCents = percentOff(priceCents, item.deal.percent);
  }

  const qty = Number.parseInt(text(card.querySelector(tid('horizontal-item-card-stepperValue'))), 10);
  return { item, qty: Number.isFinite(qty) ? qty : 0 };
}

export function readWoltMenu(root: ParentNode): WoltMenuRead {
  const items = new Map<string, WoltMenuItem>();
  const cart = new Map<string, { name: string; qty: number }>();
  for (const card of root.querySelectorAll(tid('horizontal-item-card'))) {
    const r = readCard(card);
    if (!r) continue;
    const key = normalizeName(r.item.name);
    if (!items.has(key)) items.set(key, r.item);
    if (r.qty > 0) cart.set(key, { name: r.item.name, qty: Math.max(r.qty, cart.get(key)?.qty ?? 0) });
  }

  const cartDeals: CartDeal[] = [];
  for (const b of root.querySelectorAll(tid('campaignBanner.container'))) {
    // member-only banners: "Wolt+" alt text (seen in German) or the wolt-plus image (seen in English)
    const plus = b.querySelector('img[alt="Wolt+"], img[src*="/wolt-plus/"]');
    const d = parseCartDealText(text(b), plus ? 'wolt_plus' : null);
    if (d) cartDeals.push(d);
  }

  const button = root.querySelector(tid('cart-view-button'));
  return {
    items: [...items.values()],
    cart: [...cart.values()],
    cartTotalCents: button ? lastEuro(text(button)) : null,
    cartDeals,
  };
}
