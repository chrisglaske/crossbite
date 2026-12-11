import { describe, expect, it } from 'vitest';
import { WOLT_PLUS_KEY, woltPlusStore } from '../src/membership';

function fakeArea(initial: Record<string, unknown> = {}) {
  const data = { ...initial };
  const area = {
    get: async (key: string) => (key in data ? { [key]: data[key] } : {}),
    set: async (obj: Record<string, unknown>) => void Object.assign(data, obj),
  };
  return { data, ...(area as unknown as Pick<chrome.storage.StorageArea, 'get' | 'set'>) };
}

describe('woltPlusStore', () => {
  it('null until set, then the stored value', async () => {
    const a = fakeArea();
    const s = woltPlusStore(a);
    expect(await s.get()).toBeNull();
    await s.set(true, 5);
    expect(await s.get()).toBe(true);
    expect(a.data[WOLT_PLUS_KEY]).toEqual({ member: true, at: 5 });
    await s.set(false, 6);
    expect(await s.get()).toBe(false);
  });
  it('is null for junk in storage', async () => {
    expect(await woltPlusStore(fakeArea({ [WOLT_PLUS_KEY]: { member: 'yes' } })).get()).toBeNull();
  });
});
