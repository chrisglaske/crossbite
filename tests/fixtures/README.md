# API fixtures

Captured 2026-12-08 in Berlin. Coordinates used for public requests: 52.4635, 13.3265 (Schloßstraße, Steglitz), never a home address.
Test pair: Wolt `mcdonalds-berlin-schlossstr` and Uber Eats "McDonald's Titania Palast" are the same branch (Schloßstraße 4-5).

## Wolt (public, no login)

| File | Request |
|---|---|
| `wolt/static-<slug>.json` | `GET https://consumer-api.wolt.com/order-xp/web/v1/pages/venue/slug/{slug}/static` (follow redirects) |
| `wolt/dynamic-<slug>-anon.json` | `GET https://consumer-api.wolt.com/order-xp/web/v1/venue/slug/{slug}/dynamic/?lat=&lon=&selected_delivery_method=homedelivery` (trailing slash required, otherwise 404) |
| `wolt/assortment-<slug>.json` | `GET https://consumer-api.wolt.com/consumer-api/consumer-assortment/v1/venues/slug/{slug}/assortment` (trimmed to the item fields below) |
| `wolt/venue-header-member.html` | Venue page header DOM, signed in with Wolt+ |
| `wolt/checkout.html` | Checkout page order list (`OrderItemsList`), signed in, captured 2026-12-11; classes, images and most attributes stripped; keeps data-test-id (incl. public menu item ids); no address or personal data |
| `wolt/checkout-summary.html` | Checkout page Summary card (fees, `PricePickerTotalRow`, `SendOrderButton`), captured 2026-12-11; classes, images and most attributes stripped; no address or payment details |
| `wolt/restaurants-list.json` | `GET https://consumer-api.wolt.com/v1/pages/restaurants?lat=52.4566&lon=13.3197`, public, no login, 2026-12-13 (Sunday 11:00). Trimmed from 833 to 9 venues (McDonald's Schloßstraße + 2 other McDonald's, open, out of range, closed incl. Falafel Baba); images and preview items dropped. No fee or deal fields in the anonymous list; `promotions` empty for every venue |
| `wolt/discovery-cards.html` | Real card DOM from `https://wolt.com/en/discovery` and the in-app "see all" and category pages, signed in, captured 2026-12-13 (Sunday 13:40); classes, images, styles and most attributes stripped, data-test-ids kept, no address or personal data. Holds: a promo tile (no title, no meta row; must be skipped), three carousel cards (`li` > `[data-variant=responsive]`: aria-hidden image link + title link with `[data-test-id=venue-title]`, a rating · time · fee row, then a deal line or, when closed, "Opens tomorrow 10:00 AM · Schedule now"), two `ul[data-test-id=VenueVerticalListGrid]` cards (`a[data-test-id="venueCard.<slug>"]`, "Sponsored" and an advertising button that are not deals), and one category row card (`a[data-test-id^=VenueWindowShoppingCarousel]` holding `h3[data-test-id=configurable-compact-venue-info-card-title]`, an `h4` with fee / distance / time / rating, and a deal span) followed by a menu-item carousel |
| `wolt/search-cards.html` | Real search card from `/en/deu/berlin/search?q=burger`, 2026-12-13, stripped as above: `[data-testid=store-card-container]` with a hero dish line (not a deal), name, rating · distance · time · fee, an offer pill `[data-testid^="offer:"]` and an empty overlay link `a[data-store-card-link][aria-label=<name>]` in a sibling box |

Where `Venue` fields live:
- id, name, brand, address: static `venue.id`, `venue.name`, `venue.brand_name` (null for non-chains such as Falafel Baba; then fall back to the name), `venue.address`
- lat/lon: static `venue_raw.location.coordinates` = `[lon, lat]`
- items: assortment `items[]` → `id`, `name`, `price` (cents), `original_price` (cents or null), `disabled_info` (non-null = unavailable), `is_wolt_plus_only`
- promotions: dynamic `venue.banners[type=discount].discount` → `formatted_text`, `show_wolt_plus` (true = Wolt+ only)
- delivery fee: dynamic `venue.header.delivery_method_statuses[delivery_method=DELIVERY].metadata[meaning=DELIVERY_FEE].value` (text like `€1.29`); min order: dynamic `order_minimum` (cents)
- eta: dynamic `venue.delivery_configs[method=homedelivery].estimate.min/max` (minutes), fallback `venue_raw.preestimate_total`
- small-order threshold: dynamic `venue_raw.delivery_specs.order_minimum_no_surcharge` (cents)
- non-member service-fee tiers (inferred): dynamic `venue_raw.delivery_specs.delivery_pricing.price_ranges`, fee = `a + b × subtotal` for `min ≤ subtotal < max`, `max: 0` = open-ended

