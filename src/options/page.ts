// The welcome / settings page: setup checklist, "Try it", your savings, and the tags, badges, language and theme settings.
import { h } from '../panel/dom';
import { TOKENS } from '../panel/theme';
import { pageLang, pageTheme, type LangSetting, type Settings, type ThemeSetting } from '../settings';
import { tryUrl, UBER_URL, type SetupStatus } from './setup';
import { fill, O, type OptionsStrings } from './strings';
import { isNewer, type UpdateState } from '../updates';
import { buildReport } from '../health/report';
import { ago, H, say, type HealthTextKey } from '../health/strings';
import type { CheckRun, CheckState, CheckText } from '../health/types';
import type { Lang } from '../panel/strings';
import type { SavedOrder } from '../savings';
import { csvFileName, savingsCsv } from '../savingsCsv';
import { ORDERS_PAGE, SAVINGS_STYLE, savingsCard } from './savings';

const ISSUES_URL = 'https://github.com/chrisglaske/crossbite/issues';

export interface OptionsDeps {
  doc: Document;
  welcome: boolean;
  settings: { load(): Promise<Settings>; save(s: Settings): Promise<void> };
  setup: { check(): Promise<SetupStatus>; onChange(cb: () => void): void };
  lastWoltLang(): Promise<unknown>;
  uiLang: string;
  prefersDark: boolean;
  openTab(url: string): void;
  updates: {
    running: string;
    updatedTo: string | null;
    load(): Promise<UpdateState | null>;
    checkNow(): Promise<UpdateState | null>;
    reload(): void;
  };
  /** "Is Crossbite working?": runs the registered checks (read-only) and copies the report. */
  health: {
    run(): Promise<CheckRun[]>;
    copy(text: string): Promise<void>;
    meta: { version: string; chrome: string };
  };
  /** "Your savings": the counted orders on this computer */
  savings: {
    list(): Promise<SavedOrder[]>;
    remove(key: string): Promise<void>;
    forget(): Promise<void>;
    onChange(cb: () => void): void;
    /** hands the finished file to the browser (Blob + temporary <a download>) */
    download(name: string, text: string): void;
  };
  now(): number;
  /** location.hash at load ("#savings" focuses the section heading once) */
  hash: string;
}

const MARKS: Record<CheckState, { glyph: string; cls: string; label: HealthTextKey }> = {
  ok: { glyph: '✓', cls: 'ok', label: 'stateOk' },
  warn: { glyph: '!', cls: 'warn', label: 'stateWarn' },
  problem: { glyph: '✗', cls: 'bad', label: 'stateProblem' },
  'not-yet': { glyph: '–', cls: 'no', label: 'stateNotYet' },
};

/** A check's sentence in the page language: relative times and fee counts are worded here, so checks stay language-free. */
function words(lang: Lang, text: CheckText): string {
  const vars: Record<string, string | number> = { ...text.vars };
  if (typeof vars.agoMs === 'number') vars.ago = ago(vars.agoMs, lang);
  if (text.key === 'feesCounts') {
    for (const k of ['w', 'u']) {
      const n = typeof vars[k] === 'number' ? (vars[k] as number) : 0;
      vars[k] = say(lang, n === 1 ? 'feesLearnedOne' : n > 1 ? 'feesLearned' : 'feesNotYet', { n });
    }
  }
  return say(lang, text.key, vars);
}

