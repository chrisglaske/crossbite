# How Crossbite works

Everything Crossbite shows, in detail. For the short version, installing and updating, see the [README](../README.md).

## A price tag on every item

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

## Which app is cheaper for your order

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

## Badges on restaurant lists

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

## The Crossbite panel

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
- **Update**: when a new Crossbite version is out, this shows first (see [Updating](../README.md#updating)).
- **⚙ Settings**: the gear at the top right opens Crossbite's settings.

## Settings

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
