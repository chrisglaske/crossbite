<p align="center">
  <img src="assets/crossbite.svg" alt="Crossbite logo" width="112" height="112">
</p>

<h1 align="center">Crossbite</h1>

<p align="center">
  <strong>Cross-check every bite: Wolt vs Uber Eats, item by item, from either app.</strong>
</p>

<p align="center">
  <a href="https://github.com/chrisglaske/crossbite/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/chrisglaske/crossbite?color=FFD23F&labelColor=1B1D2A&label=download&cacheSeconds=3600"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-FFD23F?labelColor=1B1D2A"></a>
  <img alt="Chrome extension" src="https://img.shields.io/badge/Chrome-extension-FFD23F?labelColor=1B1D2A&logo=googlechrome&logoColor=white">
</p>

<p align="center">
  <a href="https://github.com/chrisglaske/crossbite/releases/latest"><strong>Download</strong></a> ·
  <a href="#install-in-a-minute">Install</a> ·
  <a href="#what-you-get">What you get</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="#limits">Limits</a>
</p>

<p align="center">
  <img src="assets/screenshots/menu-and-widget.png" alt="The PIA Beef Kebab menu on Wolt in dark mode. Crossbite tags put the Uber Eats price next to each Wolt price: Döner im Brot €9.90 on Wolt against €13.90 on Uber Eats, Dürüm-Döner €8.72 with Wolt's 20% off against €10.90, Döner-Bowl €13.52 with 20% off against €19.90, a few items the same and Soßenbrot not on Uber Eats. The Crossbite card at the right sums up the menu: 10 items cheaper on Wolt, Wolt faster at 70–80 min against Uber Eats' 85–117 min" width="900">
</p>

Crossbite is a Chrome extension for people who order on Wolt and Uber Eats and wonder which one is cheaper.
Open a restaurant on either app and Crossbite finds the same restaurant on the other one. It puts the other
app's price next to every item and tells you which app is cheaper for the order in your cart, with each app's
deals, delivery and service fees taken into account. On restaurant lists, a small badge on each restaurant says
what's better on the other app. The Crossbite panel in Chrome's toolbar keeps the restaurants you starred and what
you've saved by ordering on the cheaper app.