const STYLE = `
:root[data-theme="dark"] { ${TOKENS.dark} color-scheme: dark; }
:root[data-theme="light"] { ${TOKENS.light} color-scheme: light; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--wuc-page); color: var(--wuc-ink);
  font: 15px/1.5 -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif; font-variant-numeric: tabular-nums; }
main { max-width: 560px; margin: 0 auto; padding: 40px 20px 56px; display: flex; flex-direction: column; gap: 16px; }
header { display: flex; align-items: center; gap: 10px; margin-bottom: 4px; }
header img { display: block; flex: none; }
h1 { font-size: 24px; font-weight: 760; letter-spacing: -.02em; margin: 0; }
h2 { font-size: 13px; font-weight: 650; color: var(--wuc-muted); margin: 0 0 10px; }
p { margin: 0; }
.welcome { display: flex; flex-direction: column; gap: 6px; }
.welcome b { font-size: 17px; }
.welcome p { color: var(--wuc-muted); }
.card { background: var(--wuc-raised); border: 1px solid var(--wuc-rule); border-radius: 18px; padding: 16px 18px; }
.row { display: flex; align-items: baseline; gap: 10px; padding: 7px 0; border-bottom: 1px solid var(--wuc-rule); flex-wrap: wrap; }
.row:last-of-type { border-bottom: 0; }
.mark { flex: none; width: 1.2em; font-weight: 800; text-align: center; }
.mark.ok { color: var(--wuc-uber-ink); }
.mark.no { color: var(--wuc-muted); }
.row a { margin-left: auto; color: var(--wuc-wolt-ink); font-weight: 600; text-decoration: none; }
.row a:hover { text-decoration: underline; }
button, input { font: inherit; color: inherit; }
a:focus-visible, button:focus-visible, input:focus-visible { outline: 2px solid var(--wuc-wolt); outline-offset: 2px; }
.try { margin-top: 12px; border: 0; border-radius: 11px; padding: 10px 16px; font-weight: 680; cursor: pointer;
  background: #FFD23F; color: #1B1D2A; }
label { display: flex; align-items: center; gap: 10px; cursor: pointer; }
label + label { margin-top: 10px; }
input[type="checkbox"], input[type="radio"] { accent-color: var(--wuc-wolt); width: 18px; height: 18px; margin: 0; }
fieldset { border: 0; margin: 0; padding: 6px 0; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 18px; }
legend { float: left; width: 6.5em; padding: 0; color: var(--wuc-muted); }
.note { font-size: 13px; color: var(--wuc-muted); padding: 0 4px; }
footer { font-size: 13px; color: var(--wuc-muted); padding: 0 4px; }
.card.upd { border-color: rgba(255,210,63,.55); }
.card.updated { border-color: var(--wuc-uber); }
.big { font-size: 17px; font-weight: 700; }
.updated .big { color: var(--wuc-uber-ink); }
.muted { color: var(--wuc-muted); }
.steps { margin: 12px 0 0; padding: 0 0 0 20px; }
.steps li { margin: 3px 0; }
.btns { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 14px; }
.btns .try { margin-top: 0; }
.plain { border: 0; border-radius: 11px; padding: 10px 16px; font-weight: 680; cursor: pointer; background: var(--wuc-rule); }
.link { border: 0; background: none; padding: 0; color: var(--wuc-wolt-ink); font-weight: 600; cursor: pointer; }
.link:hover { text-decoration: underline; }
.uptodate { display: flex; flex-wrap: wrap; gap: 10px; font-size: 13px; color: var(--wuc-muted); padding: 0 4px; }
.uptodate .link { margin-left: auto; }
:root[data-theme="dark"] { --wuc-warn: #f6c453; --wuc-bad: #ff7b7b; --wuc-on-bad: #1B1D2A; }
:root[data-theme="light"] { --wuc-warn: #b7791f; --wuc-bad: #c53030; --wuc-on-bad: #fff; }
.mark.warn { color: var(--wuc-warn); }
.mark.bad { color: var(--wuc-bad); }
.health-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 10px; margin-bottom: 4px; }
.health-head h2 { margin: 0; }
.health-head .muted { margin-left: auto; font-size: 13px; }
.hrow { display: grid; grid-template-columns: 1.2em 1fr auto; column-gap: 10px; padding: 7px 0; border-bottom: 1px solid var(--wuc-rule); }
.hrow:last-child { border-bottom: 0; }
.hrow .mark { grid-row: span 2; width: auto; }
.hrow .detail { grid-column: 2 / 4; font-size: 13px; }
.hrow a { color: var(--wuc-wolt-ink); font-weight: 600; text-decoration: none; }
.hrow a:hover { text-decoration: underline; }
[aria-disabled="true"] { opacity: .55; cursor: default; }
.btns .link { margin-left: auto; align-self: center; }
.report { width: 100%; min-height: 9em; margin-top: 10px; font: 12px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace;
  background: var(--wuc-page); color: var(--wuc-ink); border: 1px solid var(--wuc-rule); border-radius: 10px; padding: 8px; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
`;

