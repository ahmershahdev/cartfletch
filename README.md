<p align="center"><img src="public/logo.svg" width="88" height="88" alt=""></p>
<h1 align="center">Cartfletch</h1>
<p align="center">A marketplace sandbox for shoppers, independent sellers and fulfillment teams</p>

**Preview status** · Checkout, payments and refunds are simulated. The coverage gate and native device validation remain open. See [release validation](docs/RELEASE-VALIDATION.md) for the remaining work.

![Halo Dome lamp with five interactive finish swatches](docs/screenshots/preview.jpg)

| Mobile collection | Missing page | Shopping tools | Footer |
| --- | --- | --- | --- |
| ![Mobile lamp finish selector](docs/screenshots/home390.jpg) | ![3D parcel and search](docs/screenshots/lost390.jpg) | ![Catalog search and sorting](docs/screenshots/shop390.jpg) | ![Departments and back to top](docs/screenshots/footer390.jpg) |

## Run locally

Use Node.js 22.24.0 LTS or a newer patched Node 22 release and npm. The local Docker image includes Node 22.24.0. The backend uses a persistent SQLite database created automatically on first start, with 12 original synthetic products in four categories. No service account, external API key or payment provider is required for local checkout.

```sh
npm ci
npm start
```

Open [http://localhost:3000](http://localhost:3000). Shop as a guest or create an account. During local account registration and password recovery, the six-digit verification email is written to an ignored file in `runtime/mail`. Open the latest matching message, enter the code within ten minutes, and it is consumed after success. From your account you can create a sandbox seller workspace and use its operations console. Enter `FLETCH10` at checkout for the sample promotion. All orders and refunds are simulated.

Use `.env.example` as the configuration reference. For administration, configure `ADMIN_EMAIL` and a unique `ADMIN_PASSWORD` of at least 12 characters before the first startup. Existing accounts are never silently promoted or reset. Delete the bootstrap password from the runtime environment after creating the admin. The public API base is configurable through `PUBLIC_ORIGIN`, `HOST`, `PORT` and `CANONICAL_ORIGIN`.

### Email and bot protection

Resend is integrated for transactional verification and password-reset emails. Set `RESEND_API_KEY` and `RESEND_FROM` using a verified sending domain when operating a live deployment. Keep the API key server-side. Pending code digests use a generated, persistent key stored beside the database, or an optional server-provided `EMAIL_CODE_SECRET` override. Local development automatically uses the local mail folder without external credentials. Production requires configured email delivery and never exposes verification codes in API responses.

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

## How Cartfletch works

| Layer | Implementation |
| --- | --- |
| Storefront | Server-rendered HTML, CSS, browser JavaScript and Three.js |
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

The diagram shows a subset of foreign keys from `src/store.js`. Guest orders can have no user. Each order line keeps the price and quantity at purchase time.

```mermaid
erDiagram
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

## Commerce and operations

- 162 demo listings, including 30 studio designs in five finishes. Each variant has its own opening inventory and searchable short code. Active product viewers expire after 30 seconds.
- Public offers and private codes with usage limits checked again in the order transaction. Admins can create or pause codes in the Promotions tab.
- Responsive glacier identity, a shoppable hero and a Three.js parcel, locally hosted fonts and generated product imagery, light and dark themes, accessible keyboard controls, custom selection and thin scrollbar.
- Search by product, seller or barcode, category filters, sort, product details, saved finds, verified buyer reviews, guest and account shopping.
- Server-owned integer-cent pricing, promotion, shipping calculation, idempotency keys, quote revisions, atomic stock deduction, orders, cancellation and return refunds.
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

## Enterprise milestone evidence

The [research and experience decisions](docs/RESEARCH.md) describe the design and role journeys. [Local release acceptance](docs/RELEASE-VALIDATION.md) maps the enterprise workflows to their test suites and operational checks. The [roadmap](docs/ROADMAP.md) retains the full acceptance criteria. Hosted deployment remains withheld until the release gates pass.
