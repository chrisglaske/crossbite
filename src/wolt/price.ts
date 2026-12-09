import type { Deal } from '../model';

/** A price with a percent deal taken off. */
export const percentOff = (priceCents: number, percent: number): number => Math.round((priceCents * (100 - percent)) / 100);

/** Wolt shows member-only prices only to members; for everyone else the deal is attached but the price stays regular. */
export const reducesPrice = (deal: Deal | undefined, hasMembership: boolean | null): deal is Extract<Deal, { kind: 'percent' }> =>
  deal?.kind === 'percent' && (deal.memberOnly == null || hasMembership === true);