export async function mountOptions(deps: OptionsDeps): Promise<void> {
  const { doc } = deps;
  let settings = await deps.settings.load();
  let status = await deps.setup.check().catch((): SetupStatus => ({ address: false, signedIn: null }));
  const lastWolt = await deps.lastWoltLang().catch(() => undefined);
  const { updates } = deps;
  let upd: UpdateState | null = null;
  let loaded = false;
  let checking = false;

  doc.head.append(h(doc, 'style', {}, STYLE + SAVINGS_STYLE));
  // The live region is created once and never detached: re-inserting it can make screen readers drop announcements.
  const live = h(doc, 'p', { 'aria-live': 'polite', class: 'sr-only', 'data-health-live': '' });
  doc.body.append(live);
  let prevMain: HTMLElement | null = null;

  let runs: CheckRun[] | null = null;
  let running = false;
  let runSeq = 0;
  let copyFailed: string | null = null;
  let copied = false;
  const healthLang = (): Lang => pageLang(settings, lastWolt, deps.uiLang);

  // ---- Your savings ----
  let orders: SavedOrder[] | null = null;
  let shownOrders = ORDERS_PAGE;
  let confirming = false;
  let listSeq = 0;

  /** the order keys the list shows, top to bottom */
  const visibleKeys = () => [...(orders ?? [])].sort((a, b) => b.at - a.at).slice(0, shownOrders).map((o) => o.key);

  function loadOrders() {
    const mine = ++listSeq;
    deps.savings.list().then(
      (next) => {
        if (mine !== listSeq) return;
        orders = next;
        if (next.length === 0) confirming = false;
        render();
      },
      () => {
        if (mine !== listSeq) return;
        orders = orders ?? []; // a failed first load counts as no orders
        render();
      },
    );
  }

  const savingsActions = {
    remove(key: string) {
      const before = visibleKeys().indexOf(key);
      deps.savings.remove(key).then(
        () => {
          listSeq++; // an older list() answer must not bring the row back
          orders = (orders ?? []).filter((o) => o.key !== key);
          if (orders.length === 0) confirming = false;
          live.textContent = O[healthLang()].orderRemoved;
          const keys = visibleKeys();
          const next = keys[Math.min(Math.max(before, 0), keys.length - 1)];
          render(next ? `remove-${next}` : 'savings-head');
        },
        () => {}, // not removed: keep the list as it is
      );
    },
    showMore() {
      const first = shownOrders;
      shownOrders += ORDERS_PAGE;
      const key = visibleKeys()[first];
      render(key ? `remove-${key}` : undefined);
    },
    exportCsv() {
      if (!orders || orders.length === 0) return;
      deps.savings.download(csvFileName(deps.now()), savingsCsv(orders, healthLang()));
    },
    askForget() {
      confirming = true;
      render('forget-no');
    },
    cancelForget() {
      confirming = false;
      render('savings-forget');
    },
    forget() {
      deps.savings.forget().then(
        () => {
          listSeq++;
          orders = [];
          confirming = false;
          shownOrders = ORDERS_PAGE;
          live.textContent = O[healthLang()].forgotten;
          render('savings-head');
        },
        () => {
          confirming = false;
          render('savings-forget');
        },
      );
    },
  };

  function savingsSection(lang: Lang) {
    const el = savingsCard(doc, lang, deps.now(), { orders, shown: shownOrders, confirming }, savingsActions);
    el.querySelector('[data-confirm]')?.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key === 'Escape') {
        e.preventDefault();
        savingsActions.cancelForget();
      }
    });
    return el;
  }

  function startRun() {
    const mine = ++runSeq;
    running = true;
    // a copied or shown report describes the old results: drop it so nobody pastes an out-of-date report
    copyFailed = null;
    copied = false;
    live.textContent = H[healthLang()].checking;
    render();
    deps.health.run().then(
      (next) => {
        if (mine !== runSeq) return; // a newer run started
        runs = next;
        running = false;
        const problems = next.filter((r) => r.result.state === 'problem').length;
        const lang = healthLang();
        live.textContent = problems === 0 ? H[lang].allGood : problems === 1 ? H[lang].problemsOne : say(lang, 'problemsMany', { n: problems });
        render();
      },
      () => {
        if (mine !== runSeq) return;
        running = false; // keep the previous results
        live.textContent = '';
        render();
      },
    );
  }

  function copyReport() {
    if (!runs) return;
    const lang = healthLang();
    const text = buildReport(runs, { ...deps.health.meta, lang });
    deps.health.copy(text).then(
      () => {
        copyFailed = null;
        copied = true;
        live.textContent = H[healthLang()].copied;
        render();
      },
      () => {
        copyFailed = text;
        copied = false;
        live.textContent = H[healthLang()].copyFailed;
        render();
        const box = doc.querySelector<HTMLTextAreaElement>('textarea[data-health-report]');
        box?.focus();
        box?.select();
      },
    );
  }

  // each check text is a sentence: end it with a full stop unless it already ends in punctuation
  const sentence = (s: string) => (/[.!?…]$/.test(s.trim()) ? s : `${s}.`);

  function healthRow(lang: Lang, run: CheckRun) {
    const hs = H[lang];
    const r = run.result;
    const m = MARKS[r.state] ?? MARKS.problem;
    const mark = h(doc, 'span', { class: `mark ${m.cls}`, 'data-mark': '', role: 'img', 'aria-label': hs[m.label] }, m.glyph);
    let link: HTMLElement | null = null;
    if (r.link === 'uber') {
      link = h(doc, 'a', { href: UBER_URL, 'data-focus': 'health-uber' }, hs.openUberLink);
      link.addEventListener('click', (e) => {
        e.preventDefault();
        deps.openTab(UBER_URL);
      });
    }
    const sentences = [r.text, ...(r.more ?? [])].filter((x): x is CheckText => !!x).map((x) => words(lang, x));
    return h(
      doc,
      'div',
      { class: 'hrow', 'data-health-row': run.id },
      mark,
      h(doc, 'span', {}, hs[run.title] ?? run.id),
      link ?? h(doc, 'span', {}),
      sentences.length > 0 && h(doc, 'span', { class: 'detail muted' }, sentences.map(sentence).join(' ')),
    );
  }

  function healthCard(lang: Lang) {
    const hs = H[lang];
    const again = h(doc, 'button', { type: 'button', class: 'try', 'data-focus': 'health-again' }, hs.checkAgain);
    if (running) again.setAttribute('aria-disabled', 'true');
    again.addEventListener('click', () => {
      if (!running) startRun();
    });
    const copy = h(doc, 'button', { type: 'button', class: 'plain', 'data-focus': 'health-copy' }, hs.copyReport);
    if (!runs) copy.setAttribute('aria-disabled', 'true');
    copy.addEventListener('click', copyReport);
    const rows = runs
      ? runs.map((r) => healthRow(lang, r))
      : [h(doc, 'div', { class: 'hrow' }, h(doc, 'span', { class: 'mark no', 'aria-hidden': 'true' }, '–'), h(doc, 'span', { class: 'muted' }, hs.checking))];
    let box: HTMLElement | null = null;
    if (copyFailed) {
      box = h(doc, 'textarea', { class: 'report', readonly: '', 'data-health-report': '', 'data-focus': 'health-report', 'aria-label': hs.copyReport, rows: '9' });
      (box as HTMLTextAreaElement).value = copyFailed;
    }
    return h(
      doc,
      'section',
      { class: 'card', 'data-health': '' },
      h(doc, 'div', { class: 'health-head' }, h(doc, 'h2', {}, hs.section), h(doc, 'span', { class: 'muted' }, running || !runs ? hs.checking : hs.checkedNow)),
      h(doc, 'div', { class: 'hrows' }, ...rows),
      h(doc, 'div', { class: 'btns' }, again, copy, linkButton(hs.openIssues, 'health-issues', () => deps.openTab(ISSUES_URL))),
      copied && h(doc, 'p', { class: 'muted', 'data-health-copied': '' }, hs.copied),
      copyFailed && h(doc, 'p', { class: 'muted' }, hs.copyFailed),
      box,
    );
  }

  const update = (next: Settings) => {
    const before = healthLang();
    settings = next;
    // the spoken summary is in the old language: clear it (clearing is not announced) rather than speak it again
    if (healthLang() !== before) live.textContent = '';
    render();
    void deps.settings.save(next);
  };

  function radios<T extends string>(name: string, legend: string, current: T, options: [T, string][], set: (v: T) => Settings) {
    return h(
      doc,
      'fieldset',
      {},
      h(doc, 'legend', {}, legend),
      ...options.map(([value, text]) => {
        const input = h(doc, 'input', { type: 'radio', name, value, 'data-focus': `${name}-${value}` }) as HTMLInputElement;
        input.checked = value === current;
        input.addEventListener('change', () => update(set(value)));
        return h(doc, 'label', {}, input, text);
      }),
    );
  }

  function checkRow(done: boolean, label: string, t: OptionsStrings, link?: { text: string; url: string }) {
    const mark = h(doc, 'span', { class: `mark ${done ? 'ok' : 'no'}`, 'data-mark': '', role: 'img', 'aria-label': done ? t.done : t.notDone }, done ? '✓' : '✗');
    let a: HTMLElement | null = null;
    if (!done && link) {
      a = h(doc, 'a', { href: link.url, 'data-focus': 'link' }, link.text);
      a.addEventListener('click', (e) => {
        e.preventDefault();
        deps.openTab(link.url);
      });
    }
    return h(doc, 'div', { class: 'row', 'data-row': '' }, mark, h(doc, 'span', {}, label), a);
  }

  function linkButton(text: string, focus: string, onClick: () => void) {
    const b = h(doc, 'button', { type: 'button', class: 'link', 'data-focus': focus }, text);
    b.addEventListener('click', onClick);
    return b;
  }

  function updateCard(t: OptionsStrings) {
    const newer = isNewer(upd, updates.running);
    if (!newer) return null;
    const download = h(doc, 'button', { type: 'button', class: 'try', 'data-focus': 'download' }, fill(t.download, newer.version));
    download.addEventListener('click', () => deps.openTab(newer.downloadUrl));
    const reload = h(doc, 'button', { type: 'button', class: 'plain', 'data-focus': 'reload' }, t.reload);
    reload.addEventListener('click', () => updates.reload());
    return h(
      doc,
      'section',
      { class: 'card upd', 'data-update': '' },
      h(doc, 'h2', {}, t.update),
      h(doc, 'p', { class: 'big' }, fill(t.isOut, newer.version)),
      h(doc, 'p', { class: 'muted' }, `${fill(t.youHave, updates.running)} · `, linkButton(t.whatsNew, 'news', () => deps.openTab(newer.pageUrl))),
      h(doc, 'ol', { class: 'steps' }, h(doc, 'li', {}, t.step1), h(doc, 'li', {}, t.step2), h(doc, 'li', {}, t.step3)),
      h(doc, 'div', { class: 'btns' }, download, reload),
    );
  }

  function updatedCard(t: OptionsStrings) {
    if (!updates.updatedTo || isNewer(upd, updates.running)) return null;
    const page = upd?.latest && upd.latest.version === updates.updatedTo ? upd.latest.pageUrl : null;
    return h(
      doc,
      'section',
      { class: 'card updated', 'data-updated': '' },
      h(doc, 'p', { class: 'big' }, `✓ ${fill(t.updatedTo, updates.updatedTo)}`),
      h(doc, 'p', { class: 'muted' }, t.reloadTabs, page && ' ', page && linkButton(t.whatsNew, 'news', () => deps.openTab(page))),
    );
  }

  function upToDateLine(t: OptionsStrings) {
    if (isNewer(upd, updates.running)) return null;
    const check = linkButton(checking ? t.checking : t.checkNow, 'check', () => {
      if (checking) return;
      checking = true;
      render();
      updates.checkNow().then(
        (s) => {
          upd = s ?? upd;
          loaded = true;
          checking = false;
          render();
        },
        () => {
          upd = upd && { ...upd, ok: false };
          loaded = true;
          checking = false;
          render();
        },
      );
    });
    // Only claim "up to date" after GitHub actually answered.
    const text = !loaded ? t.version : upd?.ok ? t.upToDate : t.checkFailed;
    return h(doc, 'p', { class: 'uptodate', 'data-uptodate': '' }, h(doc, 'span', {}, fill(text, updates.running)), check);
  }

  /** Re-renders in place, keeping keyboard focus on the same control (or moving it to `focusTo`, a data-focus key). */
  function render(focusTo?: string) {
    const active = doc.activeElement;
    const focused = focusTo ?? active?.getAttribute('data-focus');
    // the fallback report box keeps its selection, so "select the report below" survives a re-render
    const sel = active instanceof HTMLTextAreaElement ? [active.selectionStart, active.selectionEnd] : null;
    const lang = pageLang(settings, lastWolt, deps.uiLang);
    const t = O[lang];
    doc.documentElement.lang = lang;
    doc.documentElement.setAttribute('data-theme', pageTheme(settings, deps.prefersDark));
    doc.title = t.title;

    const tryBtn = h(doc, 'button', { type: 'button', class: 'try', 'data-try': '', 'data-focus': 'try' }, t.tryIt);
    tryBtn.addEventListener('click', () => deps.openTab(tryUrl(lang)));

    const tags = h(doc, 'input', { type: 'checkbox', 'data-focus': 'tags' }) as HTMLInputElement;
    tags.checked = settings.tags;
    tags.addEventListener('change', () => update({ ...settings, tags: tags.checked }));
    const badges = h(doc, 'input', { type: 'checkbox', 'data-focus': 'badges' }) as HTMLInputElement;
    badges.checked = settings.badges;
    badges.addEventListener('change', () => update({ ...settings, badges: badges.checked }));

    const main = h(
      doc,
      'main',
      {},
      h(doc, 'header', {}, h(doc, 'img', { src: 'icons/icon-32.png', alt: '', width: '32', height: '32' }), h(doc, 'h1', {}, t.title)),
      deps.welcome && h(doc, 'div', { class: 'welcome', 'data-welcome': '' }, h(doc, 'b', {}, t.welcome), h(doc, 'p', {}, t.welcomeBody)),
      updateCard(t),
      updatedCard(t),
      h(
        doc,
        'section',
        { class: 'card' },
        h(doc, 'h2', {}, t.setup),
        status.signedIn !== null && checkRow(status.signedIn, t.signedIn, t),
        checkRow(status.address, t.address, t, { text: t.openUber, url: UBER_URL }),
        tryBtn,
      ),
      savingsSection(lang),
      healthCard(lang),
      h(doc, 'section', { class: 'card' }, h(doc, 'h2', {}, t.onWolt), h(doc, 'label', {}, tags, t.tags), h(doc, 'label', {}, badges, t.badges)),
      h(
        doc,
        'section',
        { class: 'card' },
        h(doc, 'h2', {}, t.langTheme),
        radios<LangSetting>('lang', t.language, settings.lang, [['auto', t.followWolt], ['en', t.english], ['de', t.deutsch]], (lang) => ({ ...settings, lang })),
        radios<ThemeSetting>('theme', t.theme, settings.theme, [['auto', t.followWolt], ['light', t.light], ['dark', t.dark]], (theme) => ({ ...settings, theme })),
      ),
      h(doc, 'p', { class: 'note' }, t.saved),
      upToDateLine(t),
      h(doc, 'footer', {}, t.unofficial),
    );
    // swap only <main>: the live region next to it must stay in place
    if (prevMain?.isConnected) prevMain.replaceWith(main);
    else doc.body.prepend(main);
    prevMain = main;
    if (focused) {
      const el = main.querySelector<HTMLElement>(`[data-focus="${focused}"]`);
      el?.focus();
      if (sel && !focusTo && el instanceof HTMLTextAreaElement) el.setSelectionRange(sel[0], sel[1]);
    }
  }

  render();
  // opened from the toolbar panel's "See all": the heading is there before the orders load
  if (deps.hash === '#savings') doc.querySelector<HTMLElement>('[data-focus="savings-head"]')?.focus();
  loadOrders();
  deps.savings.onChange(loadOrders);
  // after the first render, so the page never waits for the network
  startRun();
  updates.load().then(
    (s) => {
      upd = s;
      loaded = true;
      render();
    },
    () => {
      loaded = true;
      render();
    },
  );
  let checkSeq = 0;
  deps.setup.onChange(() => {
    const mine = ++checkSeq;
    deps.setup.check().then(
      (next) => {
        if (mine !== checkSeq) return; // a newer check is in flight or done
        // rerun the health checks only when Setup really changed: the Uber cart probe's answer can itself set Uber
        // cookies, so rerunning on every cookie event could loop probes against Uber
        const changed = next.address !== status.address || next.signedIn !== status.signedIn;
        status = next;
        if (changed) startRun();
        else render();
      },
      () => {},
    );
  });
}
