import type { Endpoint } from './health/types';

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
  /** delivery time as the app shows it, in minutes */
  eta?: { minMinutes: number; maxMinutes: number } | null;
  /** Uber: getStoreV1 fareInfo.serviceFeeCents (a starting guess, not the charge) */
  serviceFeeCents?: number | null;
  /** Wolt: subtotal from which no small-order surcharge applies (delivery_specs.order_minimum_no_surcharge) */
  smallOrderFreeFromCents?: number | null;
  /** Wolt: non-member service-fee tiers (delivery_specs.delivery_pricing.price_ranges); fee = a + b × subtotal for
   *  minCents ≤ subtotal < maxCents (maxCents null = no upper bound). A starting guess only. */
  serviceFeeTiers?: ServiceFeeTier[] | null;
  /** Wolt: the assortment answer lacked items its categories list (Wolt sent only part of the menu) */
  menuPartial?: boolean;
  /** Wolt on an Uber page for a remembered Wolt+ member: `deliveryFee` is Wolt's quote for non-members (the API
   *  can't know the membership), so below the Wolt+ threshold it counts as an estimate */
  deliveryFeeQuotedForNonMember?: boolean;
}

export interface ServiceFeeTier {
  minCents: number;
  maxCents: number | null;
  a: number;
  b: number;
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
  /** the request whose answer could not be read; set by the client that parsed it */
  endpoint?: Endpoint;
}

/** A request answered with a non-OK HTTP status. */
export class HttpError extends Error {
  override name = 'HttpError';
  constructor(
    readonly endpoint: Endpoint,
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Runs `fn`; a ParseError it throws is tagged with `endpoint` (unless already tagged) and rethrown. */
export function tagParse<T>(endpoint: Endpoint, fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    if (e instanceof ParseError) e.endpoint ??= endpoint;
    throw e;
  }
}
