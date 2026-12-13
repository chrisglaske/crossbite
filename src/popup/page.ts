// The toolbar panel (action popup): a Settings gear, the update notice, this tab's verdict, savings and your restaurants.
import type { App } from '../compare';
import { h } from '../panel/dom';
import { money, S, type Lang } from '../panel/strings';
import type { TabAnswer } from '../panel/tabAnswer';
import { TOKENS } from '../panel/theme';
import { DEFAULT_SETTINGS, pageTheme, popupLang, type Settings } from '../settings';
import { fill, O } from '../options/strings';
import { starKey, type Star } from '../stars';
import { isNewer, type UpdateState } from '../updates';
import { dealText, seenText } from './deals';
import type { SavingsSummary } from '../savings';
import { P } from './strings';

export type { SavingsSummary } from '../savings';

export interface PopupDeps {
  doc: Document;
  settings(): Promise<Settings>;
  lastWoltLang(): Promise<unknown>;
  /** the active tab's URL (undefined when there is none or it can't be read); the panel speaks its language */
  activeTabUrl(): Promise<string | undefined>;
  uiLang: string;
  prefersDark: boolean;
  now(): number;
  tab(lang: Lang): Promise<TabAnswer>;
  savings: { load(): Promise<SavingsSummary | null> };
  /** the settings page's savings section (options.html#savings), opened by See all */
  savingsUrl: string;
  stars: { list(): Promise<Star[]>; removeKey(key: string): Promise<void> };
  /** stored(): the last known state from storage (no network), shown at once; load(): the daily check, which may wait on GitHub */
  updates: { running: string; stored(): Promise<UpdateState | null>; load(): Promise<UpdateState | null> };
  /** the page awaits it (a rejection is ignored), then calls close() */
  openTab(url: string): Promise<void> | void;
  openSettings(): Promise<void> | void;
  close(): void;
}

const STYLE = `
:root[data-theme="dark"] { ${TOKENS.dark} color-scheme: dark; }
:root[data-theme="light"] { ${TOKENS.light} color-scheme: light; }
* { box-sizing: border-box; }
body { width: 360px; margin: 0; background: var(--wuc-page); color: var(--wuc-ink);
  font: 15px/1.5 -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif; font-variant-numeric: tabular-nums; }
main { padding: 16px; display: flex; flex-direction: column; gap: 14px; }
header { display: flex; align-items: center; gap: 8px; }
header img { display: block; flex: none; }
header h1 { flex: 1; min-width: 0; }
.gear { flex: none; display: grid; place-items: center; width: 32px; height: 32px; margin: -4px -6px -4px 0; padding: 0;
  border: 0; border-radius: 9px; background: none; color: var(--wuc-muted); cursor: pointer; }
.gear:hover { background: var(--wuc-raised); color: var(--wuc-ink); }
.gear svg { display: block; }
h1 { font-size: 18px; font-weight: 760; letter-spacing: -.02em; margin: 0; }
h2 { font-size: 13px; font-weight: 650; color: var(--wuc-muted); margin: 0 0 6px; }
h2:focus { outline: none; }
h2:focus-visible { outline: 2px solid var(--wuc-wolt); outline-offset: 2px; }
h3 { font-size: 15px; font-weight: 700; margin: 0; }
p { margin: 0; }
[hidden] { display: none !important; }
.card { background: var(--wuc-raised); border: 1px solid var(--wuc-rule); border-radius: 14px; padding: 12px 14px; }
.card.upd { border-color: rgba(255,210,63,.55); }
.muted { color: var(--wuc-muted); }
.small { font-size: 13px; }
.big { font-size: 17px; font-weight: 700; }
.amount { font-size: 22px; font-weight: 760; letter-spacing: -.01em; }
.app.wolt { color: var(--wuc-wolt-ink); }
.app.uber { color: var(--wuc-uber-ink); }
.verdict { font-size: 17px; font-weight: 700; margin-top: 2px; }
.times { font-size: 13px; color: var(--wuc-muted); margin-top: 4px; }
.times strong { color: var(--wuc-ink); font-weight: 650; }
button { font: inherit; color: inherit; }
a { color: var(--wuc-wolt-ink); font-weight: 600; }
a:focus-visible, button:focus-visible { outline: 2px solid var(--wuc-wolt); outline-offset: 2px; }
.try { border: 0; border-radius: 11px; padding: 8px 14px; font-weight: 680; cursor: pointer; background: #FFD23F; color: #1B1D2A; }
.link { border: 0; background: none; padding: 0; color: var(--wuc-wolt-ink); font-weight: 600; cursor: pointer; }
.link:hover { text-decoration: underline; }
.btns { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin-top: 10px; }
.stars { list-style: none; margin: 0; padding: 0; max-height: 260px; overflow-y: auto; }
.stars li { padding: 8px 0; border-bottom: 1px solid var(--wuc-rule); }
.stars li:first-child { padding-top: 0; }
.stars li:last-child { border-bottom: 0; }
.star-head { display: flex; align-items: baseline; gap: 10px; }
.star-head b { flex: 1; min-width: 0; }
.side { display: flex; gap: 8px; font-size: 13px; }
.side a { flex: none; min-width: 5.5em; text-decoration: none; }
.side a:hover { text-decoration: underline; }
.deal.wolt { color: var(--wuc-wolt-ink); }
.deal.uber { color: var(--wuc-uber-ink); }
.deal.none { color: var(--wuc-muted); }
.note { margin-top: 8px; }
footer { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 12px; font-size: 13px; color: var(--wuc-muted); padding: 0 2px; }
.live { display: contents; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
`;

