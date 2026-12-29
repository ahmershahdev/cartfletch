# Verification and release evidence

The marketplace sandbox was implemented and tested locally on Windows, Node.js 22.19.0. The original enterprise quality targets remain listed in `ROADMAP.md`. The measured evidence below describes this release's actual scope.

## Sandbox milestone review · 2026-12-29

The maintainer accepted the local sandbox scope for milestones 9 and 10.
Production remains blocked. The follow-up results below include working tree
changes beyond `ddf67a7`. Earlier clone, container and bundle results retain
their original scope.

| Check | Result |
| --- | --- |
| Clean install | Installed the current source snapshot in a fresh directory. The seed verified 48 profiles, 506 delivered orders and 1,226 sample reviews across 407 products. |
| Dependency checks | The server and mobile npm audits each reported zero known vulnerabilities. |
| Browser | All 36 instrumented Chromium tests passed on desktop and emulated Pixel 7. Branch coverage was 876 of 1,680 (52.14%). |
| Server | 31 tests passed. Branch coverage was 1,298 of 1,485 (87.40%). |
| Expo | 26 tests passed. Branch coverage was 405 of 531 (76.27%). This includes the request helper and Expo entry point. |
| Checkout contention | With five and ten independent API clients, exactly one order succeeded per race. The other four or nine clients received stock conflicts. Replaying the successful request preserved the order. Cancellation restored stock. |
| Order splitting | Two sellers produced two shipments. Cancellation succeeded. |
| Documentation | Checked the local Markdown targets, sidebar pages, pinned file paths and the generated ten-page wiki preview. Parsed the three CycloneDX inventories and the runtime SARIF file. |

The enterprise test server originally missed its startup deadline under load.
The harness now waits for the server's listening event and checks the health
endpoint. The rerun used the following commands from the repository root.

```sh
node node_modules/c8/bin/c8.js --all --include="src/**/*.js" --reporter=text --reporter=json-summary --reporter=html node --test --test-concurrency=2 tests/*.test.js
npm --prefix mobile run coverage
npm run coverage:web
npm run coverage:gate
```

The first browser run timed out during administration and found a hidden
parcel canvas on mobile. The rerun allowed more time for instrumentation
and kept the parcel visible at narrow widths. The results above supersede
the earlier timeout. The [results file](verification-results.json) records
this review under `sandboxReview` and preserves the older measurements.

The release gate failed on all three branch coverage targets. It rejects missing modules, malformed branch counts, empty
reports and uncovered branches. Browser instrumentation isolates each run and
withholds the summary when a test fails. The production threshold remains 100%
for each module.

Docker Desktop failed to start during this review. The contention and order
checks ran on a fresh loopback Node process with a temporary SQLite database.
To repeat them, point both `TEST_ORIGIN` and `TEST_BROWSER_ORIGIN` at the same
disposable development instance and run `npm run validate:docker`. The test
creates and cancels orders. The previous Docker and k6 results below are
historical. Repeat them on the release candidate.

## Earlier gallery and transaction review · 2026-12-29

An independent local clone at `a49fa07` passed `npm ci --prefer-offline --ignore-scripts --no-audit --no-fund`, `node scripts/demo.mjs --seed-only` and `npm run check` with 30 passing server tests. The seed verified 48 synthetic profiles. The Docker build completed from the application sources. The separate mobile workspace exported Android and iOS Hermes bundles with a synthetic API origin. The subsequent concurrent refund test at `25806fb` passed in a focused rerun.

The server suite passed 30 tests with 87.38% branch coverage. The native suite passed 25 tests with 76.22% branch coverage. Both npm dependency audits reported zero vulnerabilities. The instrumented browser run exceeded the time limit during the administrator promotions flow and was stopped. It provides no valid new browser coverage percentage. The earlier measurements below remain historical. Device verification and the 100% release gates are outstanding.

The native recovery tests simulate an image decode failure and an offline saved item. The product still opens after an image error. Returning to the foreground refreshes the catalog and waits for explicit confirmation before applying the saved item. Tests with a fake clock verify that the app aborts a stalled request after 20 seconds, including a response that stalls after headers arrive. The request helper never retries a write automatically. Actual device storage, network transitions and lifecycle behavior require separate checks.

