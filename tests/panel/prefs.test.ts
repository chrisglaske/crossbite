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
  it('newVisit starts unused with no known cart yet', () => {
    expect(newVisit()).toEqual({ autoOpenUsed: false, cartWasEmpty: null });
  });

  it('first known non-empty read sets baseline, does not open', () => {
    const r = onCart(newVisit(), true, false);
    expect(r.collapsed).toBe(true);
    expect(r.visit).toEqual({ autoOpenUsed: false, cartWasEmpty: false });
  });

  it('null reads keep baseline null', () => {
    const r = onCart(newVisit(), true, null);
    expect(r.collapsed).toBe(true);
    expect(r.visit).toEqual({ autoOpenUsed: false, cartWasEmpty: null });
    const r2 = onCart(r.visit, true, null);
    expect(r2.visit.cartWasEmpty).toBeNull();
  });

  it('a null read after a known one keeps the known baseline', () => {
    const known = onCart(newVisit(), true, true).visit;
    expect(onCart(known, true, null).visit).toEqual({ autoOpenUsed: false, cartWasEmpty: true });
  });

  it('known empty then non-empty opens once', () => {
    const e = onCart(newVisit(), true, true);
    expect(e.collapsed).toBe(true);
    const r = onCart(e.visit, true, false);
    expect(r.collapsed).toBe(false);
    expect(r.visit.autoOpenUsed).toBe(true);
  });

  it('second transition in the same visit does not open', () => {
    const v = onCart(onCart(newVisit(), true, true).visit, true, false).visit;
    const e = onCart(v, true, true);
    const r = onCart(e.visit, true, false);
    expect(e.collapsed).toBe(true);
    expect(r.collapsed).toBe(true);
  });

  it('a restored cart does not open, but emptying and refilling it later in the visit does', () => {
    let st = onCart(newVisit(), true, null);
    st = onCart(st.visit, st.collapsed, false);
    expect(st.collapsed).toBe(true);
    st = onCart(st.visit, st.collapsed, true);
    st = onCart(st.visit, st.collapsed, false);
    expect(st.collapsed).toBe(false); // a real empty to non-empty change this visit
  });

  it('uses up the auto-open even while already open', () => {
    const r = onCart(onCart(newVisit(), false, true).visit, false, false);
    expect(r.visit.autoOpenUsed).toBe(true);
    expect(r.collapsed).toBe(false);
  });

  it('tracks cartWasEmpty and never mutates its input', () => {
    const v = onCart(newVisit(), true, true).visit;
    const r = onCart(v, true, false);
    expect(v).toEqual({ autoOpenUsed: false, cartWasEmpty: true });
    expect(r.visit.cartWasEmpty).toBe(false);
    expect(r.visit).not.toBe(v);
  });
});
