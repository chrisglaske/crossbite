import type { BranchCandidate, Venue } from '../model';
import { normalizeName } from './normalize';

export const MAX_BRANCH_KM = 3;
export const AMBIGUOUS_KM = 0.3;

interface Point {
  lat: number;
  lon: number;
}

/** Great-circle distance (haversine), km. */
export function distanceKm(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** The candidate carries `brand` (its own brand, else its name equals or starts with it). */
export function sameBrand(brand: string, c: BranchCandidate): boolean {
  const b = normalizeName(brand);
  if (!b) return false;
  const cb = normalizeName(c.brand);
  if (cb) return cb === b;
  const name = normalizeName(c.name);
  return name === b || name.startsWith(`${b} `);
}

/**
 * The brand to look a store up by on the other app. Uber's chain name is sometimes an internal key
 * ("germany_dominos") and is empty for independent stores, so the chain counts only when the title starts with it,
 * else the title does.
 */
export function searchBrand(chain: string, title: string): string {
  const c = normalizeName(chain);
  const t = normalizeName(title);
  return c && (t === c || t.startsWith(`${c} `)) ? chain : title;
}

export interface RankedBranch {
  branch: BranchCandidate;
  distanceKm: number;
}

/** Same-brand candidates within 3 km of `home`, nearest first. */
export function rankBranches(home: { brand: string; lat: number; lon: number }, candidates: BranchCandidate[]): RankedBranch[] {
  return candidates
    .filter((c) => sameBrand(home.brand, c))
    .map((branch) => ({ branch, distanceKm: distanceKm(home, branch) }))
    .filter((x) => x.distanceKm <= MAX_BRANCH_KM)
    .sort((x, y) => x.distanceKm - y.distanceKm);
}

/** Nearest same-brand candidate within 3 km of the Wolt venue, or null. */
export function pickBranch(
  woltVenue: Venue,
  candidates: BranchCandidate[],
): { branch: BranchCandidate; distanceKm: number; ambiguous: boolean } | null {
  const [best, second] = rankBranches(woltVenue, candidates);
  if (!best) return null;
  return { ...best, ambiguous: second != null && second.distanceKm - best.distanceKm <= AMBIGUOUS_KM };
}