> Unofficial, and not affiliated with Wolt or Uber. See the [Disclaimer](#disclaimer).

## Install in a minute

Crossbite isn't in the Chrome Web Store, so you install it from this page.

> **1.0 is a pre-release for now.** This page describes Crossbite 1.0. Until it's promoted, **Latest** (and the
> download links here) still point to 0.3.0. To get 1.0, download `crossbite-v1.0.0.zip` from the
> [v1.0.0 release](https://github.com/chrisglaske/crossbite/releases/tag/v1.0.0) instead. Crossbite 0.3.0 doesn't
> show its **↑** for a pre-release, so update from 0.3.0 by hand, as described for 0.2.0 under [Updating](#updating).

1. **Download** `crossbite-v….zip` from the [latest release](https://github.com/chrisglaske/crossbite/releases/latest)
   and unzip it. You get a folder called `crossbite`.
2. In Chrome, open **`chrome://extensions`** and turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick the `crossbite` folder.
4. The Crossbite welcome page opens. Check its two ticks: you need to be **signed in to Uber Eats** and have a
   **delivery address** set there. The ticks update live while you fix them.

Then click **Try it on Wolt**, or just open any restaurant on [wolt.com](https://wolt.com) or
[ubereats.com](https://www.ubereats.com).

Keep the `crossbite` folder where it is: Chrome loads the extension from it.

## What you get

### A price tag on every item

Next to each price, Crossbite shows the other app's price and deal: the Uber Eats price on Wolt, the Wolt
price on Uber Eats. The colours always mean the same app:

- 🟢 **Green**: cheaper on Uber Eats
- 🔵 **Blue**: cheaper on Wolt
- ⚪ **Grey**: same price, or "≈ …?" when the match is unsure
- **Not on Uber Eats** / **Not on Wolt**: the other app doesn't sell it
- **Can't check on Wolt** (on Uber Eats pages): Wolt shared only part of its menu, so Crossbite can't tell
  whether Wolt sells it

Deals count, on both sides: "20% off", "2-for-1", Wolt campaigns that only show a name on the card, and the
drink deposit (Pfand) Wolt lists separately.

### Which app is cheaper for your order

A small widget at the bottom right opens into a card:

- **The verdict first**: one line says which app is cheaper for your current cart, everything included, such
  as "Wolt is €2.29 cheaper" (or "Same price", "About the same on both" when fees are estimates, "Uber Eats is
  up to €1.29 cheaper" or "Too close to call" when a delivery fee is a range). The line above it says whether
  that's the whole order or items and deals only.
- **Delivery times**: both apps' estimates side by side, with "Faster" on the quicker one.
- **One row per cost**: items, deals, delivery, service fee, small-order fee and the total on each app, with
  the cheaper total highlighted. Rows that are zero on both apps are left out (delivery always shows). Click
  the items row to see every item on both apps. Fees Crossbite hasn't seen at a checkout yet show as "≈"
  (about), and the verdict then says "about". Each time you open a checkout on Wolt or Uber Eats, Crossbite
  reads the fee lines there (it never orders or changes anything), and its totals become exact for similar
  order sizes.
- **How sure**: "Exact for 3 of 3 items" with a small meter. A match Crossbite isn't sure about ("not sure
  about Big Mac") or an item the other app doesn't sell lowers it, by name.
- **Open on Uber Eats** / **Open on Wolt**: jumps to the same restaurant there. It shows unless you're already
  on the cheaper app; then a quiet "You're on the cheaper app" shows instead.
- **Filters**: show only what's cheaper on Uber Eats, cheaper on Wolt, or missing on the other app. The rest
  fades out; nothing is hidden.
- **Details**: the small print, closed until you open it. Which branch of the chain it compared with and how
  far away it is: Crossbite picks the nearest one that delivers to you; when there are several, **Change**
  lists them and remembers your pick for that restaurant, in both directions. Also Wolt's cart deals ("Add
  €5.80 more for 20% off"), the deals applied, your memberships, and how the fees were worked out.
- **☆ Star**: next to the collapse button. Star a restaurant to keep an eye on its deals in the
  [Crossbite panel](#the-crossbite-panel); ★ shows it's starred, on both apps. A star also keeps the restaurant
  paired with the branch it showed when you starred it, on both apps and in the list badges (a branch you picked
  with **Change** still wins). Click it again to remove the star.

With nothing in your cart, the card sums up the menu instead, such as "On this menu: 10 cheaper on Wolt", with
both apps' delivery times and delivery fees.

On an Uber Eats restaurant that isn't on Wolt nearby, the widget stays a small "Not on Wolt" pill.

Collapse it into a pill and it stays collapsed on the next restaurant. The pill opens by itself once when you add
your first item; a cart left over from an earlier visit doesn't open it.

**At checkout**, on both apps: a small note says whether the same cart was cheaper on the other app when you
left the menu, and by how much, with a link to the same restaurant there; or that you're ordering on the
cheaper app. It only shows while the checkout cart still matches, and ✕ hides it for that cart.

**Counting your savings**: when you order after Crossbite compared your cart, Crossbite counts the order once
the app's order tracking page opens after checkout. It notes what you paid and what the same cart would have
cost on the other app, from the last comparison for that cart. Ordering on the pricier app counts against your
total, so the figure stays honest. Each order is counted only once.

### Badges on restaurant lists

<img src="assets/screenshots/list-badges.png" alt="Wolt's Recommended for you list in dark mode. Crossbite badges read Better on Wolt on Falafel Baba and Koco Chicken and Uber Eats: 10 min faster on Sushi Yana, and a Better on Uber Eats (1) button sits at the bottom right" width="400" align="right">

On Wolt's restaurant lists (the city page, discovery, category and search pages) and on Uber Eats' feed, search and category
pages, each restaurant card gets one badge with the most useful thing about the other app. Each badge names the
app it is about and shows that app's mark (the examples are from a Wolt page):

- **Uber Eats deal: …**: the other app has a deal (in that app's own words) and this one has none.
- **Uber Eats: free delivery** / **Uber Eats: delivery €0.80 less**: delivery costs at least 50 cents less on the other app.
- **Uber Eats: 15 min faster**: the other app's delivery estimate is at least 10 minutes shorter.
- **Better on Wolt**: the app you're on has the deal, the cheaper delivery or the shorter wait.
- **Same on Wolt** / **Same on Uber Eats**: delivery fee, time and deals match closely enough.
- **Also on Wolt** / **Also on Uber Eats**: it's there too, but Crossbite can't tell which app is better.
- **Closed on Wolt now** / **Closed on Uber Eats now**: the other app has it, but it isn't delivering right now.
- **Only on Wolt** / **Only on Uber Eats**: the other app doesn't have this restaurant near you.

A button at the bottom right, **Better on Uber Eats (3)** (or **Better on Wolt**), fades every restaurant that
isn't better on the other app; press it again to bring them back. Nothing is hidden. The number counts restaurants,
so one that shows up in several rows counts once. The button steps aside while you scroll.

Only restaurants you scroll past are looked up, and only from each app's restaurant list for your area, never
their menus. Answers are reused for 10 minutes. Badges for restaurants on both apps show as soon as the first part of
the Uber Eats feed is in; **Only on …** waits until Crossbite has read the rest, a few seconds later.

<br clear="right">

### The Crossbite panel

<img src="assets/screenshots/panel.png" alt="The Crossbite panel in dark mode: This tab shows McDonald's Berlin Schloßstraße on Wolt, about the same on both apps, Wolt 25–35 min and Uber Eats 61–90 min; Saved with Crossbite shows €9.80 over 4 orders; Your restaurants lists the starred McDonald's with one item deal on each app" width="260" align="right">

Click the Crossbite icon in Chrome's toolbar to open the Crossbite panel. It speaks the language of the Wolt or
Uber Eats tab you're on (elsewhere, the language of your last Wolt visit), unless you picked one in the settings.

- **This tab**: on a Wolt or Uber Eats restaurant, the same verdict and delivery times as the card on the page.
  Anywhere else it tells you what to open; on a Wolt or Uber Eats tab that was open before Crossbite was
  installed or reloaded, it asks you to reload that tab.
- **Saved with Crossbite**: how much you've saved in total since your first counted order (or that you paid
  more, when orders on the pricier app outweigh it), with how many orders and how many of them were on the
  cheaper app. **See all** opens **Your savings** in the settings. Before the first counted order it says how to get started.
- **Your restaurants**: the restaurants you starred with ☆ in the card (up to 50), newest visit first. Each shows
  its deals on Wolt and on Uber Eats, such as "20% off from €15", "2 item deals" or "Free delivery", as
  Crossbite last saw them, with "Seen today" or "Seen 3 days ago". Click **Wolt** or **Uber Eats** to open the
  restaurant there, or **Remove** to drop it.
- **Update**: when a new Crossbite version is out, this shows first (see [Updating](#updating)).
- **⚙ Settings**: the gear at the top right opens Crossbite's settings.

<br clear="right">

### Settings

<img src="assets/screenshots/settings.png" alt="The top of Crossbite's settings page in dark mode: Setup with both checks done and a Try it on Wolt button; Your savings with four sample orders, a bar per month and Export CSV and Forget everything buttons; and Is Crossbite working? with all eight checks" width="260" align="right">

Open them from the **⚙** gear at the top right of the Crossbite panel. The same page opens as a welcome page
when you install Crossbite. From top to bottom:

- **Setup**: two ticks, signed in to Uber Eats and a delivery address set there, which update live while you fix
  them, and **Try it on Wolt**.
- **Your savings**: the orders Crossbite counted. A total, one bar per month for the last 12 months (months
  where you paid extra go left, in red), and the orders, newest first, 20 at a time: date, restaurant, app,
  what you paid and what you saved or paid extra ("≈" when the fees were estimated, "items only" when the
  comparison left the fees out). **Remove** drops a single order (say one you cancelled). **Export CSV** saves
  them as a spreadsheet file in the page's language (the German one uses semicolons and decimal commas, as
  German spreadsheet apps expect). **Forget everything** deletes them all after you confirm on the page.
- **Is Crossbite working?**: checks, when you open the page or click **Check again**, that Crossbite can read
  Wolt menus, that you're signed in to Uber Eats with a delivery address, that it can read your Uber Eats cart,
  and how the last comparison on each app, badges on restaurant lists, the last checkout note and fee learning
  went. Each problem says in one sentence what it means for you. **Copy report for GitHub** copies a short report
  (Crossbite and Chrome version, which checks passed, error types, the name of the request that failed, and a few
  counts and rounded times) with no addresses, names, ids or order details.
- **Show the other app's price on every item**: the tags. Off also hides the widget's filter.
- **Show badges on restaurant lists**: the badges and the **Better on …** button on restaurant lists. On by default.
- **Language**: follow the page, English or Deutsch.
- **Theme**: follow the page, Light or Dark.

Settings save right away, sync with your Chrome profile, and apply to open Wolt and Uber Eats tabs without a
reload.

<br clear="right">

## Privacy

Crossbite runs entirely in your browser. It reads the restaurant page you're on and, when you open a
checkout, that page's price summary (it never orders, pays or changes your cart). It also reads Wolt's public
menu and search data, and asks Uber Eats for menus, its restaurant list and your cart using your own signed-in
Uber Eats session and delivery address. It remembers, on your computer only, the branch you picked per restaurant, whether you
have Wolt+, and the fees each app charged at your last 20 checkouts per app (the subtotal, fee lines, credits
and total, whether a membership applied, and when you opened that checkout; no items, restaurant, address or
payment details). For **Is Crossbite working?** it also remembers how the last comparison went on each app
(when, whether it worked or the kind of error, the restaurant's name and which Wolt restaurant it was compared
with) and whether the last checkout page on each app could be read. For the restaurants you star it remembers
their names, their links on both apps (without any part that could hold your address), their ids, and the deals
last seen there; nothing is fetched for them in the background. When you open the Crossbite panel, it looks at
which site your active tab is on and, only on Wolt or Uber Eats, asks Crossbite in that tab for its comparison.
The check uses the same read-only requests
as the rest of Crossbite (a Wolt menu and your Uber Eats cart), only while the settings page is open, and the
report is only copied to your clipboard, never sent.
For badges on restaurant lists it uses Wolt's public restaurant list for your area (a request Crossbite already
makes; on Wolt's discovery and search pages it takes the map position of your chosen Wolt address from Wolt's location
cookie in that page) and one read of your Uber Eats restaurant feed with your own session (up to 6 pages, at most every 10
minutes); it only asks about restaurants you scroll past. It keeps both lists and those answers for 10 minutes
(the lists only in your browser's memory for this session), and for **Is
Crossbite working?** it remembers when the badges last loaded on each app, whether that worked or the kind of
error, and how many badges showed (no restaurant names).
To count your savings, it notices the address of each app's order tracking page to get the order number; it
doesn't read that page. Per counted order it remembers the app, the restaurant's name, the total you paid, the
other app's cost and the saving from Crossbite's comparison, how sure that comparison was, and the date. The
order number itself is never stored, only a one-way fingerprint of it, so the same order isn't counted twice.
While you're at a checkout after a comparison, it keeps that checkout's total and comparison for up to 45
minutes, until the order is counted. It keeps at most 400 orders and nothing older than 24 months. Your savings
stay on this computer (they don't sync with your Chrome profile like the settings do); you can export or forget
them on the settings page.
It only talks to wolt.com and ubereats.com, plus GitHub once a day to see whether a newer Crossbite release
is out (nothing about you is sent): no analytics, no server of its own, nothing sent anywhere else. It needs
two Chrome permissions: `storage` (your settings and what Crossbite remembers) and `cookies` (to find your Uber Eats delivery address).

## Limits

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
- Wolt and Uber Eats are read in German and English.
- Crossbite works with the German Wolt and Uber Eats sites; the Wolt links it builds point to Wolt Germany.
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
- Crossbite relies on Uber Eats' internal web endpoints and on both apps' page structure. Either can change
  without notice; the widget then says the extension may need an update. If something looks off, open
  Crossbite's settings and look at **Is Crossbite working?**; **Copy report for GitHub** gives you a report to
  paste into an issue.

## Updating

When a new version is out, the Crossbite icon in Chrome's toolbar shows a yellow **↑**. Click it: the
Crossbite panel says which version is out. Then:

1. Click **Download** and unzip the file.
2. Replace your `crossbite` folder with the new one (same place, same name).
3. In the Crossbite panel, click **How to update**: it opens Crossbite's page. Click **Reload Crossbite** there,
   then reload your Wolt or Uber Eats tab.

Crossbite's settings page shows the same update notice, with **Check now**.

After updating, **Is Crossbite working?** on the same page shows whether everything works.

**From 0.3.0:** there's no Crossbite panel yet, so clicking **↑** opens Crossbite's page straight away. Click
**Download** there and unzip the file, replace your `crossbite` folder, then click **Reload Crossbite** and
reload your Wolt or Uber Eats tab. From then on, clicking the icon opens the panel.

**From 0.2.0 or older:** there's no ↑ yet. Download the new zip from
[Releases](https://github.com/chrisglaske/crossbite/releases), replace the `crossbite` folder, click the reload
button on Crossbite's card in `chrome://extensions`, then reload your Wolt or Uber Eats tab. After that, updates
work as above.

## Development

```sh
npm install
npm run build      # builds the extension into dist/ (load that folder unpacked)
npm test           # Vitest
npm run typecheck
npm run package    # builds and zips dist/ as crossbite-v<version>.zip for a release
```

Plain TypeScript, bundled with esbuild, tested with Vitest and jsdom. After a rebuild, reload the extension in
`chrome://extensions` and then the Wolt or Uber Eats tab.

## Trademarks

Wolt is a trademark of Wolt Enterprises Oy. Uber and Uber Eats are trademarks of Uber Technologies, Inc. They
are used here only to describe what the extension compares.

## Disclaimer

Crossbite is an unofficial project. It is not affiliated with or endorsed by Wolt or Uber. It uses Uber Eats'
internal web endpoints with your own signed-in session, which may conflict with their terms of use: use it at
your own risk. Prices are estimates, so check the app before you pay. The software is provided under the MIT
license, without warranty.

## License

MIT, see [LICENSE](LICENSE).
