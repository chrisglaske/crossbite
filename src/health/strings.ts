// English and German texts of the "Is Crossbite working?" section, and the relative time it shows.
import type { App } from '../compare';
import type { Lang } from '../panel/strings';

const en = {
  section: 'Is Crossbite working?',
  checking: 'Checking…',
  checkedNow: 'Checked just now',
  allGood: 'All checks passed.',
  problemsOne: '1 problem found.',
  problemsMany: '{n} problems found.',
  checkAgain: 'Check again',
  copyReport: 'Copy report for GitHub',
  copied: 'Report copied. It has no addresses, names or order details.',
  copyFailed: "Couldn't copy. Select the report below and copy it.",
  openIssues: 'Open GitHub issues',
  stateOk: 'Works',
  stateWarn: 'Heads-up',
  stateProblem: 'Problem',
  stateNotYet: 'Not checked yet',
  titleWoltMenu: 'Wolt menus and prices',
  titleUberAccount: 'Signed in to Uber Eats, address set',
  titleUberCart: 'Uber Eats cart',
  titleCompareWolt: 'Comparisons on Wolt',
  titleCompareUber: 'Comparisons on Uber Eats',
  titleCheckout: 'Checkout note',
  titleFees: 'Fees learned at checkout',
  titleListBadges: 'Badges on restaurant lists',
  woltMenuDataChanged: 'Wolt changed its menu data. Price tags and the order widget are paused on Wolt until Crossbite is updated.',
  woltUnreachable: "Crossbite couldn't reach Wolt. Check your connection and try again.",
  woltBusy: 'Wolt is busy right now. Try again in a minute.',
  woltMenuGone: 'The last restaurant Crossbite compared is no longer on Wolt. Open another one, then check again.',
  woltMenuNotYet: 'Open any restaurant on Wolt or Uber Eats once, then check again.',
  woltMenuOk: 'Read {n} items at {name}.',
  signedOut: "You're not signed in to Uber Eats, so Crossbite can't compare with it.",
  noAddress: "Uber Eats has no delivery address yet, so Crossbite can't find restaurants near you.",
  cartDataChanged:
    'Uber Eats changed its cart data. On Uber Eats, the order widget compares the menu only and the checkout note is paused until Crossbite is updated.',
  cartUnreachable: "Crossbite couldn't read your Uber Eats cart. Open ubereats.com, check you're signed in, then check again.",
  uberBusy: 'Uber Eats is busy right now. Try again in a minute.',
  signInFirst: 'Sign in to Uber Eats first.',
  okReady: 'Ready.',
  okReadable: 'Crossbite can read it.',
  openUberLink: 'Open Uber Eats',
  compareOk: 'Worked {ago} at {name}.',
  compareOkNoName: 'Worked {ago}.',
  compareNoBranchWolt: "Worked {ago}: {name} isn't on Uber Eats nearby.",
  compareNoBranchUber: "Worked {ago}: {name} isn't on Wolt nearby.",
  compareNotYetWolt: 'Open a restaurant on Wolt, and Crossbite will remember whether it worked.',
  compareNotYetUber: 'Open a restaurant on Uber Eats, and Crossbite will remember whether it worked.',
  compareDataChangedWolt: 'Wolt or Uber Eats changed their data ({ago}). Comparisons on Wolt are paused until Crossbite is updated.',
  compareDataChangedUber: 'Wolt or Uber Eats changed their data ({ago}). Comparisons on Uber Eats are paused until Crossbite is updated.',
  compareFailed: 'The last comparison failed ({ago}). Reload the page; if it keeps failing, copy the report and open an issue on GitHub.',
  compareBusy: 'Wolt or Uber Eats was busy at the last comparison ({ago}). It usually works again after a minute.',
  compareReloaded: 'Crossbite was reloaded during the last comparison. Reload that tab.',
  compareNoAddress: 'The last comparison had no Uber Eats address. See the row above.',
  listOk: 'Worked {ago} on {app}.',
  listNotYet: 'Open a restaurant list on Wolt or Uber Eats to check this.',
  listOff: 'Turned off in settings.',
  listBusy: '{app} was busy, so badges paused for a few minutes.',
  listDataChanged: '{app} changed its restaurant list data. Badges are paused until Crossbite is updated.',
  listFailed: "Badges didn't load last time.",
  checkoutOk: 'Read your last checkout on {apps}.',
  checkoutNotYet: 'Shows up after your next checkout on Wolt or Uber Eats.',
  checkoutUnreadable:
    "Crossbite couldn't read your last {app} checkout, so the checkout note didn't show there. If this keeps happening, Crossbite may need an update.",
  feesCounts: 'Wolt: {w} · Uber Eats: {u}',
  feesLearned: '{n} checkouts',
  feesLearnedOne: '1 checkout',
  feesNotYet: 'not yet',
  feesEstimate: 'Until Crossbite sees a checkout on {app}, its fees there are estimates (≈).',
  genericFailed: 'This check failed. Copy the report and open an issue on GitHub.',
  justNow: 'just now',
};

