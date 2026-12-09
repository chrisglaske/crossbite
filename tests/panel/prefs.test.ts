import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PREFS,
  PREFS_KEY,
  loadPrefs,
  newVisit,
  onCart,
  savePrefs,
  type PrefStore,
} from '../../src/panel/prefs';

const storeWith = (value: unknown): PrefStore => ({
  get: async () => ({ [PREFS_KEY]: value }),
  set: async () => {},
});

describe('loadPrefs', () => {
  it('merges stored fields over the defaults', async () => {
    expect(await loadPrefs(storeWith({ collapsed: true }))).toEqual({ collapsed: true, hintSeen: false });
  });

  it('resolves to defaults when get rejects', async () => {
    const store: PrefStore = {
      get: () => Promise.reject(new Error('Extension context invalidated.')),
      set: async () => {},
    };
    expect(await loadPrefs(store)).toEqual(DEFAULT_PREFS);
  });

  it('resolves to defaults when get throws synchronously', async () => {
    const store: PrefStore = {
      get: () => {
        throw new Error('boom');
      },
      set: async () => {},
    };
    expect(await loadPrefs(store)).toEqual(DEFAULT_PREFS);
  });

  it('resolves to defaults for a null store', async () => {
    expect(await loadPrefs(null)).toEqual(DEFAULT_PREFS);
  });

  it('falls back to the default for a wrong-typed field', async () => {
    expect(await loadPrefs(storeWith({ collapsed: 'yes' }))).toEqual(DEFAULT_PREFS);
  });

  it('keeps a valid sibling of a wrong-typed field', async () => {
    expect(await loadPrefs(storeWith({ collapsed: 'yes', hintSeen: true }))).toEqual({
      collapsed: false,
      hintSeen: true,
    });
  });

  it('gives defaults for non-object stored values', async () => {
    for (const v of [undefined, null, 5, 'x', true, []]) {
      expect(await loadPrefs(storeWith(v))).toEqual(DEFAULT_PREFS);
    }
  });
});

describe('savePrefs', () => {
  it('writes under PREFS_KEY', async () => {
    const calls: Record<string, unknown>[] = [];
    const store: PrefStore = { get: async () => ({}), set: async (i) => void calls.push(i) };
    const prefs = { collapsed: true, hintSeen: true };
    await savePrefs(store, prefs);
    expect(calls).toEqual([{ [PREFS_KEY]: prefs }]);
  });

  it('resolves when set rejects', async () => {
    const store: PrefStore = { get: async () => ({}), set: () => Promise.reject(new Error('x')) };
    await expect(savePrefs(store, DEFAULT_PREFS)).resolves.toBeUndefined();
  });

  it('resolves when set throws synchronously', async () => {
    const store: PrefStore = {
      get: async () => ({}),
      set: () => {
        throw new Error('x');
      },
    };
    await expect(savePrefs(store, DEFAULT_PREFS)).resolves.toBeUndefined();
  });

  it('resolves for a null store', async () => {
    await expect(savePrefs(null, DEFAULT_PREFS)).resolves.toBeUndefined();
  });
});

describe('onCart', () => {
  it('newVisit starts unused with an empty cart', () => {
    expect(newVisit()).toEqual({ autoOpenUsed: false, cartWasEmpty: true });
  });

  it('opens a collapsed widget on the first empty to non-empty transition', () => {
    const r = onCart(newVisit(), true, false);
    expect(r.collapsed).toBe(false);
    expect(r.visit.autoOpenUsed).toBe(true);
  });

  it('does not open again after the user re-collapses', () => {
    const v = onCart(newVisit(), true, false).visit;
    const e = onCart(v, true, true);
    const r = onCart(e.visit, true, false);
    expect(e.collapsed).toBe(true);
    expect(r.collapsed).toBe(true);
  });

  it('uses up the auto-open even while already open', () => {
    const r = onCart(newVisit(), false, false);
    expect(r.visit.autoOpenUsed).toBe(true);
    expect(r.collapsed).toBe(false);
  });

  it('leaves everything unchanged for an empty cart', () => {
    const r = onCart(newVisit(), true, true);
    expect(r.collapsed).toBe(true);
    expect(r.visit).toEqual({ autoOpenUsed: false, cartWasEmpty: true });
  });

  it('tracks cartWasEmpty and never mutates its input', () => {
    const v = newVisit();
    const r = onCart(v, true, false);
    expect(v).toEqual({ autoOpenUsed: false, cartWasEmpty: true });
    expect(r.visit.cartWasEmpty).toBe(false);
    expect(r.visit).not.toBe(v);
  });
});
