// A star locks its restaurant to the starred Wolt↔Uber Eats branch pair everywhere (widget, list badges, both
// directions) by saving that pair in pairs.v1 as star-made. Hand-picked pairs always win: a star never overwrites
// one, and unstarring removes only star-made pairs.
import type { Pair, PairStore } from './pairs';
import type { Star } from './stars';

const handMade = (p: Pair) => p.source !== 'star';
const sameIds = (a: Pair, b: Pair) => a.wolt === b.wolt && a.uber === b.uber;

/**
 * Makes the star-made pairs match `stars`. Idempotent, so it also serves as the one-time migration for stars saved
 * before pairs were locked. Stars sharing a Wolt slug or Uber store: the most recently starred one wins.
 * `onChanged` hears every added or removed pair (the caller drops cached comparisons for both ids).
 */
export async function syncStarPairs(stars: Star[], pairs: PairStore, onChanged: (p: Pair) => void): Promise<void> {
  const stored = await pairs.all();
  const hand = stored.filter(handMade);
  const current = stored.filter((p) => !handMade(p));

  const wanted: Pair[] = [];
  for (const s of [...stars].sort((a, b) => b.starredAt - a.starredAt)) {
    const p: Pair = { wolt: s.wolt.slug, uber: s.uber.id, chosen: true, source: 'star' };
    const taken = (q: Pair) => q.wolt === p.wolt || q.uber === p.uber;
    if (hand.some(taken) || wanted.some(taken)) continue;
    wanted.push(p);
  }

  for (const p of current) {
    if (wanted.some((w) => sameIds(w, p))) continue;
    await pairs.remove(p);
    onChanged(p);
  }
  for (const p of wanted) {
    if (current.some((c) => sameIds(c, p))) continue;
    await pairs.save(p);
    onChanged(p);
  }
}
