import type { App } from './compare';

/** chrome.storage.local key for the fees each app charged at checkout. */
export const FEES_KEY = 'fees.v1';
/** Observations kept per app; older ones drop off. */
export const MAX_OBSERVATIONS = 20;

/** The fee lines of one checkout summary, in cents. Read from the page only, never sent anywhere. */
export interface CheckoutFees {
  subtotalCents: number;
  serviceCents: number;
  smallOrderCents: number;
  deliveryCents: number;
  /** credits and discounts (negative) the summary listed besides the fees */
  otherCents: number;
  totalCents: number;
  /** Wolt+ / Uber One applied at that checkout; null = unknown */
  member: boolean | null;
}

export type Observation = CheckoutFees & { at: number };
export type FeeMemory = Record<App, Observation[]>;

export const EMPTY_MEMORY: FeeMemory = Object.freeze({ wolt: Object.freeze([]), uber: Object.freeze([]) }) as unknown as FeeMemory;

const int = (v: unknown): v is number => Number.isInteger(v);
const nonNeg = (v: unknown): v is number => int(v) && v >= 0;

function isObservation(v: unknown): v is Observation {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  return (
    int(o.subtotalCents) &&
    o.subtotalCents > 0 &&
    nonNeg(o.serviceCents) &&
    nonNeg(o.smallOrderCents) &&
    nonNeg(o.deliveryCents) &&
    nonNeg(o.totalCents) &&
    int(o.otherCents) &&
    (o.member === true || o.member === false || o.member === null) &&
    typeof o.at === 'number' &&
    Number.isFinite(o.at)
  );
}

function observation(o: Observation): Observation {
  const { subtotalCents, serviceCents, smallOrderCents, deliveryCents, otherCents, totalCents, member, at } = o;
  return { subtotalCents, serviceCents, smallOrderCents, deliveryCents, otherCents, totalCents, member, at };
}

function list(v: unknown): Observation[] {
  return Array.isArray(v) ? v.filter(isObservation).map(observation).slice(-MAX_OBSERVATIONS) : [];
}

/** Stored value → memory; anything malformed (hand-edited, older shape) is dropped, never thrown. */
export function parseFeeMemory(raw: unknown): FeeMemory {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { wolt: [], uber: [] };
  const r = raw as Record<string, unknown>;
  return { wolt: list(r.wolt), uber: list(r.uber) };
}

/** New memory with `fees` added for `app`: replaces a checkout with the same subtotal and membership, keeps the newest 20. */
export function addObservation(memory: FeeMemory, app: App, fees: CheckoutFees, at: number): FeeMemory {
  const kept = memory[app].filter((o) => !(o.subtotalCents === fees.subtotalCents && o.member === fees.member));
  const next = [...kept, observation({ ...fees, at })].slice(-MAX_OBSERVATIONS);
  return { ...memory, [app]: next };
}

export interface FeeStore {
  load(): Promise<FeeMemory>;
  learn(app: App, fees: CheckoutFees, at: number): Promise<void>;
}

export function feeStore(area: Pick<chrome.storage.StorageArea, 'get' | 'set'>): FeeStore {
  // Read on every call so a service-worker restart or another tab cannot leave stale state.
  async function load(): Promise<FeeMemory> {
    return parseFeeMemory((await area.get(FEES_KEY))[FEES_KEY]);
  }
  return {
    load,
    async learn(app, fees, at) {
      await area.set({ [FEES_KEY]: addObservation(await load(), app, fees, at) });
    },
  };
}
