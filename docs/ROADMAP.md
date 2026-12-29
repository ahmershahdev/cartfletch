# Cartfletch enterprise delivery roadmap

The local marketplace sandbox and expanded enterprise workflows are implemented. Acceptance checkboxes reflect verified workstreams. Remaining criteria continue to block the release. See [architecture](ARCHITECTURE.md), [security scope](SECURITY-ENGINEERING.md) and [verification evidence](QUALITY.md) for the actual delivered boundaries. The ten enterprise milestones below preserve the original target scope, including remaining work. The complete acceptance contract remains in force. See [local release acceptance](RELEASE-VALIDATION.md) for workflow coverage and measured evidence. The planned distributed stack and original coverage/device acceptance requirements remain open. Each milestone has one tracking issue with two detailed workstreams and explicit acceptance checks.

## Sandbox review · 2026-12-29

The [README](../README.md#sandbox-scope-and-release-requirements) separates the local delivery from the original release targets below. The foundation uses runtime validation in JavaScript, Expo, SQLite WAL and a persistent SQLite job queue. The catalog, checkout, inventory and service workstreams have automated sandbox evidence. The [test matrix](RELEASE-VALIDATION.md) identifies which checks exercise each role. The [quality report](QUALITY.md) records measurements and remaining validation gaps.

## M1 - Product research, domain architecture and delivery foundation

- [x] Define product scope, roles, journeys, original design and accessibility targets. Analyze at least three relevant design/product references and meaningful industry workflows. Document role/action matrix, logical ERD, architecture, domain invariants, security threats, data licensing and local sandbox boundaries. Roles: Shopper, seller owner, seller staff, stock operator, fulfillment operator, support agent, moderator, administrator.
- [x] Establish repository conventions, toolchain versions, modular architecture, API contracts, fixtures, Compose setup, CI and a test strategy for the single-instance sandbox.

The original architecture proposal included React Native/TypeScript, React Native Web, TanStack Query, a Node/TypeScript API, PostgreSQL and Redis. These remain outside the single-instance implementation.

**Exit criteria:** Both workstreams meet acceptance, required checks pass, risks and actual verification are documented. Update tests and final evidence before closing the milestone.

## M2 - Secure platform, identity and test foundation

- [x] Implement supported registration/invitation, verified normalized unique and non-disposable email policy, strong password authentication and MFA where accounts apply, scoped RBAC/tenancy, session/token lifecycle, admin bans/appeals and role/action tests.
- [x] Implement runtime type validation, protected API, CSRF and nonce CSP for browser surfaces, rate limits, authorization and safe projections, audit, quarantine scanning, signature/replay defense, secure local configuration, CI gates and baseline integration/smoke tests. Add mobile secure storage, native permissions, device/session lifecycle and offline safety. Device validation remains under M9.

**Exit criteria:** Both workstreams meet acceptance, required checks pass, risks and actual verification are documented. Update tests and final evidence before closing the milestone.

## M3 - Mobile catalog, sellers and discovery

The local app tests exercise product navigation, comparison, saving, category filters, QR input, manual barcode fallback, review submission and notification denial. Camera and notification adapters are mocked. Device acceptance remains under M9.

- [x] Seller onboarding, catalog, categories, attributes/variants, publishing and safe media upload, seller staff permissions.
- [x] Mobile product feed/search, filtering, comparison, wishlist, reviews, product detail, QR/barcode search and push preferences.

**Exit criteria:** Both workstreams meet acceptance, required checks pass, risks and actual verification are documented. Update tests and final evidence before closing the milestone.

## M4 - Cart, checkout and transaction integrity

The local checkout tests exercise offline confirmation, decline and retry, order history, split delivery and single-use stock under contention. See the workflow evidence in [release validation](RELEASE-VALIDATION.md).

- [x] Cart pricing, coupons, reservation, shipping/tax demo calculations, sandbox payment and state machine, signed webhook and idempotency.
- [x] Order history, split shipments, payment failure recovery, cart sync, offline drafts and final online confirmation.

**Exit criteria:** Both workstreams meet acceptance, required checks pass, risks and actual verification are documented. Update tests and final evidence before closing the milestone.

## M5 - Inventory, fulfillment and seller operations

- [x] Barcode receiving/picking/packing, stock locations, reservations, stock movements, race-safe last-unit purchase.
- [x] Seller app/console, fulfillment, delivery tracking simulator, cancellations, returns/RMA, partial refunds, support and moderation.

**Exit criteria:** Both workstreams meet acceptance, required checks pass, risks and actual verification are documented. Update tests and final evidence before closing the milestone.

## M6 - Growth, service and administration

- [x] Recommendations/rules-based feed, promotions, notifications, personalization preferences, campaigns, verified reviews and support.
- [x] Seller sales and payouts sandbox, platform reports, disputes, moderation, access and audit; accessible mobile UI and admin console.

**Exit criteria:** Both workstreams meet acceptance, required checks pass, risks and actual verification are documented. Update tests and final evidence before closing the milestone.

## M7 - Mobile commerce reliability and native features

- [x] Image caching, optional camera product scan, deep links, secure tokens, offline cart/interest sync and native checkout callbacks. Component tests use simulated native APIs.
- [x] Exercise 5–10 competing checkouts, duplicate webhooks and refunds, background/resume, stalled responses, corrupt product media, cache revision handling and seller/stock reconciliation in the sandbox. Device-level verification remains a release requirement under M9.

**Exit criteria:** Both workstreams meet acceptance, required checks pass, risks and actual verification are documented. Update tests and final evidence before closing the milestone.

## M8 - Design excellence, security and operational resilience

The website uses the requested light and dark themes. A separate system mode from the original brief is out of scope. The gallery review covers keyboard navigation, layout checks and an automated accessibility sample. Release sign-off still requires manual assistive technology and operational checks.

- [x] Deliver the sandbox interfaces, including loading, empty, error and offline/reconnect states, accessibility checks, light/dark themes and responsive workflows. Include public-page SEO, structured data, breadcrumbs, clean URLs, gzip/Brotli, cache invalidation, 404, public-only llms.txt and performance/visual reviews.
- [x] Exercise the sandbox threat model and controls for input, tenant access, signatures, audit, replay, contention, abuse, resource limits, uploads, scanner failure, retention, backup and recovery. Review dependencies, secrets and the container image. Cover payment, inventory, seller isolation, coupon and refund scenarios. See [measured results and limitations](QUALITY.md).

Production resource-exhaustion testing, operational monitoring, stolen-token scenarios on physical devices and a sustained load test remain part of release verification. The sandbox results do not certify production security.

**Exit criteria:** Both workstreams meet acceptance, required checks pass, risks and actual verification are documented. Update tests and final evidence before closing the milestone.

## M9 - Full branch coverage, E2E, concurrent users and stress repair

**Sandbox acceptance** covers the role and action matrix, local regression tests,
measured coverage gaps, and checkout contention with five and ten independent clients.
See [issue #9](https://github.com/ahmershahdev/cartfletch/issues/9) and the
[verification record](QUALITY.md). The following production requirements remain open.

- [ ] Require 100% scoped first-party project-wide branch coverage with module gates and documented generated/vendor exclusions only. Build role/action-to-test matrix. Exercise every supported task, failure, retry and denied action with unit, integration, contract, E2E and specific regression tests. Unit/component tests with Jest/RNTL and native E2E with Detox or Maestro on actual/simulated Android and iOS where compatible. Test permission denial, push, deep links, app resume, screen sizes, biometrics adapter, secure storage, offline queues, reconnect, camera/media/GPS capabilities as applicable, accessibility and native performance. Browser Playwright covers the website and operations UI.
- [ ] Run local Docker-backed smoke and complete workflows with 5 then 10 independent concurrent users or clients across roles, including race barriers. Use native E2E for mobile and Playwright for browser surfaces; run k6 load/stress/spike/soak on local environment, container restarts, faults, backup/restore, security and usability. Record failures, repair bugs, add regressions and rerun.

**Production exit criteria** require both workstreams to pass on the release candidate. Record the checks, risks and supporting evidence before publication.

## M10 - Release validation, portfolio documentation and wiki

**Sandbox acceptance** covers the reproducible local demo, screenshots, diagrams,
setup and API guides, dependency inventories, and review of the wiki and release
blockers. See [issue #10](https://github.com/ahmershahdev/cartfletch/issues/10).
The following checkboxes track the original release contract. No tag, package
publication, merge or deployment is implied by sandbox closure.

- [ ] Reproduce clean clone build and seed, run full CI/coverage, E2E and 5/10-user scenarios, load/stress, security, data integrity and stack-specific evaluation. Fix release blockers and retest. Publish measured reports, reproducible commands, limitations, SBOM, local Docker demo and release tag. Hosted deployment optional.
- [ ] Create original logo, actual architecture/ERD and stack diagrams (Mermaid), accurate setup, demo, API/user guides, model cards where appropriate, real screenshot grid (2x2 or 3x3) with alt text and aligned formatting. Update accurate public llms.txt/llms-full.txt and GitHub wiki/sidebar. Verify links and real evidence.

**Production exit criteria** require both workstreams to pass on the release candidate. Record the checks, risks and supporting evidence before publication.
