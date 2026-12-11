import type { Venue } from './model';
import { matchItems, type ItemMatch } from './match/items';
import { distanceKm } from './match/branch';

export const ADDRESS_MISMATCH_KM = 1;

/** The two delivery apps. `Comparison.home` is the one whose page or cart we are on. */
export type App = 'wolt' | 'uber';
export const away = (a: App): App => (a === 'wolt' ? 'uber' : 'wolt');

/** An away-app branch the user could switch the comparison to. */
export interface BranchOption {
  id: string;
  name: string;
  distanceKm: number;
  url: string;
}

export interface Comparison {
  /** which app's page/cart we are on */
  home: App;
  /** away-app branches, nearest first, current included */
  candidates: BranchOption[];
  /** id of the compared away-app branch (the one in `candidates` marked current) */
  awayBranchId: string;
  wolt: Venue;
  uber: Venue;
  branchDistanceKm: number;
  branchAmbiguous: boolean;
  addressMismatch: boolean;
  /** sorted by |diffCents| desc; includes 'possible' matches for display */
  matches: ItemMatch[];
  /** 'match' status only; compares the price you pay now for one (after % deals); bogo* = 2-for-1 items per side */
  summary: { cheaperOnUber: number; same: number; cheaperOnWolt: number; bogoUber: number; bogoWolt: number };
}

type Point = { lat: number; lon: number };

export function buildComparison(
  wolt: Venue,
  uber: Venue,
  branch: { distanceKm: number; ambiguous: boolean },
  woltAddr: Point | null,
  uberAddr: Point,
  home: App = 'wolt',
  candidates: BranchOption[] = [],
  awayBranchId = '',
): Comparison {
  const matches = matchItems(wolt.items, uber.items).sort((a, b) => Math.abs(b.diffCents) - Math.abs(a.diffCents));
  const summary = { cheaperOnUber: 0, same: 0, cheaperOnWolt: 0, bogoUber: 0, bogoWolt: 0 };
  for (const m of matches) {
    if (m.status !== 'match') continue;
    if (m.diffCents < 0) summary.cheaperOnUber++;
    else if (m.diffCents > 0) summary.cheaperOnWolt++;
    else summary.same++;
    if (m.uber.deal?.kind === 'buyXgetY') summary.bogoUber++;
    if (m.wolt.deal?.kind === 'buyXgetY') summary.bogoWolt++;
  }
  return {
    home,
    candidates,
    awayBranchId,
    wolt,
    uber,
    branchDistanceKm: branch.distanceKm,
    branchAmbiguous: branch.ambiguous,
    addressMismatch: woltAddr != null && distanceKm(woltAddr, uberAddr) > ADDRESS_MISMATCH_KM,
    matches,
    summary,
  };
}
