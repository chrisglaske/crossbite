// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { uberSite, uberStoreIdFromUrl } from '../../src/site/uber';
import { DEFAULT_SETTINGS } from '../../src/settings';

const PAGE = readFileSync('tests/fixtures/ubereats/store-page.html', 'utf8');
const DRAFTS = JSON.parse(readFileSync('tests/fixtures/ubereats/draft-orders.json', 'utf8'));
const ID = 'c8b15df2-20a5-51fe-bde0-9579301185f8';
const A = 'https://www.ubereats.com/de/store/mcdonalds-titania-palast/yLFd8iClUf694JV5MBGF-A';
const B = 'https://www.ubereats.com/de/store/other-store/AAAAAAAAAAAAAAAAAAAAAA';
const FIXTURE_LINES = [
  { name: 'McDouble® Chili Cheese', qty: 1 },
  { name: 'Cheeseburger', qty: 2 },
];

describe('uberStoreIdFromUrl', () => {
  it('decodes the short store id to the store uuid', () => {
    expect(uberStoreIdFromUrl(A)).toBe(ID);
    expect(uberStoreIdFromUrl(A.replace('/de/', '/en/'))).toBe(ID);
    expect(uberStoreIdFromUrl(`${A}?diningMode=DELIVERY&ps=1#x`)).toBe(ID);
    expect(uberStoreIdFromUrl(`${A}/`)).toBe(ID);
    expect(uberStoreIdFromUrl(B)).toBe('00000000-0000-0000-0000-000000000000');
  });

  it('returns null for section links, other pages and other hosts', () => {
    expect(uberStoreIdFromUrl('https://www.ubereats.com/de/store/mcdonalds-titania-palast/fef966de-eb95-5716-ab38-7cd7d7031dc1')).toBeNull();
    expect(uberStoreIdFromUrl('https://www.ubereats.com/de/checkout')).toBeNull();
    expect(uberStoreIdFromUrl('https://www.ubereats.com/de/feed')).toBeNull();
    expect(uberStoreIdFromUrl('https://www.ubereats.com/de/store/x/yLFd8iClUf694JV5MBGF-')).toBeNull();
    expect(uberStoreIdFromUrl('https://ubereats.com/de/store/x/yLFd8iClUf694JV5MBGF-A')).toBeNull();
    expect(uberStoreIdFromUrl('https://wolt.com/de/store/x/yLFd8iClUf694JV5MBGF-A')).toBeNull();
    expect(uberStoreIdFromUrl('not a url')).toBeNull();
  });
});

