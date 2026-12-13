// Tags written into the home app's own item cards: the away app's price on every known item, plus the item buckets that feed the widget's filter.
// Applying is idempotent (a marker that is already right is not touched), so our writes can't loop a MutationObserver.
import { away, type App, type Comparison } from '../compare';
import { normalizeName, similarity } from '../match/normalize';
import { MATCH_THRESHOLD } from '../match/items';
import type { Deal } from '../model';
import type { CardRef } from '../site/types';
import { S, money, type Lang } from './strings';
import { TOKENS, type Theme } from './theme';

export const MARKER_ATTR = 'data-wuc-tag';

export type Tone = 'uber' | 'wolt' | 'same' | 'maybe' | 'missing';
/** `text` shows next to the away app's mark ("U" or "W"); `label` is the aria-label and title. */
export type Marker = { tone: Tone; text: string; label: string };
export type Bucket = 'uber' | 'wolt' | 'same' | 'missing' | 'maybe';
/** `bucket` null: tagged, but in no filter bucket (an Uber item Wolt's partial menu can't confirm or rule out). */
type Verdict = { bucket: Bucket | null; marker: Marker };

/** The tag look, shared with the restaurant list badges. */
export const TAG_STYLE = `
:host { all: initial; display: block; margin: 2px 0 0 6px; align-self: center; }
.tag {
  display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; padding: 2px 7px 2px 3px; border-radius: 7px;
  font: 650 12.5px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; font-variant-numeric: tabular-nums;
}
.u {
  width: 16px; height: 16px; border-radius: 5px; display: grid; place-items: center;
  font-size: 10px; font-weight: 800; color: #fff; background: #000;
}
:host([data-theme="dark"]) .u { background: #111; }
.u.w, :host([data-theme="dark"]) .u.w { background: #009de0; }
.uber { background: var(--wuc-uber-soft); color: var(--wuc-uber-ink); }
.wolt { background: var(--wuc-wolt-soft); color: var(--wuc-wolt-ink); }
.same, .maybe { background: color-mix(in srgb, var(--wuc-rule) 60%, transparent); color: var(--wuc-muted); }
.missing { color: var(--wuc-muted); padding-left: 3px; }
`;

/** Per comparison: normalized home name → item, home item id → match (built once; menus can have 400+ cards). */
const indexes = new WeakMap<Comparison, { byName: Map<string, Comparison['wolt']['items'][number]>; byId: Map<string, Comparison['matches'][number]> }>();
function index(c: Comparison) {
  let ix = indexes.get(c);
  if (!ix) {
    const byName = new Map<string, Comparison['wolt']['items'][number]>();
    for (const i of c[c.home].items) {
      const k = normalizeName(i.name);
      if (!byName.has(k)) byName.set(k, i);
    }
    ix = { byName, byId: new Map(c.matches.map((m) => [m[c.home].id, m])) };
    indexes.set(c, ix);
  }
  return ix;
}

function dealText(deal: Deal | undefined, lang: Lang): string | null {
  if (!deal || deal.kind === 'other') return null;
  return deal.kind === 'buyXgetY' ? S[lang].bogo(deal.buy, deal.get) : S[lang].percentOff(deal.percent);
}

/** Bucket and marker for a home-app card by its item name; shows the away app's price. Null when the item isn't known or isn't available. */
function judge(name: string, c: Comparison, lang: Lang): Verdict | null {
  const ix = index(c);
  const w = ix.byName.get(normalizeName(name));
  if (!w || !w.available) return null;
  const t = S[lang];
  const other = away(c.home);

  const m = ix.byId.get(w.id);
  if (m?.status === 'match') {
    const deal = dealText(m[other].deal, lang);
    const more = deal ? ` · ${deal}` : '';
    if (m.diffCents !== 0) {
      const text = money(m[other].priceCents, lang) + more;
      return { bucket: m.diffCents < 0 ? 'uber' : 'wolt', marker: { tone: m.diffCents < 0 ? 'uber' : 'wolt', text, label: t.tagLabel(text, other) } };
    }
    return { bucket: 'same', marker: { tone: 'same', text: t.tagSame + more, label: t.tagLabel(t.tagSameLabel + more, other) } };
  }
  const price = m && money(m[other].priceCents, lang);
  if (m) return { bucket: 'maybe', marker: { tone: 'maybe', text: t.tagMaybe(price!), label: t.tagMaybeLabel(m[other].name, price!, other) } };
  const soldOut = c[other].items.some((u) => !u.available && similarity(u.name, w.name) >= MATCH_THRESHOLD);
  // Wolt sent only part of its menu: an unmatched Uber item may still be on Wolt, so don't claim it isn't.
  if (!soldOut && c.home === 'uber' && c.wolt.menuPartial) return { bucket: null, marker: { tone: 'missing', text: t.cantCheckWolt, label: t.cantCheckWolt } };
  const text = c.home === 'wolt' ? (soldOut ? t.soldOutUber : t.notOnUber) : soldOut ? t.soldOutWolt : t.notOnWolt;
  return { bucket: 'missing', marker: { tone: 'missing', text, label: text } };
}

