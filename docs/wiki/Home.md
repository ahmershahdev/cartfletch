<p align="center"><img src="../../public/logo.svg" width="88" height="88" alt=""></p>
<h1 align="center">Cartfletch</h1>
<p align="center">A marketplace sandbox for shoppers, independent sellers and fulfillment teams</p>

## Try the marketplace

[Browse finishes, check live activity and test coupons](Shopping.md)

1. Follow the [local setup](../../README.md#run-locally) and open the storefront.
2. Choose a marker on the glacier photo, add the item to your bag and complete a simulated checkout.
3. Open Orders to inspect the receipt. For a seller workspace, create an account, verify it through the local mail outbox and open the seller section.

## Vendor and staff access

Opening a shop grants workspace access immediately. Listings marked for publication wait for approval. Existing shops retain approval. Use **Administration → Vendors** to approve or suspend a shop. The publication queue preserves hidden drafts across status changes.

Owners assign verified accounts permissions through **Administration → Team**. Each permission unlocks a page for vendor review, listing visibility, support or fulfillment. Only the owner manages these grants and processes payouts. Shop staff invitations remain scoped to the seller.

## Engineering guides

- [System boundaries and database](../ARCHITECTURE.md) and [interface design](../DESIGN.md)
- [Research](../RESEARCH.md) and [security controls](../SECURITY-ENGINEERING.md)
- [Verification evidence](../QUALITY.md), [release blockers](../RELEASE-VALIDATION.md) and [roadmap](../ROADMAP.md)

## How Cartfletch works

| Layer | Implementation |
| --- | --- |
| Storefront | Server-rendered HTML, CSS, browser JavaScript, Three.js and optional Leaflet maps |
| Mobile | Expo, React Native and SecureStore |
| Server | Node.js HTTP, JavaScript modules and Sharp |
| Storage | SQLite in WAL mode, local media and a development mail outbox |
| Verification | Node test runner, c8, Playwright, Jest and Docker Compose |

```mermaid
flowchart LR
  Web["Browser"] -->|HTML and JSON| Server["Node.js HTTP"]
  Native["Expo mobile app"] -->|JSON| Server
  Server --> Auth["Session and role checks"]
  Auth --> Service["Catalog, inventory and checkout"]
  Service --> DB[(SQLite)]
  Server --> Media["Media quarantine and Sharp"]
  Server --> Mail["Local outbox or Resend"]
```

## Commerce data model

The diagram shows a subset of foreign keys from `src/store.js` and `src/workspace-schema.js`. Guest orders can have no user. Each order line keeps the price and quantity at purchase time.

```mermaid
erDiagram
  users ||--o| profiles : customizes
  users ||--o{ contacts : verifies
  users ||--o{ addresses : saves
  users ||--o{ grants : receives
  users ||--o{ wallet : owns
  promotions ||--o{ wallet : references_code
  products ||--o| publication_queue : awaits_review
  users |o--o{ sessions : authenticates
  users |o--o{ orders : places
  orders ||--|{ order_lines : contains
  products ||--o{ order_lines : identifies
  orders ||--o{ returns : receives
  products ||--o{ returns : identifies
  orders ||--o{ refunds : records
  returns |o--o| refunds : settles
  users ||--o{ reviews : writes
  products ||--o{ reviews : receives
  order_lines {
    TEXT order_id PK,FK
    TEXT product PK,FK
    INTEGER qty
    INTEGER price
  }
```
