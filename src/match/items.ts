import type { MenuItem } from '../model';
import { similarity } from './normalize';

export const MATCH_THRESHOLD = 0.85;
export const POSSIBLE_THRESHOLD = 0.6;

export interface ItemMatch {
  wolt: MenuItem;
  uber: MenuItem;
  confidence: number;
  status: 'match' | 'possible';
  /** uber.priceCents - wolt.priceCents */
  diffCents: number;
}

/** A Wolt item the page showed without its deposit: when Uber Eats charges price + deposit, count the deposit. */
function settleDeposit(w: MenuItem, u: MenuItem): MenuItem {
  if (w.depositCents == null || u.priceCents !== w.priceCents + w.depositCents) return w;
  const settled = { ...w, priceCents: w.priceCents + w.depositCents };
  if (w.originalPriceCents != null) settled.originalPriceCents = w.originalPriceCents + w.depositCents;
  return settled;
}

/** Pairs available items greedily by descending confidence; each item is used at most once. */
export function matchItems(wolt: MenuItem[], uber: MenuItem[]): ItemMatch[] {
  const ws = wolt.filter((i) => i.available);
  const us = uber.filter((i) => i.available);
  const pairs: { w: number; u: number; c: number }[] = [];
  ws.forEach((w, wi) =>
    us.forEach((u, ui) => {
      const c = similarity(w.name, u.name);
      if (c >= POSSIBLE_THRESHOLD) pairs.push({ w: wi, u: ui, c });
    }),
  );
  pairs.sort((a, b) => b.c - a.c || a.w - b.w || a.u - b.u);

  const usedW = new Set<number>();
  const usedU = new Set<number>();
  const out: (ItemMatch & { w: number })[] = [];
  for (const p of pairs) {
    if (usedW.has(p.w) || usedU.has(p.u)) continue;
    usedW.add(p.w);
    usedU.add(p.u);
    const u = us[p.u]!;
    const w = settleDeposit(ws[p.w]!, u);
    out.push({
      w: p.w,
      wolt: w,
      uber: u,
      confidence: p.c,
      status: p.c >= MATCH_THRESHOLD ? 'match' : 'possible',
      diffCents: u.priceCents - w.priceCents,
    });
  }
  return out.sort((a, b) => a.w - b.w).map(({ w: _w, ...m }) => m);
}
