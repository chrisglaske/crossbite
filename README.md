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

Next to each price, Crossbite shows the other app's price and deal. 🟢 **Green** means cheaper on Uber Eats,
🔵 **blue** cheaper on Wolt and ⚪ **grey** the same price. Deals count on both sides, from "20% off" and
2-for-1 to the drink deposit (Pfand) Wolt lists separately.

### Which app is cheaper for your order

A widget at the bottom right opens into a card that says which app is cheaper for the cart you have,
everything included: items, deals, delivery, service and small-order fees, plus both apps' delivery times.
**Open on Uber Eats** (or **Open on Wolt**) jumps to the same restaurant on the other app, and ☆ stars it.
At checkout, a small note says whether the same cart was cheaper on the other app.

### Badges on restaurant lists

<img src="assets/screenshots/list-badges.png" alt="Wolt's Recommended for you list in dark mode. Crossbite badges read Better on Wolt on Falafel Baba and Koco Chicken and Uber Eats: 10 min faster on Sushi Yana, and a Better on Uber Eats (1) button sits at the bottom right" width="400" align="right">

On both apps' restaurant lists, each card gets one badge about the other app, such as **Uber Eats: 15 min
faster**, **Uber Eats deal: 20% off** or **Better on Wolt**. A **Better on Uber Eats** button at the bottom
right fades every restaurant that isn't better there.

<br clear="right">

### The Crossbite panel

<img src="assets/screenshots/panel.png" alt="The Crossbite panel in dark mode: This tab shows McDonald's Berlin Schloßstraße on Wolt, about the same on both apps, Wolt 25–35 min and Uber Eats 61–90 min; Saved with Crossbite shows €9.80 over 4 orders; Your restaurants lists the starred McDonald's with one item deal on each app" width="260" align="right">

Click the Crossbite icon in Chrome's toolbar to see the verdict for the tab you're on, how much you've saved by
ordering on the cheaper app, and the deals at the restaurants you starred.

<br clear="right">

### Settings

<img src="assets/screenshots/settings.png" alt="The top of Crossbite's settings page in dark mode: Setup with both checks done and a Try it on Wolt button; Your savings with four sample orders, a bar per month and Export CSV and Forget everything buttons; and Is Crossbite working? with all eight checks" width="260" align="right">

The **⚙** gear in the panel opens the settings: setup checks, **Your savings** (with CSV export),
**Is Crossbite working?**, and switches for tags, badges, language and theme. Settings sync with your Chrome
profile.

<br clear="right">

Every detail, from each row of the card to every badge: **[How Crossbite works](docs/guide.md)**.

## Privacy

- Crossbite runs entirely in your browser. It has no server of its own and no analytics.
- It only talks to wolt.com and ubereats.com (Uber Eats with your own signed-in session and delivery address),
  plus GitHub once a day to check for a new release.
- It's read-only: it never orders, pays or changes your cart.
- What it remembers, such as the fees seen at checkout, your starred restaurants and your savings, stays on your
  computer. Order numbers are never stored, only a one-way fingerprint.
- It needs two Chrome permissions: `storage` and `cookies` (to find your Uber Eats delivery address).

Everything it reads, remembers and sends: **[Privacy in detail](docs/privacy.md)**.

## Limits

- Tips, credits (such as Uber One credits) and promo codes aren't included in the totals. Add-ons and item
  options aren't priced.
- Fees show as estimates ("≈") until Crossbite has seen a checkout of a similar size on that app. Fees are learned
  per app, not per restaurant.
- It works with the German Wolt and Uber Eats sites, in German and English.
- Spotting placed orders for your savings hasn't been checked on real orders yet. If an order doesn't show up,
  please open an issue.
- Crossbite relies on Uber Eats' internal web endpoints and on both apps' page structure, which can change without
  notice. **Is Crossbite working?** in the settings shows what broke, and **Copy report for GitHub** gives you a
  report to paste into an issue.

All of them: **[Limits in detail](docs/limits.md)**.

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
