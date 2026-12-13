// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cardName, venueSlugFromUrl, woltAddrFromAnyResource, woltAddrFromResources, woltListAddr, woltSite } from '../../src/site/wolt';
import { DEFAULT_SETTINGS } from '../../src/settings';
import { readFileSync } from 'node:fs';

const A = 'https://wolt.com/de/deu/berlin/restaurant/mcdonalds-berlin-schlossstr';

describe('venueSlugFromUrl', () => {
  it('reads the slug from venue pages', () => {
    expect(venueSlugFromUrl(A)).toBe('mcdonalds-berlin-schlossstr');
    expect(venueSlugFromUrl(`${A}/itemid-abc123`)).toBe('mcdonalds-berlin-schlossstr');
    expect(venueSlugFromUrl(`${A}?foo=1#x`)).toBe('mcdonalds-berlin-schlossstr');
    expect(venueSlugFromUrl(`${A}/big-mac-itemid-6955d4c2`)).toBe('mcdonalds-berlin-schlossstr');
    expect(venueSlugFromUrl('https://wolt.com/en/deu/berlin/venue/rewe-steglitz')).toBe('rewe-steglitz');
  });

  it('returns null elsewhere', () => {
    expect(venueSlugFromUrl('https://wolt.com/de/deu/berlin')).toBeNull();
    expect(venueSlugFromUrl('https://wolt.com/de/deu/berlin/restaurants')).toBeNull();
    expect(venueSlugFromUrl('https://wolt.com/de/discovery')).toBeNull();
    expect(venueSlugFromUrl(`${A}/checkout`)).toBeNull();
    expect(venueSlugFromUrl(`${A}/checkout/`)).toBeNull();
    expect(venueSlugFromUrl(`${A}/checkout/payment?x=1`)).toBeNull();
    expect(venueSlugFromUrl('https://example.com/de/deu/berlin/restaurant/x')).toBeNull();
  });
});

describe('woltAddrFromResources', () => {
  const dyn = (slug: string, lat: number, lon: number) =>
    `https://consumer-api.wolt.com/order-xp/web/v1/venue/slug/${slug}/dynamic/?lat=${lat}&lon=${lon}&selected_delivery_method=homedelivery`;

  it("reads the delivery address from the page's venue request, latest first", () => {
    const names = [dyn('falafel-baba', 1, 2), dyn('falafel-baba', 52.46, 13.32), 'https://wolt.com/app.js'];
    expect(woltAddrFromResources(names, 'falafel-baba')).toEqual({ lat: 52.46, lon: 13.32 });
  });

  it('returns null without a matching request', () => {
    expect(woltAddrFromResources([dyn('other', 52, 13)], 'falafel-baba')).toBeNull();
    expect(woltAddrFromResources([dyn('falafel-baba', NaN, 13)], 'falafel-baba')).toBeNull();
  });
});