describe('uberSite', () => {
  let url: string;
  let fire: () => void;
  let calls: { url: string; init: RequestInit }[];
  let answer: () => Promise<Response>;
  const ok = (json: unknown) => async () => new Response(JSON.stringify(json), { status: 200 });

  const make = () => {
    const site = uberSite({
      doc: document,
      url: () => url,
      fetch: (u, init) => {
        calls.push({ url: String(u), init: init! });
        return answer();
      },
      pageChanges: (cb) => (fire = cb),
    });
    const changed = vi.fn();
    site.onPageChange(changed);
    return { site, changed };
  };

  beforeEach(() => {
    vi.useFakeTimers();
    document.documentElement.innerHTML = new DOMParser().parseFromString(PAGE, 'text/html').documentElement.innerHTML;
    url = A;
    calls = [];
    answer = ok(DRAFTS);
  });
  afterEach(() => vi.useRealTimers());

  it('exposes the tracking order id and the checkout total', () => {
    const { site } = make();
    expect(site.orderId('https://www.ubereats.com/de/orders/0b9e6c1a-2d3f-4a5b-8c7d-9e0f1a2b3c4d')).toBe('0b9e6c1a-2d3f-4a5b-8c7d-9e0f1a2b3c4d');
    expect(site.orderId(A)).toBeNull();
    const checkout = readFileSync('tests/fixtures/ubereats/checkout-page.html', 'utf8');
    expect(site.readCheckoutTotal(new DOMParser().parseFromString(checkout, 'text/html'))).toBe(1899);
  });

  it('is the uber app', () => {
    const { site } = make();
    expect(site.app).toBe('uber');
    expect(site.storeId(A)).toBe(ID);
    expect(site.widgetAnchor(document)).toBeNull();
  });

  it('knows its checkout page and reads its fare breakdown', () => {
    const { site } = make();
    expect(site.isCheckout('https://www.ubereats.com/de/checkout')).toBe(true);
    expect(site.isCheckout('https://www.ubereats.com/de/checkout?mod=upsell')).toBe(true);
    expect(site.isCheckout(A)).toBe(false);
    expect(site.readCheckoutFees(document)).toBeNull();
    document.documentElement.innerHTML = new DOMParser().parseFromString(readFileSync('tests/fixtures/ubereats/checkout-page.html', 'utf8'), 'text/html').documentElement.innerHTML;
    expect(site.readCheckoutFees(document)).toEqual({ subtotalCents: 1337, serviceCents: 149, smallOrderCents: 0, deliveryCents: 449, otherCents: -36, totalCents: 1899, member: true });
  });

  it('follows the page language and theme unless overridden', () => {
    const { site } = make();
    expect(site.lang(DEFAULT_SETTINGS, A)).toBe('de');
    expect(site.lang(DEFAULT_SETTINGS, A.replace('/de/', '/en/'))).toBe('en');
    expect(site.lang({ ...DEFAULT_SETTINGS, lang: 'en' }, A)).toBe('en');
    expect(site.theme({ ...DEFAULT_SETTINGS, theme: 'dark' }, document)).toBe('dark');
  });

  it('builds the compare request without the query string (no address)', async () => {
    const { site } = make();
    const pl = `${A}?diningMode=DELIVERY&pl=SECRET#x`;
    expect(await site.compareRequest(ID, pl)).toEqual({ type: 'compare', home: 'uber', storeId: ID, url: A });
    expect(await site.compareRequest(ID, pl, 'falafel-baba')).toEqual({ type: 'compare', home: 'uber', storeId: ID, url: A, pick: 'falafel-baba' });
  });

  it('waits up to 5 s for the item cards before asking', async () => {
    document.body.innerHTML = '';
    const { site } = make();
    let done = false;
    void site.compareRequest(ID, A).then(() => (done = true));
    await vi.advanceTimersByTimeAsync(4000);
    expect(done).toBe(false);
    document.body.innerHTML = '<li data-testid="store-item-x"></li>';
    await vi.advanceTimersByTimeAsync(300);
    expect(done).toBe(true);

    document.body.innerHTML = '';
    let late = false;
    void site.compareRequest(ID, A).then(() => (late = true));
    await vi.advanceTimersByTimeAsync(5300);
    expect(late).toBe(true);
  });

  it("reads the store's cart from Uber's draft orders on store entry", async () => {
    const { site, changed } = make();
    expect(site.readCart()).toBeNull(); // no draft orders read yet: the cart isn't known
    expect(site.readCartTotal()).toBeNull();
    await site.compareRequest(ID, A);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('/_p/api/getDraftOrdersByEaterUuidV1?localeCode=de');
    expect(calls[0]!.init).toMatchObject({
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json', 'x-csrf-token': 'x' },
      body: JSON.stringify({ removeAdapters: true }),
    });
    expect(site.readCart()).toEqual(FIXTURE_LINES);
    expect(site.readCartTotal()).toBe(1337);
    expect(changed).toHaveBeenCalledTimes(1); // the cart differs from the empty cache: re-fire once
  });

  it('the cart stays unknown while the draft orders cannot be read (signed out)', async () => {
    answer = async () => new Response('{}', { status: 401 });
    const { site } = make();
    await site.compareRequest(ID, A);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(1);
    expect(site.readCart()).toBeNull();
    expect(site.readCartTotal()).toBeNull();
  });

  it('a store without a draft order is a known empty cart', async () => {
    answer = ok({ data: { draftOrders: [] } });
    const { site } = make();
    await site.compareRequest(ID, A);
    await vi.advanceTimersByTimeAsync(0);
    expect(site.readCart()).toEqual([]);
  });

  it('asks in the page language', async () => {
    url = A.replace('/de/', '/en/');
    const { site } = make();
    await site.compareRequest(ID, url);
    expect(calls[0]!.url).toBe('/_p/api/getDraftOrdersByEaterUuidV1?localeCode=en');
  });

  /** Enter store A and let its first read land; returns the site with the fetch log cleared. */
  const entered = async () => {
    const m = make();
    await m.site.compareRequest(ID, A);
    await vi.advanceTimersByTimeAsync(0);
    m.changed.mockClear();
    calls = [];
    return m;
  };
  const badge = (text: string | null) => {
    const b = document.querySelector('[data-testid="view-carts-badge"]');
    if (text == null) b?.remove();
    else b!.textContent = text;
  };
  const dialog = () => {
    const d = document.createElement('div');
    d.setAttribute('role', 'dialog');
    document.body.append(d);
    return d;
  };

  it('passes page changes through at once', async () => {
    const { changed } = await entered();
    fire();
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('does not read the cart on scrolling or other page changes while the badge is unchanged', async () => {
    await entered();
    for (let i = 0; i < 20; i++) {
      document.querySelector('ul')!.append(document.createElement('li')); // lazy cards
      fire();
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(calls).toHaveLength(0);
  });

  it('reads once when the cart badge changes, and re-fires only when the cart changed', async () => {
    const { site, changed } = await entered();
    await vi.advanceTimersByTimeAsync(5000);
    badge('4');
    fire();
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(1);
    expect(changed).toHaveBeenCalledTimes(1); // same cart: only the pass-through
    fire();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls).toHaveLength(1);

    answer = ok({ data: { draftOrders: [] } });
    badge(null); // a missing badge reads as ''
    fire();
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(2);
    expect(site.readCart()).toEqual([]);
    expect(changed).toHaveBeenCalledTimes(4); // two pass-throughs, then once for the emptied cart
  });

  it('reads once when a dialog closes (item dialog, cart drawer)', async () => {
    await entered();
    await vi.advanceTimersByTimeAsync(5000);
    const d = dialog();
    fire();
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls).toHaveLength(0); // opening is no reason
    d.remove();
    fire();
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(1);
    fire();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls).toHaveLength(1);
  });

  it('reads at most every 4 s: a trigger inside the window waits for its end', async () => {
    await entered();
    await vi.advanceTimersByTimeAsync(5000);
    badge('4');
    fire();
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls).toHaveLength(1);
    badge('5');
    fire();
    badge('6');
    fire(); // still one pending read
    await vi.advanceTimersByTimeAsync(2900);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls).toHaveLength(2);
  });

  it('waits 30 s after a failed read, then reads once for the triggers in between', async () => {
    const { site } = await entered();
    await vi.advanceTimersByTimeAsync(5000);
    answer = async () => {
      throw new Error('offline');
    };
    badge('4');
    fire();
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(1);
    answer = ok(DRAFTS);
    for (const n of ['5', '6', '7']) {
      badge(n);
      fire();
      await vi.advanceTimersByTimeAsync(5000);
    }
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(14_900);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toHaveLength(2);
    expect(site.readCart()).toEqual(FIXTURE_LINES);
  });

  it('a trigger armed during a read that then fails waits for the 30 s pause', async () => {
    await entered();
    await vi.advanceTimersByTimeAsync(5000);
    let fail!: () => void;
    answer = () => new Promise<Response>((_, reject) => (fail = () => reject(new Error('offline'))));
    badge('4');
    fire();
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(1); // the read in flight
    badge('5');
    fire(); // armed for the end of the 4 s gap
    await vi.advanceTimersByTimeAsync(1000);
    fail();
    await vi.advanceTimersByTimeAsync(0);
    answer = ok(DRAFTS);
    await vi.advanceTimersByTimeAsync(29_900);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls).toHaveLength(2);
  });

  it('reads at once on entering a store, even right after a failed read', async () => {
    const { site } = await entered();
    answer = async () => new Response('nope', { status: 500 });
    badge('4');
    fire();
    await vi.advanceTimersByTimeAsync(4000);
    expect(calls).toHaveLength(1); // the deferred read failed
    answer = ok(DRAFTS);
    url = B;
    void site.compareRequest('00000000-0000-0000-0000-000000000000', B);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(2);
    url = A;
    void site.compareRequest(ID, A); // back to A, right away
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(3);
    expect(site.readCart()).toEqual(FIXTURE_LINES);
  });

  it('keeps at most one read in flight; an entry during a read runs right after it', async () => {
    const { site } = make();
    let release!: () => void;
    answer = () => new Promise<Response>((r) => (release = () => r(new Response(JSON.stringify(DRAFTS)))));
    void site.compareRequest(ID, A);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(1);
    url = B;
    void site.compareRequest('00000000-0000-0000-0000-000000000000', B);
    await vi.advanceTimersByTimeAsync(600);
    expect(calls).toHaveLength(1);
    answer = ok(DRAFTS);
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls).toHaveLength(2);
  });

  it('does not read again when only the branch is switched', async () => {
    const { site } = await entered();
    await site.compareRequest(ID, A, 'falafel-baba');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls).toHaveLength(0);
  });

  it('keeps the last cart when a read fails, without throwing', async () => {
    const { site } = await entered();
    for (const [i, bad] of [
      async () => {
        throw new Error('offline');
      },
      async () => new Response('nope', { status: 500 }),
      async () => new Response('not json', { status: 200 }),
      ok({ status: 'failure' }),
    ].entries()) {
      answer = bad;
      badge(`x${i}`);
      fire();
      await vi.advanceTimersByTimeAsync(31_000);
      expect(calls).toHaveLength(i + 1);
      expect(site.readCart()).toEqual(FIXTURE_LINES);
      expect(site.readCartTotal()).toBe(1337);
    }
  });

  it("shows another store's cart only for that store, and reads nothing off store and checkout pages", async () => {
    const { site } = await entered();
    url = B;
    expect(site.readCart()).toBeNull(); // the cache belongs to store A: B's cart isn't known yet
    expect(site.readCartTotal()).toBeNull();
    await site.compareRequest('00000000-0000-0000-0000-000000000000', B);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(1); // entry reads at once, inside the 4 s window
    expect(site.readCart()).toEqual([]);

    calls = [];
    url = 'https://www.ubereats.com/de/feed';
    badge('9');
    fire();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls).toHaveLength(0);
  });

  describe('checkout', () => {
    const CHECKOUT = 'https://www.ubereats.com/de/checkout';
    const CHECKOUT_PAGE = readFileSync('tests/fixtures/ubereats/checkout-page.html', 'utf8');
    const OTHER = '11111111-1111-1111-1111-111111111111';
    const otherDraft = (lastEditedAt: string, state = 'UNORDERED') => ({
      restaurantUUID: OTHER, state, lastEditedAt,
      shoppingCart: { items: [{ title: 'Falafel', quantity: 3 }] },
    });
    const withDrafts = (...extra: unknown[]) => ({ data: { draftOrders: [...DRAFTS.data.draftOrders, ...extra] } });
    /** Enter checkout (content asks checkoutId on every URL) and let the read land. */
    const atCheckout = async (u = CHECKOUT) => {
      const m = make();
      url = u;
      const first = m.site.checkoutId(u);
      await vi.advanceTimersByTimeAsync(0);
      return { ...m, first };
    };

    it('knows no store until the draft orders are read, reads at once on entry and re-fires once', async () => {
      const { site, changed, first } = await atCheckout();
      expect(first).toBeNull();
      expect(calls).toHaveLength(1);
      expect(calls[0]!.url).toBe('/_p/api/getDraftOrdersByEaterUuidV1?localeCode=de');
      expect(site.checkoutId(CHECKOUT)).toBe(ID);
      expect(site.checkoutId(`${CHECKOUT}?mod=magicUpsell`)).toBe(ID);
      expect(site.readCheckoutCart(document)).toEqual(FIXTURE_LINES);
      expect(changed).toHaveBeenCalledTimes(1);
      expect(calls).toHaveLength(1); // staying on checkout is not a new entry
    });

    it('is null off checkout pages', async () => {
      const { site } = await atCheckout();
      expect(site.checkoutId(A)).toBeNull();
      expect(site.checkoutId('https://www.ubereats.com/de/feed')).toBeNull();
      expect(site.checkoutId('https://www.ubereats.com/de/checkout/x')).toBeNull();
      expect(site.checkoutId('https://wolt.com/de/checkout')).toBeNull();
      url = A;
      expect(site.readCheckoutCart(document)).toBeNull();
    });

    it("picks the most recently edited unordered draft's store and cart", async () => {
      answer = ok(withDrafts(otherDraft('2026-02-01T12:00:00.000Z'), otherDraft('2027-01-01T00:00:00.000Z', 'ORDERED')));
      const { site } = await atCheckout();
      expect(site.checkoutId(CHECKOUT)).toBe(OTHER);
      expect(site.readCheckoutCart(document)).toEqual([{ name: 'Falafel', qty: 3 }]);
    });

    it('never guesses: no drafts, an unreadable answer or undated drafts mean no store', async () => {
      for (const json of [
        { data: { draftOrders: [] } },
        { status: 'failure' },
        withDrafts({ ...otherDraft('x'), lastEditedAt: undefined }),
      ]) {
        answer = ok(json);
        const { site } = await atCheckout();
        expect(site.checkoutId(CHECKOUT)).toBeNull();
        expect(site.readCheckoutCart(document)).toBeNull();
      }
    });

    it('forgets the store on leaving and reads again on the next entry', async () => {
      const { site } = await atCheckout();
      url = A;
      expect(site.checkoutId(A)).toBeNull();
      calls = [];
      answer = ok(withDrafts(otherDraft('2026-02-01T12:00:00.000Z')));
      url = CHECKOUT;
      expect(site.checkoutId(CHECKOUT)).toBeNull(); // not known again until read
      await vi.advanceTimersByTimeAsync(0);
      expect(calls).toHaveLength(1);
      expect(site.checkoutId(CHECKOUT)).toBe(OTHER);
    });

    it('re-reads at checkout when a dialog closes', async () => {
      await atCheckout();
      calls = [];
      await vi.advanceTimersByTimeAsync(5000);
      const d = dialog();
      fire();
      d.remove();
      fire();
      await vi.advanceTimersByTimeAsync(0);
      expect(calls).toHaveLength(1);
    });

    it("anchors the note right after the summary card's place-order button", () => {
      document.documentElement.innerHTML = new DOMParser().parseFromString(CHECKOUT_PAGE, 'text/html').documentElement.innerHTML;
      const { site } = make();
      const buttons = document.querySelectorAll('[data-testid="place-order-btn"]');
      expect(buttons).toHaveLength(2);
      expect(site.checkoutAnchor(document)).toBe(buttons[1]);
      expect(site.checkoutPlace).toBe('after');
    });

    it("reads the store name from the summary card's store header", () => {
      document.documentElement.innerHTML = new DOMParser().parseFromString(CHECKOUT_PAGE, 'text/html').documentElement.innerHTML;
      expect(make().site.checkoutStoreName!(document)).toBe("McDonald's Titania Palast");
    });

    it('reads no store name without the summary card or its store header', () => {
      document.body.innerHTML = '<button data-testid="place-order-btn"></button>';
      expect(make().site.checkoutStoreName!(document)).toBeNull();
      document.documentElement.innerHTML = new DOMParser().parseFromString(CHECKOUT_PAGE, 'text/html').documentElement.innerHTML;
      const anchor = make().site.checkoutAnchor(document)!;
      for (const a of anchor.closest('div:has([data-testid="cart-summary-panel"])')!.querySelectorAll('a')) a.remove();
      expect(make().site.checkoutStoreName!(document)).toBeNull();
    });

    it('has no anchor without the summary card', () => {
      document.body.innerHTML = '<button data-testid="place-order-btn"></button>';
      expect(make().site.checkoutAnchor(document)).toBeNull();
    });
  });

  it('reads the item cards', () => {
    const { site } = make();
    const cards = site.cards(document);
    expect(cards).toHaveLength(10);
    expect(cards[0]!.name).toBe('Big Mac®');
    expect(cards.every((c) => c.anchor != null)).toBe(true);
  });

  it('treats any shown dialog as open', () => {
    const { site } = make();
    expect(site.dialogOpen(document)).toBe(false);
    const d = document.createElement('div');
    d.setAttribute('role', 'dialog');
    document.body.append(d);
    expect(site.dialogOpen(document)).toBe(true);
    d.setAttribute('aria-hidden', 'true');
    expect(site.dialogOpen(document)).toBe(false);
    d.removeAttribute('aria-hidden');
    d.hidden = true;
    expect(site.dialogOpen(document)).toBe(false);
  });
});