export type HealthStrings = Record<keyof typeof en, string>;
export type HealthTextKey = keyof HealthStrings;

const de: HealthStrings = {
  section: 'Funktioniert Crossbite?',
  checking: 'Wird geprüft…',
  checkedNow: 'Gerade geprüft',
  allGood: 'Alles funktioniert.',
  problemsOne: '1 Problem gefunden.',
  problemsMany: '{n} Probleme gefunden.',
  checkAgain: 'Erneut prüfen',
  copyReport: 'Bericht für GitHub kopieren',
  copied: 'Bericht kopiert. Er enthält keine Adressen, Namen oder Bestelldaten.',
  copyFailed: 'Kopieren nicht möglich. Markiere den Bericht unten und kopiere ihn.',
  openIssues: 'GitHub-Issues öffnen',
  stateOk: 'Funktioniert',
  stateWarn: 'Hinweis',
  stateProblem: 'Problem',
  stateNotYet: 'Noch nicht geprüft',
  titleWoltMenu: 'Wolt-Menüs und Preise',
  titleUberAccount: 'Bei Uber Eats angemeldet, Adresse festgelegt',
  titleUberCart: 'Uber-Eats-Warenkorb',
  titleCompareWolt: 'Vergleiche auf Wolt',
  titleCompareUber: 'Vergleiche auf Uber Eats',
  titleCheckout: 'Hinweis an der Kasse',
  titleFees: 'An der Kasse gelernte Gebühren',
  titleListBadges: 'Hinweise in Restaurantlisten',
  woltMenuDataChanged: 'Wolt hat seine Menüdaten geändert. Preisschilder und das Bestell-Widget pausieren auf Wolt, bis Crossbite aktualisiert ist.',
  woltUnreachable: 'Crossbite hat Wolt nicht erreicht. Prüfe deine Verbindung und versuch es noch mal.',
  woltBusy: 'Wolt ist gerade ausgelastet. Versuch es in einer Minute noch mal.',
  woltMenuGone: 'Das zuletzt verglichene Restaurant gibt es bei Wolt nicht mehr. Öffne ein anderes und prüfe dann erneut.',
  woltMenuNotYet: 'Öffne einmal ein Restaurant bei Wolt oder Uber Eats und prüfe dann erneut.',
  woltMenuOk: '{n} Artikel bei {name} gelesen.',
  signedOut: 'Du bist bei Uber Eats nicht angemeldet, deshalb kann Crossbite nicht vergleichen.',
  noAddress: 'Uber Eats hat noch keine Lieferadresse, deshalb findet Crossbite keine Restaurants in deiner Nähe.',
  cartDataChanged:
    'Uber Eats hat seine Warenkorbdaten geändert. Auf Uber Eats vergleicht das Bestell-Widget nur das Menü, und der Hinweis an der Kasse pausiert, bis Crossbite aktualisiert ist.',
  cartUnreachable: 'Crossbite konnte deinen Uber-Eats-Warenkorb nicht lesen. Öffne ubereats.com, prüfe, ob du angemeldet bist, und prüfe dann erneut.',
  uberBusy: 'Uber Eats ist gerade ausgelastet. Versuch es in einer Minute noch mal.',
  signInFirst: 'Melde dich zuerst bei Uber Eats an.',
  okReady: 'Bereit.',
  okReadable: 'Crossbite kann ihn lesen.',
  openUberLink: 'Uber Eats öffnen',
  compareOk: 'Hat {ago} bei {name} funktioniert.',
  compareOkNoName: 'Hat {ago} funktioniert.',
  compareNoBranchWolt: 'Hat {ago} funktioniert: {name} gibt es bei Uber Eats nicht in der Nähe.',
  compareNoBranchUber: 'Hat {ago} funktioniert: {name} gibt es bei Wolt nicht in der Nähe.',
  compareNotYetWolt: 'Öffne ein Restaurant bei Wolt, dann merkt sich Crossbite, ob es funktioniert hat.',
  compareNotYetUber: 'Öffne ein Restaurant bei Uber Eats, dann merkt sich Crossbite, ob es funktioniert hat.',
  compareDataChangedWolt: 'Wolt oder Uber Eats hat seine Daten geändert ({ago}). Vergleiche auf Wolt pausieren, bis Crossbite aktualisiert ist.',
  compareDataChangedUber: 'Wolt oder Uber Eats hat seine Daten geändert ({ago}). Vergleiche auf Uber Eats pausieren, bis Crossbite aktualisiert ist.',
  compareFailed: 'Der letzte Vergleich ist fehlgeschlagen ({ago}). Lade die Seite neu; wenn es weiter fehlschlägt, kopiere den Bericht und melde es auf GitHub.',
  compareBusy: 'Wolt oder Uber Eats war beim letzten Vergleich ausgelastet ({ago}). Meist klappt es nach einer Minute wieder.',
  compareReloaded: 'Crossbite wurde beim letzten Vergleich neu geladen. Lade den Tab neu.',
  compareNoAddress: 'Beim letzten Vergleich fehlte die Uber-Eats-Adresse. Siehe die Zeile oben.',
  listOk: 'Hat {ago} auf {app} funktioniert.',
  listNotYet: 'Öffne eine Restaurantliste auf Wolt oder Uber Eats, um das zu prüfen.',
  listOff: 'In den Einstellungen ausgeschaltet.',
  listBusy: '{app} war ausgelastet, die Hinweise pausieren ein paar Minuten.',
  listDataChanged: '{app} hat die Daten der Restaurantliste geändert. Die Hinweise pausieren, bis Crossbite aktualisiert ist.',
  listFailed: 'Die Hinweise wurden beim letzten Mal nicht geladen.',
  checkoutOk: 'Deine letzte Kasse bei {apps} gelesen.',
  checkoutNotYet: 'Erscheint nach deinem nächsten Besuch an der Kasse bei Wolt oder Uber Eats.',
  checkoutUnreadable:
    'Crossbite konnte deine letzte Kasse bei {app} nicht lesen, deshalb kam dort kein Hinweis. Wenn das öfter passiert, braucht Crossbite vielleicht ein Update.',
  feesCounts: 'Wolt: {w} · Uber Eats: {u}',
  feesLearned: '{n} Kassen',
  feesLearnedOne: '1 Kasse',
  feesNotYet: 'noch nicht',
  feesEstimate: 'Bis Crossbite eine Kasse bei {app} sieht, sind die Gebühren dort geschätzt (≈).',
  genericFailed: 'Diese Prüfung ist fehlgeschlagen. Kopiere den Bericht und melde es auf GitHub.',
  justNow: 'gerade eben',
};

export const H: Record<Lang, HealthStrings> = { en, de };

export const APP_NAME: Record<App, string> = { wolt: 'Wolt', uber: 'Uber Eats' };

/** The text for `key`, with every `{name}` replaced by its value (unknown names stay as written). */
export function say(lang: Lang, key: HealthTextKey, vars: Record<string, string | number> = {}): string {
  return H[lang][key].replace(/\{(\w+)\}/g, (m, name: string) => (Object.hasOwn(vars, name) ? String(vars[name]) : m));
}

/**
 * How long ago, in words: "just now" under a minute (or for a negative age after a clock change), else whole minutes,
 * whole hours, then days ("5 minutes ago", "yesterday"). Intl's own "now" is avoided: "Worked now at …" reads badly.
 */
export function ago(ms: number, lang: Lang): string {
  if (!(ms >= 60_000)) return H[lang].justNow;
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  const min = ms / 60_000;
  if (min < 60) return rtf.format(-Math.floor(min), 'minute');
  const h = min / 60;
  if (h < 24) return rtf.format(-Math.floor(h), 'hour');
  return rtf.format(-Math.round(h / 24), 'day');
}
