// Pure view model for the order widget: every text, row and flag it shows, from a PanelState. No DOM here.
import type { Comparison } from '../compare';
import { itemsDiffCents, itemsTotal, type CartPrice, type CartSide } from '../deals';
import type { Estimate } from '../feeEstimate';
import { deliveryRange, freeDeliveryFromCents, WOLT_PLUS_FREE_FROM_CENTS, type FeeRange } from '../fees';
import type { CartDeal, Deal, Venue } from '../model';
import { effectiveFilter, segments, type Filter } from './filters';
import { rangeText } from './format';
import { bucketCounts } from './markers';
import type { PanelState } from './state';
import { S, money, moneyShort, type Lang, type Strings } from './strings';

import { away, type App } from '../compare';
export type { App };
export interface PillView {
  mark: App | 'same' | 'info';
  lead: string;
  rest: string;
  link: { href: string; text: string } | null;
  openable: boolean;
}
/** which comparison the card shows: the menu (empty cart), no item matched, items and deals only, or everything included */
export type Form = 'menu' | 'none' | 'items' | 'all-in';
/** the verdict line; `appName` is the part the renderer colours in `app`'s ink */
export interface Verdict { text: string; app: App | null; appName: string | null }
/** one summary row per cost: Items, Deals, Delivery, Service fee, Small-order fee, Total */
export interface CostRow {
  kind: 'items' | 'deals' | 'delivery' | 'service' | 'smallOrder' | 'total';
  label: string;
  wolt: string;
  uber: string;
  /** the cheaper cell, coloured */
  low: App | null;
  /** total row only: the winner's highlighted cell */
  win: App | null;
  /** delivery in the items form, where it isn't summed */
  muted: boolean;
  /** which cells are estimates (shown with ≈); only set when at least one is */
  about?: { wolt: boolean; uber: boolean };
}
/** one cart line behind the Items row */
export interface LineRow { label: string; wolt: string; uber: string; low: App | null; missing: boolean; unsure: boolean }
export type MeterCell = 'on' | 'half' | 'off';
/** how sure the item match is: the text, and one meter cell per line (at most 8) */
export interface Sure { text: string; meter: MeterCell[] }
/** the primary action: open the other app, or the quiet note when this app is the cheaper one */
export type Action = { kind: 'open'; app: App; href: string; text: string } | { kind: 'here'; text: string };
export interface TimeTile { app: App; name: string; text: string; faster: boolean }
export interface CardView {
  form: Form;
  verdict: Verdict | null;
  /** delivery time per app, Wolt first; null when neither knows it */
  times: [TimeTile, TimeTile] | null;
  /** the cost table; the menu view has the delivery row only; null when no item matched */
  table: CostRow[] | null;
  /** the cart lines behind the Items row; null outside the cart forms */
  lines: LineRow[] | null;
  /** cart forms only */
  sure: Sure | null;
  /** caveats that can make every number wrong; always visible */
  warnings: string[];
  action: Action;
  /** the small print behind the Details disclosure, in order (the compared line is rendered from `away`/`branches`) */
  details: string[];
  tint: App | null;
  kicker: string;
  segments: { filter: Filter; label: string; count: number }[];
  filter: Filter;
  /** the venue on the other app: link, name and distance for the "Compared with" line in Details */
  away: { href: string; name: string; distance: string; app: App };
  /** the other branches to switch between (current marked); null below two candidates */
  branches: { id: string; name: string; distance: string; current: boolean }[] | null;
}
export interface WidgetView { pill: PillView; card: CardView | null; activeFilter: string | null }

const ERROR_TEXT = { 'no-answer': 'noAnswer', reload: 'extensionUpdated', update: 'dataChanged', busy: 'woltBusy' } as const;
const NO_ADDRESS_URL = 'https://www.ubereats.com/de';
const SIDES = ['wolt', 'uber'] as const;
const DASH = '—';

const pill = (mark: PillView['mark'], lead: string, rest: string, openable = true, link: PillView['link'] = null): PillView => ({ mark, lead, rest, link, openable });

