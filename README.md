<p align="center">
  <img src="assets/crossbite.svg" alt="Crossbite logo" width="112" height="112">
</p>

<h1 align="center">Crossbite</h1>

<p align="center">
  <strong>Cross-check every bite: your Wolt order vs Uber Eats, item by item.</strong>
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
  <img src="assets/screenshots/menu-and-widget.png" alt="A Wolt menu with Crossbite tags next to each price, and the Crossbite widget comparing the order on both apps" width="900">
</p>

Crossbite is a Chrome extension for people who order on Wolt and wonder whether Uber Eats would be cheaper.
Open a restaurant on Wolt and Crossbite finds the same restaurant on Uber Eats. It puts the Uber Eats price
next to every Wolt price and tells you which app is cheaper for the order in your cart, with each app's deals
taken into account.

> Unofficial, and not affiliated with Wolt or Uber. See the [Disclaimer](#disclaimer).

## Install in a minute

Crossbite isn't in the Chrome Web Store, so you install it from this page:

1. **Download** `crossbite-v….zip` from the [latest release](https://github.com/chrisglaske/crossbite/releases/latest)
   and unzip it. You get a folder called `crossbite`.
2. In Chrome, open **`chrome://extensions`** and turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick the `crossbite` folder.
4. The Crossbite welcome page opens. Check its two ticks: you need to be **signed in to Uber Eats** and have a
   **delivery address** set there. The ticks update live while you fix them.

Then click **Try it on Wolt**, or just open any restaurant on [wolt.com](https://wolt.com).

Keep the `crossbite` folder where it is: Chrome loads the extension from it.

## What you get

### A price tag on every Wolt item

<img src="assets/screenshots/widget.png" alt="The Crossbite widget: an order of one Baba Teller costs the same on both apps after a 20% deal" width="300" align="right">

Next to each Wolt price, Crossbite shows the Uber Eats price and deal:

- 🟢 **Green**: cheaper on Uber Eats
- 🔵 **Blue**: cheaper on Wolt
- ⚪ **Grey**: same price, or "≈ …?" when the match is unsure
- **Not on Uber Eats**: Uber Eats doesn't sell it

Deals count, on both sides: "20% off", "2-for-1", Wolt campaigns that only show a name on the card, and the
drink deposit (Pfand) Wolt lists separately.

### Which app is cheaper for your order

A small widget at the bottom right opens into a card:

- **Your order on both apps**: your current Wolt cart priced on each app, with the items, deals and delivery
  fee side by side, and "Save €X" on the cheaper one.
- **Cart deals**: Wolt's "X% off from €Y" offers tell you how much more to add.
- **Filters**: show only what's cheaper on Uber Eats, cheaper on Wolt, or missing on Uber Eats. The rest
  fades out; nothing is hidden.
- **Open on Uber Eats**: jumps to the same restaurant there.

Collapse it into a pill and it stays collapsed on the next restaurant.

**At checkout**: if your cart was cheaper on Uber Eats when you left the menu, a small note says by how much,
with a link to the same restaurant there. It only shows while the checkout cart still matches, and ✕ hides it
for that cart.

<br clear="right">

### Settings

<img src="assets/screenshots/welcome.png" alt="The Crossbite welcome and settings page" width="300" align="right">

Open them any time from the Crossbite icon in Chrome's toolbar:

- **Show the Uber Eats price on every item**: the tags. Off also hides the widget's filter.
- **Language**: follow Wolt, English or Deutsch.
- **Theme**: follow Wolt, Light or Dark.

Settings save right away, sync with your Chrome profile, and apply to open Wolt tabs without a reload.

<br clear="right">

## Privacy

Crossbite runs entirely in your browser. It reads the Wolt page and Wolt's public menu data, and asks Uber
Eats for the same restaurant's menu using your own signed-in Uber Eats session and delivery address. It only
talks to wolt.com and ubereats.com: no analytics, no server of its own, nothing sent anywhere else. It needs
two Chrome permissions: `storage` (your settings) and `cookies` (to find your Uber Eats delivery address).

## Limits

- Totals are item prices, deals and delivery, with the single best cart deal you've reached taken off.
  Service and small-order fees are not included, so check the app before you pay.
- Wolt is read in German and English.
- Add-ons and item options are not priced.
- Drink deposits (Pfand) are counted only when Crossbite can tell Wolt's price includes them the way Uber Eats' does.
- Wolt+ member-only deals count only when you have Wolt+.
- Uber Eats 2-for-1 is assumed to charge like Wolt's (pay for 1 of every 2); this hasn't been checked at
  checkout.
- Crossbite relies on Uber Eats' internal web endpoints and on Wolt's page structure. Either can change without
  notice; the widget then says the extension may need an update.

## Updating

Download the new zip from [Releases](https://github.com/chrisglaske/crossbite/releases), replace the
`crossbite` folder with the new one, click the reload button on Crossbite's card in `chrome://extensions`, then
reload your Wolt tab.

## Development

```sh
npm install
npm run build      # builds the extension into dist/ (load that folder unpacked)
npm test           # Vitest
npm run typecheck
npm run package    # builds and zips dist/ as crossbite-v<version>.zip for a release
```

Plain TypeScript, bundled with esbuild, tested with Vitest and jsdom. After a rebuild, reload the extension in
`chrome://extensions` and then the Wolt tab.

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
