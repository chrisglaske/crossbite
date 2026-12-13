// Shared types of the "Is Crossbite working?" check. Nothing here may carry personal data into the report.
import type { FeeMemory } from '../feeMemory';
import type { Settings } from '../settings';
import type { GetCookie } from '../ubereats/client';
import type { HealthStatus } from './status';
import type { HealthTextKey } from './strings';

export type ErrorClass =
  | 'data-changed' // a parser rejected the answer (ParseError) or the page could not be read
  | 'rate-limited' // HTTP 429
  | 'http' // any other non-OK HTTP status (status carried separately)
  | 'network' // fetch rejected (offline, DNS, CORS)
  | 'timeout' // the check took longer than its limit
  | 'signed-out'
  | 'no-address'
  | 'reload' // extension context invalidated (Crossbite was reloaded)
  | 'no-answer' // the worker did not answer
  | 'unknown';

/** Every endpoint name a failure may carry; anything else is dropped before it is stored or reported. */
export const ENDPOINTS = [
  'wolt static',
  'wolt assortment',
  'wolt dynamic',
  'wolt venue',
  'wolt restaurants',
  'uber getSearchFeedV1',
  'uber getStoreV1',
  'uber getDraftOrdersByEaterUuidV1',
  'uber getFeedV1',
  'wolt page',
  'uber page',
  'wolt checkout page',
  'uber checkout page',
] as const;
export type Endpoint = (typeof ENDPOINTS)[number];

export interface Failure {
  cls: ErrorClass;
  endpoint?: Endpoint;
  status?: number;
}

const ERROR_CLASS_SET: Record<ErrorClass, true> = {
  'data-changed': true,
  'rate-limited': true,
  http: true,
  network: true,
  timeout: true,
  'signed-out': true,
  'no-address': true,
  reload: true,
  'no-answer': true,
  unknown: true,
};
export const isErrorClass = (v: unknown): v is ErrorClass => typeof v === 'string' && Object.hasOwn(ERROR_CLASS_SET, v);

export type CheckState = 'ok' | 'problem' | 'warn' | 'not-yet';

/** A sentence for the screen: a text key and its variables. */
export interface CheckText {
  key: HealthTextKey;
  vars?: Record<string, string | number>;
}

/** What a check found. `text` and `more` are for the screen only (may name a restaurant) and NEVER go into the report. */
export interface CheckResult {
  state: CheckState;
  text?: CheckText;
  /** extra sentences (e.g. one per app) shown under the main text */
  more?: CheckText[];
  failure?: Failure;
  /** report-safe numbers and flags only, e.g. { wolt: 3, uber: 0 } or { ageMin: 42 } */
  facts?: Record<string, number | boolean>;
  /** a fix-it link the page renders (only known targets) */
  link?: 'uber';
}

export interface HealthCheck<Ctx = HealthContext> {
  /** kebab-case, report-safe, unique */
  id: string;
  title: HealthTextKey;
  run(ctx: Ctx): Promise<CheckResult>;
}

export interface CheckRun {
  id: string;
  title: HealthTextKey;
  result: CheckResult;
}

/** What the checks get; all injected, so every check is unit-tested with fakes. Only read-only requests. */
export interface HealthContext {
  getCookie: GetCookie;
  wolt: { assortment(slug: string): Promise<{ length: number }> };
  uber: { draftOrders(): Promise<number> };
  status: { load(): Promise<HealthStatus> };
  fees: { load(): Promise<FeeMemory> };
  now(): number;
  /** the user's settings; absent = defaults (list badges on) */
  settings?: { load(): Promise<Settings> };
}
