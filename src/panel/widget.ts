// Floating order widget: renders a WidgetView (pill or card) in a shadow root, docked bottom-right (lifted above the site's anchor).
import { h } from './dom';
import type { Filter } from './filters';
import { S, type Lang } from './strings';
import { TOKENS, type Theme } from './theme';
import type { CardView, PillView, Row, WidgetView } from './widgetModel';

export interface WidgetUi { collapsed: boolean; hint: boolean; tags?: boolean }
export interface WidgetHandlers { onPickBranch(id: string): void; onToggle(collapsed: boolean): void; onFilter(f: Filter): void; onDismissHint(): void; onOpenSettings(): void }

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
.card { width: 320px; max-height: min(560px, calc(100vh - var(--wuc-lift, 16px) - 16px)); display: flex; flex-direction: column;
  border-radius: 18px; overflow: hidden; }
.card > * { flex: none; }
.head { padding: 14px 44px 12px 16px; position: relative; }
.head.uber { background: linear-gradient(140deg, color-mix(in srgb, var(--wuc-uber) 26%, transparent), transparent 75%); }
.head.wolt { background: linear-gradient(140deg, color-mix(in srgb, var(--wuc-wolt) 26%, transparent), transparent 75%); }
.head .k { font-size: 13px; color: var(--wuc-muted); }
.head .big { font-size: 30px; font-weight: 760; letter-spacing: -.02em; line-height: 1.1; }
.head.uber .big { color: var(--wuc-uber-ink); }
.head.wolt .big { color: var(--wuc-wolt-ink); }
.head .x { position: absolute; top: 10px; right: 10px; width: 26px; height: 26px; border: 0; border-radius: 8px;
  background: transparent; display: grid; place-items: center; color: var(--wuc-muted); font-size: 16px; }