describe('woltSite', () => {
  const site = woltSite([]);
  beforeEach(() => {
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-theme');
  });

  it('is the Wolt adapter, with venue and checkout ids from the URL', () => {
    expect(site.app).toBe('wolt');
    expect(site.storeId(A)).toBe('mcdonalds-berlin-schlossstr');
    expect(site.storeId(`${A}/checkout`)).toBeNull();
    expect(site.checkoutId(`${A}/checkout`)).toBe('mcdonalds-berlin-schlossstr');
    expect(site.checkoutId(A)).toBeNull();
  });

  it('exposes the tracking order id and the checkout total', () => {
    expect(site.orderId('https://wolt.com/de/me/order-tracking/5f1e0a2b3c4d5e6f7a8b9c0d')).toBe('5f1e0a2b3c4d5e6f7a8b9c0d');
    expect(site.orderId(A)).toBeNull();
    const summary = readFileSync('tests/fixtures/wolt/checkout-summary.html', 'utf8');
    expect(site.readCheckoutTotal(new DOMParser().parseFromString(summary, 'text/html'))).toBe(3246);
  });

  it('follows the Wolt URL language unless overridden', () => {
    expect(site.lang(DEFAULT_SETTINGS, A)).toBe('de');
    expect(site.lang(DEFAULT_SETTINGS, A.replace('/de/', '/en/'))).toBe('en');
    expect(site.lang({ ...DEFAULT_SETTINGS, lang: 'en' }, A)).toBe('en');
    expect(site.theme({ ...DEFAULT_SETTINGS, theme: 'dark' }, document)).toBe('dark');
  });

  it('lists every item card with its name and price anchor', () => {
    document.body.innerHTML = `
      <div data-test-id="horizontal-item-card"><h3 data-test-id="horizontal-item-card-header"> Big
        Mac </h3><span data-test-id="horizontal-item-card-price">9,99 €</span></div>
      <div data-test-id="horizontal-item-card"><h3 data-test-id="horizontal-item-card-header">Fries</h3>
        <div class="wrap"><p class="row"><span data-test-id="horizontal-item-card-discounted-price">2 €</span><span data-test-id="horizontal-item-card-original-price">3 €</span></p></div></div>
      <div data-test-id="horizontal-item-card"><p>no header, no price</p></div>`;
    const cards = site.cards(document);
    expect(cards.map((c) => c.name)).toEqual(['Big Mac', 'Fries', '']);
    expect(cards[0]!.anchor!.getAttribute('data-test-id')).toBe('horizontal-item-card-price');
    expect((cards[1]!.anchor as HTMLElement).className).toBe('row');
    expect(cards[2]!.anchor).toBeNull();
    expect(cards.map((c) => c.el)).toEqual([...document.querySelectorAll('[data-test-id="horizontal-item-card"]')]);
    expect(cardName(cards[0]!.el)).toBe('Big Mac');
  });

  describe('widgetAnchor', () => {
    const cartButton = (r: { top: number; left: number; right: number; bottom: number }) => {
      const b = document.createElement('button');
      b.setAttribute('data-test-id', 'cart-view-button');
      document.body.append(b);
      b.getBoundingClientRect = () => ({ ...r, width: r.right - r.left, height: r.bottom - r.top, x: r.left, y: r.top, toJSON() {} }) as DOMRect;
      return b;
    };
    beforeEach(() => Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true }));

    it('is the visible cart button in the lower half', () => {
      cartButton({ top: 0, bottom: 0, left: 0, right: 0 });
      cartButton({ top: 11, bottom: 59, left: 100, right: 300 });
      const real = cartButton({ top: 728, bottom: 784, left: 150, right: 550 });
      expect(site.widgetAnchor(document)).toBe(real);
    });

    it('is null without such a button', () => {
      expect(site.widgetAnchor(document)).toBeNull();
      cartButton({ top: 11, bottom: 59, left: 100, right: 300 });
      expect(site.widgetAnchor(document)).toBeNull();
    });
  });

  it('sees an open modal dialog, not a hidden one', () => {
    document.body.innerHTML = '<div role="dialog" aria-modal="true" hidden></div>';
    expect(site.dialogOpen(document)).toBe(false);
    document.body.innerHTML = '<div role="dialog" aria-modal="true"></div>';
    expect(site.dialogOpen(document)).toBe(true);
  });

  it('reads the checkout cart and finds no summary anchor on an empty page', () => {
    expect(site.readCheckoutCart(document)).toBeNull();
    expect(site.checkoutAnchor(document)).toBeNull();
    document.body.innerHTML = `<div data-test-id="OrderItemsList"><div data-test-id="CartItem"><span data-test-id="CartItemName">Big Mac</span><span data-test-id="CartItemStepperValue">2</span></div></div>`;
    expect(site.readCheckoutCart(document)).toEqual([{ name: 'Big Mac', qty: 2 }]);
  });

  it('knows its checkout pages and reads their fee lines', () => {
    expect(site.isCheckout(`${A}/checkout`)).toBe(true);
    expect(site.isCheckout(A)).toBe(false);
    expect(site.readCheckoutFees(document)).toBeNull();
    document.body.innerHTML = readFileSync('tests/fixtures/wolt/checkout-summary.html', 'utf8');
    expect(site.readCheckoutFees(document)).toEqual({ subtotalCents: 3097, serviceCents: 149, smallOrderCents: 0, deliveryCents: 0, otherCents: 0, totalCents: 3246, member: true });
  });

  it('reads the cart and its total in one pass', () => {
    expect(site.readCart()).toBeNull(); // no item cards yet: the cart isn't known
    expect(site.readCartTotal()).toBeNull();
    document.body.innerHTML = `<div data-test-id="horizontal-item-card"><h3 data-test-id="horizontal-item-card-header">Big Mac</h3><span data-test-id="horizontal-item-card-price">9,99 €</span></div>`;
    expect(site.readCart()).toEqual([]); // cards rendered without quantities: known empty
    expect(site.readCartTotal()).toBeNull();
  });

  describe('cart known: the cards agree with the basket Wolt keeps in localStorage (STORED_ORDERS)', () => {
    const slug = 'mcdonalds-berlin-schlossstr';
    const plain = `<div data-test-id="horizontal-item-card"><h3 data-test-id="horizontal-item-card-header">Big Mac</h3><span data-test-id="horizontal-item-card-price">9,99 €</span></div>`;
    const withQty = `<div data-test-id="horizontal-item-card"><h3 data-test-id="horizontal-item-card-header">Big Mac</h3><span data-test-id="horizontal-item-card-price">9,99 €</span><div data-test-id="horizontal-item-card-stepperValue">2</div></div>`;
    const stored = (items: { id: string; quantity: number }[]) => JSON.stringify({ [slug]: { cartItems: items }, other: { cartItems: [{ id: 'x', quantity: 1 }] } });
    const at = (raw: string | null | (() => string | null)) =>
      woltSite([], { url: () => A, storedOrders: typeof raw === 'function' ? raw : () => raw });

    it('a restored basket whose quantities have not reached the cards yet is not known', () => {
      const s = at(stored([{ id: 'i1', quantity: 2 }]));
      document.body.innerHTML = plain;
      expect(s.readCart()).toBeNull();
    });

    it('once the cards show the basket it is known', () => {
      const s = at(stored([{ id: 'i1', quantity: 2 }]));
      document.body.innerHTML = withQty;
      expect(s.readCart()).not.toBeNull();
      expect(s.readCart()!.length).toBeGreaterThan(0);
    });

    it('an empty or missing basket for this venue (another venue may have one) is known empty once the cards render', () => {
      document.body.innerHTML = plain;
      expect(at(stored([])).readCart()).toEqual([]);
      expect(at(JSON.stringify({ other: { cartItems: [{ id: 'x', quantity: 1 }] } })).readCart()).toEqual([]);
      expect(at(null).readCart()).toEqual([]);
      expect(at(stored([{ id: 'i1', quantity: 0 }])).readCart()).toEqual([]);
    });

    it('unreadable storage falls back to the cards alone', () => {
      document.body.innerHTML = plain;
      expect(at('not json').readCart()).toEqual([]);
      expect(
        at(() => {
          throw new Error('denied');
        }).readCart(),
      ).toEqual([]);
    });
  });

  describe('compareRequest', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('waits up to 5 s for the page, then builds the Wolt request with the address it saw', async () => {
      const seen = [`https://consumer-api.wolt.com/order-xp/web/v1/venue/slug/mcdonalds-berlin-schlossstr/dynamic/?lat=52.46&lon=13.32`];
      const p = woltSite(seen).compareRequest('mcdonalds-berlin-schlossstr', A);
      let done = false;
      void p.then(() => (done = true));
      await vi.advanceTimersByTimeAsync(4000);
      expect(done).toBe(false);
      await vi.advanceTimersByTimeAsync(1500);
      const req = await p;
      expect(req).toMatchObject({ type: 'compare', home: 'wolt', slug: 'mcdonalds-berlin-schlossstr', url: A, woltAddr: { lat: 52.46, lon: 13.32 } });
      expect('pick' in req).toBe(false);
    });

    it('passes a chosen branch through', async () => {
      const p = site.compareRequest('x', A, 'store-1');
      await vi.advanceTimersByTimeAsync(5500);
      expect(await p).toMatchObject({ home: 'wolt', slug: 'x', pick: 'store-1' });
    });
  });
});

