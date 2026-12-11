import type { CompareResponse } from '../background';
import type { App, Comparison } from '../compare';
import type { CartPrice } from '../deals';

/** 'result' may carry the current cart of the home app (the site the user is on) priced on both apps (re-priced by the content script). */
export type PanelState =
  | { kind: 'loading'; home: App }
  | Exclude<CompareResponse, { kind: 'result' }>
  | { kind: 'result'; comparison: Comparison; cart?: CartPrice };