export function itemMarker(name: string, c: Comparison, lang: Lang): Marker | null {
  return judge(name, c, lang)?.marker ?? null;
}

/** Which filter bucket a home-app card falls in; null for unknown or unavailable items. */
export function itemBucket(name: string, c: Comparison): Bucket | null {
  let memo = bucketMemo.get(c);
  if (!memo) bucketMemo.set(c, (memo = new Map()));
  if (memo.has(name)) return memo.get(name)!;
  const b = judge(name, c, 'en')?.bucket ?? null;
  memo.set(name, b);
  return b;
}

/** Per comparison and card name: the judge runs a similarity scan for missing items, and apply runs on every page mutation. */
const bucketMemo = new WeakMap<Comparison, Map<string, Bucket | null>>();

/** Bucket sizes over the available home-app items. */
export function bucketCounts(c: Comparison): Record<Bucket, number> {
  const counts: Record<Bucket, number> = { uber: 0, wolt: 0, same: 0, missing: 0, maybe: 0 };
  for (const w of c[c.home].items) {
    if (!w.available) continue;
    const b = itemBucket(w.name, c);
    if (b) counts[b]++;
  }
  return counts;
}

/** The away app's mark: a black "U" for Uber Eats, a Wolt-blue "W" for Wolt. */
export type Mark = { letter: string; cls: string };
export const MARK: Record<App, Mark> = { uber: { letter: 'U', cls: 'u' }, wolt: { letter: 'W', cls: 'u w' } };

function makeHost(doc: Document, marker: Marker, theme: Theme, mark: Mark): HTMLElement {
  const host = doc.createElement('span');
  host.setAttribute(MARKER_ATTR, markerKey(marker, theme, mark));
  host.dataset.theme = theme;
  const shadow = host.attachShadow({ mode: 'open' });
  const style = doc.createElement('style');
  style.textContent = `:host { ${TOKENS[theme]} }${TAG_STYLE}`;
  const tag = doc.createElement('span');
  tag.className = `tag ${marker.tone}`;
  tag.setAttribute('role', 'img');
  tag.setAttribute('aria-label', marker.label);
  tag.title = marker.label;
  const u = doc.createElement('span');
  u.className = mark.cls;
  u.setAttribute('aria-hidden', 'true');
  u.textContent = mark.letter;
  tag.append(u, marker.text);
  shadow.append(style, tag);
  return host;
}

const markerKey = (m: Marker, theme: Theme, mark: Mark) => `${mark.letter}|${m.tone}|${theme}|${m.text}|${m.label}`;

export function applyMarkers(cards: CardRef[], c: Comparison, lang: Lang, theme: Theme, doc: Document): void {
  const mark = MARK[away(c.home)];
  for (const { el: card, name, anchor } of cards) {
    const marker = name ? itemMarker(name, c, lang) : null;
    const existing = [...card.querySelectorAll(`[${MARKER_ATTR}]`)];
    const want = marker && markerKey(marker, theme, mark);
    const placed = (el: Element) => (anchor ? el.previousElementSibling === anchor : el.parentElement === card);
    if (want && existing.length === 1 && existing[0]!.getAttribute(MARKER_ATTR) === want && placed(existing[0]!)) continue;

    for (const el of existing) el.remove();
    if (!marker) continue;
    const host = makeHost(doc, marker, theme, mark);
    if (anchor) anchor.after(host);
    else card.append(host);
  }
}

export function clearMarkers(root: ParentNode): void {
  for (const el of root.querySelectorAll(`[${MARKER_ATTR}]`)) el.remove();
}
