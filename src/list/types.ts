// Restaurant-level facts shared by the list snapshots (Wolt restaurant list, Uber Eats feed) and the badges.

export type Eta = { minMinutes: number; maxMinutes: number };

/** deal: string = a deal, null = read and there is none, undefined = not known. */
export interface ListFacts {
  delivering: boolean;
  eta: Eta | null;
  feeCents: number | null;
  deal: string | null | undefined;
}

export interface ListPlace extends ListFacts {
  id: string;
  name: string;
  brand: string;
  lat: number;
  lon: number;
  url: string;
  /** Uber feed: listed in the "Stores near you" shops carousel (may be a shop; never claimed "Only on Uber Eats") */
  shop?: boolean;
}

export interface WoltList {
  city: string;
  places: ListPlace[];
}

/** What the background found for one home restaurant on the other app. */
export type ListResult =
  | { kind: 'match'; away: ListFacts & { id: string; name: string; url: string }; home: ListFacts | null }
  /** no same-brand branch on the other app (only sent when the away snapshot is complete) */
  | { kind: 'none' }
  /** can't tell (away snapshot incomplete, or only a loose name match) */
  | { kind: 'unknown' }
  /** not known yet: the other app's list is still loading (shows nothing; the page asks again) */
  | { kind: 'pending' };
