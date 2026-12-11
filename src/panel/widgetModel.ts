// Pure view model for the order widget: every text, row and flag it shows, from a PanelState. No DOM here.
import type { Comparison } from '../compare';
import { itemsDiffCents, itemsTotal, type CartPrice, type CartSide } from '../deals';
import { deliveryRange, freeDeliveryFromCents, type FeeRange } from '../fees';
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
export interface Row { kind: 'line' | 'deals' | 'delivery' | 'total'; label: string; wolt: string; uber: string; low: App | null; missing: boolean }
export interface CardView {
  tint: App | null;
  kicker: string;
  big: string | null;
  rows: Row[] | null;
  fees: { wolt: string; uber: string } | null;
  segments: { filter: Filter; label: string; count: number }[];
  filter: Filter;
  notes: string[];
  /** the venue on the other app: link, name and distance for the button, the "Compared with" line and the foot */
  away: { href: string; name: string; distance: string; app: App };
  awayButton: boolean;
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
  if (r) return rangeText(r, lang);
  const label = v.deliveryFee?.label;
  if (!label) return '?';
  const threshold = freeDeliveryFromCents(label);
  if (threshold != null) return S[lang].freeFrom(moneyShort(threshold, lang));
  const implied = deliveryRange(label, 0);
  return implied ? rangeText(implied, lang) : '?';
}

const itemDealLabel = (t: Strings, d: Deal) => (d.kind === 'buyXgetY' ? t.bogo(d.buy, d.get) : d.kind === 'percent' ? t.percentOff(d.percent) : null);
const cartDealLabel = (t: Strings, d: CartDeal, lang: Lang) =>
  d.percent != null ? t.percentOff(d.percent) : d.amountOffCents != null ? t.amountOff(money(d.amountOffCents, lang)) : null;

function cartRows(cart: CartPrice, lang: Lang, form: 'items' | 'all-in', winner: App | null): Row[] {
  const t = S[lang];
  const cell = (cents: number | null) => (cents == null ? DASH : money(cents, lang));
  const rows: Row[] = cart.rows.map((r) => {
    const missing = r.uberCents == null;
    const low = r.woltCents != null && r.uberCents != null && r.woltCents !== r.uberCents ? (r.uberCents < r.woltCents ? 'uber' : 'wolt') : null;
    return { kind: 'line', label: t.line(r.qty, r.name), wolt: cell(r.woltCents), uber: cell(r.uberCents), low, missing };
  });
  const saved = (s: CartSide) => s.itemDealCents + s.cartDealCents;
  if (saved(cart.wolt) !== 0 || saved(cart.uber) !== 0) {
    const d = (s: CartSide) => (saved(s) === 0 ? DASH : money(-saved(s), lang));
    rows.push({ kind: 'deals', label: t.deals, wolt: d(cart.wolt), uber: d(cart.uber), low: null, missing: false });
  }
  const del = (r: FeeRange | null) => (r ? rangeText(r, lang) : t.unknown);
  const wd = cart.wolt.delivery;
  const ud = cart.uber.delivery;
  const exact = form === 'all-in' && wd && ud && wd.minCents === wd.maxCents && ud.minCents === ud.maxCents && wd.minCents !== ud.minCents;
  const deliveryLow: App | null = exact ? (ud.minCents < wd.minCents ? 'uber' : 'wolt') : null;
  rows.push({ kind: 'delivery', label: t.delivery, wolt: del(wd), uber: del(ud), low: deliveryLow, missing: false });
  const total =
    form === 'items'
      ? { label: t.items, wolt: money(itemsTotal(cart.wolt), lang), uber: money(itemsTotal(cart.uber), lang) }
      : { label: t.total, wolt: cart.wolt.pay ? rangeText(cart.wolt.pay, lang) : '?', uber: cart.uber.pay ? rangeText(cart.uber.pay, lang) : '?' };
  rows.push({ kind: 'total', ...total, low: winner, missing: false });
  return rows;
}

