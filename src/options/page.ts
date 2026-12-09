// The welcome / settings page: setup checklist, "Try it", and the tags, language and theme settings.
import { h } from '../panel/dom';
import { TOKENS } from '../panel/theme';
import { pageLang, pageTheme, type LangSetting, type Settings, type ThemeSetting } from '../settings';
import { tryUrl, UBER_URL, type SetupStatus } from './setup';
import { O, type OptionsStrings } from './strings';

export interface OptionsDeps {
  doc: Document;
  welcome: boolean;
  settings: { load(): Promise<Settings>; save(s: Settings): Promise<void> };
  setup: { check(): Promise<SetupStatus>; onChange(cb: () => void): void };
  lastWoltLang(): Promise<unknown>;
  uiLang: string;
  prefersDark: boolean;
  openTab(url: string): void;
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
input[type="checkbox"], input[type="radio"] { accent-color: var(--wuc-wolt); width: 18px; height: 18px; margin: 0; }
fieldset { border: 0; margin: 0; padding: 6px 0; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 18px; }
legend { float: left; width: 6.5em; padding: 0; color: var(--wuc-muted); }
.note { font-size: 13px; color: var(--wuc-muted); padding: 0 4px; }
footer { font-size: 13px; color: var(--wuc-muted); padding: 0 4px; }
`;

export async function mountOptions(deps: OptionsDeps): Promise<void> {
  const { doc } = deps;
  let settings = await deps.settings.load();
  let status = await deps.setup.check().catch((): SetupStatus => ({ address: false, signedIn: null }));
  const lastWolt = await deps.lastWoltLang().catch(() => undefined);

  doc.head.append(h(doc, 'style', {}, STYLE));

  const update = (next: Settings) => {
    settings = next;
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

  /** Re-renders in place, keeping keyboard focus on the same control. */
  function render() {
    const focused = doc.activeElement?.getAttribute('data-focus');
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

    const main = h(
      doc,
      'main',
      {},
      h(doc, 'header', {}, h(doc, 'img', { src: 'icons/icon-32.png', alt: '', width: '32', height: '32' }), h(doc, 'h1', {}, t.title)),
      deps.welcome && h(doc, 'div', { class: 'welcome', 'data-welcome': '' }, h(doc, 'b', {}, t.welcome), h(doc, 'p', {}, t.welcomeBody)),
      h(
        doc,
        'section',
        { class: 'card' },
        h(doc, 'h2', {}, t.setup),
        status.signedIn !== null && checkRow(status.signedIn, t.signedIn, t),
        checkRow(status.address, t.address, t, { text: t.openUber, url: UBER_URL }),
        tryBtn,
      ),
      h(doc, 'section', { class: 'card' }, h(doc, 'h2', {}, t.onWolt), h(doc, 'label', {}, tags, t.tags)),
      h(
        doc,
        'section',
        { class: 'card' },
        h(doc, 'h2', {}, t.langTheme),
        radios<LangSetting>('lang', t.language, settings.lang, [['auto', t.followWolt], ['en', t.english], ['de', t.deutsch]], (lang) => ({ ...settings, lang })),
        radios<ThemeSetting>('theme', t.theme, settings.theme, [['auto', t.followWolt], ['light', t.light], ['dark', t.dark]], (theme) => ({ ...settings, theme })),
      ),
      h(doc, 'p', { class: 'note' }, t.saved),
      h(doc, 'footer', {}, t.unofficial),
    );
    doc.body.replaceChildren(main);
    if (focused) main.querySelector<HTMLElement>(`[data-focus="${focused}"]`)?.focus();
  }

  render();
  let checkSeq = 0;
  deps.setup.onChange(() => {
    const mine = ++checkSeq;
    deps.setup.check().then(
      (next) => {
        if (mine !== checkSeq) return; // a newer check is in flight or done
        status = next;
        render();
      },
      () => {},
    );
  });
}
