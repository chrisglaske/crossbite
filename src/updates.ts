// Update notice: checks GitHub for a newer Crossbite release and says what the toolbar badge should show.
import type { PrefStore } from './panel/prefs';

export const UPDATE_KEY = 'update.v1';
export const DAY_MS = 86_400_000;
export const RELEASES_URL = 'https://api.github.com/repos/chrisglaske/crossbite/releases/latest';

const REPO_PREFIX = 'https://github.com/chrisglaske/crossbite/';

export interface Release {
  version: string;
  pageUrl: string;
  downloadUrl: string;
}

export interface UpdateState {
  checkedAt: number;
  latest: Release | null;
  /** Whether the last check got an answer from GitHub. */
  ok: boolean;
}

export interface Badge {
  text: string;
  title: string;
  color: string;
  textColor: string;
}

function parts(v: string): number[] | null {
  const s = v.startsWith('v') ? v.slice(1) : v;
  return /^\d+(\.\d+)*$/.test(s) ? s.split('.').map(Number) : null;
}

/** Positive if a is newer than b, 0 if equal, negative if older; null if either isn't a plain version. */
export function compareVersions(a: string, b: string): number | null {
  const pa = parts(a);
  const pb = parts(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

const isRepoUrl = (u: unknown): u is string => typeof u === 'string' && u.startsWith(REPO_PREFIX);

export function parseRelease(raw: unknown): Release | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as { tag_name?: unknown; html_url?: unknown; assets?: unknown };
  if (typeof r.tag_name !== 'string' || !parts(r.tag_name) || !isRepoUrl(r.html_url)) return null;
  const assets = Array.isArray(r.assets) ? r.assets : [];
  const zip = assets
    .map((a) => (typeof a === 'object' && a !== null ? (a as { browser_download_url?: unknown }).browser_download_url : undefined))
    .find((u): u is string => isRepoUrl(u) && u.endsWith('.zip'));
  return { version: r.tag_name.replace(/^v/, ''), pageUrl: r.html_url, downloadUrl: zip ?? r.html_url };
}

export function isNewer(state: UpdateState | null, running: string): Release | null {
  const latest = state?.latest;
  if (!latest) return null;
  const d = compareVersions(latest.version, running);
  return d !== null && d > 0 ? latest : null;
}

export function badgeFor(state: UpdateState | null, running: string): Badge {
  const newer = isNewer(state, running);
  return {
    text: newer ? '↑' : '',
    title: newer ? `Crossbite — v${newer.version} available` : 'Crossbite',
    color: '#FFD23F',
    textColor: '#1B1D2A',
  };
}

function parseState(raw: unknown): UpdateState | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const s = raw as { checkedAt?: unknown; latest?: unknown };
  if (typeof s.checkedAt !== 'number') return null;
  const ok = (s as { ok?: unknown }).ok === true;
  if (s.latest === null) return { checkedAt: s.checkedAt, latest: null, ok };
  const l = s.latest as Partial<Release> | undefined;
  if (!l || typeof l.version !== 'string' || !isRepoUrl(l.pageUrl) || !isRepoUrl(l.downloadUrl)) return null;
  return { checkedAt: s.checkedAt, latest: { version: l.version, pageUrl: l.pageUrl, downloadUrl: l.downloadUrl }, ok };
}

export async function loadUpdate(store: PrefStore): Promise<UpdateState | null> {
  try {
    return parseState((await store.get(UPDATE_KEY))?.[UPDATE_KEY]);
  } catch {
    return null;
  }
}

/** Asks GitHub for the latest release, at most once a day unless forced. Never throws. */
export async function refreshUpdate(
  deps: { store: PrefStore; fetch: typeof fetch; now: () => number },
  opts: { force?: boolean } = {},
): Promise<UpdateState | null> {
  const previous = await loadUpdate(deps.store);
  const now = deps.now();
  if (!opts.force && previous && now - previous.checkedAt < DAY_MS) return previous;
  let latest: Release | null = null;
  try {
    const res = await deps.fetch(RELEASES_URL, { headers: { Accept: 'application/vnd.github+json' } });
    if (res.ok) latest = parseRelease(await res.json());
  } catch {
    // offline or rate-limited: keep what we knew
  }
  const next: UpdateState = { checkedAt: now, latest: latest ?? previous?.latest ?? null, ok: latest !== null };
  try {
    await deps.store.set({ [UPDATE_KEY]: next });
  } catch {
    // storage unavailable: still report what we found
  }
  return next;
}

type BadgeAction = {
  setBadgeText(details: { text: string }): unknown;
  setBadgeBackgroundColor(details: { color: string }): unknown;
  setBadgeTextColor(details: { color: string }): unknown;
  setTitle(details: { title: string }): unknown;
};

export function applyBadge(action: BadgeAction, badge: Badge): void {
  void action.setBadgeText({ text: badge.text });
  void action.setBadgeBackgroundColor({ color: badge.color });
  void action.setBadgeTextColor({ color: badge.textColor });
  void action.setTitle({ title: badge.title });
}