function notes(c: Comparison, cart: CartPrice | null, lang: Lang, listed: boolean): string[] {
  const t = S[lang];
  const out: string[] = [];
  if (cart) {
    if (cart.missing.length > 0) out.push((c.home === 'uber' ? t.someMissingWolt : t.someMissing)(cart.missing.length));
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
  if (c.branchAmbiguous && !listed) out.push(t.otherBranch(c.wolt.brand));
  if (c.addressMismatch) out.push(t.addressDiffers);
  const member: [string, string][] = [];
  for (const s of SIDES) {
    const m = c[s].hasMembership;
    if (m === true) member.push([t[s], s === 'wolt' ? t.woltPlus : t.uberOne]);
    else if (m === null) member.push([t[s], t.membershipUnknown]);
  }
  if (member.length) out.push(t.memberNote(member));
  out.push(t.footnote);
  return out;
}

interface Head { pill: PillView; tint: App | null; kicker: string; big: string | null; rows: Row[] | null; fees: CardView['fees']; awayButton: boolean; cart: CartPrice | null }

function menuHead(c: Comparison, cart: CartPrice | undefined, lang: Lang): Head {
  const t = S[lang];
  const counts = bucketCounts(c);
  const lead: App | null = counts.uber > counts.wolt ? 'uber' : counts.wolt > counts.uber ? 'wolt' : null;
  const fees = { wolt: fee(c.wolt, cart?.wolt.delivery ?? null, lang), uber: fee(c.uber, cart?.uber.delivery ?? null, lang) };
  const fallback = t.emptyCart(counts.uber, counts.wolt, counts.same);
  const app = lead ?? 'uber';
  const other: App = app === 'uber' ? 'wolt' : 'uber';
  const p = counts[app] > 0 ? pill(lead ?? 'same', ...t.pillMenu(counts[app], t[app], counts[other], t[other])) : pill('same', '', fallback);
  return { pill: p, tint: lead, kicker: t.menuKicker, big: lead ? t.menuBig(counts[lead], t[lead]) : fallback, rows: null, fees, awayButton: true, cart: null };
}

function cartHead(cart: CartPrice, lang: Lang, home: App): Head {
  const t = S[lang];
  if (cart.missing.length === cart.lines) {
    const none = home === 'uber' ? t.noneMatchedWolt : t.noneMatched;
    return { pill: pill('same', '', none), tint: null, kicker: none, big: null, rows: null, fees: null, awayButton: true, cart: null };
  }
  if (cart.basis === 'items' || cart.verdict === 'incomplete') {
    const d = itemsDiffCents(cart);
    const rows = cartRows(cart, lang, 'items', null);
    if (d === 0) return { pill: pill('same', t.samePrice, t.itemsSuffix), tint: null, kicker: t.items, big: t.samePrice, rows, fees: null, awayButton: true, cart };
    const app: App = d < 0 ? 'uber' : 'wolt';
    const a = money(Math.abs(d), lang);
    return { pill: pill(app, t.pillAnswer(t[app], a), t.itemsSuffix), tint: null, kicker: t.itemsKicker(t[app]), big: a, rows, fees: null, awayButton: true, cart };
  }
  if (cart.verdict === 'uber' || cart.verdict === 'wolt') {
    const app = cart.verdict;
    const a = money(Math.abs(cart.diffCents), lang);
    return {
      pill: pill(app, cart.exact ? t.pillAnswer(t[app], a) : t.pillAtLeast(t[app], a), ''),
      tint: app,
      kicker: t.orderKicker(t[app]),
      big: cart.exact ? t.save(a) : t.saveAtLeast(a),
      rows: cartRows(cart, lang, 'all-in', app),
      fees: null,
      awayButton: app !== home,
      cart,
    };
  }
  return { pill: pill('same', t.same, ''), tint: null, kicker: t.orderSameKicker, big: t.same, rows: cartRows(cart, lang, 'all-in', null), fees: null, awayButton: true, cart };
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
  const head = !cart || cart.verdict === 'empty' ? menuHead(c, cart, lang) : cartHead(cart, lang, c.home);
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
      tint: head.tint,
      kicker: head.kicker,
      big: head.big,
      rows: head.rows,
      fees: head.fees,
      segments: tags ? segments(c).map((s) => ({ ...s, label: label[s.filter] })) : [],
      filter: eff,
      notes: notes(c, head.cart, lang, branches != null),
      away: { href: awayVenue.url, name: awayVenue.name, distance: (c.home === 'uber' ? t.distanceUber : t.distance)(fmtKm(c.branchDistanceKm)), app: awayApp },
      awayButton: head.awayButton,
      branches,
    },
    activeFilter: eff === 'all' ? null : label[eff],
  };
}
