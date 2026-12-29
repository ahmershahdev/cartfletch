# Shopping and promotions

## Find a finish

Choose a color below the Halo Dome lamp or beside it on a wider screen. The image and price link both open the selected finish. With a color focused, use the left and right arrow keys to compare finishes. Each finish has its own price record, stock balance and shopping code.

Open **Shop** to browse departments. Use the search field in the header to search by name, shop or product code. Press Enter to see matching products or select a suggestion to open a product. Choose a category to narrow the results. Select a sort order and press **Apply** to keep your search while changing the order.

The demo groups 407 SKUs under 46 designs. The studio collection includes 30 objects and four garments in Cobalt, Clay, Jade, Sand, Graphite, Burgundy and Porcelain. A finish and size identify a specific SKU. Change a finish on a studio detail page to rotate the model without leaving the page. Choose **View in 3D** to inspect it before changing colors. Use Back to revisit the previous finish. Search by name, seller or the short product code in the details panel. Stockroom scanners still use the full barcode.

The viewing count includes you. Visible product tabs refresh every 12 seconds. The server counts a shopper once per product and drops inactive entries after 30 seconds. A guest in a second browser can count twice. Counts are local to one running server and reset on restart.

## Try a populated account

Run `npm run demo` and open [the local account page](http://127.0.0.1:3196/account). The private file `runtime/showcase/accounts.json` contains the shopper and owner sign-ins. Open the newest message for that email in `runtime/mail` to finish signing in. The sample shopper has an avatar, a verified second contact, a saved address, a coupon and a delivered order history.

Every sample review corresponds to an item bought by that shopper and fulfilled by the demo administrator. These entries carry a sample label. Checkout and shipping are simulated.

## Account and delivery

Sign in with your password, your authenticator if enabled, and the email code. Local development writes mail to `runtime/mail`. Codes work once and expire after ten minutes.

Use **Account** to update your profile, upload a private photo or verify an additional contact email. Only the primary address supports sign-in and recovery. Changing the password or promoting a contact signs out other devices. Store your recovery codes separately when enabling an authenticator.

Save a typed address for checkout. Opening the optional map requests tiles from OpenStreetMap. Drag the pin or use the keyboard to pan and place it at the map center. Coordinates do not replace the written address.

**Track order** shows seller shipments. **Returns** accepts one request per delivered line, including partial quantities. Use the original session for guest orders. Fulfillment, payments, refunds and policies are simulations.

## Try a discount

Save a public pass from Offers or enter a private code in **Account → Coupon wallet**. The wallet displays eligibility and past uses. Checkout rechecks limits before redeeming.

1. Add the $119 Halo Dome Lamp to an empty bag.
2. Open **Offers** and apply **FLETCH10** while it is available. A private code can also be entered directly in the bag.
3. Check for an $11.90 discount. Shipping is free because the original subtotal reaches $100. The sandbox adds 5% tax to the discounted subtotal, rounded down to cents.
4. Complete the simulated payment. Applying an offer does not reserve a redemption.

## Create a code

As an administrator, open **Promotions** in operations. Choose a unique code of up to 30 letters, digits or hyphens. Enter a discount from 1 to 75 percent, a minimum subtotal in cents, the total redemption budget, a per-shopper limit and a duration of 1 to 365 days.

Leave the public listing box clear for invitation codes. Anyone who knows the code can try it. Public passes disappear when paused, expired or exhausted. The per-shopper cap uses the account or guest owner, so it cannot enforce one use per human across separate guest sessions.

## Verify the last redemption

Run `node --test tests/enterprise.test.js` from the repository root for the coupon race and the account, vendor and staff permission checks. Run `npm run e2e -- workspace.spec.js --project desktop --project mobile` to check the new shopper pages in Chromium. Five shoppers quote the same single-use promotion before submitting orders concurrently. One succeeds, the others receive a usage error, and retrying the same successful checkout key returns its original order.

SQLite serializes writers with `BEGIN IMMEDIATE`. Checkout rechecks eligibility and records the redemption with the order. An index on redemption code and owner supports both limit checks. See [Architecture](../ARCHITECTURE.md) and [Quality](../QUALITY.md) for the wider system and its release gates.
