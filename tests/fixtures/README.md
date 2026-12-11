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

Where `Venue` fields live:
- id, name, brand, address: static `venue.id`, `venue.name`, `venue.brand_name` (null for non-chains such as Falafel Baba; then fall back to the name), `venue.address`
- lat/lon: static `venue_raw.location.coordinates` = `[lon, lat]`
- items: assortment `items[]` → `id`, `name`, `price` (cents), `original_price` (cents or null), `disabled_info` (non-null = unavailable), `is_wolt_plus_only`
- promotions: dynamic `venue.banners[type=discount].discount` → `formatted_text`, `show_wolt_plus` (true = Wolt+ only)
- delivery fee: dynamic `venue.header.delivery_method_statuses[delivery_method=DELIVERY].metadata[meaning=DELIVERY_FEE].value` (text like `€1.29`); min order: dynamic `order_minimum` (cents)

Membership (Wolt+): not in the public API (`show_wolt_plus` is always false without login). Decision: never use the Wolt login token. The content script reads the page instead: `[data-test-id="venue-content-header.root"] img[alt="Wolt+"]` present = Wolt+ applies; the fee button text in the header (`0 € - 1,29 €`) is what Wolt shows the signed-in user. Limitation: unverified whether the pill also shows for non-members.

## Uber Eats (user's browser session)

All calls: `POST https://www.ubereats.com/_p/api/<name>?localeCode=de`, headers `content-type: application/json`, `x-csrf-token: x`, `credentials: 'include'`. Cloudflare blocks these outside the browser.

| File | Request |
|---|---|
| `ubereats/search-mcdonalds.json` | `getSearchFeedV1`, body `{"userQuery":"McDonald's","date":"","startTime":0,"endTime":0,"sortAndFilters":[],"vertical":"ALL","searchSource":"SEARCH_SUGGESTION","displayType":"SEARCH_RESULTS","searchType":"GLOBAL_SEARCH","keyName":"","cacheKey":"","recaptchaToken":""}` — trimmed to 4 stores |
| `ubereats/search-signed-out.json` | same, without cookies — trimmed |
| `ubereats/store-titania-palast.json` | `getStoreV1`, body `{"storeUuid":"…","diningMode":"DELIVERY","time":{"asap":true},"cbType":"EATER_ENDORSED"}` — trimmed to 66 items in one section, uuids shortened |
| `ubereats/location-cookie.json` | shape of the `uev2.loc` cookie value (URL-encoded JSON); address synthetic |

Where fields live:
- search: `data.feedItems[type=REGULAR_STORE].store` → `storeUuid`, `title.text`, `actionUrl` (path), `mapMarker.latitude/longitude`. Search is location-aware: only branches delivering to the session address come back.
- store: `data.uuid`, `title`, `slug`, `location.latitude/longitude/streetAddress`, brand `parentChain.name`
- items: `data.catalogSectionsMap[*][*].payload.standardItemsPayload.catalogItems[]` → `uuid`, `title`, `price` (cents), `isSoldOut`, `isAvailable`, `itemPromotion` (`type: buyXGetYItemPromotion` with buy/get quantities = 2-for-1). Items repeat across sections: dedupe by uuid.
- store deals: search `signposts[].text` (e.g. `2 für 1 Deal`, `30% Rabatt auf ausgewählte Artikel`); `hasStorePromotion`
- delivery fee: members see `meta[badgeType=MembershipBenefit]` (`badgeDataWithFallback.membership.originalDeliveryFee`, e.g. `3,49 €`); non-members see `meta[badgeType=FARE].text` (e.g. `1,00 € Liefergebühr`). Store: `modalityInfo.modalityOptions[diningMode=DELIVERY].priceTitleRichText` text (`0 € Liefergebühr für 15 € oder mehr`).

Membership (Uber One): store `eatsPassExclusionBadge.badgeDataWithFallback.membership.brandingType === 'UBER_ONE'`, or search meta `badgeType: MembershipBenefit`.

Session location: `uev2.loc` cookie on www.ubereats.com (read via `chrome.cookies`, needs the `cookies` permission) → `latitude`, `longitude`, `address.eaterFormattedAddress`. Without a session Uber Eats does NOT fail: search falls back to an IP-based location (Hellersdorf in the signed-out fixture). So "no Uber Eats address" = missing `uev2.loc` cookie.
