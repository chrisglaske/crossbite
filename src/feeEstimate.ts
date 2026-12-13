import type { App } from './compare';
import type { FeeMemory, Observation } from './feeMemory';
import type { Venue } from './model';

/** A fee in cents; exact = backed by what checkouts charged, otherwise shown as "about". */
export interface Estimate {
  cents: number;
  exact: boolean;
}

/** Service fee Wolt+ and Uber One members paid in both saved checkouts (€1.49). */
const MEMBER_SERVICE_CENTS = 149;
/** Fallback service fee: 8 % of the subtotal. */
const PERCENT_GUESS = 0.08;

/** Observations of `app` whose member flag matches (true vs not-true; null counts as not-true). */
export function observationsFor(memory: FeeMemory, app: App, member: boolean | null): Observation[] {
  const wanted = member === true;
  return memory[app].filter((o) => (o.member === true) === wanted);
}

function bracket(obs: Observation[], s: number): { lower?: Observation; upper?: Observation } {
  const sorted = [...obs].sort((a, b) => a.subtotalCents - b.subtotalCents);
  let lower: Observation | undefined;
  let upper: Observation | undefined;
  for (const o of sorted) {
    if (o.subtotalCents <= s) lower = o;
    else if (!upper) upper = o;
  }
  return { lower, upper };
}

/**
 * Service fee at subtotal `subtotalCents`, assumed non-decreasing in the subtotal.
 * freeFromCents (Wolt small-order threshold T): observations below T are ignored, because Wolt may fold the
 * surcharge into its service line there, and the fee is looked up at max(S, T).
 */
export function estimateService(obs: Observation[], subtotalCents: number, start: Estimate, freeFromCents?: number | null): Estimate {
  let s = subtotalCents;
  if (freeFromCents != null) {
    const t = freeFromCents;
    obs = obs.filter((x) => x.subtotalCents >= t);
    s = Math.max(s, t);
  }
  if (!obs.length) return start;
  const { lower, upper } = bracket(obs, s);
  if (lower && lower.subtotalCents === s) return { cents: lower.serviceCents, exact: true };
  if (lower && upper && lower.serviceCents === upper.serviceCents) return { cents: lower.serviceCents, exact: true };
  const rate = (x: Observation) => x.serviceCents / x.subtotalCents;
  if (lower && upper && Math.abs(Math.round(rate(lower) * upper.subtotalCents) - upper.serviceCents) <= 1) {
    return { cents: Math.round(rate(lower) * s), exact: true };
  }
  const near = !upper || (lower && s - lower.subtotalCents <= upper.subtotalCents - s) ? lower! : upper;
  let cents = Math.round(rate(near) * s);
  if (lower) cents = Math.max(cents, lower.serviceCents);
  if (upper) cents = Math.min(cents, upper.serviceCents);
  return { cents, exact: false };
}

/** Small-order fee at subtotal `subtotalCents`, assumed non-increasing in the subtotal. */
export function estimateSmallOrder(obs: Observation[], subtotalCents: number, freeFromCents: number | null): Estimate {
  const s = subtotalCents;
  if (freeFromCents != null) {
    const t = freeFromCents;
    if (s >= t) return { cents: 0, exact: true };
    const confirmed = obs.some((x) => x.smallOrderCents > 0 && x.subtotalCents + x.smallOrderCents === t);
    return { cents: t - s, exact: confirmed };
  }
  if (obs.some((x) => x.subtotalCents <= s && x.smallOrderCents === 0)) return { cents: 0, exact: true };
  const { lower, upper } = bracket(obs, s);
  if (lower && lower.subtotalCents === s) return { cents: lower.smallOrderCents, exact: true };
  if (lower && upper && lower.smallOrderCents === upper.smallOrderCents) return { cents: lower.smallOrderCents, exact: true };
  const atOrAbove = [...obs].filter((x) => x.subtotalCents >= s).sort((a, b) => a.subtotalCents - b.subtotalCents)[0];
  return { cents: atOrAbove ? atOrAbove.smallOrderCents : 0, exact: false };
}

function percentGuess(subtotalCents: number): Estimate {
  return { cents: Math.round(subtotalCents * PERCENT_GUESS), exact: false };
}

/** The starting guess before any checkout was seen; never exact. */
export function startingService(app: App, venue: Venue, subtotalCents: number): Estimate {
  if (venue.hasMembership === true) return { cents: MEMBER_SERVICE_CENTS, exact: false };
  if (app === 'uber') {
    return venue.serviceFeeCents != null ? { cents: venue.serviceFeeCents, exact: false } : percentGuess(subtotalCents);
  }
  const tiers = venue.serviceFeeTiers;
  if (tiers) {
    const x = Math.max(subtotalCents, venue.smallOrderFreeFromCents ?? 0);
    const tier = tiers.find((t) => t.minCents <= x && (t.maxCents == null || x < t.maxCents));
    if (tier) return { cents: Math.max(0, Math.round(tier.a + tier.b * x)), exact: false };
  }
  return percentGuess(subtotalCents);
}
