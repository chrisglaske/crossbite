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

function sameBrand(brand: string, c: BranchCandidate): boolean {
  const b = normalizeName(brand);
  if (!b) return false;
  const cb = normalizeName(c.brand);
  if (cb) return cb === b;
  const name = normalizeName(c.name);
  return name === b || name.startsWith(`${b} `);
}

/** Nearest same-brand candidate within 3 km of the Wolt venue, or null. */
export function pickBranch(
  woltVenue: Venue,
  candidates: BranchCandidate[],
): { branch: BranchCandidate; distanceKm: number; ambiguous: boolean } | null {
  const ranked = candidates
    .filter((c) => sameBrand(woltVenue.brand, c))
    .map((c) => ({ c, d: distanceKm(woltVenue, c) }))
    .filter((x) => x.d <= MAX_BRANCH_KM)
    .sort((x, y) => x.d - y.d);
  const best = ranked[0];
  if (!best) return null;
  const second = ranked[1];
  return { branch: best.c, distanceKm: best.d, ambiguous: second != null && second.d - best.d <= AMBIGUOUS_KM };
}
