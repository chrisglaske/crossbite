export type Platform = 'wolt' | 'ubereats';

export type MemberOnly = 'uber_one' | 'wolt_plus' | null;

/** An item-level deal. percent: priceCents is already reduced. buyXgetY: pay for `buy`, get `get` more free. */
export type Deal =
  | { kind: 'percent'; percent: number; label: string; memberOnly: MemberOnly }
  | { kind: 'buyXgetY'; buy: number; get: number; label: string; memberOnly: MemberOnly; /** free groups per order line; absent = unlimited */ maxUses?: number }
  | { kind: 'other'; label: string; memberOnly: MemberOnly };

/** A whole-cart deal, e.g. "20% Rabatt ab 25€ Warenkorb". */
export interface CartDeal {
  label: string;
  percent: number | null;
  amountOffCents: number | null;
  minTotalCents: number;
  memberOnly: MemberOnly;
}

export interface MenuItem {
  id: string;
  name: string;
  priceCents: number;
  originalPriceCents?: number;
  /** page-only Wolt items: deposit not yet counted in priceCents (see matchItems) */
  depositCents?: number;
  available: boolean;
  deal?: Deal;
}

export interface Promotion {
  title: string;
  memberOnly: 'uber_one' | 'wolt_plus' | null;
}

export interface DeliveryFee {
  feeCents: number | null;
  minOrderCents: number | null;
  label: string;
}

export interface Venue {
  platform: Platform;
  id: string;
  name: string;
  brand: string;
  url: string;
  address: string;
  lat: number;
  lon: number;
  items: MenuItem[];
  promotions: Promotion[];
  deliveryFee: DeliveryFee | null;
  hasMembership: boolean | null;
  cartDeals?: CartDeal[];
  /** Wolt only: every item deal from Wolt's deal data by item id, including items the public menu lacks */
  itemDeals?: Record<string, Deal>;
}

export interface BranchCandidate {
  id: string;
  name: string;
  brand: string;
  lat: number;
  lon: number;
  url: string;
}

export class ParseError extends Error {
  override name = 'ParseError';
}
