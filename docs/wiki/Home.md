<p align="center"><img src="../../public/logo.svg" width="88" height="88" alt=""></p>
<h1 align="center">Cartfletch</h1>
<p align="center">A marketplace sandbox for shoppers, independent sellers and fulfillment teams</p>

## Project walkthrough

[Project page](https://ahmershah.dev/projects/cartfletch) · [Video with narration (1:44)](https://ahmershah.dev/projects/cartfletch/walkthrough-720.mp4) · [Engineering article](https://ahmershah.dev/blogs/cartfletch-the-seventeen-dollar-refund) · [Case study](https://ahmershah.dev/blogs/cartfletch-case-study-from-finish-to-refund)

The video follows a guest through a declined payment, a retry and a cancellation.
The article explains why a $20 item produced a $17.85 refund. The case study
follows a finish selection through checkout and compares two stock races.

These portfolio links are scheduled for publication and may return 404 until
the portfolio goes live. The screenshots below are available now.

## Storefront tour

<table>
  <tr>
    <td width="50%"><a href="../screenshots/gallery.jpg"><img src="../screenshots/gallery.jpg" alt="Halo Dome lamp in cobalt with seven finish selectors"></a><br><strong>Choose a finish</strong> · Halo Dome</td>
    <td width="50%"><a href="../screenshots/catalog.jpg"><img src="../screenshots/catalog.jpg" alt="Four products with category filters, prices and comparison controls"></a><br><strong>Browse the catalog</strong> · Light theme</td>
  </tr>
  <tr>
    <td width="50%"><a href="../screenshots/headphones.jpg"><img src="../screenshots/headphones.jpg" alt="Studio Wireless Headphones with stock, price and Add to bag"></a><br><strong>Inspect a product</strong> · Dark theme</td>
    <td width="50%"><a href="../screenshots/warranty.jpg"><img src="../screenshots/warranty.jpg" alt="Warranty guide with order lookup and fault reporting steps"></a><br><strong>Get help</strong> · Warranty guide</td>
  </tr>
</table>

## Try the marketplace

[Browse finishes, check live activity and test coupons](Shopping.md)

1. Follow the [local setup](../../README.md#run-locally) and open the storefront.
2. Choose a finish on the Halo Dome lamp. Open the product, add it to your bag and complete a simulated checkout.
3. Open Orders to inspect the receipt. For a seller workspace, create an account, verify it through the local mail outbox and open the seller section.

## Vendor and staff access

Opening a shop grants workspace access immediately. Listings marked for publication wait for approval. Existing shops retain approval. Use **Administration → Vendors** to approve or suspend a shop. The publication queue preserves hidden drafts across status changes.

Owners assign verified accounts permissions through **Administration → Team**. Each permission unlocks a page for vendor review, listing visibility, support or fulfillment. Only the owner manages these grants and processes payouts. Shop staff invitations remain scoped to the seller.

## Engineering guides

- [System boundaries and database](../ARCHITECTURE.md) and [interface design](../DESIGN.md)
- [Research](../RESEARCH.md) and [security controls](../SECURITY-ENGINEERING.md)
- [Verification evidence](../QUALITY.md), [release blockers](../RELEASE-VALIDATION.md) and [roadmap](../ROADMAP.md)

## Tech stack

| Layer | Implementation |
| --- | --- |
| Website | Server-rendered HTML, CSS, browser JavaScript, Three.js product models and optional Leaflet maps |
| Android and iOS | Expo SDK 58, React Native 0.88, React 19, SecureStore for credentials and drafts, AsyncStorage for public catalog data |
| Shared API | Node.js 22, JavaScript modules, built-in HTTP server and Sharp for images |
| Persistence | SQLite in WAL mode, a SQL job queue and local media storage |
| Validation | Node test runner, Playwright, Jest, React Native Testing Library, c8, Docker Compose and k6 |

## Architecture

The website and Expo app share one marketplace service. The server checks access,
recalculates prices and writes orders and stock changes in one SQLite transaction.

```mermaid
flowchart TD
  Web["Storefront and admin"] -->|HTML and JSON| HTTP["Node.js HTTP server"]
  App["Expo app"] -->|JSON| HTTP
  HTTP --> Access["Session, ownership and role checks"]
  Access --> Commerce["Catalog, checkout and fulfillment"]
  Access --> Files["Quarantine and Sharp"]
  Access --> Mail["Local outbox or Resend"]
  Commerce --> SQL[("SQLite WAL")]
  Files --> Media["Local media"]
```

## Commerce ERD

Guest orders have no linked user. Each order line records the price in cents at
checkout. An order can split into shipments by seller and use at most one coupon.

```mermaid
erDiagram
  users |o--o{ orders : places
  orders ||--|{ order_lines : contains
  products ||--o{ order_lines : identifies
  orders ||--o{ shipments : splits
  orders ||--o| redemptions : applies
  promotions ||--o{ redemptions : discounts
  orders {
    TEXT id PK
    TEXT user_id FK
    INTEGER total
  }
  order_lines {
    TEXT order_id PK,FK
    TEXT product PK,FK
    INTEGER qty
    INTEGER price
  }
  products {
    TEXT id PK
    TEXT name
    INTEGER stock
  }
```

See the [full architecture and data relationships](../ARCHITECTURE.md) for
identity, inventory reservations, refunds and shipment tracking.