Membership (Wolt+): not in the public API (`show_wolt_plus` is always false without login). Decision: never use the Wolt login token. The content script reads the page instead: `[data-test-id="venue-content-header.root"] img[alt="Wolt+"]` present = Wolt+ applies; the fee button text in the header (`0 € - 1,29 €`) is what Wolt shows the signed-in user. Limitation: unverified whether the pill also shows for non-members.

## Uber Eats (user's browser session)

All calls: `POST https://www.ubereats.com/_p/api/<name>?localeCode=de`, headers `content-type: application/json`, `x-csrf-token: x`, `credentials: 'include'`. Cloudflare blocks these outside the browser.

| File | Request |
|---|---|
| `ubereats/search-mcdonalds.json` | `getSearchFeedV1`, body `{"userQuery":"McDonald's","date":"","startTime":0,"endTime":0,"sortAndFilters":[],"vertical":"ALL","searchSource":"SEARCH_SUGGESTION","displayType":"SEARCH_RESULTS","searchType":"GLOBAL_SEARCH","keyName":"","cacheKey":"","recaptchaToken":""}` — trimmed to 4 stores |
| `ubereats/search-signed-out.json` | same, without cookies — trimmed |
| `ubereats/store-titania-palast.json` | `getStoreV1`, body `{"storeUuid":"…","diningMode":"DELIVERY","time":{"asap":true},"cbType":"EATER_ENDORSED"}` — trimmed to 66 items in one section, uuids shortened |
| `ubereats/store-eta.json` | `getStoreV1` fields read from the server-rendered store page on 2026-12-11: `etaRange`, `fareInfo` only |
| `ubereats/location-cookie.json` | shape of the `uev2.loc` cookie value (URL-encoded JSON); address synthetic |
| `ubereats/feed.json` | Real `POST /_p/api/getFeedV1?localeCode=de` first page, signed in, Berlin-Steglitz, 2026-12-13 (Sunday 13:40), read-only. Trimmed to 2 carousels ("Geschäfte in deiner Nähe" with a pharmacy and a closed restaurant, `analyticsLabel FEATURED_STORES`; "Die beliebtesten Angebote") and 6 `REGULAR_STORE` items, plus dividers and the section header; images, favorites, `cacheKey` (encodes the address), tracking ids and promotion uuids removed. `data.meta {offset: 133, hasMore: true}` |
| `ubereats/feed-late-page.json` | Real `getFeedV1` page 4 (de-en locale), same session and trimming: three "Currently unavailable" stores, all `isOrderable: false` without `etdInfo`; `data.meta {offset: 375, hasMore: true}` |
| `ubereats/feed-cards.html` | Real feed card DOM from `https://www.ubereats.com/de-en/feed`, 2026-12-13, stripped like the Wolt cards (except the icon in the Uber One "€0 Delivery Fee" lines, kept as `<img alt="">`: it tells them from a plain free fee); store hrefs made absolute and stripped of `pl=` (encodes the address). Holds the "Stores near you" carousel (shops, see-all link `FeaturedStoresSeeAllPlugin`; must be skipped), the "Most popular deals" carousel (`li[data-testid=carousel-slide]`) and five grid cards (`div[data-testid=store-card]` > `a[data-testid=store-card]` with the `h3` name, then a body of media (picture, deal ribbon, optional "Pick it up" figcaption) and info (fee line with an aria-hidden duplicate, rating · "59 min" ETA, optional tag such as "Great value")): free, "Delivery fee is 4,49 €.", "No Fee", pickup only, currently unavailable |

