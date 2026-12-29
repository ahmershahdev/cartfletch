<p align="center"><img src="public/logo.svg" width="88" height="88" alt=""></p>
<h1 align="center">Cartfletch</h1>
<p align="center">A marketplace sandbox for shoppers, independent sellers and fulfillment teams</p>

[Run locally](#run-locally) · [Tech stack](#tech-stack) · [Architecture](#architecture) · [Commerce ERD](#commerce-erd) · [Wiki](https://github.com/ahmershahdev/cartfletch/wiki)

**Local preview** · Checkout, payments, shipping and refunds are simulated. You can explore the seeded marketplace without external services. [Release requirements](#sandbox-scope-and-release-requirements) remain open.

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
    <td width="50%"><a href="docs/screenshots/gallery.jpg"><img src="docs/screenshots/gallery.jpg" alt="Halo Dome lamp in cobalt with seven finish selectors"></a><br><strong>Choose a finish</strong> · Halo Dome</td>
    <td width="50%"><a href="docs/screenshots/catalog.jpg"><img src="docs/screenshots/catalog.jpg" alt="Four products with category filters, prices and comparison controls"></a><br><strong>Browse the catalog</strong> · Light theme</td>
  </tr>
  <tr>
    <td width="50%"><a href="docs/screenshots/headphones.jpg"><img src="docs/screenshots/headphones.jpg" alt="Studio Wireless Headphones with stock, price and Add to bag"></a><br><strong>Inspect a product</strong> · Dark theme</td>
    <td width="50%"><a href="docs/screenshots/warranty.jpg"><img src="docs/screenshots/warranty.jpg" alt="Warranty guide with order lookup and fault reporting steps"></a><br><strong>Get help</strong> · Warranty guide</td>
  </tr>
</table>

## Website and mobile app

Cartfletch has two clients. Open the website to shop, manage a store or use the full admin dashboard. Run the Expo app for native Android and iOS shopping, saved items, order tracking and barcode workflows. Both clients use the same marketplace API.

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

See the [full architecture and data relationships](docs/ARCHITECTURE.md) for
identity, inventory reservations, refunds and shipment tracking.

## Run locally

Use Node.js 22.24.0 LTS or a newer patched Node 22 release and npm. The local Docker image includes Node 22.24.0. The backend uses a persistent SQLite database created automatically on first start, with 46 designs and 407 SKUs on a fresh database. No service account, external API key or payment provider is required for local checkout.

```sh
npm ci
npm start
```

Open [http://localhost:3000](http://localhost:3000). Shop as a guest or create an account. During local account registration and password recovery, the six-digit verification email is written to an ignored file in `runtime/mail`. Open the latest matching message, enter the code within ten minutes, and it is consumed after success. From your account you can create a sandbox seller workspace and use its operations console. Enter `FLETCH10` at checkout for the sample promotion. All orders and refunds are simulated.

Use `.env.example` as the configuration reference. For administration, configure `ADMIN_EMAIL` and a unique `ADMIN_PASSWORD` of at least 12 characters before the first startup. Existing accounts are never silently promoted or reset. Delete the bootstrap password from the runtime environment after creating the admin. After email verification, open **Account → Administration** (`/admin`). Owners can review vendors, manage the catalog, handle support and fulfillment, and delegate access under **Team**. Granting a new permission ends that user’s existing sessions. Owner and delegated sessions expire one hour after sign-in. Owner tools and payouts are linked from the dashboard. Team permission changes require the owner’s current password. The admin workspace checks access when the tab becomes visible and once per minute while it stays visible.

The admin sidebar stays open. Each section has an expandable guide above the working area. Use **Catalog → Move to Trash** to withdraw a listing. **Trash → Restore** brings it back as hidden. Check the listing before publishing again. Order history and reviews are preserved. Opening a listing confirmation reserves that row for up to 90 seconds. Cancel to release it early. If another reviewer holds the row, refresh after their review ends.

The owner dashboard compares 7, 14, 30 or 90 UTC calendar days with the preceding period. Net receipts include shipping and tax, subtract refunds from the original sale and exclude canceled orders. Units count ordered items on noncanceled orders. For single-day batches, the chart and CSV zoom into the active interval. Use Ctrl+K or Cmd+K to search available pages.

The public API base is configurable through `PUBLIC_ORIGIN`, `HOST`, `PORT` and `CANONICAL_ORIGIN`.

### Explore a populated sandbox

Run `npm run demo` to build the showcase once and serve it at [127.0.0.1:3196](http://127.0.0.1:3196). Use `npm run demo:seed` to prepare the data without starting a server. Both commands reuse the existing showcase. The first run takes several minutes because each shopper registers, verifies their email and signs in with a separate code.

The isolated database in `runtime/showcase` contains 48 fictional shoppers, private avatars, addresses, sandbox orders and two to four sample reviews per in-stock SKU on a fresh catalog. Each review has a delivered order line. Sample scores are excluded from search-engine rating metadata. The regular development database stays separate.

Use the generated shopper or owner credentials in `runtime/showcase/accounts.json` and retrieve the current login code from `runtime/mail`. These files are private and ignored by Git. The showcase binds to loopback and uses local mail only.

### Email and bot protection

Registration, sign-in and password recovery use single-use six-digit codes that expire after 10 minutes. Sign-in requires the password and any enabled authenticator before sending a code. The session is issued after email verification. Resend handles delivery when configured. Set `RESEND_API_KEY` and `RESEND_FROM` using a verified sending domain when operating a live deployment. Keep the API key server-side. Pending code digests use a generated, persistent key stored beside the database, or an optional server-provided `EMAIL_CODE_SECRET` override. Local development automatically uses the local mail folder without external credentials. Production requires configured email delivery and never exposes verification codes in API responses.

Google reCAPTCHA supports `v2`, `v3`, and `adaptive` modes with the corresponding public site keys and private server secrets. `adaptive` requests a v2 challenge when v3 confidence falls below the configured threshold. In the default `off` mode, the honeypot, rate limits, CSRF, nonce CSP and email verification remain active, and no Google widget is loaded. The native app supports the local/no-CAPTCHA flow; when a deployment enables Google, browser human verification is required.

### Native app

```sh
cd mobile
npm ci
cd ..
```

Set `EXPO_PUBLIC_API_ORIGIN` to a reachable backend origin in `mobile/.env` (see `mobile/.env.example`). Android emulator uses `http://10.0.2.2:3000`; iOS simulator uses the host's localhost; a physical device requires the host's reachable LAN address and `HOST=0.0.0.0` on a trusted development network. Release builds require HTTPS.

```sh
npm --prefix mobile start
```

Expo Go or an Expo development build is needed to run on a device. The native app supports catalog discovery, camera barcode search, cached public catalog, shopping bag and explicit offline drafts, secure session storage, account authentication, checkout, orders, and basic inventory/fulfillment operations.

## Commerce and operations

- 46 catalog designs and 407 SKUs on a fresh database. The 30 original studio designs and four garments each have seven finishes. Apparel ranges from S through XXL. Each variant has its own opening inventory and searchable short code. Active product viewers expire after 30 seconds.
- Public offers and private codes with usage limits checked again in the order transaction. Admins can create or pause codes in the Promotions tab.
- An interactive Halo Dome lamp and a Three.js parcel, locally hosted fonts and generated product imagery, light and dark themes, accessible keyboard controls, custom selection and thin scrollbar.
- Search by product, seller or barcode, category filters, sort, product details, saved finds, verified buyer reviews, guest and account shopping.
- Server-owned integer-cent pricing, promotion, shipping calculation, idempotency keys, quote revisions, atomic stock deduction, orders, cancellation and return refunds.
- Profile photos, verified contact emails, optional address pins, primary email promotion, coupon wallets and order tracking. See [the shopping guide](docs/wiki/Shopping.md) for the sandbox workflow.
- Vendor review gates new listings. Administrators can delegate vendor review, catalog, support and fulfillment independently through `/admin/team`.
- Seller onboarding, catalog creation and publishing, inventory adjustment with version checks, seller-scoped fulfillment, staff invitations, support, review moderation and administrator activity log.
- SSR metadata, canonical links, Open Graph, Product and BreadcrumbList structured data, sitemap, robots and public LLM documentation for `cartfletch.ahmershah.dev`.
- Cookie sessions with CSRF and origin validation, fresh nonce CSP, password scrypt, verified email and one-time recovery codes via Resend/local mail, optional reCAPTCHA v2/v3 and honeypot, optional authenticator MFA, request limits, role and ownership authorization, parameterized SQL, signed sandbox webhook and replay protection.

## Verification

```sh
npm run check
npx playwright install chromium firefox webkit
npm run e2e
npm --prefix mobile run check
npm --prefix mobile run bundle
```

The integration suite starts a temporary isolated server and verifies public metadata/cache behavior, session/CSRF/origin validation, injection resistance, ownership/tenant isolation, stock races with ten independent guest clients, checkout idempotency, signed webhook replay, fulfillment, returns, stock version checks, native bearer rotation, email-code expiry/replay, password reset revocation, mocked Resend/reCAPTCHA validation and transaction rollback. Playwright exercises the actual desktop and mobile browser storefront and checkout. The native bundle command compiles JavaScript for Android and iOS; device execution requires a native runtime.

## Project references

- [GitHub Wiki](https://github.com/ahmershahdev/cartfletch/wiki) · [Wiki source](docs/wiki/Home.md) · [Shopping and promotions](docs/wiki/Shopping.md)

- [Implemented architecture](docs/ARCHITECTURE.md)
- [Design and media](docs/DESIGN.md)
- [Security baseline and limits](docs/SECURITY-ENGINEERING.md)
- [Verification and release evidence](docs/QUALITY.md)
- [Enterprise roadmap](docs/ROADMAP.md)
- [Security reporting](SECURITY.md)
- [Contributing](CONTRIBUTING.md)

## Deployment

The app is designed for one persistent instance behind an HTTPS reverse proxy. Use a durable database volume and configure the public HTTPS origin. `CANONICAL_ORIGIN` defaults to `https://cartfletch.ahmershah.dev`. A container image and compose setup are provided. Production secrets belong in the runtime environment, not in source or frontend bundles. Domain provisioning, real payments, account email delivery and app-store releases require external service configuration. See the architecture and security documentation for remaining enterprise roadmap work.

Apache-2.0. See [LICENSE](LICENSE).

## Sandbox scope and release requirements

**All ten sandbox milestones are closed. Production release is blocked.** The
[quality review](https://github.com/ahmershahdev/cartfletch/issues/9) and
[release review](https://github.com/ahmershahdev/cartfletch/issues/10) separate
the verified demo from the original enterprise requirements. A production release still requires passing CI on the exact candidate. Both npm
manifests are private. No package or version tag is required to run the sandbox.

The sandbox runs on one Node.js instance with SQLite. This keeps sign-up, order processing and stock reservations reproducible on a developer machine. The Expo client shares the same API. PostgreSQL, Redis, background workers and a TypeScript migration remain outside this single-instance build. Validate cross-instance locking, shared rate limits and recovery before scaling it horizontally.

| Milestones | What you can try | What still needs verification |
| --- | --- | --- |
| 1–2 · Foundation and identity | Start a seeded store, verify a local email code, sign in and manage sessions. | Configure and validate external mail, bot protection and production secrets in the target environment. |
| 3–6 · Marketplace | Browse finishes, compare products, apply coupons, check out, fulfill orders and review delivered items. | Payment, shipping, seller payouts and refunds remain simulations. |
| 7 · Native reliability | Run the Expo client and component tests with simulated platform capabilities. | Exercise camera permissions, secure storage, deep links, offline recovery and resume on Android and iOS. |
| 8 · Experience and resilience | Try the light and dark themes, keyboard navigation and reduced motion. Reproduce local contention and restart tests. | Complete assistive technology, operational security and sustained load validation on the release build. |
| 9 · Quality | Run the [verification commands](#verification) and inspect the [test results](docs/QUALITY.md). The five- and ten-client races each produced one successful sale. | Reach 100% branch coverage for each server, browser and native module. Run Android and iOS device tests, assistive technology checks and sustained load tests. |
| 10 · Release review | Review the seeded demo, architecture diagrams, screenshots, [dependency inventories](docs/sbom) and [wiki](https://github.com/ahmershahdev/cartfletch/wiki). | Reproduce the final clean build, refresh the release image scan and inventories, pass CI and device checks, and obtain approval before tagging or publishing. |

Closing a sandbox tracking issue records the scope reviewed for the local demo. It does not waive a release check. The [release checklist](docs/RELEASE-VALIDATION.md) and [original milestone criteria](docs/ROADMAP.md) retain the outstanding requirements.

## Enterprise milestone evidence

The [research and experience decisions](docs/RESEARCH.md) describe the design and role journeys. [Local release acceptance](docs/RELEASE-VALIDATION.md) maps the enterprise workflows to their test suites and operational checks. The [roadmap](docs/ROADMAP.md) retains the full acceptance criteria. Hosted deployment remains withheld until the release gates pass.
