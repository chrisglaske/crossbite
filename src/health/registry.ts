// A tiny registry of health checks. Later parts add their own checks; every check runs at once, under a time limit.
import { classifyError, HealthTimeout } from './classify';
import type { CheckResult, CheckRun, CheckState, HealthCheck, HealthContext } from './types';

/** Check ids go into the report, so they stay plain kebab-case. */
export const CHECK_ID = /^[a-z][a-z0-9-]*$/;

const DEFAULT_TIMEOUT_MS = 10_000;

const STATES: readonly string[] = ['ok', 'problem', 'warn', 'not-yet'] satisfies CheckState[];
const isResult = (v: unknown): v is CheckResult =>
  typeof v === 'object' && v !== null && STATES.includes((v as { state?: unknown }).state as string);
const MALFORMED: CheckResult = { state: 'problem', failure: { cls: 'unknown' }, text: { key: 'genericFailed' } };

/** One check's result; a throw or a timeout becomes a problem with a report-safe failure. */
async function runOne<Ctx>(check: HealthCheck<Ctx>, ctx: Ctx, timeoutMs: number): Promise<CheckResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const limit = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new HealthTimeout()), timeoutMs);
    });
    // Promise.resolve().then: a check that throws before returning a promise counts as a failed check too
    const result: unknown = await Promise.race([Promise.resolve().then(() => check.run(ctx)), limit]);
    // a later part's check that returns nothing must not break the settings page: count it as a failed check
    return isResult(result) ? result : MALFORMED;
  } catch (e) {
    return { state: 'problem', failure: classifyError(e), text: { key: 'genericFailed' } };
  } finally {
    clearTimeout(timer);
  }
}

/** Run all checks in parallel; results come back in the order of `checks`. */
export function runChecks<Ctx>(checks: HealthCheck<Ctx>[], ctx: Ctx, opts: { timeoutMs?: number } = {}): Promise<CheckRun[]> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  return Promise.all(checks.map(async (c) => ({ id: c.id, title: c.title, result: await runOne(c, ctx, timeoutMs) })));
}

export function createRegistry<Ctx = HealthContext>() {
  const checks: HealthCheck<Ctx>[] = [];
  return {
    /** Throws on a duplicate id or an id that isn't kebab-case. */
    add(c: HealthCheck<Ctx>): void {
      if (!CHECK_ID.test(c.id)) throw new Error(`Health check id must be kebab-case: ${c.id}`);
      if (checks.some((x) => x.id === c.id)) throw new Error(`Health check already added: ${c.id}`);
      checks.push(c);
    },
    list(): HealthCheck<Ctx>[] {
      return [...checks];
    },
    run(ctx: Ctx, opts?: { timeoutMs?: number }): Promise<CheckRun[]> {
      return runChecks(checks, ctx, opts);
    },
  };
}