.head .x:hover { background: var(--wuc-page); }
.tbl { overflow: auto; flex: 1 1 auto; min-height: 0; padding: 2px 16px 6px; font-size: 13.5px; }
.tr { display: grid; grid-template-columns: minmax(0, 1fr) 76px 76px; gap: 6px; padding: 6px 0; border-bottom: 1px solid var(--wuc-rule); }
.tr > :first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tr > :not(:first-child) { text-align: right; }
.tr.h { color: var(--wuc-faint); font-size: 12px; padding-bottom: 4px; }
.tr.h > :nth-child(2) { color: var(--wuc-wolt-ink); }
.tr.h > :nth-child(3) { color: var(--wuc-uber-ink); }
.tr .lo { color: var(--wuc-uber-ink); font-weight: 650; }
.tr .lw { color: var(--wuc-wolt-ink); font-weight: 650; }
.tr.miss, .tr.miss .lo, .tr.miss .lw { color: var(--wuc-muted); }
.tr.miss { font-style: italic; }
.tr.sub { color: var(--wuc-muted); font-weight: 400; }
.tr.tot { border-bottom: 0; font-weight: 750; font-size: 14.5px; padding-top: 8px; }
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
.cmp b { color: var(--wuc-ink); font-weight: 600; }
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
.foot { padding: 2px 16px 12px; font-size: 12px; color: var(--wuc-muted); }
.foot p + p { margin-top: 4px; }
[hidden] { display: none !important; }
@media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important; } }
`;

const setText = (el: Element, s: string) => {
  if (el.textContent !== s) el.textContent = s;
};
const setAttr = (el: Element, k: string, v: string) => {
  if (el.getAttribute(k) !== v) el.setAttribute(k, v);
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
  const cmpText = h(doc, 'span', { class: 'cmp-t' });
  const chg = h(doc, 'button', { type: 'button', class: 'chg', 'aria-expanded': 'false' });
  const cmp = h(doc, 'p', { class: 'cmp' }, cmpText, chg);
  const head = h(doc, 'div', { class: 'head' }, kicker, big, cmp, x);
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
  const tbl = h(doc, 'div', { class: 'tbl', role: 'table' });
  const hintText = h(doc, 'p');
  const hintSettings = h(doc, 'button', { type: 'button', class: 'link' });
  hintSettings.addEventListener('click', () => handlers.onOpenSettings());
  const hintOk = h(doc, 'button', { type: 'button', class: 'ok' });
  hintOk.addEventListener('click', () => handlers.onDismissHint());
  const hint = h(doc, 'div', { class: 'hint' }, hintText, h(doc, 'div', { class: 'acts' }, hintSettings, hintOk));
  const seg = h(doc, 'div', { class: 'seg', role: 'radiogroup' });
  const awayBtn = h(doc, 'a', { class: 'btn u', target: '_blank', rel: 'noopener' });
  const foot = h(doc, 'div', { class: 'foot' });
  const card = h(doc, 'div', { class: 'w card' }, head, branches, tbl, seg, awayBtn, foot);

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

  function row(cls: string, cells: [string, string][], cellRole: string): HTMLElement {
    return h(doc, 'div', { class: cls, role: 'row' }, ...cells.map(([c, s]) => h(doc, 'span', { role: cellRole, class: c }, s)));
  }

  function updateRow(el: HTMLElement, cls: string, cells: [string, string][]): void {
    setAttr(el, 'class', cls);
    cells.forEach(([c, s], i) => {
      const cell = el.children[i]!;
      setAttr(cell, 'class', c);
      setText(cell, s);
    });
  }

  function renderCard(c: CardView, ui: WidgetUi, t: (typeof S)[Lang]): void {
    setAttr(head, 'class', c.tint ? `head ${c.tint}` : 'head');
    setText(kicker, c.kicker);
    setHidden(big, c.big == null);
    setText(big, c.big ?? '');
    setAttr(x, 'aria-label', t.collapseWidget);
    setAttr(seg, 'aria-label', t.segLabel);
    setAttr(tbl, 'aria-label', t.tableLabel);

    const muteDelivery = c.rows?.some((r) => r.kind === 'total' && r.label === t.items) ?? false;
    const body: { cls: string; cells: [string, string][] }[] = c.rows
      ? c.rows.map((r: Row) => ({
          cls: ['tr', 'num', r.kind === 'total' && 'tot', r.kind === 'delivery' && muteDelivery && 'sub', r.missing && 'miss'].filter(Boolean).join(' '),
          cells: [
            ['', r.label],
            [r.low === 'wolt' ? 'lw' : '', r.wolt],
            [r.low === 'uber' ? 'lo' : '', r.uber],
          ],
        }))
      : c.fees
        ? [{ cls: 'tr num', cells: [['', t.delivery], ['', c.fees.wolt], ['', c.fees.uber]] }]
        : [];
    setHidden(tbl, body.length === 0);
    const all = [{ cls: 'tr h', cells: [['', ''], ['', t.wolt], ['', t.uber]] as [string, string][] }, ...body];
    syncList(tbl, body.length ? all : [], c.rows ? 'rows' : 'fees', (r) => row(r.cls, r.cells, r.cls.includes(' h') ? 'columnheader' : 'cell'), (el, r) => {
      updateRow(el, r.cls, r.cells);
      if (!r.cls.includes(' h')) setAttr(el.firstElementChild!, 'title', r.cells[0]![1]);
    });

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

    setHidden(awayBtn, !c.awayButton);
    setAttr(awayBtn, 'class', c.away.app === 'wolt' ? 'btn w' : 'btn u');
    setAttr(awayBtn, 'href', c.away.href);
    setText(awayBtn, c.away.app === 'wolt' ? t.openWolt : t.openUber);

    // "Compared with <name> · <distance>" and, with two or more branches, the Change button and list
    const full = t.comparedWith(c.away.name);
    const at = full.indexOf(c.away.name);
    const parts = at < 0 ? [full] : [full.slice(0, at), c.away.name, full.slice(at + c.away.name.length)];
    const key = `${parts.join('|')}·${c.away.distance}`;
    if (cmpText.dataset.key !== key) {
      cmpText.dataset.key = key;
      cmpText.replaceChildren(...(at < 0 ? [full] : [parts[0]!, h(doc, 'b', {}, c.away.name), parts[2]!]), ` · ${c.away.distance}`);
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

    syncList(foot, c.notes, 'foot', () => h(doc, 'p'), (el, s) => setText(el, s));
  }

  function place(): void {
    const width = host.getBoundingClientRect().width || 320;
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