/** Empty-cart fee hint, worded from our strings: a known range, a free-from threshold, a range implied by the label, else "?". */
function fee(v: Venue, r: FeeRange | null, lang: Lang): string {
  const label = v.deliveryFee?.label;
  // Wolt+ member on an Uber page: Wolt quoted the non-member fee, which a member pays only below the Wolt+ threshold
  if (v.deliveryFeeQuotedForNonMember && v.hasMembership === true && label && freeDeliveryFromCents(label) == null) {
    const quoted = deliveryRange(label, 0);
    if (quoted) return rangeText({ minCents: 0, maxCents: quoted.maxCents }, lang);
  }
  if (r) return rangeText(r, lang);
  if (!label) return '?';
  const threshold = freeDeliveryFromCents(label);
  if (threshold != null) return S[lang].freeFrom(moneyShort(threshold, lang));
  const implied = deliveryRange(label, 0);
  return implied ? rangeText(implied, lang) : '?';
}

type Eta = Venue['eta'];
const etaText = (e: Eta, t: Strings) => (e ? t.minutes(e.minMinutes, e.maxMinutes) : DASH);
/** the side with the shorter delivery time (by the middle of its range); null when equal or one is unknown */
function etaLow(w: Eta, u: Eta): App | null {
  if (!w || !u) return null;
  const mid = (e: NonNullable<Eta>) => e.minMinutes + e.maxMinutes;
  return mid(w) === mid(u) ? null : mid(w) < mid(u) ? 'wolt' : 'uber';
}
/** a side's total is an estimate while any of its fees is */
const sideApprox = (s: CartSide) => !s.service.exact || !s.smallOrder.exact || !s.deliveryExact;

const itemDealLabel = (t: Strings, d: Deal) => (d.kind === 'buyXgetY' ? t.bogo(d.buy, d.get) : d.kind === 'percent' ? t.percentOff(d.percent) : null);
const cartDealLabel = (t: Strings, d: CartDeal, lang: Lang) =>
  d.percent != null ? t.percentOff(d.percent) : d.amountOffCents != null ? t.amountOff(money(d.amountOffCents, lang)) : null;

const lowOf = (w: number | null, u: number | null): App | null => (w != null && u != null && w !== u ? (u < w ? 'uber' : 'wolt') : null);
const aboutOf = (wolt: boolean, uber: boolean) => (wolt || uber ? { about: { wolt, uber } } : {});

/** Units, not lines: Cheeseburger ×2 counts 2. */
const units = (rs: CartPrice['rows']) => rs.reduce((n, r) => n + r.qty, 0);

function costRows(cart: CartPrice, lang: Lang, form: 'items' | 'all-in', win: App | null): CostRow[] {
  const t = S[lang];
  const row = (kind: CostRow['kind'], label: string, wolt: string, uber: string, low: App | null = null): CostRow => ({ kind, label, wolt, uber, low, win: null, muted: false });
  const matched = units(cart.rows.filter((r) => r.match !== 'missing'));
  const rows: CostRow[] = [row('items', t.itemsCount(matched, units(cart.rows)), money(cart.wolt.regularCents, lang), money(cart.uber.regularCents, lang), lowOf(cart.wolt.regularCents, cart.uber.regularCents))];
  const saved = (s: CartSide) => s.itemDealCents + s.cartDealCents;
  if (saved(cart.wolt) !== 0 || saved(cart.uber) !== 0) rows.push(row('deals', t.deals, money(-saved(cart.wolt), lang), money(-saved(cart.uber), lang)));
  const del = (s: CartSide) => (!s.delivery ? t.unknown : s.deliveryExact ? rangeText(s.delivery, lang) : t.approxCell(rangeText(s.delivery, lang)));
  const single = (s: CartSide) => (s.delivery && s.deliveryExact && s.delivery.minCents === s.delivery.maxCents ? s.delivery.minCents : null);
  rows.push({
    ...row('delivery', t.delivery, del(cart.wolt), del(cart.uber), form === 'all-in' ? lowOf(single(cart.wolt), single(cart.uber)) : null),
    muted: form === 'items',
    ...aboutOf(!!cart.wolt.delivery && !cart.wolt.deliveryExact, !!cart.uber.delivery && !cart.uber.deliveryExact),
  });
  if (form === 'items') {
    rows.push({ ...row('total', t.itemsTotal, money(itemsTotal(cart.wolt), lang), money(itemsTotal(cart.uber), lang)), win });
    return rows;
  }
  const est = (e: Estimate) => (e.exact ? money(e.cents, lang) : t.approxCell(money(e.cents, lang)));
  for (const [kind, label] of [['service', t.serviceFee], ['smallOrder', t.smallOrderFee]] as const) {
    const w = cart.wolt[kind];
    const u = cart.uber[kind];
    if (w.cents === 0 && u.cents === 0) continue;
    rows.push({ ...row(kind, label, est(w), est(u), w.exact && u.exact ? lowOf(w.cents, u.cents) : null), ...aboutOf(!w.exact, !u.exact) });
  }
  const aw = sideApprox(cart.wolt);
  const au = sideApprox(cart.uber);
  const pay = (s: CartSide, approx: boolean) => (s.pay ? (approx ? t.approxCell(rangeText(s.pay, lang)) : rangeText(s.pay, lang)) : '?');
  rows.push({ ...row('total', t.total, pay(cart.wolt, aw), pay(cart.uber, au)), win, ...aboutOf(aw, au) });
  return rows;
}

