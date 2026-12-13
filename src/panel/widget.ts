// Floating order widget: renders a WidgetView (pill or card) in a shadow root, docked bottom-right (lifted above the site's anchor).
import { h } from './dom';
import type { Filter } from './filters';
import { S, type Lang } from './strings';
import { TOKENS, type Theme } from './theme';
import type { CardView, CostRow, LineRow, PillView, WidgetView } from './widgetModel';

/** `starred` undefined: no star source, so no star button. `starsFull`: 50 are starred, a click adds nothing. */
export interface WidgetUi { collapsed: boolean; hint: boolean; tags?: boolean; starred?: boolean; starsFull?: boolean }
export interface WidgetHandlers { onPickBranch(id: string): void; onToggle(collapsed: boolean): void; onFilter(f: Filter): void; onDismissHint(): void; onOpenSettings(): void; onStar(on: boolean): void }

const EDGE = 16;
const GAP = 12;
const BADGE: Record<PillView['mark'], string> = { uber: 'U', wolt: 'W', same: '=', info: 'i' };

const STYLE = `
:host { all: initial; position: fixed; right: 16px; bottom: 16px; z-index: 2147483646; display: block;
  font: 14px/1.45 -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif; color: var(--wuc-ink); }
* { box-sizing: border-box; }
p { margin: 0; }
.num, .tr, .seg, .pill { font-variant-numeric: tabular-nums; }
.dock { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
.w { background: var(--wuc-raised); border: 1px solid var(--wuc-rule); color: var(--wuc-ink);
  box-shadow: 0 18px 48px rgba(0,0,0,.45); transform-origin: bottom right; animation: wuc-in 160ms ease-out; }
:host([hidden]) { display: none !important; }
:host([data-theme="light"]) .w { box-shadow: 0 14px 40px rgba(20,30,60,.16); }
@keyframes wuc-in { from { transform: scale(.96); opacity: 0; } to { transform: scale(1); opacity: 1; } }
button { font: inherit; color: inherit; cursor: pointer; }
button:focus-visible, a:focus-visible { outline: 2px solid var(--wuc-wolt); outline-offset: 2px; }
a { color: var(--wuc-wolt-ink); }
.pill { border-radius: 22px; padding: 6px 12px 6px 6px; display: flex; align-items: center; gap: 10px; font-size: 14px;
  max-width: 320px; text-align: left; overflow-wrap: anywhere; }
.pill .txt { min-width: 0; }
.badge { flex: none; width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; font-weight: 800; font-size: 13px; }
.badge.uber { background: var(--wuc-uber); color: #04140a; }
.badge.wolt { background: var(--wuc-wolt); color: #fff; }
.badge.same { background: var(--wuc-rule); color: var(--wuc-ink); }
.badge.info { background: var(--wuc-wolt-soft); color: var(--wuc-wolt-ink); }
.pill b { font-weight: 700; }
.pill .chev { flex: none; color: var(--wuc-muted); padding: 0 2px; }
.chip { border: 1px solid var(--wuc-rule); background: var(--wuc-raised); color: var(--wuc-ink); border-radius: 999px;
  padding: 4px 12px; font-size: 13px; box-shadow: 0 6px 18px rgba(0,0,0,.25); }
.card { width: 340px; max-height: min(600px, calc(100vh - var(--wuc-lift, 16px) - 16px)); display: flex; flex-direction: column;
  border-radius: 18px; overflow-y: auto; }
.card > * { flex: none; }
.head { padding: 14px 76px 12px 16px; position: relative; }
.head.uber { background: linear-gradient(140deg, color-mix(in srgb, var(--wuc-uber) 26%, transparent), transparent 75%); }
.head.wolt { background: linear-gradient(140deg, color-mix(in srgb, var(--wuc-wolt) 26%, transparent), transparent 75%); }
.head .k { font-size: 13px; color: var(--wuc-muted); }
.head .big { font-size: 22px; font-weight: 800; letter-spacing: -.01em; line-height: 1.2; margin-top: 2px; }
.big .app.uber { color: var(--wuc-uber-ink); }
.big .app.wolt { color: var(--wuc-wolt-ink); }
.head .x { position: absolute; top: 10px; right: 10px; width: 26px; height: 26px; border: 0; border-radius: 8px;
  background: transparent; display: grid; place-items: center; color: var(--wuc-muted); font-size: 16px; }
.head .x:hover { background: var(--wuc-page); }
.head .star { position: absolute; top: 10px; right: 40px; width: 26px; height: 26px; border: 0; border-radius: 8px;
  background: transparent; display: grid; place-items: center; color: var(--wuc-muted); font-size: 16px; }
.head .star:hover { background: var(--wuc-page); }
.head .full { font-size: 12.5px; color: var(--wuc-muted); margin-top: 4px; }
.head .full:empty { margin: 0; }
.head .star[aria-pressed="true"] { color: #FFD23F; }
:host([data-theme="light"]) .head .star[aria-pressed="true"] { color: #B7791F; }
.times { display: flex; gap: 8px; margin: 0 16px 10px; }
.tile { flex: 1 1 0; min-width: 0; background: var(--wuc-page); border-radius: 8px; padding: 6px 10px; }
.tile-n { font-size: 12px; }
.tile.wolt .tile-n { color: var(--wuc-wolt-ink); }
.tile.uber .tile-n { color: var(--wuc-uber-ink); }
.tile-f { margin-left: 6px; font-size: 11px; font-weight: 650; color: var(--wuc-muted); }
.tile-t { display: block; font-size: 14px; font-weight: 700; font-variant-numeric: tabular-nums; }
caption.sr { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
.tbl { width: calc(100% - 32px); margin: 0 16px 6px; border-collapse: separate; border-spacing: 0; table-layout: auto;
  font-size: 13.5px; font-variant-numeric: tabular-nums; }
.tbl thead th { color: var(--wuc-faint); font-size: 12px; font-weight: 400; text-align: right; padding: 0 6px 4px 10px; }
.tbl thead th.wolt { color: var(--wuc-wolt-ink); }
.tbl thead th.uber { color: var(--wuc-uber-ink); }
.tbl tbody th { text-align: left; font-weight: inherit; padding: 6px 0; overflow-wrap: break-word; hyphens: auto;
  border-bottom: 1px solid var(--wuc-rule); }
.tbl td { text-align: right; white-space: nowrap; min-width: 64px; padding: 6px 6px 6px 10px; border-bottom: 1px solid var(--wuc-rule); }
.tbl thead td { border-bottom: 0; }
.tbl td.lo { color: var(--wuc-uber-ink); font-weight: 650; }
.tbl td.lw { color: var(--wuc-wolt-ink); font-weight: 650; }
.tbl tr.sub { color: var(--wuc-muted); font-weight: 400; }
.tbl tr.row-total { font-weight: 750; font-size: 14.5px; }
.tbl tr.row-total > th, .tbl tr.row-total > td { border-bottom: 0; padding-top: 8px; }
.tbl td.win { border-radius: 6px; }
.tbl td.win.wolt { background: var(--wuc-wolt-soft); color: var(--wuc-wolt-ink); }
.tbl td.win.uber { background: var(--wuc-uber-soft); color: var(--wuc-uber-ink); }
.itog { display: inline-flex; align-items: baseline; gap: 4px; border: 0; background: transparent; padding: 0; margin: 0;
  font: inherit; color: inherit; text-align: left; border-radius: 4px; }
.itog .chev { flex: none; width: 10px; color: var(--wuc-muted); font-size: 11px; }
.tbl tr.line { font-size: 12.5px; color: var(--wuc-muted); }
.tbl tr.line > th { padding: 4px 0 4px 14px; }
.tbl tr.line > td { padding-top: 4px; padding-bottom: 4px; }
.tbl tr.line.miss { color: var(--wuc-muted); font-style: italic; }
.sure { display: flex; align-items: center; gap: 8px; margin: 2px 16px 8px; font-size: 12.5px; color: var(--wuc-muted); }
.meter { display: inline-flex; gap: 2px; flex: none; }
.meter i { width: 7px; height: 7px; border-radius: 2px; background: var(--wuc-rule); }
.meter i.on { background: var(--wuc-ink); }
.meter i.half { background: var(--wuc-muted); }
.warns:empty { display: none; }
.warn { display: flex; gap: 6px; margin: 0 16px 6px; font-size: 12.5px; color: var(--wuc-ink); }
.warn .mark { flex: none; width: 16px; height: 16px; border-radius: 50%; display: grid; place-items: center;
  background: var(--wuc-page); font-weight: 750; font-size: 11px; }
.here { margin: 0 16px 8px; border: 1px solid var(--wuc-rule); border-radius: 11px; padding: 9px 14px; text-align: center;
  font-weight: 650; color: var(--wuc-muted); }
.more { display: flex; align-items: center; gap: 4px; margin: 0 10px 6px; border: 0; background: transparent; color: var(--wuc-muted);
  font-size: 12.5px; font-weight: 650; padding: 4px 6px; border-radius: 6px; }
.more .chev { font-size: 11px; }
.details { padding: 0 16px 12px; font-size: 12px; color: var(--wuc-muted); }
.details .branches { margin: 2px 0 8px; }
.notes p { margin-top: 4px; }
.hint { margin: 4px 16px 10px; padding: 9px 11px; border-radius: 10px; background: var(--wuc-page); font-size: 12.5px; color: var(--wuc-muted); }
.hint .acts { display: flex; justify-content: flex-end; gap: 6px; margin-top: 6px; }
.hint button { border: 0; background: transparent; color: var(--wuc-ink); font-weight: 650; font-size: 12.5px; padding: 2px 4px; border-radius: 6px; }
.seg { display: flex; gap: 4px; background: var(--wuc-page); padding: 3px; border-radius: 10px; font-size: 12.5px; margin: 6px 16px 10px; }
.seg button { flex: 1; min-width: 0; border: 0; background: transparent; padding: 4px 4px; border-radius: 8px; color: var(--wuc-muted);
  display: flex; flex-direction: column; align-items: center; justify-content: center; line-height: 1.25; }
.seg-label { max-width: 100%; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.seg-count { font-size: 12.5px; font-weight: 650; font-variant-numeric: tabular-nums; }
.seg [aria-checked="true"] { background: var(--wuc-raised); color: var(--wuc-ink); font-weight: 650; box-shadow: 0 1px 0 var(--wuc-rule); }
.btn { display: block; margin: 0 16px 8px; border: 0; border-radius: 11px; padding: 10px 14px; font-weight: 680; text-align: center; text-decoration: none; }
.btn.u { background: var(--wuc-uber); color: #04140a; }
.btn.w { background: var(--wuc-wolt); color: #02121c; }
.cmp { display: flex; align-items: center; gap: 6px; margin-top: 4px; font-size: 12.5px; color: var(--wuc-muted); }
.cmp .cmp-t { min-width: 0; overflow-wrap: anywhere; }
.cmp a { color: var(--wuc-ink); font-weight: 600; }
.chg { margin-left: auto; flex: none; border: 0; border-radius: 8px; padding: 3px 9px; background: var(--wuc-page); color: var(--wuc-ink); font-size: 12px; font-weight: 650; }
.branches { margin: 2px 16px 8px; }
.branches .bh { font-size: 12px; color: var(--wuc-muted); margin: 6px 0 4px; }
.branches .bl { border: 1px solid var(--wuc-rule); border-radius: 12px; overflow: hidden; max-height: 168px; overflow-y: auto; }
.branches button { display: flex; width: 100%; align-items: center; gap: 8px; border: 0; border-top: 1px solid var(--wuc-rule); background: transparent;
  padding: 8px 10px; font-size: 13px; text-align: left; }
.branches button:first-child { border-top: 0; }
.branches button.cur { background: var(--wuc-page); font-weight: 650; }
.branches .chk { flex: none; width: 14px; }
.branches .bn { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.branches .d { margin-left: auto; flex: none; color: var(--wuc-muted); font-variant-numeric: tabular-nums; }
[hidden] { display: none !important; }
@media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important; } }
`;

