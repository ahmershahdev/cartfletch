# Security engineering

Cartfletch implements a sandbox marketplace with a single persistent Node process and SQLite database. The OWASP ASVS and MASVS roadmap remains the target for a live deployment. This document describes the implemented controls and deployment prerequisites.

| Boundary | Implemented control |
|---|---|
| Browser requests | Per-response nonce CSP, restrictive source policy, frame denial, nosniff, referrer and permissions policies, HSTS for HTTPS production origin |
| Sessions | Random 256-bit tokens stored as SHA-256 digests, expiry, rotation on login/logout, HttpOnly SameSite cookies and Secure host-prefixed cookies in production |
| CSRF | Random session-bound token, constant-time token check, configured same-origin validation, cross-site fetch rejection |
| Native | Explicit bearer sessions, SecureStore credential and offline draft storage, HTTPS requirement for release, camera permission prompt |
| Authentication | Normalized unique emails, email ownership verification before new account creation, scrypt password hashing, strength guidance and basic weak-password rejection, optional TOTP MFA, single-use hashed recovery codes and session revocation on password reset or factor change |
| Authorization | Server-owned roles, target-account staff invitation acceptance, object ownership, seller scope, role-specific data projection |
| Injection | Parameter-bound SQL statements, allowlisted sort expressions and catalog media, input length/type/range checks, HTML and structured-data escaping |
| Traffic abuse | Bounded per-IP, account and session rate buckets, honeypot, optional Google reCAPTCHA v2/v3/adaptive verification, sensitive operation quotas, auth concurrency cap, payload/header limits, timeouts, max connection count and retry headers |
| Integrity | SQL constraints, atomic transaction rollback, conditional stock updates, quote revision, scoped checkout idempotency, optimistic stock versions, signed webhook timestamp and deduplication |
| Data exposure | Private responses and nonce-bearing HTML use no-store; public cache is revalidated; public LLM documents and sitemap exclude private data |
| Audit | Append-only application event records for sensitive commerce and administration actions, with redacted projections |

## Staff actions and listing recovery

Admin HTML, section data and mutations enforce permissions on the server. Owners and delegates have a one-hour session limit. Team permission changes require current password confirmation and are rate limited. The dashboard checks access when a tab returns to the foreground and every minute while visible. Each API call still authorizes independently.

The catalog uses a short application-level lease per product. The confirmation dialog never holds an open database transaction. A lock belongs to the session and a unique lease ID. It expires within 90 seconds or on session deletion. Cancellation releases only its matching lease. A stock adjustment can still invalidate the product version during confirmation.

Trash and restore run inside SQLite immediate transactions. They check permission, lease, version and current trash state, remove queued publication, change visibility, advance the version and write an audit entry. The database prevents publishing a trashed listing. Restores are hidden. A legacy versioned visibility request can proceed only without a competing lease. Trash has no automatic purge. Financial records, reviews and stock history retain their product references.

## Email verification and recovery

The server generates six-digit codes with a cryptographically secure random number generator. A keyed HMAC digest, random challenge ID, requesting session, intended purpose, issued time, exact ten-minute expiry, attempt counter and pending credentials are stored in SQLite. Account creation occurs only after successful proof. Sign-in checks the password and any enabled second factor before sending a new email code. Both clients finish sign-in through `POST /api/email/verify`. The login email limit is separate from the registration and recovery limit to preserve access when reset requests reach their cap. A code is deleted inside the same transaction as account creation or password update. Resend replaces the previous code after a one-minute cooldown. Five wrong entries exhaust the challenge. Password resets revoke sessions and preserve configured TOTP. Real messages are sent through Resend with server-held credentials and idempotency keys. In development, local mail files are written to the ignored `runtime/mail` directory. Test environments can expose synthetic codes solely to automated fixtures. Production requires configured Resend delivery.

When configured, Google v3 tokens are verified on the server with hostname, action, score and provider success checks. If the adaptive score falls below the threshold, the form presents a v2 widget in the authentication flow. Separate v2 and v3 credentials remain in the server environment; only the site keys reach the browser. CAPTCHA is optional, and the keyless local flow retains persistent email code attempt limits, honeypot, request limits and CSRF protection. Google integration requires actual registered keys to perform live verification. The native client uses the keyless flow and a live native CAPTCHA handoff remains a deployment integration.

## Threats and verification

The integration tests cover cross-origin and CSRF failures, missing role and owner permissions, SQL metacharacter input, stale inventory versions, stock contention, order cancellation, return and webhook replay, TOTP recovery and role invitation acceptance, native session rotation, email code expiry/replay, password reset revocation, mocked Resend and reCAPTCHA provider behavior, and rate limiting. Browser tests inspect CSP violations and end-to-end checkout. The database is initialized with synthetic data. No real money is collected.

## Runtime requirements and residual work

Use HTTPS in production with `PUBLIC_ORIGIN` matching the actual origin. Configure trusted reverse proxy traffic limiting and firewall controls at the ingress layer. The application's local in-memory rate limiter keys requests by socket address, so a reverse proxy should enforce client-address quotas itself. Run exactly one application instance per SQLite database, on a durable volume with filesystem encryption and restricted permissions. Store administrative and webhook bootstrap credentials in the deployment secret store. The application never exposes them to the client.

The local implementation rejects known disposable email domains, encrypts TOTP factors with an AES-GCM local key, verifies the HMAC audit chain, supports account restrictions and appeals, exports owner account data, and expires local mail and failed media files. Seller uploads are authenticated, tenant-scoped, quarantined, content-validated, decoded and re-encoded before publication. The optional ClamAV daemon is fail-closed and has been verified with benign bytes and the standard antivirus test string. A production identity release still requires live Resend sender verification, breached-password screening and externally managed key rotation/storage policies, administrator MFA enforcement, distributed ingress quotas, independent penetration testing, and device and production integration evidence. Payments and payouts remain simulated. See [local release acceptance](RELEASE-VALIDATION.md) for scanner, backup and role verification. ASVS/MASVS certification has not been performed.

## Sources

- [OWASP ASVS](https://asvs.owasp.org/)
- [OWASP MASVS](https://masvs.owasp.org/)
- [OWASP CSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)
- [OWASP SQL Injection Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html)
- [OWASP email validation and verification](https://cheatsheetseries.owasp.org/cheatsheets/Email_Validation_and_Verification_Cheat_Sheet.html)
- [Google reCAPTCHA verification](https://developers.google.com/recaptcha/docs/verify)
- [Resend send email API](https://resend.com/docs/api-reference/emails/send-email)

## Runtime image hardening

The initial Node 22.19 / Debian 12 container scan identified numerous high/critical findings in the base image and bundled package managers. The application image now uses a multi-stage build with Node 22.24.0 and a digest-pinned distroless Debian 13 runtime. Only production application dependencies, assets and the runtime are present. The container runs as UID/GID 1000 with a read-only root, no capabilities and its own writable data volume. The final Docker Scout high/critical scan indexed 34 packages and returned zero findings. The final image also passed the 5/10-client commerce and split-shipment checks. The Node release contains the December 2026 security updates. [Node security release](https://nodejs.org/uk/blog/vulnerability/december-2026-security-releases), [Distroless Node runtime](https://github.com/GoogleContainerTools/distroless/blob/main/nodejs/README.md).