function lineRows(cart: CartPrice, lang: Lang): LineRow[] {
  const t = S[lang];
  const cell = (cents: number | null) => (cents == null ? DASH : money(cents, lang));
  return cart.rows.map((r) => ({
    label: t.line(r.qty, r.name) + (r.match === 'close' ? '?' : ''),
    wolt: cell(r.woltCents),
    uber: cell(r.uberCents),
    low: lowOf(r.woltCents, r.uberCents),
    missing: r.match === 'missing',
    unsure: r.match === 'close',
  }));
}

/** The meter, ordered on → half → off: one cell per line up to 8, else 8 cells scaled by share (clamped to 8). */
export function meterCells(exact: number, close: number, lines: number): MeterCell[] {
  let on = exact;
  let half = close;
  let size = lines;
  if (lines > 8) {
    size = 8;
    on = Math.round((8 * exact) / lines);
    half = Math.min(Math.round((8 * close) / lines), 8 - on);
  }
  return [...Array<MeterCell>(on).fill('on'), ...Array<MeterCell>(half).fill('half'), ...Array<MeterCell>(size - on - half).fill('off')];
}

/** Uber home and Wolt sent only part of its menu: an unmatched line may still be on Wolt, so never say it isn't. */
const woltPartial = (c: Comparison) => c.home === 'uber' && c.wolt.menuPartial === true;

function sureFor(cart: CartPrice, c: Comparison, lang: Lang): Sure {
  const t = S[lang];
  const close = cart.rows.filter((r) => r.match === 'close');
  const missing = cart.rows.filter((r) => r.match === 'missing');
  const exact = cart.rows.length - close.length - missing.length;
  const app = t[away(c.home)];
  // counted in units like the Items row; the meter below stays one cell per line
  const exactUnits = units(cart.rows.filter((r) => r.match !== 'close' && r.match !== 'missing'));
  const parts = [t.sureExact(exactUnits, units(cart.rows))];
  if (close.length) parts.push(t.sureUnsure(close[0]!.name, close.length - 1));
  const partial = woltPartial(c);
  if (missing.length === 1) parts.push((partial ? t.sureCantCheckOne : t.sureMissingOne)(missing[0]!.name, app));
  else if (missing.length > 1) parts.push((partial ? t.sureCantCheckMany : t.sureMissingMany)(missing.length, app));
  return { text: parts.join(' · '), meter: meterCells(exact, close.length, cart.rows.length) };
}