const SVG = 'http://www.w3.org/2000/svg';
/** A 20 px outline gear (stroke follows the button's text colour), hidden from screen readers: the button has the name. */
function gearIcon(doc: Document): SVGSVGElement {
  const svg = doc.createElementNS(SVG, 'svg');
  for (const [k, v] of Object.entries({ width: '20', height: '20', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false' })) svg.setAttribute(k, v);
  const path = (d: string) => {
    const p = doc.createElementNS(SVG, 'path');
    p.setAttribute('d', d);
    return p;
  };
  svg.append(
    path('M10.3 3.3a1.7 1.7 0 0 1 3.4 0l.2 1.1a1.7 1.7 0 0 0 2.5 1l1-.6a1.7 1.7 0 0 1 2.4 2.4l-.6 1a1.7 1.7 0 0 0 1 2.5l1.1.2a1.7 1.7 0 0 1 0 3.4l-1.1.2a1.7 1.7 0 0 0-1 2.5l.6 1a1.7 1.7 0 0 1-2.4 2.4l-1-.6a1.7 1.7 0 0 0-2.5 1l-.2 1.1a1.7 1.7 0 0 1-3.4 0l-.2-1.1a1.7 1.7 0 0 0-2.5-1l-1 .6a1.7 1.7 0 0 1-2.4-2.4l.6-1a1.7 1.7 0 0 0-1-2.5l-1.1-.2a1.7 1.7 0 0 1 0-3.4l1.1-.2a1.7 1.7 0 0 0 1-2.5l-.6-1a1.7 1.7 0 0 1 2.4-2.4l1 .6a1.7 1.7 0 0 0 2.5-1z'),
    path('M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'),
  );
  return svg;
}

const other = (app: App): App => (app === 'wolt' ? 'uber' : 'wolt');

export async function mountPopup(deps: PopupDeps): Promise<void> {
  const { doc } = deps;
  const settings = await deps.settings().catch(() => ({ ...DEFAULT_SETTINGS }));
  const lastWolt = await deps.lastWoltLang().catch(() => undefined);
  const tabUrl = await deps.activeTabUrl().catch(() => undefined);
  const lang = popupLang(settings, tabUrl, lastWolt, deps.uiLang);
  const t = P[lang];
  const s = S[lang];

  doc.documentElement.lang = lang;
  doc.documentElement.setAttribute('data-theme', pageTheme(settings, deps.prefersDark));
  doc.title = t.title;
  doc.head.append(h(doc, 'style', {}, STYLE));

  /** Waits for the open call to settle (ignoring a failure), then closes the panel. */
  const openThenClose = async (open: () => Promise<void> | void) => {
    try {
      await open();
    } catch {
      // nothing to do: the panel closes either way
    }
    deps.close();
  };
  const tabLink = (href: string, text: string, attrs: Record<string, string> = {}) => {
    const a = h(doc, 'a', { href, ...attrs }, text);
    a.addEventListener('click', (e) => {
      e.preventDefault();
      void openThenClose(() => deps.openTab(href));
    });
    return a;
  };
  const appName = (app: App) => s[app];

  // ---- This tab ----
  const tabBody = h(doc, 'div', { 'data-tab-body': '', 'aria-live': 'polite' }, h(doc, 'p', { class: 'muted' }, t.checkingTab));
  const tabSection = h(doc, 'section', { 'data-tab': '' }, h(doc, 'h2', {}, t.thisTab), h(doc, 'div', { class: 'card' }, tabBody));

  function verdictLine(v: NonNullable<Extract<TabAnswer, { kind: 'result' }>['verdict']>) {
    const p = h(doc, 'p', { class: 'verdict', 'data-verdict': '' });
    const at = v.app && v.appName ? v.text.indexOf(v.appName) : -1;
    if (at < 0 || !v.app || !v.appName) {
      p.append(v.text);
      return p;
    }
    p.append(v.text.slice(0, at), h(doc, 'span', { class: `app ${v.app}` }, v.appName), v.text.slice(at + v.appName.length));
    return p;
  }

  function timesLine(times: NonNullable<Extract<TabAnswer, { kind: 'result' }>['times']>) {
    const p = h(doc, 'p', { class: 'times', 'data-times': '' });
    times.forEach((tile, i) => {
      if (i > 0) p.append(' · ');
      const label = `${tile.name} ${tile.text}`;
      if (tile.faster) p.append(h(doc, 'strong', {}, label), h(doc, 'span', { class: 'sr-only' }, ` (${s.faster.toLowerCase()})`));
      else p.append(label);
    });
    return p;
  }

  function showTab(a: TabAnswer) {
    let nodes: Node[];
    switch (a.kind) {
      case 'elsewhere':
        nodes = [h(doc, 'p', {}, t.elsewhere)];
        break;
      case 'reload':
        nodes = [h(doc, 'p', {}, t.reload)];
        break;
      case 'browse':
        nodes = [h(doc, 'p', {}, t.browse(appName(other(a.app))))];
        break;
      case 'loading':
        nodes = [h(doc, 'p', { class: 'muted' }, t.loading(appName(other(a.app))))];
        break;
      case 'message':
        nodes = [h(doc, 'p', {}, h(doc, 'b', {}, a.lead), a.link && tabLink(a.link.href, a.link.text), a.rest)];
        break;
      case 'result':
        nodes = [
          h(doc, 'h3', {}, t.onApp(a.restaurant, appName(a.app))),
          h(doc, 'p', { class: 'muted small', 'data-kicker': '' }, a.kicker),
          ...(a.verdict ? [verdictLine(a.verdict)] : []),
          ...(a.times ? [timesLine(a.times)] : []),
        ];
        break;
    }
    tabBody.replaceChildren(...nodes);
  }

  // ---- Saved with Crossbite ----
  const savedBody = h(doc, 'div', { 'aria-live': 'polite' }, h(doc, 'p', { class: 'muted' }, t.savedEmpty));
  const savedSection = h(doc, 'section', { 'data-saved': '' }, h(doc, 'h2', {}, t.saved), h(doc, 'div', { class: 'card' }, savedBody));

  function monthText(since: number): string {
    const d = new Date(since);
    const sameYear = d.getFullYear() === new Date(deps.now()).getFullYear();
    return new Intl.DateTimeFormat(lang, sameYear ? { month: 'long' } : { month: 'long', year: 'numeric' }).format(d);
  }

  function showSavings(sum: SavingsSummary | null) {
    if (!sum) return;
    savedBody.replaceChildren(
      h(doc, 'p', { class: 'amount' }, money(sum.totalCents, lang)),
      h(doc, 'p', {}, t.ordersLine(sum.orders, sum.onCheaperApp)),
      h(doc, 'p', { class: 'muted small' }, t.since(monthText(sum.since))),
      ...(sum.totalCents < 0 ? [h(doc, 'p', { class: 'muted small' }, t.paidMore)] : []),
      h(doc, 'p', { class: 'small note' }, tabLink(deps.savingsUrl, t.seeAll, { 'data-see-all': '' })),
    );
  }

  // ---- Your restaurants ----
  const yoursHeading = h(doc, 'h2', { tabindex: '-1' }, t.yours);
  const yoursBody = h(doc, 'div', { class: 'card' }, h(doc, 'p', { class: 'muted' }, t.yoursEmpty));
  const yoursSection = h(doc, 'section', { 'data-yours': '' }, yoursHeading, yoursBody);

  function sideLine(st: Star, app: App) {
    const site = app === 'wolt' ? st.wolt : st.uber;
    const deal = dealText(st.deals[app], lang);
    return h(
      doc,
      'p',
      { class: 'side' },
      tabLink(site.url, appName(app), { class: `app ${app}`, 'aria-label': t.openOn(st.wolt.name, appName(app)) }),
      h(doc, 'span', { class: `deal ${deal.any ? app : 'none'}` }, deal.text),
    );
  }

  function starRow(st: Star) {
    const key = starKey(st);
    const remove = h(doc, 'button', { type: 'button', class: 'link', 'data-remove': '', 'aria-label': t.removeLabel(st.wolt.name) }, t.remove);
    remove.addEventListener('click', () => void removeStar(key));
    return h(
      doc,
      'li',
      { 'data-star': key },
      h(doc, 'div', { class: 'star-head' }, h(doc, 'b', {}, st.wolt.name), remove),
      sideLine(st, 'wolt'),
      sideLine(st, 'uber'),
      h(doc, 'p', { class: 'muted small' }, seenText(deps.now() - st.seenAt, lang)),
    );
  }

  let shown: Star[] = [];
  function showStars(stars: Star[]) {
    shown = stars;
    if (stars.length === 0) {
      yoursBody.replaceChildren(h(doc, 'p', { class: 'muted' }, t.yoursEmpty));
      return;
    }
    const sorted = [...stars].sort((a, b) => b.seenAt - a.seenAt);
    yoursBody.replaceChildren(
      h(doc, 'ul', { class: 'stars' }, ...sorted.map(starRow)),
      h(doc, 'p', { class: 'muted small note' }, t.yoursNote),
    );
  }

  const removeButtons = () => [...yoursBody.querySelectorAll<HTMLElement>('button[data-remove]')];

  /** Removes a star, re-lists, and moves focus to the next row's Remove, else the previous one, else the heading. */
  async function removeStar(key: string) {
    const before = removeButtons().findIndex((b) => b.closest('li')?.getAttribute('data-star') === key);
    try {
      await deps.stars.removeKey(key);
    } catch {
      return; // not removed: keep the list as it is
    }
    showStars(await deps.stars.list().catch(() => shown.filter((x) => starKey(x) !== key)));
    const buttons = removeButtons();
    const next = buttons[Math.min(Math.max(before, 0), buttons.length - 1)];
    (next ?? yoursHeading).focus();
  }

  // ---- Update notice: a slot at the top that fills late ----
  const updateSection = h(doc, 'section', { class: 'card upd', 'data-update': '' });
  updateSection.hidden = true;
  // an always-present live wrapper (no box of its own, so no gap while empty) announces the card when it appears
  const updateLive = h(doc, 'div', { class: 'live', 'aria-live': 'polite' }, updateSection);
  const o = O[lang];

  /** the version the card shows; a later answer with the same version leaves the card (and focus) alone */
  let updateShown: string | null = null;
  function showUpdate(state: UpdateState | null) {
    const newer = isNewer(state, deps.updates.running);
    if (!newer || newer.version === updateShown) return;
    updateShown = newer.version;
    const download = h(doc, 'button', { type: 'button', class: 'try' }, fill(o.download, newer.version));
    download.addEventListener('click', () => void openThenClose(() => deps.openTab(newer.downloadUrl)));
    const howTo = h(doc, 'button', { type: 'button', class: 'link' }, t.howTo);
    howTo.addEventListener('click', () => void openThenClose(() => deps.openSettings()));
    updateSection.replaceChildren(
      h(doc, 'h2', {}, o.update),
      h(doc, 'p', { class: 'big' }, fill(o.isOut, newer.version)),
      h(doc, 'p', { class: 'muted' }, fill(o.youHave, deps.updates.running)),
      h(doc, 'div', { class: 'btns' }, download, howTo),
    );
    updateSection.hidden = false;
  }

  // ---- Header gear: Settings stays in reach however long the panel gets ----
  const settingsBtn = h(doc, 'button', { type: 'button', class: 'gear', 'data-settings': '', 'aria-label': t.settings, title: t.settings });
  settingsBtn.append(gearIcon(doc));
  settingsBtn.addEventListener('click', () => void openThenClose(() => deps.openSettings()));

  doc.body.append(
    h(
      doc,
      'main',
      {},
      h(doc, 'header', {}, h(doc, 'img', { src: 'icons/icon-32.png', alt: '', width: '24', height: '24' }), h(doc, 'h1', {}, t.title), settingsBtn),
      updateLive,
      tabSection,
      savedSection,
      yoursSection,
      h(doc, 'footer', {}, h(doc, 'span', {}, t.unofficial)),
    ),
  );

  // Each source fills its own section as soon as it answers; none waits for another.
  await Promise.allSettled([
    deps.tab(lang).then(showTab, () => showTab({ kind: 'reload', app: 'wolt' })),
    deps.savings.load().then(showSavings, () => {}),
    deps.stars.list().then(showStars, () => {}),
    // the stored state (what put ↑ on the icon) first, so the card never waits on the network
    deps.updates
      .stored()
      .then(showUpdate, () => {})
      .then(() => deps.updates.load())
      .then(showUpdate, () => {}),
  ]);
}

