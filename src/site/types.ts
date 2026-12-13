// What the content script needs from the delivery site it runs on (Wolt or Uber Eats).
import type { CompareRequest } from '../background';
import type { App } from '../compare';
import type { Lang } from '../panel/strings';
import type { Theme } from '../panel/theme';
import type { Settings } from '../settings';
import type { CheckoutFees } from '../feeMemory';

/** One item card on the page: its element, the item name shown on it, and where its tag goes after (null: at the card's end). */
export interface CardRef { el: Element; name: string; anchor: Element | null }

export interface SiteAdapter {
  app: App;
  /** menu page id (Wolt slug / Uber store uuid), else null */
  storeId(url: string): string | null;
  checkoutId(url: string): string | null;
  lang(s: Settings, url: string): Lang;
  theme(s: Settings, doc: Document): Theme;
  /** waits for the page like realReadPage today, then builds the request */
  compareRequest(id: string, url: string, pick?: string): Promise<CompareRequest>;
  /**
   * The cart on the menu page; null while it isn't known yet (Uber: no draft-orders read for this store has
   * succeeded; Wolt: no item cards rendered yet). A known empty cart is [].
   */
  readCart(): { name: string; qty: number }[] | null;
  readCartTotal(): number | null;
  cards(root: ParentNode): CardRef[];
  /** element the widget sits above (Wolt: lower cart-view-button), null = default corner */
  widgetAnchor(doc: Document): Element | null;
  dialogOpen(doc: Document): boolean;
  readCheckoutCart(doc: Document): { name: string; qty: number }[] | null;
  /** whether the URL is this site's checkout page, store known or not (drives the fee watch) */
  isCheckout(url: string): boolean;
  /** the checkout summary's fee lines when they add up, else null; reads the page only */
  readCheckoutFees(doc: Document): CheckoutFees | null;
  /** the checkout's total in cents (positive), read even when the fee lines don't add up; null if unreadable */
  readCheckoutTotal(doc: Document): number | null;
  /** this app's order tracking page → its order id, else null */
  orderId(url: string): string | null;
  /**
   * The store name the checkout page shows (Uber: its checkout store comes from the latest draft, which may be another
   * store's); the note shows only when it matches the remembered one. Absent (Wolt): not checked.
   */
  checkoutStoreName?(doc: Document): string | null;
  /** element the checkout note sits next to; null = fixed under the header */
  checkoutAnchor(doc: Document): Element | null;
  /** which side of the anchor the note goes (Wolt: before "Pay now"; Uber: after the summary's place-order button); default before */
  checkoutPlace?: 'before' | 'after';
}