function actionFor(c: Comparison, winner: App | null, lang: Lang): Action {
  const t = S[lang];
  if (winner && winner === c.home) return { kind: 'here', text: t.onCheaper };
  const app = away(c.home);
  return { kind: 'open', app, href: c[app].url, text: app === 'uber' ? t.openUber : t.openWolt };
}

function warningsFor(c: Comparison, lang: Lang, listed: boolean): string[] {
  const t = S[lang];
  const out: string[] = [];
  // the branch list lives in the closed Details panel, so the warning stays visible and points there
  if (c.branchAmbiguous) out.push(listed ? t.otherBranchListed(c.wolt.brand) : t.otherBranch(c.wolt.brand));
  if (c.addressMismatch) out.push(t.addressDiffers);
  return out;
}

const plan = (t: Strings, s: App) => (s === 'wolt' ? t.woltPlus : t.uberOne);
const isRange = (r: FeeRange | null) => !!r && r.minCents !== r.maxCents;

function detailsFor(c: Comparison, cart: CartPrice | null, form: Form, lang: Lang): string[] {
  const t = S[lang];
  const out: string[] = [];
  if (cart) {
    for (const s of SIDES) for (const x of cart[s].hints) out.push(`${t[s]}: ${t.freeExtra(x.name, x.free)}`);
    for (const s of SIDES) {
      for (const d of cart[s].cartDeals) {
        const label = cartDealLabel(t, d.deal, lang);
        if (d.addCents > 0 && label) out.push(`${t[s]}: ${t.cartDealAdd(money(d.addCents, lang), label)}`);
      }
    }
    for (const s of SIDES) {
      const side = cart[s];
      const labels = [...side.appliedItemDeals.map((d) => itemDealLabel(t, d)), side.bestCartDeal && cartDealLabel(t, side.bestCartDeal, lang)].filter((x): x is string => !!x);
      if (labels.length) out.push(t.dealsNote(t[s], labels));
    }
  }
  const member: [string, string][] = [];
  for (const s of SIDES) {
    const m = c[s].hasMembership;
    if (m === true) member.push([t[s], plan(t, s)]);
    else if (m === null) member.push([t[s], t.membershipUnknown]);
  }
  if (member.length) out.push(t.memberNote(member));
  if (cart) {
    for (const s of SIDES) {
      const basis = cart[s].deliveryBasis;
      if (basis === 'member-learned') out.push(t.memberDeliveryLearned(t[s], plan(t, s)));
      else if (basis === 'member-guess') out.push(t.memberDeliveryGuess(t[s], plan(t, s), moneyShort(WOLT_PLUS_FREE_FROM_CENTS, lang)));
    }
  }
  if (form === 'none') return out;
  if (form === 'items' && cart) out.push(itemsFootnote(cart, t, woltPartial(c)));
  else {
    out.push(t.footnote);
    if (form === 'all-in' && cart) {
      if (sideApprox(cart.wolt) || sideApprox(cart.uber)) out.push(t.approxNote);
      if (isRange(cart.wolt.pay) || isRange(cart.uber.pay)) out.push(t.rangeNote);
    }
  }
  return out;
}

/** why the items-only table leaves delivery and fees out: an item is missing (or can't be checked), or a delivery fee is unknown */
function itemsFootnote(cart: CartPrice, t: Strings, partial: boolean): string {
  if (cart.missing.length === 0) return t.footnoteItems;
  return partial ? t.footnotePartial : t.footnoteIncomplete;
}

interface Head {
  pill: PillView;
  /** the decided cheaper app (all-in winner or items winner); null for ties, overlaps, the menu and none forms */
  winner: App | null;
  table: CostRow[] | null;
  lines: LineRow[] | null;
  verdict: Verdict;
  tint: App | null;
  kicker: string;
  cart: CartPrice | null;
  form: Form;
}

const verdict = (text: string, app: App | null, t: Strings): Verdict => ({ text, app, appName: app ? t[app] : null });

function timeTiles(c: Comparison, t: Strings): CardView['times'] {
  const w = c.wolt.eta;
  const u = c.uber.eta;
  if (!w && !u) return null;
  const low = etaLow(w, u);
  const tile = (app: App, e: Eta): TimeTile => ({ app, name: t[app], text: etaText(e, t), faster: low === app });
  return [tile('wolt', w), tile('uber', u)];
}

