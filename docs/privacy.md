# Privacy

The full list of what Crossbite reads, remembers and sends. The short version is in the [README](../README.md#privacy).

## What it reads

Crossbite runs entirely in your browser. It reads the restaurant page you're on and, when you open a checkout, that
page's price summary (it never orders, pays or changes your cart). It also reads Wolt's public menu and search
data, and asks Uber Eats for menus, its restaurant list and your cart using your own signed-in Uber Eats session
and delivery address.

## What it remembers

It remembers, on your computer only, the branch you picked per restaurant, whether you have Wolt+, and the fees
each app charged at your last 20 checkouts per app (the subtotal, fee lines, credits and total, whether a
membership applied, and when you opened that checkout; no items, restaurant, address or payment details).

For **Is Crossbite working?** it also remembers how the last comparison went on each app (when, whether it worked
or the kind of error, the restaurant's name and which Wolt restaurant it was compared with) and whether the last
checkout page on each app could be read.

For the restaurants you star it remembers their names, their links on both apps (without any part that could hold
your address), their ids, and the deals last seen there; nothing is fetched for them in the background.

## The panel and the health check

When you open the Crossbite panel, it looks at which site your active tab is on and, only on Wolt or Uber Eats,
asks Crossbite in that tab for its comparison. The **Is Crossbite working?** check uses the same read-only requests as the rest of Crossbite
(a Wolt menu and your Uber Eats cart), only while the settings page is open, and the report is only copied to your
clipboard, never sent.

## Badges on restaurant lists

For badges on restaurant lists it uses Wolt's public restaurant list for your area (a request Crossbite already
makes; on Wolt's discovery and search pages it takes the map position of your chosen Wolt address from Wolt's
location cookie in that page) and one read of your Uber Eats restaurant feed with your own session (up to 6 pages,
at most every 10 minutes); it only asks about restaurants you scroll past. It keeps both lists and those answers
for 10 minutes (the lists only in your browser's memory for this session), and for **Is Crossbite working?** it
remembers when the badges last loaded on each app, whether that worked or the kind of error, and how many badges
showed (no restaurant names).

## Savings

To count your savings, it notices the address of each app's order tracking page to get the order number; it doesn't
read that page. Per counted order it remembers the app, the restaurant's name, the total you paid, the other app's
cost and the saving from Crossbite's comparison, how sure that comparison was, and the date. The order number
itself is never stored, only a one-way fingerprint of it, so the same order isn't counted twice. While you're at a
checkout after a comparison, it keeps that checkout's total and comparison for up to 45 minutes, until the order is
counted. It keeps at most 400 orders and nothing older than 24 months. Your savings stay on this computer (they
don't sync with your Chrome profile like the settings do); you can export or forget them on the settings page.

## What it sends, and permissions

It only talks to wolt.com and ubereats.com, plus GitHub once a day to see whether a newer Crossbite release is out
(nothing about you is sent): no analytics, no server of its own, nothing sent anywhere else. It needs two Chrome
permissions: `storage` (your settings and what Crossbite remembers) and `cookies` (to find your Uber Eats delivery
address).
