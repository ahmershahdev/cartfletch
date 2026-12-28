# Shopping and promotions

## Find a finish

Choose a color below the Halo Dome lamp or beside it on a wider screen. The image and price link both open the selected finish. With a color focused, use the left and right arrow keys to compare finishes. Open **Discover** to browse departments. Each finish has its own price record, stock balance and shopping code.

The demo starts with 12 original listings plus 30 new designs in Cobalt, Clay, Jade, Sand and Graphite. The images for these 150 variants are original 3D renders. Search by name, seller or the short product code in the details panel. Stockroom scanners still use the full barcode.

The viewing count includes you. Visible product tabs refresh every 12 seconds. The server counts a shopper once per product and drops inactive entries after 30 seconds. A guest in a second browser can count twice. Counts are local to one running server and reset on restart.

## Try a discount

1. Add the $119 Halo Dome Lamp to an empty bag.
2. Open **Offers** and apply **FLETCH10** while it is available. A private code can also be entered directly in the bag.
3. Check for an $11.90 discount. Shipping is free because the original subtotal reaches $100. The sandbox adds 5% tax to the discounted subtotal, rounded down to cents.
4. Complete the simulated payment. Applying an offer does not reserve a redemption.

## Create a code

As an administrator, open **Promotions** in operations. Choose a unique code of up to 30 letters, digits or hyphens. Enter a discount from 1 to 75 percent, a minimum subtotal in cents, the total redemption budget, a per-shopper limit and a duration of 1 to 365 days.

Leave the public listing box clear for invitation codes. Anyone who knows the code can try it. Public passes disappear when paused, expired or exhausted. The per-shopper cap uses the account or guest owner, so it cannot enforce one use per human across separate guest sessions.

## Verify the last redemption

Run `node --test tests/enterprise.test.js` from the repository root. Five shoppers quote the same single-use promotion before submitting orders concurrently. One succeeds, the others receive a usage error, and retrying the same successful checkout key returns its original order.

SQLite serializes writers with `BEGIN IMMEDIATE`. Checkout rechecks eligibility and records the redemption with the order. An index on redemption code and owner supports both limit checks. See [Architecture](../ARCHITECTURE.md) and [Quality](../QUALITY.md) for the wider system and its release gates.