const setText = (el: Element, s: string) => {
  if (el.textContent !== s) el.textContent = s;
};
const setAttr = (el: Element, k: string, v: string) => {
  if (el.getAttribute(k) !== v) el.setAttribute(k, v);
};
const dropAttr = (el: Element, k: string) => {
  if (el.hasAttribute(k)) el.removeAttribute(k);
};
const setHidden = (el: HTMLElement, hidden: boolean) => {
  if (el.hidden !== hidden) el.hidden = hidden;
};

/** Keeps a list's children when their count (and key) is unchanged, so updates land on the same elements. */
function syncList<T>(parent: HTMLElement, items: T[], key: string, make: (x: T) => HTMLElement, update: (el: HTMLElement, x: T) => void): void {
  if (parent.dataset.key !== key || parent.children.length !== items.length) {
    parent.dataset.key = key;
    parent.replaceChildren(...items.map(make));
  }
  items.forEach((x, i) => update(parent.children[i] as HTMLElement, x));
}

export interface Widget {
  element: HTMLElement;
  render(view: WidgetView, ui: WidgetUi, lang: Lang, theme: Theme): void;
  place(): void;
  setHidden(hidden: boolean): void;
  destroy(): void;
}

export function mountWidget(doc: Document, handlers: WidgetHandlers, anchor: (doc: Document) => Element | null): Widget {
  const win = doc.defaultView!;
  const host = h(doc, 'div', { 'data-wuc': 'widget' });
  const shadow = host.attachShadow({ mode: 'open' });
  const style = h(doc, 'style');
  const section = h(doc, 'section', { role: 'region', 'aria-label': 'Crossbite' });
  shadow.append(style, section);
  doc.body.append(host);

  // Pill mode
  const dock = h(doc, 'div', { class: 'dock' });
  const badge = h(doc, 'span', { 'aria-hidden': 'true' });
  const lead = h(doc, 'b');
  const rest = doc.createTextNode('');
  const link = h(doc, 'a', { target: '_blank', rel: 'noopener' });
  const linkSlot = h(doc, 'span', {}, ' ', link);
  const txt = h(doc, 'span', { class: 'txt' }, lead, linkSlot, rest);
  const chev = h(doc, 'span', { class: 'chev', 'aria-hidden': 'true' }, '⌃');
  const chip = h(doc, 'button', { type: 'button', class: 'chip' });
  chip.addEventListener('click', () => handlers.onFilter('all'));
  let pill: HTMLElement | null = null;

  // Card mode
  const kicker = h(doc, 'p', { class: 'k' });
  const big = h(doc, 'p', { class: 'big num', 'aria-live': 'polite' });
  const x = h(doc, 'button', { type: 'button', class: 'x' }, '⌄');
  x.addEventListener('click', () => handlers.onToggle(true));
  const star = h(doc, 'button', { type: 'button', class: 'star', 'aria-pressed': 'false', hidden: '' });
  let starred = false;
  star.addEventListener('click', () => handlers.onStar(!starred));
  // always in the tree (empty when not full) so screen readers announce the text when it appears
  const full = h(doc, 'p', { class: 'full', role: 'status' });
  const cmpText = h(doc, 'span', { class: 'cmp-t' });
  const chg = h(doc, 'button', { type: 'button', class: 'chg', 'aria-expanded': 'false' });
  const cmp = h(doc, 'p', { class: 'cmp' }, cmpText, chg);
  const head = h(doc, 'div', { class: 'head' }, kicker, big, full, star, x);
  const bhead = h(doc, 'p', { class: 'bh' });
  const blist = h(doc, 'div', { class: 'bl', role: 'group' });
  const branches = h(doc, 'div', { class: 'branches' }, bhead, blist);
  let branchesOpen = false;
  let branchIds: string[] = [];
  const closeList = (refocus: boolean) => {
    branchesOpen = false;
    setHidden(branches, true);
    setAttr(chg, 'aria-expanded', 'false');
    if (refocus) chg.focus();
  };
  chg.addEventListener('click', () => {
    if (branchesOpen) return closeList(true), lastRender?.();
    branchesOpen = true;
    lastRender?.();
  });
  blist.addEventListener('click', (e) => {
    const i = [...blist.children].indexOf((e.target as Element).closest('button')!);
    if (i < 0) return;
    branchesOpen = false;
    handlers.onPickBranch(branchIds[i]!);
  });
  const onEscape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !branchesOpen) return;
    e.stopPropagation();
    closeList(true);
    lastRender?.();
  };
  branches.addEventListener('keydown', onEscape);
  chg.addEventListener('keydown', onEscape);
  let lastRender: (() => void) | null = null;
  // Delivery time tiles, Wolt first: name, the "Faster" tag, then the time
  const tiles = (['wolt', 'uber'] as const).map((app) => {
    const n = h(doc, 'span', { class: 'tile-n' });
    const f = h(doc, 'span', { class: 'tile-f' });
    const tm = h(doc, 'span', { class: 'tile-t' });
    return { el: h(doc, 'div', { class: `tile ${app}` }, n, f, tm), n, f, tm };
  });
  const times = h(doc, 'div', { class: 'times', role: 'group' }, ...tiles.map((x) => x.el));
  // The cost table: three bodies so a click never rebuilds the row that holds focus (Items row, cart lines, the rest)
  const caption = h(doc, 'caption', { class: 'sr' });
  const colWolt = h(doc, 'th', { scope: 'col', class: 'wolt' });
  const colUber = h(doc, 'th', { scope: 'col', class: 'uber' });
  const costRowEl = () => h(doc, 'tr', {}, h(doc, 'th', { scope: 'row' }), h(doc, 'td'), h(doc, 'td'));
  // The Items row's label is a disclosure for the cart lines; created once so it keeps focus across renders
  const itogChev = h(doc, 'span', { class: 'chev', 'aria-hidden': 'true' });
  const itogText = h(doc, 'span');
  const itog = h(doc, 'button', { type: 'button', class: 'itog', 'aria-expanded': 'false', 'aria-controls': 'wuc-lines' }, itogChev, itogText);
  let itemsOpen = false;
  itog.addEventListener('click', () => {
    itemsOpen = !itemsOpen;
    lastRender?.();
  });
  const itemsRow = h(doc, 'tr', {}, h(doc, 'th', { scope: 'row' }, itog), h(doc, 'td'), h(doc, 'td'));
  const tItems = h(doc, 'tbody', { class: 't-items' }, itemsRow);
  const tLines = h(doc, 'tbody', { class: 't-lines', id: 'wuc-lines', hidden: '' });
  const tRest = h(doc, 'tbody', { class: 't-rest' });
  const tbl = h(doc, 'table', { class: 'tbl' }, caption, h(doc, 'thead', {}, h(doc, 'tr', {}, h(doc, 'td'), colWolt, colUber)), tItems, tLines, tRest);
  const hintText = h(doc, 'p');
  const hintSettings = h(doc, 'button', { type: 'button', class: 'link' });
  hintSettings.addEventListener('click', () => handlers.onOpenSettings());
  const hintOk = h(doc, 'button', { type: 'button', class: 'ok' });
  hintOk.addEventListener('click', () => handlers.onDismissHint());
  const hint = h(doc, 'div', { class: 'hint' }, hintText, h(doc, 'div', { class: 'acts' }, hintSettings, hintOk));
  const seg = h(doc, 'div', { class: 'seg', role: 'radiogroup' });
  const awayBtn = h(doc, 'a', { class: 'btn u', target: '_blank', rel: 'noopener' });
  const here = h(doc, 'p', { class: 'here' });
  const meter = h(doc, 'span', { class: 'meter', 'aria-hidden': 'true' });
  const sureText = h(doc, 'span', { class: 'sure-t' });
  const sure = h(doc, 'p', { class: 'sure' }, meter, sureText);
  const warns = h(doc, 'div', { class: 'warns' });
  // Details: the compared line with Change and the branch list, then the small print
  const notes = h(doc, 'div', { class: 'notes' });
  const details = h(doc, 'div', { class: 'details', id: 'wuc-details', hidden: '' }, cmp, branches, notes);
  const moreText = h(doc, 'span');
  const moreChev = h(doc, 'span', { class: 'chev', 'aria-hidden': 'true' });
  const more = h(doc, 'button', { type: 'button', class: 'more', 'aria-expanded': 'false', 'aria-controls': 'wuc-details' }, moreText, moreChev);
  let detailsOpen = false;
  more.addEventListener('click', () => {
    detailsOpen = !detailsOpen;
    if (!detailsOpen && branchesOpen) closeList(false);
    lastRender?.();
  });
  const card = h(doc, 'div', { class: 'w card' }, head, times, tbl, sure, warns, awayBtn, here, seg, more, details);

  let segFilters: Filter[] = [];
  const pick = (i: number) => {
    const radios = [...seg.children] as HTMLElement[];
    const n = radios.length;
    const target = radios[((i % n) + n) % n];
    if (!target) return;
    target.focus();
    handlers.onFilter(segFilters[radios.indexOf(target)]!);
  };
  seg.addEventListener('keydown', (e) => {
    const i = [...seg.children].indexOf(e.target as Element);
    if (i < 0) return;
    const to: Record<string, number> = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: seg.children.length - 1 };
    if (!(e.key in to)) return;
    e.preventDefault();
    pick(to[e.key]!);
  });
  seg.addEventListener('click', (e) => {
    const i = [...seg.children].indexOf((e.target as Element).closest('[role="radio"]')!);
    if (i >= 0) handlers.onFilter(segFilters[i]!);
  });

  let themeKey: Theme | null = null;

  function renderPill(p: PillView, activeFilter: string | null, t: (typeof S)[Lang]): void {
    const tag = p.openable ? 'BUTTON' : 'DIV';
    if (!pill || pill.tagName !== tag) {
      const next = p.openable ? h(doc, 'button', { type: 'button', class: 'w pill' }) : h(doc, 'div', { class: 'w pill', role: 'status' });
      if (p.openable) next.addEventListener('click', () => handlers.onToggle(false));
      next.append(badge, txt, chev);
      if (pill) pill.replaceWith(next);
      else dock.append(next);
      pill = next;
    }
    setAttr(badge, 'class', `badge ${p.mark}`);
    setText(badge, BADGE[p.mark]);
    setText(lead, p.lead);
    setHidden(lead, !p.lead);
    if (rest.data !== p.rest) rest.data = p.rest;
    if (!p.link) linkSlot.remove();
    else if (linkSlot.parentNode !== txt) txt.insertBefore(linkSlot, rest);
    if (p.link) {
      setAttr(link, 'href', p.link.href);
      setText(link, p.link.text);
    }
    setHidden(chev, !p.openable);
    if (p.openable) setAttr(pill, 'aria-label', `${p.lead}${p.rest}. ${t.openWidget}`);
    if (activeFilter) {
      setAttr(chip, 'aria-label', `${t.showing(activeFilter)}, ${t.clearFilter}`);
      setText(chip, `${t.showing(activeFilter)} ×`);
      if (chip.parentNode !== dock) dock.prepend(chip);
    } else chip.remove();
  }

  function updateCost(el: HTMLElement, r: CostRow, t: (typeof S)[Lang], label: Element = el.firstElementChild!): void {
    setAttr(el, 'class', r.muted ? `row-${r.kind} sub` : `row-${r.kind}`);
    setText(label, r.label);
    (['wolt', 'uber'] as const).forEach((side, i) => {
      const cell = el.children[i + 1]!;
      const cls = [r.low === side && (side === 'wolt' ? 'lw' : 'lo'), r.win === side && `win ${side}`].filter(Boolean).join(' ');
      setAttr(cell, 'class', cls);
      setText(cell, r[side]);
      // an estimate cell reads "about €1.49" instead of "≈ €1.49"; rows are reused, so clear it once the fee is learned
      if (r.about?.[side]) {
        const name = t.about(r[side].replace(/^≈\s*/, ''));
        setAttr(cell, 'aria-label', name);
        setAttr(cell, 'title', name);
      } else {
        dropAttr(cell, 'aria-label');
        dropAttr(cell, 'title');
      }
    });
  }

  function updateLine(el: HTMLElement, r: LineRow, t: (typeof S)[Lang]): void {
    setAttr(el, 'class', r.missing ? 'line miss' : 'line');
    const th = el.firstElementChild!;
    setText(th, r.label);
    if (r.unsure) setAttr(th, 'title', t.unsureLine);
    else dropAttr(th, 'title');
    (['wolt', 'uber'] as const).forEach((side, i) => {
      const cell = el.children[i + 1]!;
      setAttr(cell, 'class', r.low === side ? (side === 'wolt' ? 'lw' : 'lo') : '');
      setText(cell, r[side]);
    });
  }

  /** The verdict line; the app name is a coloured span. Children are replaced only when the text or app changes. */
  function renderVerdict(v: CardView['verdict']): void {
    setHidden(big, !v);
    const key = v ? `${v.text}|${v.app ?? ''}` : '';
    if (big.dataset.key === key) return;
    big.dataset.key = key;
    if (!v) return big.replaceChildren();
    const at = v.app && v.appName ? v.text.indexOf(v.appName) : -1;
    if (at < 0) return big.replaceChildren(v.text);
    const before = v.text.slice(0, at);
    const after = v.text.slice(at + v.appName!.length);
    big.replaceChildren(...[before, h(doc, 'span', { class: `app ${v.app}` }, v.appName), after].filter((n) => n !== ''));
  }

  function renderStar(ui: WidgetUi, t: (typeof S)[Lang]): void {
    setHidden(star, ui.starred === undefined);
    starred = ui.starred === true;
    const label = starred ? t.starred : ui.starsFull ? t.starsFull : t.star;
    setAttr(star, 'aria-pressed', String(starred));
    setText(star, starred ? '★' : '☆');
    setAttr(star, 'aria-label', label);
    setAttr(star, 'title', label);
    setText(full, !starred && ui.starsFull ? t.starsFull : '');
  }

  function renderCard(c: CardView, ui: WidgetUi, t: (typeof S)[Lang]): void {
    setAttr(head, 'class', c.tint ? `head ${c.tint}` : 'head');
    setText(kicker, c.kicker);
    renderVerdict(c.verdict);
    setAttr(x, 'aria-label', t.collapseWidget);
    renderStar(ui, t);
    setAttr(seg, 'aria-label', t.segLabel);

    setHidden(times, !c.times);
    setAttr(times, 'aria-label', t.deliveryTime);
    c.times?.forEach((tile, i) => {
      const el = tiles[i]!;
      setText(el.n, tile.name);
      setText(el.f, tile.faster ? t.faster : '');
      setHidden(el.f, !tile.faster);
      setText(el.tm, tile.text);
    });

    setHidden(tbl, !c.table);
    setText(caption, t.tableLabel);
    setText(colWolt, t.wolt);
    setText(colUber, t.uber);
    const rows = c.table ?? [];
    const items = rows.find((r) => r.kind === 'items');
    setHidden(tItems, !items);
    if (items) updateCost(itemsRow, items, t, itogText);
    setAttr(itog, 'aria-expanded', String(itemsOpen));
    setAttr(itog, 'title', itemsOpen ? t.hideItems : t.showItems);
    setText(itogChev, itemsOpen ? '▾' : '▸');
    const lines = c.lines ?? [];
    setHidden(tLines, !items || !itemsOpen);
    syncList(tLines, lines, String(lines.length), costRowEl, (el, r) => updateLine(el, r, t));
    const rest = rows.filter((r) => r.kind !== 'items');
    syncList(tRest, rest, rest.map((r) => r.kind).join(','), costRowEl, (el, r) => updateCost(el, r, t));

    setHidden(sure, !c.sure);
    setText(sureText, c.sure?.text ?? '');
    const cells = c.sure?.meter ?? [];
    syncList(meter, cells, 'meter', () => h(doc, 'i'), (el, m) => setAttr(el, 'class', m));

    syncList(
      warns,
      c.warnings,
      'warn',
      () => h(doc, 'p', { class: 'warn' }, h(doc, 'span', { class: 'mark', 'aria-hidden': 'true' }, '!'), h(doc, 'span')),
      (el, s) => setText(el.lastElementChild!, s),
    );

    const open = c.action.kind === 'open' ? c.action : null;
    setHidden(awayBtn, !open);
    setHidden(here, !!open);
    if (open) {
      setAttr(awayBtn, 'class', open.app === 'wolt' ? 'btn w' : 'btn u');
      setAttr(awayBtn, 'href', open.href);
      setText(awayBtn, open.text);
    } else setText(here, c.action.text);

    if (!ui.hint) hint.remove();
    else if (hint.parentNode !== card) card.insertBefore(hint, seg);
    setText(hintText, ui.tags === false ? t.hintNoTags : c.away.app === 'wolt' ? t.hintWolt : t.hint);
    setText(hintSettings, t.settingsLink);
    setText(hintOk, t.hintDismiss);

    segFilters = c.segments.map((s) => s.filter);
    syncList(
      seg,
      c.segments,
      segFilters.join(','),
      (s) => h(doc, 'button', { type: 'button', role: 'radio' }, h(doc, 'span', { class: 'seg-label' }), ...(s.filter === 'all' ? [] : [h(doc, 'span', { class: 'seg-count' })])),
      (el, s) => {
        const on = s.filter === c.filter;
        setAttr(el, 'aria-checked', String(on));
        setAttr(el, 'tabindex', on ? '0' : '-1');
        setAttr(el, 'aria-label', s.filter === 'all' ? s.label : `${s.label}, ${s.count}`);
        setText(el.firstElementChild!, s.label);
        if (s.filter !== 'all') setText(el.lastElementChild!, String(s.count));
      },
    );


    // "Compared with <name> · <distance>" and, with two or more branches, the Change button and list
    const full = t.comparedWith(c.away.name);
    const at = full.indexOf(c.away.name);
    const parts = at < 0 ? [full] : [full.slice(0, at), c.away.name, full.slice(at + c.away.name.length)];
    const key = `${parts.join('|')}·${c.away.distance}·${c.away.href}`;
    if (cmpText.dataset.key !== key) {
      cmpText.dataset.key = key;
      const name = h(doc, 'a', { href: c.away.href, target: '_blank', rel: 'noopener' }, c.away.name);
      cmpText.replaceChildren(...(at < 0 ? [full] : [parts[0]!, name, parts[2]!]), ` · ${c.away.distance}`);
    }
    const list = c.branches;
    if (!list) branchesOpen = false;
    branchIds = list?.map((b) => b.id) ?? [];
    setHidden(chg, !list);
    setText(chg, branchesOpen ? t.closeBranches : t.change);
    setAttr(chg, 'aria-expanded', String(branchesOpen));
    setHidden(branches, !list || !branchesOpen);
    setText(bhead, t.branchListLabel);
    setAttr(blist, 'aria-label', t.branchListLabel);
    syncList(
      blist,
      list ?? [],
      branchIds.join(','),
      () => h(doc, 'button', { type: 'button' }, h(doc, 'span', { class: 'chk', 'aria-hidden': 'true' }), h(doc, 'span', { class: 'bn' }), h(doc, 'span', { class: 'd' })),
      (el, b) => {
        setAttr(el, 'class', b.current ? 'cur' : '');
        if (b.current) setAttr(el, 'aria-current', 'true');
        else el.removeAttribute('aria-current');
        setText(el.children[0]!, b.current ? '✓' : '');
        setText(el.children[1]!, b.name);
        setText(el.children[2]!, b.distance);
      },
    );

    setAttr(more, 'aria-expanded', String(detailsOpen));
    setText(moreText, t.details);
    setText(moreChev, detailsOpen ? '▴' : '▾');
    setHidden(details, !detailsOpen);
    syncList(notes, c.details, 'notes', () => h(doc, 'p'), (el, s) => setText(el, s));
  }

  function place(): void {
    const width = host.getBoundingClientRect().width || 340;
    const right = win.innerWidth - EDGE;
    const left = right - width;
    // Lift above the site's anchor (Wolt: its cart button) when it sits under the widget's column.
    const a = anchor(doc);
    const r = a?.getBoundingClientRect();
    const bottom = r && r.left < right && r.right > left ? win.innerHeight - r.top + GAP : EDGE;
    const v = `${bottom}px`;
    if (host.style.bottom !== v) {
      host.style.bottom = v;
      host.style.setProperty('--wuc-lift', v);
    }
  }
  win.addEventListener('resize', place);

  const api: Widget = {
    element: host,
    render(view, ui, lang, theme) {
      const t = S[lang];
      setAttr(section, 'lang', lang);
      if (themeKey !== theme) {
        themeKey = theme;
        style.textContent = `:host { ${TOKENS[theme]} }\n${STYLE}`;
        host.setAttribute('data-theme', theme);
      }
      const showCard = view.card != null && !ui.collapsed;
      const next = showCard ? card : dock;
      const hadFocus = section.contains(shadow.activeElement);
      lastRender = () => api.render(view, ui, lang, theme);
      if (showCard) renderCard(view.card!, ui, t);
      else renderPill(view.pill, view.activeFilter, t);
      if (section.firstElementChild !== next) {
        section.replaceChildren(next);
        if (hadFocus) (showCard ? x : pill)?.focus();
      } else if (hadFocus && !shadow.activeElement) {
        // The control that had focus was removed by its own click (the chip, "Got it"): hand focus to a stable control.
        const checked = showCard ? card.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]') : null;
        (showCard ? (checked ?? x) : pill)?.focus();
      }
      place();
    },
    place,
    setHidden(hidden) {
      if (host.hasAttribute('hidden') !== hidden) host.toggleAttribute('hidden', hidden);
    },
    destroy() {
      win.removeEventListener('resize', place);
      host.remove();
    },
  };
  return api;
}
