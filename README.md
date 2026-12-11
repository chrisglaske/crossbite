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
  <img src="assets/screenshots/menu-and-widget.png" alt="A Wolt menu with Crossbite tags next to each price, and the Crossbite widget comparing the order on both apps" width="900">
</p>

Crossbite is a Chrome extension for people who order on Wolt and Uber Eats and wonder which one is cheaper.
Open a restaurant on either app and Crossbite finds the same restaurant on the other one. It puts the other
app's price next to every item and tells you which app is cheaper for the order in your cart, with each app's
deals taken into account.

> Unofficial, and not affiliated with Wolt or Uber. See the [Disclaimer](#disclaimer).

## Install in a minute

Crossbite isn't in the Chrome Web Store, so you install it from this page:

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

<img src="assets/screenshots/widget.png" alt="The Crossbite widget: an order of one Baba Teller costs the same on both apps after a 20% deal" width="300" align="right">

Next to each price, Crossbite shows the other app's price and deal: the Uber Eats price on Wolt, the Wolt
price on Uber Eats. The colours always mean the same app:

- 🟢 **Green**: cheaper on Uber Eats
- 🔵 **Blue**: cheaper on Wolt
- ⚪ **Grey**: same price, or "≈ …?" when the match is unsure
- **Not on Uber Eats** / **Not on Wolt**: the other app doesn't sell it

Deals count, on both sides: "20% off", "2-for-1", Wolt campaigns that only show a name on the card, and the
drink deposit (Pfand) Wolt lists separately.

### Which app is cheaper for your order

A small widget at the bottom right opens into a card:

- **Your order on both apps**: your current cart priced on each app, with the items, deals and delivery
  fee side by side, and "Save €X" on the cheaper one.
- **Compared with**: which branch of the chain it compared with and how far away it is. Crossbite picks the
  nearest one that delivers to you; when there are several, **Change** lists them and remembers your pick
  for that restaurant, in both directions.
- **Cart deals**: Wolt's "X% off from €Y" offers tell you how much more to add.
- **Filters**: show only what's cheaper on Uber Eats, cheaper on Wolt, or missing on the other app. The rest
  fades out; nothing is hidden.
- **Open on Uber Eats** / **Open on Wolt**: jumps to the same restaurant there.

On an Uber Eats restaurant that isn't on Wolt nearby, the widget stays a small "Not on Wolt" pill.

Collapse it into a pill and it stays collapsed on the next restaurant.

**At checkout**, on both apps: a small note says whether the same cart was cheaper on the other app when you
left the menu, and by how much, with a link to the same restaurant there; or that you're ordering on the
cheaper app. It only shows while the checkout cart still matches, and ✕ hides it for that cart.

<br clear="right">

### Settings

<img src="assets/screenshots/welcome.png" alt="The Crossbite welcome and settings page" width="300" align="right">

Open them any time from the Crossbite icon in Chrome's toolbar:

- **Show the other app's price on every item**: the tags. Off also hides the widget's filter.
- **Language**: follow the page, English or Deutsch.
- **Theme**: follow the page, Light or Dark.

Settings save right away, sync with your Chrome profile, and apply to open Wolt and Uber Eats tabs without a
reload.

<br clear="right">

## Privacy

Crossbite runs entirely in your browser. It reads the restaurant page you're on and Wolt's public menu and
search data, and asks Uber Eats for menus and your cart using your own signed-in Uber Eats session and
delivery address. It remembers, on your computer only, the branch you picked per restaurant and whether you
have Wolt+. It only talks to wolt.com and ubereats.com, plus GitHub once a day to see whether a newer Crossbite release
is out (nothing about you is sent): no analytics, no server of its own, nothing sent anywhere else. It needs
two Chrome permissions: `storage` (your settings) and `cookies` (to find your Uber Eats delivery address).

## Limits

- Totals are item prices, deals and delivery, with the single best cart deal you've reached taken off.
  Service and small-order fees (such as Uber Eats' service fee) and Uber One credits are not included, so
  check the app before you pay.
- Wolt and Uber Eats are read in German and English.
- Crossbite works with the German Wolt and Uber Eats sites; the Wolt links it builds point to Wolt Germany.
- On Uber Eats pages, Crossbite knows you have Wolt+ only from your last Wolt visit. With Wolt+ it compares
  items and deals without delivery there; before your first Wolt visit it uses Wolt's regular delivery fee.
- Add-ons and item options are not priced.
- Drink deposits (Pfand) are counted only when Crossbite can tell Wolt's price includes them the way Uber Eats' does.
- Wolt+ member-only deals count only when you have Wolt+.
- Uber Eats 2-for-1 is assumed to charge like Wolt's (pay for 1 of every 2); this hasn't been checked at
  checkout.
- Crossbite relies on Uber Eats' internal web endpoints and on both apps' page structure. Either can change
  without notice; the widget then says the extension may need an update.

## Updating

When a new version is out, the Crossbite icon in Chrome's toolbar shows a yellow **↑**. Click it to open
Crossbite's page, then:

1. Click **Download** and unzip the file.
2. Replace your `crossbite` folder with the new one (same place, same name).
3. Click **Reload Crossbite**, then reload your Wolt or Uber Eats tab.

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
