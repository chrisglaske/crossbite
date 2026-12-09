import type { CompareResponse } from '../background';
import type { Comparison } from '../compare';
import type { CartPrice } from '../deals';

/** 'result' may carry the current Wolt cart priced on both apps (re-priced by the content script). */
export type PanelState =
  | { kind: 'loading' }
  | Exclude<CompareResponse, { kind: 'result' }>
  | { kind: 'result'; comparison: Comparison; cart?: CartPrice };
