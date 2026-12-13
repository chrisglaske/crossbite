// The panel asks the active tab's content script what it compares; it never fetches anything itself.
import type { App } from '../compare';
import type { Lang } from '../panel/strings';
import { isTabAnswer, type PanelTabRequest, type TabAnswer } from '../panel/tabAnswer';

/** The app of a page Crossbite runs on (the content script's match origins), else null. */
export function appForUrl(url: string | undefined): App | null {
  if (!url) return null;
  try {
    const origin = new URL(url).origin;
    return origin === 'https://wolt.com' ? 'wolt' : origin === 'https://www.ubereats.com' ? 'uber' : null;
  } catch {
    return null;
  }
}

export interface TabDeps {
  activeTab(): Promise<{ id?: number; url?: string } | undefined>;
  send(tabId: number, req: PanelTabRequest): Promise<unknown>;
}

/** What the active tab compares: elsewhere off the two sites; reload when its Crossbite gives no usable answer. */
export async function askTab(lang: Lang, deps: TabDeps): Promise<TabAnswer> {
  let tab: { id?: number; url?: string } | undefined;
  try {
    tab = await deps.activeTab();
  } catch {
    tab = undefined;
  }
  const app = appForUrl(tab?.url);
  if (!app) return { kind: 'elsewhere' };
  const reload: TabAnswer = { kind: 'reload', app };
  if (tab?.id == null) return reload;
  try {
    const answer = await deps.send(tab.id, { type: 'panel-tab', lang });
    return isTabAnswer(answer) ? answer : reload;
  } catch {
    return reload; // no listener: the tab was open before Crossbite was (re)loaded
  }
}
