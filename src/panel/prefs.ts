export interface Prefs {
  collapsed: boolean;
  hintSeen: boolean;
}

export const DEFAULT_PREFS: Prefs = { collapsed: false, hintSeen: false };

/** The shape of chrome.storage.local. */
export interface PrefStore {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

export const PREFS_KEY = 'widgetPrefs.v1';

export async function loadPrefs(store: PrefStore | null): Promise<Prefs> {
  if (!store) return { ...DEFAULT_PREFS };
  try {
    const stored = (await Promise.resolve().then(() => store.get(PREFS_KEY)))?.[PREFS_KEY];
    if (typeof stored !== 'object' || stored === null || Array.isArray(stored)) return { ...DEFAULT_PREFS };
    const s = stored as Record<string, unknown>;
    return {
      collapsed: typeof s.collapsed === 'boolean' ? s.collapsed : DEFAULT_PREFS.collapsed,
      hintSeen: typeof s.hintSeen === 'boolean' ? s.hintSeen : DEFAULT_PREFS.hintSeen,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export async function savePrefs(store: PrefStore | null, prefs: Prefs): Promise<void> {
  if (!store) return;
  try {
    await Promise.resolve().then(() => store.set({ [PREFS_KEY]: prefs }));
  } catch {
    // Storage can vanish mid-session (extension reloaded); preferences are best effort.
  }
}

export interface Visit {
  autoOpenUsed: boolean;
  cartWasEmpty: boolean;
}

export function newVisit(): Visit {
  return { autoOpenUsed: false, cartWasEmpty: true };
}

/** Opens a collapsed widget once per visit, on the first empty to non-empty cart transition. */
export function onCart(
  visit: Visit,
  collapsed: boolean,
  cartEmpty: boolean,
): { visit: Visit; collapsed: boolean } {
  const transition = visit.cartWasEmpty && !cartEmpty && !visit.autoOpenUsed;
  return {
    visit: { autoOpenUsed: visit.autoOpenUsed || transition, cartWasEmpty: cartEmpty },
    collapsed: transition ? false : collapsed,
  };
}