Where fields live:
- search: `data.feedItems[type=REGULAR_STORE].store` → `storeUuid`, `title.text`, `actionUrl` (path), `mapMarker.latitude/longitude`. Search is location-aware: only branches delivering to the session address come back.
- store: `data.uuid`, `title`, `slug`, `location.latitude/longitude/streetAddress`, brand `parentChain.name`
- items: `data.catalogSectionsMap[*][*].payload.standardItemsPayload.catalogItems[]` → `uuid`, `title`, `price` (cents), `isSoldOut`, `isAvailable`, `itemPromotion` (`type: buyXGetYItemPromotion` with buy/get quantities = 2-for-1). Items repeat across sections: dedupe by uuid.
- store deals: search `signposts[].text` (e.g. `2 für 1 Deal`, `30% Rabatt auf ausgewählte Artikel`); `hasStorePromotion`
- delivery fee: members see `meta[badgeType=MembershipBenefit]` (`badgeDataWithFallback.membership.originalDeliveryFee`, e.g. `3,49 €`); non-members see `meta[badgeType=FARE].text` (e.g. `1,00 € Liefergebühr`). Store: `modalityInfo.modalityOptions[diningMode=DELIVERY].priceTitleRichText` text (`0 € Liefergebühr für 15 € oder mehr`).

Membership (Uber One): store `eatsPassExclusionBadge.badgeDataWithFallback.membership.brandingType === 'UBER_ONE'`, or search meta `badgeType: MembershipBenefit`.

Session location: `uev2.loc` cookie on www.ubereats.com (read via `chrome.cookies`, needs the `cookies` permission) → `latitude`, `longitude`, `address.eaterFormattedAddress`. Without a session Uber Eats does NOT fail: search falls back to an IP-based location (Hellersdorf in the signed-out fixture). So "no Uber Eats address" = missing `uev2.loc` cookie.

## Synthetic

| File | Contents |
|---|---|
| `orders/urls.json` | Order tracking URLs and non-tracking look-alikes for both apps, built by hand from the apps' route patterns; ids invented, no personal data, nothing captured |

## Restaurant list badges: live findings (2026-12-13)

Captured in a signed-in Chrome tab by reading network requests only; nothing was ordered or changed.

- Feed request: `POST /_p/api/getFeedV1?localeCode=de`. The page sends `cacheKey`, `feedSessionCount`, `userQuery` and empty fields; the minimal body `{"pageInfo":{"offset":0,"pageSize":80}}` returns the same first page (location comes from the cookies). Next pages: `pageInfo.offset` = the previous `data.meta.offset`. The name passes the client's read-only allowlist.
- Response: `data.feedItems[]` of `REGULAR_STORE` (`.store`), `REGULAR_CAROUSEL` (`.carousel.stores[]`), `DIVIDER`, `SECTION_HEADER`, `MARKUP_TEXT`; paging in `data.meta {offset, hasMore}`.
- Store: `storeUuid`, `title.text`, `actionUrl`, `mapMarker`, `meta[]` (`MembershipBenefit` "0 € Liefergebühr", `FARE` "2,00 € Liefergebühr", `ETD` "59 Min." = low end only, `CLOSED`, `EXCLUSIVE_STORE`, `NEW_STORE`, `DISTANCE`), `signposts[].text` (deals, sometimes with a leading space).
- `tracking.storePayload`: `isOrderable` (false = not delivering now), `storeAvailablityState` (`NOT_ACCEPTING_ORDERS` even for open stores, so it is not used; also `STORE_CLOSED`, `TOO_FAR_TO_DELIVER`, `NO_COURIERS_NEARBY`), `etdInfo.dropoffETARange {min, max}` (the time range used).
- Closed and unavailable stores are listed (the unavailable ones on the last pages), so a feed read to `hasMore: false` is complete. `hasMore` was still true after 5 pages (offset 375).
- No shop field (`verticalType` is always `UNKNOWN`); the shops carousel is recognisable by `FEATURED_STORES` / its see-all link.
- Wolt list pages: `/en/discovery`, `/en/discovery/<section>`, `/en/discovery/stores/category/restaurants`, `/<lang>/<country>/<city>/search?q=`; shop sections contain `grocer`/`retail`; shops link to `/venue/`, restaurants to `/restaurant/`.
- No app button sits at the bottom right on either list page (desktop, 1386×754), so the chip stays there.