function menuHead(c: Comparison, cart: CartPrice | undefined, lang: Lang): Head {
  const t = S[lang];
  const counts = bucketCounts(c);
  const lead: App | null = counts.uber > counts.wolt ? 'uber' : counts.wolt > counts.uber ? 'wolt' : null;
  const fallback = t.emptyCart(counts.uber, counts.wolt, counts.same);
  const app = lead ?? 'uber';
  const other: App = app === 'uber' ? 'wolt' : 'uber';
  const p = counts[app] > 0 ? pill(lead ?? 'same', ...t.pillMenu(counts[app], t[app], counts[other], t[other])) : pill('same', '', fallback);
  const big = lead ? t.menuBig(counts[lead], t[lead]) : fallback;
  const delivery = (s: App) => fee(c[s], cart?.[s].delivery ?? null, lang);
  const table: CostRow[] = [{ kind: 'delivery', label: t.delivery, wolt: delivery('wolt'), uber: delivery('uber'), low: null, win: null, muted: false }];
  return { pill: p, winner: null, verdict: verdict(big, lead, t), table, lines: null, tint: lead, kicker: t.menuKicker, cart: null, form: 'menu' };
}

/**
 * The cart forms, checked in order: none matched → items and deals only (an item missing, or a delivery fee unknown)
 * → everything included (a decided winner or a tie, else overlapping totals worded "up to" or "too close to call").
 */
function cartHead(cart: CartPrice, lang: Lang, c: Comparison): Head {
  const t = S[lang];
  const home = c.home;
  if (cart.missing.length === cart.lines) {
    const none = home === 'uber' ? (woltPartial(c) ? t.noneCheckableWolt : t.noneMatchedWolt) : t.noneMatched;
    return { pill: pill('same', '', none), winner: null, verdict: verdict(none, null, t), table: null, lines: null, tint: null, kicker: t.orderSameKicker, cart: null, form: 'none' };
  }
  if (cart.missing.length > 0 || !cart.wolt.pay || !cart.uber.pay) {
    const d = itemsDiffCents(cart);
    const base = { tint: null, kicker: t.kickerItems, lines: lineRows(cart, lang), cart, form: 'items' as const };
    if (d === 0) return { ...base, winner: null, table: costRows(cart, lang, 'items', null), pill: pill('same', t.samePrice, t.itemsSuffix), verdict: verdict(t.samePrice, null, t) };
    const app: App = d < 0 ? 'uber' : 'wolt';
    const a = money(Math.abs(d), lang);
    return { ...base, winner: app, table: costRows(cart, lang, 'items', app), pill: pill(app, t.pillAnswer(t[app], a), t.itemsSuffix), verdict: verdict(t.verdictCheaper(t[app], a), app, t) };
  }
  const base = { kicker: t.kickerAllIn, cart, form: 'all-in' as const, lines: lineRows(cart, lang) };
  // overlaps and ties highlight no total
  const table = (win: App | null) => costRows(cart, lang, 'all-in', win);
  if (cart.basis === 'items') {
    // both totals known but their ranges overlap: say how far it can go, or that it could go either way
    const lo = cart.uber.pay.minCents - cart.wolt.pay.maxCents;
    const hi = cart.uber.pay.maxCents - cart.wolt.pay.minCents;
    const app: App | null = hi <= 0 ? 'uber' : lo >= 0 ? 'wolt' : null;
    if (!app) return { ...base, winner: null, pill: pill('same', '', t.tooClose), verdict: verdict(t.tooClose, null, t), table: table(null), tint: null };
    const a = money(app === 'uber' ? -lo : hi, lang);
    const text = t.verdictUpTo(t[app], a);
    return { ...base, winner: null, pill: pill(app, t.pillUpTo(t[app], a), ''), verdict: verdict(text, app, t), table: table(null), tint: null };
  }
  if (cart.verdict === 'uber' || cart.verdict === 'wolt') {
    const app = cart.verdict;
    const a = money(Math.abs(cart.diffCents), lang);
    // an estimated fee wins over "at least": the figure is "about", not a guaranteed minimum
    const text = cart.approx ? t.verdictAbout(t[app], a) : cart.exact ? t.verdictCheaper(t[app], a) : t.verdictAtLeast(t[app], a);
    return {
      ...base,
      pill: pill(app, cart.approx ? t.pillAbout(t[app], a) : cart.exact ? t.pillAnswer(t[app], a) : t.pillAtLeast(t[app], a), ''),
      winner: app,
      verdict: verdict(text, app, t),
      table: table(app),
      tint: app,
    };
  }
  const p = cart.approx ? pill('same', '', t.sameAbout) : pill('same', t.same, '');
  return { ...base, winner: null, pill: p, verdict: verdict(cart.approx ? t.sameAbout : t.samePrice, null, t), table: table(null), tint: null };
}