The local review covered 21 storefront routes at 390 and 1440 CSS pixels, including the missing-page response. The rendered pages fit both widths. Additional checks covered the opening composition at narrow and tablet widths, light and dark surfaces, the account entry form and the admin dashboard. The admin walkthrough exercised export, keyboard search, the catalog confirmation dialog, cancellation, trash, fulfillment and account security. Switching sections issued no document requests. This is a visual and interaction sample. Screen-reader and physical-device testing remain outstanding.

The Docker checkout script ran with five and ten independent clients. Each group produced one sale and four or nine stock conflicts. Replaying the successful request returned the same result. Cancellation restored stock. Split shipments, restart recovery, session continuity and the snapshot check passed.

The warehouse regression sent two simultaneous approval requests for the same partial return, then retried it. One approval succeeded and both duplicates returned HTTP 409. The test checked the refund amount, one restored unit, the seller balance and both reconciliation reports. The integration suite separately checks duplicate signed payment events.

The focused Playwright rerun passed eight tests in desktop and mobile Chromium with tracing disabled. It covered admin promotions and appeals, shopping through checkout, customer care navigation, layout width and keyboard finish selection. It did not instrument coverage. The interactive walkthrough also verified that sorting preserves the search query, changing the finish updates the purchase link, and the account form can switch between registration and recovery.

At `4eeaace`, Gitleaks reported no findings on the exported source tree or the text patches from `git log -p --no-ext-diff --no-color --full-history HEAD`. These scans cover the checked branch. They exclude other branches and untracked files. The separate Git history scan over a Windows bind mount stalled and is excluded.

Docker Scout indexed 37 packages in the rebuilt sandbox image and reported no known vulnerabilities. See the [runtime inventory](sbom/runtime.cdx.json) and [SARIF report](sbom/runtime-vulnerability-scan.sarif). This result describes that image and the vulnerability data available when it was scanned.

The axe-core checks reported no violations for the selected WCAG rules on 22 routes and eight authenticated admin states. The rule tags were `wcag2a`, `wcag2aa` and `wcag21aa`. The sample included public pages, signed-out tools and the missing-page response. The dashboard checks covered light, dark and mobile overviews, the catalog, the listing confirmation and trash. After a timeout, operations and security passed in a separate mobile run. The test browser allowed script injection for the scanner. The application CSP stayed unchanged. Screen-reader and real-device checks remain open.

### Local traffic measurements

The first run used the Windows host bridge. Load exceeded the 1.5 s p95 limit at 2.29 s. Spike produced 162 unexpected responses in 188 requests. The catalog now fetches one extra row for pagination, indexes finish groups by seller and design, and reuses static asset hashes while file metadata is unchanged.

The second run used k6 1.4.2 in the application container's network namespace and restarted the app between profiles. This isolates the app from the host bridge and clears the previous rate-limit window. The thresholds in `scripts/k6-local.js` were unchanged. The two runs use different network paths, so the difference cannot be attributed to the code changes alone.

| Profile | Requests | HTTP 429 | Unexpected | HTTP p95 |
| --- | ---: | ---: | ---: | ---: |
| Load | 220 | 0 | 0 | 68 ms |
| Stress | 4,992 | 4,632 | 0 | 38.93 ms |
| Spike | 2,968 | 2,599 | 0 | 281.47 ms |
| Two-minute soak | 120 | 0 | 0 | 50.37 ms |

These measurements include throttled requests. Stress and spike primarily measure rejection behavior. They cannot establish sustainable checkout capacity.

### Windows host bridge follow-up

On the rebuilt image the spike profile passed with 2,179 requests, including 1,819 throttled requests, no unexpected responses and 582.33 ms p95. The first load retry reached 1.26 s p95 with one timeout in 195 requests. After waiting for the health endpoint and finishing the scans, a separate load run passed with 211 requests, no rate limits, no unexpected responses and 415.01 ms p95. The earlier timeouts remain relevant. Measure performance on the intended host and run a longer soak before release.

## Local dashboard verification · 2026-12-29

The local working tree passed 29 server and domain tests and 20 native component tests. The first desktop and mobile Chromium coverage run passed 30 of 32 scenarios. The checkout and account-recovery scenarios reported a browser transition error on desktop. After changing the storefront entrance animation, both passed in an instrumented desktop rerun. The dashboard test checks navigation without document requests, browser history, accessible search, confirmation cancellation, trash and restore, and sign-out from a second client. The native tests exercise simulated QR input, denied camera and notification permissions, split shipments and review submission. Expo exported Android and iOS bundles using a synthetic API origin. No device E2E was run.

