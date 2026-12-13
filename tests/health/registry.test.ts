import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRegistry, runChecks } from '../../src/health/registry';
import { HttpError } from '../../src/model';

describe('check registry', () => {
  afterEach(() => vi.useRealTimers());

  it('runs checks in registration order and keeps their results', async () => {
    const r = createRegistry<null>();
    r.add({ id: 'b', title: 'titleFees', run: async () => ({ state: 'ok' }) });
    r.add({ id: 'a', title: 'titleCheckout', run: async () => ({ state: 'not-yet' }) });
    expect(r.list().map((c) => c.id)).toEqual(['b', 'a']);
    const runs = await r.run(null);
    expect(runs.map((x) => [x.id, x.title, x.result.state])).toEqual([['b', 'titleFees', 'ok'], ['a', 'titleCheckout', 'not-yet']]);
  });

  it('rejects duplicate and malformed ids', () => {
    const r = createRegistry<null>();
    const c = { id: 'x', title: 'titleFees' as const, run: async () => ({ state: 'ok' as const }) };
    r.add(c);
    expect(() => r.add(c)).toThrow();
    expect(() => r.add({ ...c, id: 'Has Space' })).toThrow();
    expect(() => r.add({ ...c, id: '9lives' })).toThrow();
    expect(r.list()).toHaveLength(1);
  });

  it('turns a throwing check into a problem with its failure class', async () => {
    const runs = await runChecks([{ id: 'x', title: 'titleFees', run: async () => { throw new HttpError('uber getStoreV1', 500, 'm'); } }], null);
    expect(runs[0]!.result).toEqual({ state: 'problem', failure: { cls: 'http', endpoint: 'uber getStoreV1', status: 500 }, text: { key: 'genericFailed' } });
  });

  it('turns a check that resolves with nothing or a malformed result into a problem', async () => {
    const bad = [undefined, null, 42, 'ok', {}, { state: 'great' }] as unknown[];
    const runs = await runChecks(bad.map((v, i) => ({ id: `c${i}`, title: 'titleFees' as const, run: async () => v as never })), null);
    for (const r of runs) expect(r.result).toEqual({ state: 'problem', failure: { cls: 'unknown' }, text: { key: 'genericFailed' } });
  });

  it('turns a check that throws before returning a promise into a problem', async () => {
    const runs = await runChecks([{ id: 'x', title: 'titleFees', run: () => { throw new Error('sync'); } }], null);
    expect(runs[0]!.result).toEqual({ state: 'problem', failure: { cls: 'unknown' }, text: { key: 'genericFailed' } });
  });

  it('turns a hanging check into a timeout problem without delaying the others', async () => {
    vi.useFakeTimers();
    let fastDone = false;
    const p = runChecks(
      [
        { id: 'slow', title: 'titleFees', run: () => new Promise(() => {}) },
        { id: 'fast', title: 'titleFees', run: async () => { fastDone = true; return { state: 'ok' }; } },
      ],
      null,
      { timeoutMs: 10_000 },
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(fastDone).toBe(true);
    await vi.advanceTimersByTimeAsync(10_000);
    const runs = await p;
    expect(runs.map((x) => x.result.failure?.cls ?? x.result.state)).toEqual(['timeout', 'ok']);
    expect(runs[0]!.result).toEqual({ state: 'problem', failure: { cls: 'timeout' }, text: { key: 'genericFailed' } });
  });

  it('uses a 10 s limit by default and clears its timer', async () => {
    vi.useFakeTimers();
    const p = runChecks([{ id: 'slow', title: 'titleFees', run: () => new Promise(() => {}) }], null);
    await vi.advanceTimersByTimeAsync(9_999);
    let settled = false;
    void p.then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect((await p)[0]!.result.failure).toEqual({ cls: 'timeout' });
    await runChecks([{ id: 'q', title: 'titleFees', run: async () => ({ state: 'ok' }) }], null);
    expect(vi.getTimerCount()).toBe(0);
  });
});
