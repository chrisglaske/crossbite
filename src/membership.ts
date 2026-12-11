// Remembers whether the user is a Wolt+ member, learned from the Wolt page.
export const WOLT_PLUS_KEY = 'woltPlus.v1';

export interface WoltPlusStore {
  get(): Promise<boolean | null>;
  set(member: boolean, at: number): Promise<void>;
}

export function woltPlusStore(area: Pick<chrome.storage.StorageArea, 'get' | 'set'>): WoltPlusStore {
  return {
    async get() {
      const v = (await area.get(WOLT_PLUS_KEY))[WOLT_PLUS_KEY] as { member?: unknown } | undefined;
      return typeof v?.member === 'boolean' ? v.member : null;
    },
    async set(member, at) {
      await area.set({ [WOLT_PLUS_KEY]: { member, at } });
    },
  };
}
