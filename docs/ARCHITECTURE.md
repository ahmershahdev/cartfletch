# Implemented architecture

Cartfletch is a single-instance marketplace sandbox with server-rendered web pages, a JSON API, a persistent SQL domain store and an Expo React Native client. The original enterprise roadmap describes a future distributed deployment. SQLite was chosen for this deliverable to make a clean local run possible without accounts or separately provisioned services.

```mermaid
flowchart LR
  Browser[Responsive web storefront and operations] --> HTTP[Node HTTP server]
  Mobile[React Native Android/iOS] --> HTTP
  HTTP --> Identity[Session, CSRF, validation, authorization, quotas]
  Identity --> Domain[Commerce and operations service]
  Domain --> DB[(SQLite WAL)]
  HTTP --> Assets[Local static assets and public SEO endpoints]
  Mobile --> Secure[SecureStore session and draft queue]
  Mobile --> PublicCache[Public catalog/image cache]
```

## Accounts and purchases

The `users` table connects account settings, access grants and purchases.
The session and order links are optional to support guest checkout.

```mermaid
erDiagram
  users ||--o| profiles : customizes
  users ||--o{ contacts : verifies
  users ||--o{ addresses : saves
  users ||--o{ grants : receives
  users ||--o{ wallet : owns
  promotions ||--o{ wallet : supplies
  users |o--o{ sessions : authenticates
  users |o--o{ orders : places
  orders ||--|{ order_lines : contains
  products ||--o{ order_lines : identifies
  users ||--o{ reviews : writes
  products ||--o{ reviews : receives
```

## Application boundaries

- `src/server.js` processes HTTP requests, applies security headers, validates authentication and request inputs, enforces ownership and roles, and serves public SEO resources.
- `src/store.js` owns SQL persistence, transactions, session lifecycle, price and quote calculation, stock deduction, order cancellation and fulfillment transitions. Product records include seller scope, SKU/barcode, integer-cent price, stock count and optimistic version.
- `src/views.js` renders public pages and structured data. `public/app.js` hydrates private and interactive areas using the same-origin API. Duplicated operations are serialized by the browser client and validated again on the server.
- `mobile/App.js` uses the same API with bearer sessions persisted in Keychain/Keystore-backed SecureStore. Public catalog and images may be cached locally. Offline draft quantities are held separately from confirmed server state, and must be explicitly applied before checkout.
- `src/auth-security.js` owns server-side email challenge issuance, Resend/local mail delivery, keyed one-time-code digests, expiry, retries and optional Google CAPTCHA validation. Password-reset updates revoke sessions. `src/mfa.js` implements time-based one-time passwords. Enrollment requires the current password and confirmation code. Recovery codes are generated using secure randomness and stored as hashes; replayed time steps and used recovery codes are rejected.

## Commerce invariants

A bag is a shopping draft. Checkout verifies a server-calculated quote revision and total, checks the idempotency key scoped to the owner, conditionally subtracts stock and inserts the entire order, line snapshots and stock movements inside one `BEGIN IMMEDIATE` transaction. A failed operation rolls back every write. Stock never falls below zero. Repeating a successful checkout returns the original order.

Fulfillment advances each order line through confirmed, packed, shipped and delivered. The associated parent status is derived from all lines. Cancellation is allowed before fulfillment begins and restores stock and a sandbox refund atomically. Approved returns restore received stock and insert one refund record with the prorated discount applied; duplicate approval is rejected. Signed payment webhook delivery uses timestamp validation, HMAC and event ID deduplication.

Public pages and catalog responses reflect current SQL state. Public data uses revalidation/ETags, hashed CSS and JS URLs use immutable caching, and nonce-bearing HTML or private responses use no-store. Product mutations and stock movement become visible as soon as the transaction commits. Private role data is never placed in shared cache entries.

## Authorization

| Role | Main operations |
|---|---|
| Guest / shopper | Browse, save and purchase, manage own orders, request support and returns, verified review |
| Seller owner | Own catalog, stock, fulfillment, invite staff in own shop |
| Seller staff | Own shop catalog visibility and fulfillment |
| Stock operator | Own shop inventory and optimistic stock adjustments |
| Fulfillment operator | Own shop line status transitions |
| Support agent | Support and return resolution |
| Moderator | Verified review visibility |
| Administrator | Platform-wide catalog, role invitation, fulfillment, stock, support, moderation, audit |

Invitations require acceptance by the target account. Account registration never accepts a caller-supplied role. Server ownership checks scope data by session/user and store operations by seller.

## Runtime and next milestones

The runtime pins Node 22.24.0 using a digest-pinned distroless Debian 13 image. SQLite WAL, Expo SDK 58 and React Native 0.88 are pinned through manifests and lockfiles. Docker Compose persists the database in a named volume. The local service includes a durable SQL queue, media quarantine, optional malware scanning, multiple locations, variant attributes and backup tooling. The original distributed PostgreSQL/Redis plan and live provider integrations remain release acceptance items.

## Enterprise domain expansion

The migration in `src/workspace-schema.js` preserves existing vendors as approved. New shops start pending. Database triggers prevent publication before approval. Reviewing a shop updates its status and queued listings in one transaction. Staff permissions are checked on the server for each action. The optional map loads Leaflet locally and requests tiles from [OpenStreetMap](https://operations.osmfoundation.org/policies/tiles/) only after the shopper opens it.

The API now stores SKU variant groups and attributes, media quarantine records, stock locations, per-location levels, checkout reservations, shipment events, payment attempts, promotion redemptions, preferences, notifications, background jobs, appeals, disputes and payouts. The service uses the same single-writer transaction boundary for orders, stock allocation, promotions and payouts.

### Stock and allocation

```mermaid
erDiagram
  products ||--o| publication_queue : awaits
  products ||--o{ stock_levels : holds
  stock_locations ||--o{ stock_levels : contains
  reservations ||--o{ reservation_lines : allocates
  stock_locations ||--o{ reservation_lines : supplies
  products ||--o{ reservation_lines : reserves
  orders ||--o{ order_allocations : consumes
  products ||--o{ order_allocations : identifies
  stock_locations ||--o{ order_allocations : fulfills
```

### Fulfillment and refunds

```mermaid
erDiagram
  orders ||--o{ shipments : splits
  shipments ||--o{ shipment_events : tracks
  orders ||--o| redemptions : applies
  promotions ||--o{ redemptions : discounts
  orders |o--o{ payment_attempts : references
  orders ||--o{ disputes : concerns
  orders ||--o{ returns : receives
  products ||--o{ returns : identifies
  orders ||--o{ refunds : records
  returns |o--o| refunds : settles
```

Reservations expire after ten minutes and are released when the bag changes. Checkout rechecks the current quote and atomically consumes the reservation. Physical stock and allocation-level inventory stay consistent through transfers, fulfillment, cancellation and return. A duplicate barcode event cannot add stock twice or advance a line twice. Declines are durable sandbox payment attempts and release the hold. A paid checkout stores per-line allocated tax and discount, preserving cent-level accounting for partial return refunds.

Product uploads enter a private disk quarantine. Strict format, signature, dimension and pixel limits plus optional ClamAV scanning precede a fresh JPEG encode. Approved media uses a unique ID and content digest. Public access is limited to approved images referenced by active products. Local job processing handles campaign delivery and order notifications durably. Account restrictions revoke active sessions, and restricted identities may submit appeals. MFA secrets use local AES-GCM encryption and audit entries form a keyed hash chain.

See [release acceptance](RELEASE-VALIDATION.md) for the role/action matrix, operational commands, testing evidence and release blockers.
