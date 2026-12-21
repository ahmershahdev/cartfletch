# Cartfletch

**Mobile-first marketplace and commerce operations**

Complete React Native commerce application with mobile-first shopping, seller operations, barcode-aware fulfillment and a responsive companion administration interface.

> Status: project foundation and planning. Implementation progress and measured verification results will be documented as milestones close.

## Product capabilities

- **Mobile catalog, sellers and discovery** — Seller onboarding, catalog, categories, attributes/variants, publishing and safe media upload, seller staff permissions. Mobile product feed/search, filtering, comparison, wishlist, reviews, product detail, QR/barcode search and push preferences.
- **Cart, checkout and transaction integrity** — Cart pricing, coupons, reservation, shipping/tax demo calculations, sandbox payment and state machine, signed webhook and idempotency. Order history, split shipments, payment failure recovery, cart sync, offline drafts and final online confirmation.
- **Inventory, fulfillment and seller operations** — Barcode receiving/picking/packing, stock locations, reservations, stock movements, race-safe last-unit purchase. Seller app/console, fulfillment, delivery tracking simulator, cancellations, returns/RMA, partial refunds, support and moderation.
- **Growth, service and administration** — Recommendations/rules-based feed, promotions, notifications, personalization preferences, campaigns, verified reviews and support. Seller sales and payouts sandbox, platform reports, disputes, moderation, access and audit; accessible mobile UI and admin console.
- **Mobile commerce reliability and native features** — Image caching, optional camera product scan, deep links, secure tokens, offline cart/interest sync and native checkout callbacks. 5–10 competing checkouts, duplicate webhook and refund, background/resume, low bandwidth, product media corruption, cache invalidation and seller/stock reconciliation.

## Users and technology

Shopper, seller owner, seller staff, stock operator, fulfillment operator, support agent, moderator, administrator.

Planned stack: React Native/TypeScript, React Native Web where useful, native modules, secure storage, SQLite/TanStack Query, Node/TypeScript API, PostgreSQL, Redis, background queues, Android/iOS.

## Roadmap

| Milestone | Scope |
|---|---|
| [M1](https://github.com/ahmershahdev/cartfletch/milestones) | Product research, domain architecture and delivery foundation |
| [M2](https://github.com/ahmershahdev/cartfletch/milestones) | Secure platform, identity and test foundation |
| [M3](https://github.com/ahmershahdev/cartfletch/milestones) | Mobile catalog, sellers and discovery |
| [M4](https://github.com/ahmershahdev/cartfletch/milestones) | Cart, checkout and transaction integrity |
| [M5](https://github.com/ahmershahdev/cartfletch/milestones) | Inventory, fulfillment and seller operations |
| [M6](https://github.com/ahmershahdev/cartfletch/milestones) | Growth, service and administration |
| [M7](https://github.com/ahmershahdev/cartfletch/milestones) | Mobile commerce reliability and native features |
| [M8](https://github.com/ahmershahdev/cartfletch/milestones) | Design excellence, security and operational resilience |
| [M9](https://github.com/ahmershahdev/cartfletch/milestones) | Full branch coverage, E2E, concurrent users and stress repair |
| [M10](https://github.com/ahmershahdev/cartfletch/milestones) | Release validation, portfolio documentation and wiki |

- [Detailed roadmap](docs/ROADMAP.md)
- [GitHub milestones](https://github.com/ahmershahdev/cartfletch/milestones)
- [Implementation issues](https://github.com/ahmershahdev/cartfletch/issues)
- [Architecture and logical ERD](docs/ARCHITECTURE.md)
- [Security engineering](docs/SECURITY-ENGINEERING.md)
- [100% branch coverage, multi-user and stress verification](docs/QUALITY.md)
- [Product design, accessibility and discoverability](docs/DESIGN.md)
- [Wiki](https://github.com/ahmershahdev/cartfletch/wiki) · [Wiki publication source](docs/wiki/README.md)

## Local development

M1 sets up pinned toolchains, reproducible local services and deterministic seed fixtures. M2–M7 implement the platform and domain modules. M9/M10 publish measured test and performance results and verified clean-clone instructions, original logo, actual final architecture, ERD, screenshots and demo. Hosted deployment remains optional.

## Contributing and license


[Contributing](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Security policy](SECURITY.md) · [Apache-2.0](LICENSE)