function messagePill(state: Exclude<PanelState, { kind: 'result' }>, lang: Lang): PillView {
  const t = S[lang];
  switch (state.kind) {
    case 'loading':
      return pill('info', '', state.home === 'uber' ? t.loadingWolt : t.loading, false);
    case 'no-uber-address':
      return pill('info', t.noAddress, t.noAddressAfter, false, { href: NO_ADDRESS_URL, text: t.noAddressLink });
    case 'no-branch':
      return state.home === 'uber'
        ? pill('info', t.noBranchTitleWolt, t.noBranchWolt(state.venue.brand || state.venue.name), false)
        : pill('info', t.noBranchTitle, t.noBranch(state.venue.brand), false);
    case 'error':
      return pill('info', t.error, state.code ? t[ERROR_TEXT[state.code]] : state.message, false);
  }
}

/** `collapsed` only matters to which pill text is shown; the pill is the same answer either way, and hidden while open. */
/** `tags` false (the setting is off): no filter segments and no active filter, since nothing is tagged to filter. */
export function widgetView(state: PanelState, lang: Lang, filter: Filter, _collapsed: boolean, tags = true): WidgetView {
  if (state.kind !== 'result') return { pill: messagePill(state, lang), card: null, activeFilter: null };
  const t = S[lang];
  const { comparison: c, cart } = state;
  const head = !cart || cart.verdict === 'empty' ? menuHead(c, cart, lang) : cartHead(cart, lang, c);
  const label: Record<Filter, string> = { all: t.segAll, uber: t.segUber, wolt: t.segWolt, missing: c.home === 'uber' ? t.segMissingWolt : t.segMissing };
  const eff = tags ? effectiveFilter(c, filter) : 'all';
  const fmtKm = (n: number) => n.toFixed(1).replace('.', lang === 'de' ? ',' : '.');
  const awayApp = away(c.home);
  const awayVenue = c[awayApp];
  const branches =
    c.candidates.length >= 2
      ? c.candidates.map((b) => ({ id: b.id, name: b.name, distance: `${fmtKm(b.distanceKm)} km`, current: b.id === c.awayBranchId }))
      : null;
  return {
    pill: head.pill,
    card: {
      form: head.form,
      verdict: head.verdict,
      times: timeTiles(c, t),
      table: head.table,
      lines: head.lines,
      sure: head.cart && (head.form === 'items' || head.form === 'all-in') ? sureFor(head.cart, c, lang) : null,
      warnings: warningsFor(c, lang, branches != null),
      action: actionFor(c, head.winner, lang),
      details: detailsFor(c, head.cart, head.form, lang),
      tint: head.tint,
      kicker: head.kicker,
      segments: tags ? segments(c).map((s) => ({ ...s, label: label[s.filter] })) : [],
      filter: eff,
      away: { href: awayVenue.url, name: awayVenue.name, distance: (c.home === 'uber' ? t.distanceUber : t.distance)(fmtKm(c.branchDistanceKm)), app: awayApp },
      branches,
    },
    activeFilter: eff === 'all' ? null : label[eff],
  };
}
