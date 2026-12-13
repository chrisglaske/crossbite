# Limits

Everything Crossbite doesn't do, or does only partly. The most important ones are in the [README](../README.md#limits).

## Prices and fees

- Totals are items, deals, delivery, service and small-order fees, with the single best cart deal you've
  reached taken off. Tips, credits (such as Uber One credits) and promo codes are not included. Fees are
  estimates ("≈") until Crossbite has seen them at a checkout of a similar size, and a fee change by an app
  shows up only after your next checkout there. Fees are learned per app, not per restaurant: a fee seen at
  one restaurant's checkout is used for every restaurant on that app, so a restaurant that charges a different
  service fee can show a wrong figure without "≈". When the delivery fee isn't known or an item isn't on
  both apps, the widget compares items and deals only. When a delivery fee is a range ("0 € - 1,29 €"), the
  totals are ranges too, and the verdict says "up to" or "Too close to call".
- Crossbite learns fees only from delivery checkouts whose lines add up to the total: a tip or an unknown
  extra fee on the bill means nothing is learned from that visit.
- Delivery times are the apps' own estimates.
- With Wolt+, delivery counts as €0 once your order reaches Wolt's free-delivery threshold. Crossbite guesses
  €0 from €12 and shows "≈". Your Wolt+ checkouts refine that: €0 delivery at €12 or more makes it exact for
  orders that size or bigger (a smaller €0 checkout, maybe a restaurant promo, still counts as "≈"), and
  paying delivery at €12 or more stops the guess. Orders no bigger than one where you paid delivery use
  Wolt's own fee. A restaurant's own "free delivery from €X" wins over all of this. Uber One's threshold is
  only learned from checkouts.
- On Uber Eats pages, Crossbite knows you have Wolt+ only from your last Wolt visit and uses the same rule there;
  below €12 it counts Wolt's regular delivery fee for your address, marked "≈". Before your first Wolt visit it
  uses Wolt's regular delivery fee.
- Add-ons and item options are not priced.
- Drink deposits (Pfand) are counted only when Crossbite can tell Wolt's price includes them the way Uber Eats' does.
- Wolt+ member-only deals count only when you have Wolt+.
- Uber Eats 2-for-1 is assumed to charge like Wolt's (pay for 1 of every 2); this hasn't been checked at
  checkout.

## Savings and starred restaurants

- Starred restaurants' deals in the Crossbite panel are only as fresh as your last visit to that restaurant on
  either app; Crossbite doesn't check them in the background. You can star up to 50 restaurants, and only
  restaurants Crossbite found on both apps.
- Savings count only orders whose cart Crossbite compared first, in the same browser. The saving is
  Crossbite's comparison at the time (fees as estimated then; tips not included), not a figure from the apps.
  Cancelled or refunded orders stay counted until you remove them in **Your savings**.
- An order is counted only when its tracking page opens within 45 minutes after the checkout page last
  changed, so paying much later isn't counted. Opening another checkout on the same app whose cart Crossbite
  didn't compare (or changing the cart on the checkout page) forgets the earlier one. A tracking page you open by
  hand within those 45 minutes could still be counted for the last checkout. Group orders aren't counted.
- Spotting placed orders hasn't been checked on real orders yet: it's built from how both apps' pages work
  and tested on sample pages. If an order doesn't show up, please open an issue.

## Badges on restaurant lists

- Badges on restaurant lists compare restaurants only: deals, delivery fee and delivery time, never menus or
  item prices (those show on the restaurant page). Wolt doesn't share delivery fees or deals in its public
  restaurant list, so on Uber Eats the Wolt side is mostly whether it's open and how long delivery takes, plus
  fees for restaurants you compared in the last 10 minutes.
- "Only on Wolt" / "Only on Uber Eats" shows only when Crossbite saw the other app's whole list. Uber Eats'
  feed is read up to 6 pages and in a city it is usually longer, so Wolt pages rarely say "Only on Wolt"; a
  restaurant Crossbite can't find on Uber Eats there gets no badge. Wolt pages also never say it when your Uber
  Eats delivery address is more than about 1 km from your Wolt one.
- Wolt's city pages (wolt.com/…/deu/berlin/…, with the city name instead of your address at the top) list
  restaurants around the city centre, so restaurants there that Uber Eats doesn't deliver to you get no badge.
  Pick your address on Wolt to get badges for your area.
- On Uber Eats, "Only on Uber Eats" shows only for restaurants in your Uber Eats feed. Uber Eats doesn't mark
  shops, and Crossbite reads Wolt's restaurants only, so a store that isn't in the feed (for example from a
  search) or that is in the "Stores near you" row gets no such badge. That row gets no badges at all, and
  shops on Wolt get no badge either. Elsewhere in the feed, Crossbite spots shops by their name (pharmacies,
  supermarkets, Späti and the like) or Uber's "items on sale" tag; a shop with a name like a restaurant's may
  still get one.
- Chains are matched by name and distance: the nearest branch that delivers now, or the one you picked in the
  widget or starred. If that branch isn't in the other app's list, that card gets no badge. Badges pause for a
  few minutes when an app says it's busy. "Free delivery from €X" and Uber One's "€0 delivery fee" count as
  unknown, not free, since both depend on the order size. Wolt+ and Uber One deals count only if you're a
  member. Uber Eats deal labels are shown as Uber Eats words them, in the page's language. On English pages a
  card whose deal Uber Eats' list doesn't show gets no deal text rather than a German one.
- Uber Eats cards show only the start of the delivery time ("30 min"), so on Uber Eats pages Crossbite uses
  the time range from the feed, and a restaurant that isn't in the feed gets no "faster" or "better" badge
  for time.

## Sites, languages and breakage

- Wolt and Uber Eats are read in German and English.
- Crossbite works with the German Wolt and Uber Eats sites; the Wolt links it builds point to Wolt Germany.
- Crossbite relies on Uber Eats' internal web endpoints and on both apps' page structure. Either can change
  without notice; the widget then says the extension may need an update. If something looks off, open
  Crossbite's settings and look at **Is Crossbite working?**; **Copy report for GitHub** gives you a report to
  paste into an issue.