describe('woltAddrFromAnyResource', () => {
  it('takes the latest lat/lon request on a Wolt API host', () => {
    const names = [
      'https://consumer-api.wolt.com/v1/pages/restaurants?lat=1&lon=2',
      'https://restaurant-api.wolt.com/v1/pages/front?lat=52.46&lon=13.32',
      'https://example.com/x?lat=9&lon=9',
      'https://consumer-api.wolt.com/v1/pages/restaurants?lat=abc&lon=2',
      'https://wolt.com/app.js',
    ];
    expect(woltAddrFromAnyResource(names)).toEqual({ lat: 52.46, lon: 13.32 });
  });

  it('returns null without such a request', () => {
    expect(woltAddrFromAnyResource([])).toBeNull();
    expect(woltAddrFromAnyResource(['https://consumer-api.wolt.com/v1/pages/restaurants', 'not a url'])).toBeNull();
  });
});

describe('woltListAddr', () => {
  // Seen live 2026-12-13: the page's config/notifications requests carry the city centre on every page, the
  // basket request the saved address. /<lang>/discovery lists show the saved address, city pages the centre.
  const names = [
    'https://consumer-api.wolt.com/order-xp/web/v1/pages/baskets?lat=52.468&lon=13.317',
    'https://restaurant-api.wolt.com/v2/config?lat=52.5169&lon=13.3899',
    'https://restaurant-api.wolt.com/v2/notifications?lat=52.5169&lon=13.3899',
  ];
  const cookie = 'a=1; activeLocation=%5B13.3175%2C52.4682%5D; b=2';

  it('uses the saved address cookie on /<lang>/discovery lists', () => {
    expect(woltListAddr('https://wolt.com/de/discovery', cookie, names)).toEqual({ lat: 52.4682, lon: 13.3175 });
    expect(woltListAddr('https://wolt.com/en/discovery/restaurants', 'activeLocation=[13.3175,52.4682]', names)).toEqual({ lat: 52.4682, lon: 13.3175 });
    expect(woltListAddr('https://wolt.com/de/search?q=burger&target=venues', cookie, names)).toEqual({ lat: 52.4682, lon: 13.3175 });
  });

  it('falls back to the page requests without a usable cookie', () => {
    expect(woltListAddr('https://wolt.com/de/discovery', 'activeLocation=junk', names)).toEqual({ lat: 52.5169, lon: 13.3899 });
    expect(woltListAddr('https://wolt.com/de/discovery', 'activeLocation=%5B200%2C1%5D', names)).toEqual({ lat: 52.5169, lon: 13.3899 });
    expect(woltListAddr('https://wolt.com/de/discovery', '', [])).toBeNull();
  });

  it('uses the page requests on city pages and never the basket request', () => {
    expect(woltListAddr('https://wolt.com/de/deu/berlin/search?q=burger', cookie, names)).toEqual({ lat: 52.5169, lon: 13.3899 });
    const basketLast = [names[1]!, names[0]!];
    expect(woltListAddr('https://wolt.com/de/deu/berlin', cookie, basketLast)).toEqual({ lat: 52.5169, lon: 13.3899 });
  });
});
