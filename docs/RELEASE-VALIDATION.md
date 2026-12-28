# Local release acceptance and evidence

The ten milestone acceptance criteria remain the release contract. Everything in this project is a local sandbox and the hosted release is withheld. The original roadmap also describes a distributed stack. The running architecture currently uses a single Node.js HTTP process, SQLite WAL and an SQLite job queue, with an Expo React Native mobile app.

## Feature and test matrix

| Workflow | Browser/API implementation | Native implementation | Evidence |
| --- | --- | --- | --- |
| Register, verify, sign in, reset, MFA, revoke sessions | Email challenges, permanent-email validation, encrypted factor storage, role checks | SecureStore bearer session, password visibility and strength | `auth-security.test.js`, `integration.test.js`, browser glacier tests, native component tests |
| Catalog, compare, variants, media | SSR product pages, media quarantine/re-encode, seller scoped asset approval, comparison | Cached catalog, detail variants, reviews, comparison | `enterprise.test.js`, `enterprise-domain.test.js`, browser commerce |
| Cart, reserve, decline/retry, checkout | Server quote, 10-minute reservations, fictional tax, promotion usage limits, idempotent sandbox payment | Offline draft confirmation, online quote recheck, payment outcome, order callback | `enterprise.test.js`, `integration.test.js`, `validate-docker.mjs` |
| Warehouse, receive, transfer, pick, pack | Multi-location stock, version checks, barcode scan IDs, movement history | Camera scan and typed barcode, receive/pick/pack | `enterprise.test.js`, browser seller workflow |
| Shipment, return, dispute | Split seller shipments, status events, cancellation, return and refund | Order history, shipment events, return, review, dispute | `integration.test.js`, `enterprise.test.js`, Docker 5/10-client race |
| Admin and service | Promotions, campaigns, accounts and appeals, reports, payouts, disputes, audit chain | Account restriction appeal, notification and preference views, seller operations | `enterprise.test.js`, domain tests |
| Native reliability | Session binding, cache invalidation, explicit draft confirmation | Secure storage, app-resume refresh, local notifications, camera permission handling | Android/iOS JS bundles, Jest/RNTL, Maestro flow definitions |

### Role and action authorization

| Action | Allowed roles or ownership |
| --- | --- |
| Catalog, product detail, compare | Public |
| Cart, checkout, saved finds, order, ticket, dispute, notifications | Own guest or verified account session |
| Customer review | Verified account with delivered purchase |
| Session revoke, export | Own authenticated account |
| Appeal | Restricted account; decision by admin |
| Seller catalog, image uploads, location creation, staff invitation | Seller owner in own tenant or admin |
| Stock adjustment, receiving, transfer | Seller owner, stock operator, admin; seller scope enforced |
| Pick, pack, ship, track | Seller owner, seller staff, fulfillment operator, admin; seller scope enforced |
| Support, returns, dispute resolution | Support agent or admin |
| Review moderation | Moderator or admin |
| Request payout | Seller owner; available sandbox balance checked atomically |
| Approve payout, promotion/campaign, restrict, resolve appeal, reports | Admin |

## Release gates

- `npm run check` validates JavaScript syntax and backend integration/domain tests.
- `npm run coverage` records backend first-party branches with c8. `npm run coverage:gate` checks every measured backend, browser and native module at 100% branch coverage.
- `npm run e2e` exercises Chromium desktop/mobile, Firefox and WebKit. Browser coverage is measured separately.
- `cd mobile; npm test; npm run coverage; npm run check; npm run bundle` exercises the native component test harness and builds Android and iOS bundles.
- `node scripts/validate-docker.mjs` targets an isolated seeded Docker instance on localhost port 3200. Set TEST_ORIGIN and TEST_BROWSER_ORIGIN if using another local address. The script races 5 and 10 independent clients, asserts one order and the rest conflicts, verifies replay and cancellation, and tests split shipments.
- `scripts/k6-local.js` defines load, stress, spike and soak profiles, with expected 429 overload responses separated from unexpected HTTP statuses. The current pinned k6 image is `grafana/k6@sha256:3d8e5c7f1d53ec59408c2ffbd9943602a0985ffcbd4a2430ec00f3ffca89796e`.

### Media scanner and local recovery