| Branch measurement | Covered / total | Percent |
| --- | ---: | ---: |
| Server | 1,275 / 1,461 | 87.26% |
| Browser | 981 / 1,583 | 61.97% |
| Native | 386 / 526 | 73.38% |

The browser measurement includes the original 32 scenarios before the final corrections. It now instruments the workspace, admin dashboard and viewer scripts alongside the storefront and scene. The 100% gate fails in all three scopes. This snapshot describes local development checks and does not certify a release.

A local Docker validation image built during this revision passed the five- and ten-client last-unit races, duplicate order replay, cancellation, split shipment and restart recovery checks. Each race produced one sale. The k6 1.4.2 profiles exercised the public read routes on an isolated container with a restart before each profile. All four met their configured thresholds. The overload runs mostly measured rate-limited responses, so their latencies cannot establish successful checkout throughput.

| Profile | Requests | Rate limited | HTTP p95 |
| --- | ---: | ---: | ---: |
| Load | 220 | 0 | 23.16 ms |
| Stress | 5,017 | 4,658 | 19.74 ms |
| Spike | 3,431 | 3,072 | 4.50 ms |
| Soak | 120 | 0 | 32.80 ms |

## Earlier marketplace preview verification

[CI run for 1abcd2b](https://github.com/ahmershahdev/cartfletch/actions/runs/52334324385) passed the backend checks, browser workflows, instrumented browser run, native tests, Expo exports and both high-severity npm audit checks. Both application jobs failed the branch gate.

| Scope | Covered branches | Coverage | Required |
| --- | ---: | ---: | ---: |
| Backend | 920 / 1,058 | 86.95% | 100% |
| Browser | 500 / 815 | 61.34% | 100% |
| Native | 361 / 522 | 69.15% | 100% |

Local Docker checks used the earlier preview image built from 0c8b6cb. Five and ten competing browser/native API clients each produced one successful checkout. Replays returned the original order, and cancellation restored stock.

The k6 1.4.2 runs used separate seeded containers and the read-only routes in `scripts/k6-local.js`. The stress and spike profiles mostly measured rate-limit responses. Their timings include HTTP 429 and cannot establish successful transaction capacity.

| Profile | Requests | Rate limited | HTTP p95 |
| --- | ---: | ---: | ---: |
| Load | 220 | 0 | 9.65 ms |
| Stress | 5,092 | 4,733 | 4.54 ms |
| Spike | 3,371 | 3,012 | 24.30 ms |
| Soak (2 minutes) | 120 | 0 | 13.83 ms |

The server SBOM was regenerated from the lockfile with `npm sbom --sbom-format=cyclonedx --package-lock-only`. The runtime inventory and scan artifacts below describe the earlier baseline. Regenerate those artifacts on the release image. Device validation, a sustained soak and the remaining quality gates are open.

## Earlier sandbox baseline

| Check | Result |
|---|---|
| `npm run check` | Passed, 13 integration/provider scenarios with SSR, permissions, commerce races, MFA, email challenges, password reset, nonce CSP, CSRF, rate limits and mocked Resend/reCAPTCHA verification |
| `npm run e2e` | Passed, 8 Chromium scenarios covering shopper checkout/cancellation, seller publishing/stock adjustment, actual Three.js rendering, light/dark appearance, password visibility/strength, email verification/reset and mocked adaptive CAPTCHA on desktop and Pixel 7 mobile viewport |
| `npm --prefix mobile run check` | Expo dependencies compatible |
| `npm --prefix mobile run bundle` | Both Android and iOS JavaScript/Hermes bundles compiled |
| `npm run benchmark` | 200 public catalog requests, no failed responses; online SQLite backup restored with integrity check `ok` and matching 12 products |
| `docker compose up -d --build` | Local container built and served the persisted sandbox at `127.0.0.1:3000` |
| `npm audit` | Web/server and native dependency audits reported zero known advisories after updating the affected transitive dependencies |

The checkout race scenario created ten independent guest sessions, each attempting to buy the final stock unit at a barrier. Exactly one checkout succeeded and nine returned controlled conflicts. Five repeat checkout requests using the winning idempotency key returned the same order; stock remained zero until an approved refund/return. A duplicate signed webhook and repeated cancellation/return approval were also rejected or deduplicated as appropriate.

## Measured local baseline

`npm run benchmark` starts an isolated server and database and measures short catalog read workloads (wall-clock HTTP round trip, not a sustained load test).

| Concurrent clients | Requests | Failed | p50 | p95 | p99 | Requests/s |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 5 | 50 | 0 | 14.55 ms | 43.77 ms | 47.79 ms | 270.4 |
| 10 | 150 | 0 | 35.57 ms | 69.23 ms | 90.58 ms | 264.1 |

Results vary by machine and load. The backup exercise uses SQLite's online backup API and checks the restored catalog and `PRAGMA integrity_check`. The application checks workflow runs source checks, server tests, Chromium E2E and native exports on CI.

## Screenshot evidence

![Cartfletch homepage with the Halo Dome lamp and finish controls](screenshots/preview.jpg)

## Earlier verification limitations

The native Android/iOS *bundles* were exported successfully; actual emulator and physical device interaction were not available in this environment. Device camera, push, accessibility, real email and payment provider behavior require their corresponding runtime or integration. The original roadmap's strict 100% first-party branch coverage, full ASVS/MASVS traceability and independent security review, Firefox/WebKit and native E2E, long-running stress/spike/soak and recovery drills, and application-store release remain open. No unmeasured coverage or award certification is claimed.

## Enterprise milestone validation

The expanded implementation, role/action matrix, recovery commands and remaining acceptance gates are recorded in [RELEASE-VALIDATION.md](RELEASE-VALIDATION.md). The local release remains withheld while the strict branch and native device requirements are open.

### Final hardened local Docker k6 results

| Profile | Max virtual users | Requests | Unexpected status responses | Rate-limited responses | p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Load (5 then 10 VUs) | 10 | 220 | 0 | 0 | 4.73 ms |
| Stress | 60 | 5,106 | 0 | 4,747 | 3.29 ms |
| Spike | 50 | 3,386 | 0 | 3,027 | 12.49 ms |
| Soak (2 minutes) | 2 | 120 | 0 | 0 | 7.44 ms |

All four profile thresholds passed. Stress and spike deliberately exercised the 360-request-per-minute IP rate limiter. Their high HTTP 429 rate is expected overload protection. These are brief local profiles, not evidence of unlimited production capacity. The isolated Docker container restarted successfully between profiles.

The Docker commerce check separately exercised five and ten independent mixed browser/native API clients. Each race produced exactly one order, respectively four and nine inventory conflicts, a stable replay result, and a successful stock-restoring cancellation. A multi-seller order produced two shipments. The actual local ClamAV daemon returned a clean verdict for benign bytes and detected the standard EICAR test string. Its packaged signatures were flagged as older than seven days; the optional scanner Compose profile enables normal signature refresh.

### Reproducible runtime and artifacts

The final image builds with `npm ci --omit=dev` on Node 22.24.0 and runs in a digest-pinned distroless runtime. Docker Scout indexed 34 runtime packages and found no known vulnerabilities across the analyzed severities. Both npm audits reported zero known vulnerabilities after dependency overrides and clean-lock validation. The [server SBOM](sbom/server.cdx.json), [mobile SBOM](sbom/mobile.cdx.json), [runtime SBOM](sbom/runtime.cdx.json) and [runtime vulnerability scan](sbom/runtime-vulnerability-scan.sarif) are retained locally. The Mermaid CLI rendered all three architecture diagrams successfully.

An isolated named Docker volume preserved a genuine synthetic session, order and stock reduction after process restart, passed SQLite snapshot integrity validation, and reconciled stock on cancellation. The original local demo data was kept outside that recovery drill.

### Recorded acceptance checks before the storefront redesign

| Check | Result |
| --- | --- |
| Backend integration, domain, authentication and SEO tests | 21 passed |
| Browser workflows | 24 passed across the final Chromium desktop/mobile, Firefox and WebKit runs |
| Native Jest/RNTL tests | 12 passed |
| Expo dependency check and Android/iOS Hermes bundles | Passed |
| Backend branch coverage | 87.03% (906/1041) |
| Browser branch coverage | 67.21% (535/796) |
| Native branch coverage | 65.3% (320/490) |
| Strict 100% release coverage gate | Failed, release withheld |
| Final runtime Docker Scout scan | Zero known findings across 34 indexed packages |
| Full npm audits | Zero known advisories in both workspaces |
| Local Docker commerce and persistent-volume recovery | Passed |
| Original architecture diagrams | All three rendered successfully by Mermaid CLI |

[Machine-readable results](verification-results.json) provide actual branch and final k6 measurements. Local SDK/device execution and the original distributed architecture remain open.
