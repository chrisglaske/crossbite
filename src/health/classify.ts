// Turns a thrown error into a typed, report-safe Failure. Never keeps the message: it may name a restaurant or a URL.
import { HttpError, ParseError } from '../model';
import { ENDPOINTS, type Endpoint, type Failure } from './types';

/** A check took longer than its time limit. */
export class HealthTimeout extends Error {
  override name = 'HealthTimeout';
  constructor() {
    super('Health check timed out');
  }
}

const knownEndpoint = (e: unknown): Endpoint | undefined => (ENDPOINTS as readonly unknown[]).includes(e) ? (e as Endpoint) : undefined;
const httpStatus = (s: unknown): number | undefined => (typeof s === 'number' && Number.isInteger(s) && s >= 100 && s <= 599 ? s : undefined);

/** A Failure with only the known endpoint and a valid HTTP status kept. */
export function failure(cls: Failure['cls'], endpoint?: unknown, status?: unknown): Failure {
  const f: Failure = { cls };
  const ep = knownEndpoint(endpoint);
  if (ep) f.endpoint = ep;
  const st = httpStatus(status);
  if (st !== undefined) f.status = st;
  return f;
}

export function classifyError(e: unknown): Failure {
  if (e instanceof HealthTimeout) return { cls: 'timeout' };
  if (e instanceof HttpError) return failure(e.status === 429 ? 'rate-limited' : 'http', e.endpoint, e.status);
  if (e instanceof ParseError) return failure('data-changed', e.endpoint);
  // a 200 answer that isn't JSON (res.json() rejected)
  if (e instanceof SyntaxError) return { cls: 'data-changed' };
  // fetch itself rejected; any other TypeError is a code bug and must not read as "check your connection"
  if (e instanceof TypeError) return /fetch|network|load failed/i.test(e.message) ? { cls: 'network' } : { cls: 'unknown' };
  if (e instanceof Error && /context invalidated/i.test(e.message)) return { cls: 'reload' };
  return { cls: 'unknown' };
}

/** The Failure for a content-side error code (an answer without `failure`, or a send that threw). */
export function failureForCode(code: 'no-answer' | 'reload' | 'update' | 'busy' | undefined): Failure {
  switch (code) {
    case 'update':
      return { cls: 'data-changed' };
    case 'busy':
      return { cls: 'rate-limited' };
    case 'reload':
      return { cls: 'reload' };
    case 'no-answer':
      return { cls: 'no-answer' };
    default:
      return { cls: 'unknown' };
  }
}