The base application validates and sanitizes image content in quarantine. For a separate malware-signature scanner, `docker compose -f compose.yaml -f compose.antivirus.yaml up -d --build` starts ClamAV without publishing a scanner port. Allow at least 4 GiB of Docker memory for this service. The scanner is fail-closed when configured, and scan failures may be retried from the media library after recovery. The daemon protocol is covered by a test server and a local actual ClamAV clean/EICAR scan. Signature updates require the standard public ClamAV database service. See [ClamAV Docker requirements](https://docs.clamav.net/manual/Installing/Docker.html).

Stop writes and background jobs before backing up queued uploads. Set `DATABASE_PATH` to the database and run `npm run backup -- before-upgrade`. The command creates a new directory under `runtime/backups`. To use another trusted location, set `BACKUP_ROOT` to its parent directory first. Use a single directory name without path separators. Existing destinations and symbolic links in copied media are rejected.

The backup uses the SQLite snapshot API, checks `PRAGMA integrity_check`, copies local keys and media, and writes a manifest. Keep the backup private and preserve externally managed secrets separately. Restore into a new directory, point `DATABASE_PATH` at the copy and verify audit integrity, orders, media and sessions before switching to it.

For the restart drill, set `TEST_CONTAINER` to a dedicated container named `cartfletch-validation` or `cartfletch-validation-<suffix>` and `TEST_ORIGIN` to its loopback HTTP address with an explicit port. Run `node scripts/validate-docker-recovery.mjs`. This creates and cancels a synthetic order and restarts the specified container. Use disposable data.

Native device notification permission is requested explicitly, with local OS notifications for newly synchronized in-app notices. Real APNs/FCM transport, signing and native-device E2E require provisioned platform environments. See [Expo notifications documentation](https://docs.expo.dev/versions/latest/sdk/notifications/). Native device flows under `mobile/e2e` are test definitions and require an installed development build and device or emulator. See the [Maestro permission reference](https://docs.maestro.dev/maestro-flows/flow-control-and-logic/permissions).

## API usage

The following contracts are exercised by the role-scoped clients. Start with `GET /api/session`; browser clients send the session cookie and `X-CSRF-Token` on mutations, while native clients send the bearer token, `X-Cartfletch-Client: native`, and CSRF token. Prices and financial values use integer cents. Error responses contain a user-facing `error` and may include a machine-readable code.

| Method and route | Request and result |
| --- | --- |
| GET `/api/catalog` | Optional `q`, `category`, `sort`, `page`, `limit` query; published item list |
| GET `/api/products/{id}` | Product, variant group, attributes and published verified reviews |
| GET `/api/compare?ids={ids}` | One to three distinct comma-separated product IDs |
| POST `/api/cart` | `product`, `qty`, optional `expected` or `delta`; current quote |
| GET `/api/cart?coupon={code}` | Current quote, tax, discount, total, revision, coupon validation |
| POST `/api/cart/reserve` | `revision`, optional `coupon`; reservation ID and expiry |
| POST `/api/checkout` | `name`, `email`, `address`, `revision`, `total`, optional `coupon`, `reservationId`, `paymentMethod`; idempotency header required; order or 402 decline |
| GET `/api/orders/{id}` | Owner-only order, line snapshots, shipments, refunds and disputes |
| POST `/api/operations/location` | `code`, `name`, admin `seller`; creates stock location |
| POST `/api/operations/transfer` | `product`, `from`, `to`, `qty`, `version`; optimistic transfer |
| POST `/api/operations/scan` | `eventId`, `action`, `barcode`, receiving `qty`/`location` or picking/packing `order`; replay-safe result |
| POST `/api/operations/media?filename={name}` | Raw supported image bytes, correct MIME and CSRF; queued image ID |
| POST `/api/operations/product` | Name, category, price, stock, image, description, barcode, optional variant group and attributes; update includes ID and version |
| POST `/api/preferences` | Boolean `personalized`, `campaigns`, `push` |
| GET `/api/notifications` | Owner's recent activity; POST `/api/notifications/read` with ID or `all` |
| POST `/api/disputes` | `order`, `reason`; owner-scoped request |
| POST `/api/appeals` | `message`; one open appeal per restricted account |
| GET `/api/team?section={section}` | Staff only. Catalog permissions cover Trash. Owner reports accept a 7, 14, 30 or 90 day range. |
| POST `/api/team` | For catalog actions, send `action: lock`, product `id` and `version`. Use the returned `leaseId` as `token` with `trash`, `restore` or `catalog`. Cancel with `unlock`, `id` and `token`. Conflicts return 409. |
| POST `/api/operations/promotion` | Code, percent, minimum, maxUses, perOwner, days; admin |
| POST `/api/operations/campaign` | Title, body, optional category; admin queues delivery to eligible opted-in accounts |
| POST `/api/operations/payout` | Seller's requested sandbox amount; admin resolves in operations workspace |

The operations console provides role-specific forms for these tasks, including tracking, restrictions, appeal decisions, campaign status, payout decisions and dispute resolution. The mobile app also exposes discovery, cart, orders, preferences, notifications, barcode receiving and fulfillment, and supports explicit offline draft synchronization.

### Known release blockers

The release gate requires 100% scoped branches across backend, browser and native modules. The [dashboard verification report](QUALITY.md) records the latest local measurements and the earlier preview results separately. The coverage gate correctly fails. [Machine-readable evidence](verification-results.json) records the measurements. The mobile Hermes bundles and mocked component workflows have passed; native Android/iOS device tests have not been executed on this Windows environment, which has no Android SDK/emulator or iOS simulator. The original distributed PostgreSQL/Redis and TypeScript roadmap scope remains open under the current single-instance SQLite implementation. Resend and Google CAPTCHA are verified through sandbox/provider contract tests because no live credentials are configured. Real external payment/payout and remote-push transport are outside the local sandbox integration.

The [verification snapshot](verification-results.json) covers the gallery revision. Browser coverage is incomplete because the instrumented run timed out. Both Android and iOS JavaScript bundles exported with a synthetic API origin. These exports do not exercise a device. Rebuild all coverage reports and rerun the release gate on the candidate revision before publishing. The npm manifests are private. The Dockerfile builds the sandbox locally.
