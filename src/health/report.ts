// The "Copy report for GitHub" text. Built only from whitelisted typed fields: never `text`, `more`, `vars` or `link`,
// so no address, name, id, cookie, URL or cart content can reach it, whatever a check puts in its result.
import { failure as safeFailure } from './classify';
import { CHECK_ID } from './registry';
import { isErrorClass, type CheckRun, type CheckState } from './types';

const STATES: readonly CheckState[] = ['ok', 'warn', 'problem', 'not-yet'];
const VERSION = /^\d+(\.\d+){0,3}$/;
const FACT_KEY = /^[a-zA-Z]+$/;

export interface ReportMeta {
  version: string;
  chrome: string;
  lang: 'en' | 'de';
}

function line(run: CheckRun): string {
  const r = run.result;
  const state = STATES.find((s) => s === r?.state) ?? 'problem';
  const id = typeof run.id === 'string' && CHECK_ID.test(run.id) ? run.id : 'check';
  let out = `${state.padEnd(9)}${id}`;
  if (r?.failure) {
    const f = safeFailure(isErrorClass(r.failure.cls) ? r.failure.cls : 'unknown', r.failure.endpoint, r.failure.status);
    out += `: ${f.cls}`;
    if (f.status !== undefined) out += ` ${f.status}`;
    if (f.endpoint) out += ` at ${f.endpoint}`;
  }
  const facts = Object.entries(r?.facts ?? {}).flatMap(([k, v]) => {
    if (!FACT_KEY.test(k)) return [];
    if (typeof v === 'boolean') return [`${k} ${v}`];
    if (typeof v === 'number' && Number.isFinite(v)) return [`${k} ${Math.round(v)}`];
    return [];
  });
  if (facts.length) out += ` (${facts.join(', ')})`;
  return out;
}

export function buildReport(runs: CheckRun[], meta: ReportMeta): string {
  const version = VERSION.test(meta.version) ? meta.version : 'unknown';
  const chrome = /^\d+$/.test(meta.chrome) ? meta.chrome : 'unknown';
  const lang = meta.lang === 'en' || meta.lang === 'de' ? meta.lang : 'unknown';
  return ['Crossbite health report', `Crossbite ${version} · Chrome ${chrome} · ${lang}`, '', ...runs.map(line)].join('\n');
}

/** Chrome's major version from a user agent; 'unknown' when there is none. */
export function chromeMajor(userAgent: string): string {
  return /Chrome\/(\d+)/.exec(userAgent)?.[1] ?? 'unknown';
}
