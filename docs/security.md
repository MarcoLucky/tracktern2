# Security Guide

This guide records the security controls used by Tracktern and the requirements for new features and deployments. Security checks must run on the server; browser validation and hidden UI controls are for usability only. This document does not configure Cloudflare account-level protections by itself.

## Current application controls

- **Request and browser protections:** The Worker adds security headers, a per-request ID, a nonce-based Content Security Policy, and `no-store` behavior for API responses. Cross-origin API requests and unsafe mutations without the expected same-origin checks are rejected.
- **Authentication and authorization:** Protected operations must resolve the session against D1 and load the active user's role from D1. Enforce role and record ownership in server services/DAL for every read and write. Never rely on a client-side route guard.
- **Rate limits:** Worker rate-limit bindings currently cover authentication (5 requests/minute), OTP operations (3/minute), public QDTR lookup/join (10/minute), and file-upload intents (10/minute). These are approximate, location-scoped edge limits, not a complete DDoS defense. Apply a limit to every costly or abuse-prone public endpoint and tune it against expected traffic.
- **SQL injection:** Use Drizzle query builders or D1 prepared statements with `.bind(...)`. Never build SQL by concatenating/interpolating request data. For dynamic sort or column names, map user choices to a fixed server-side allow-list; bind parameters cannot safely substitute identifiers.
- **Private files and object paths:** User files belong in private R2. Authenticate and authorize each upload/download against the owning user and parent record. Generate opaque object keys on the server with a fixed purpose prefix; never use a submitted filename or path as a storage key or local filesystem path. Enforce purpose-specific size/type policy, inspect file signatures where supported, verify stored metadata, and use safe download headers. Do not expose public bucket URLs or directory listings.
- **Secrets and environments:** Keep secrets in Cloudflare secret storage or local ignored `.dev.vars`, never in source control or browser bundles. Keep local, staging, and production Worker, D1, R2, OAuth callback, and secret configurations separate. Apply migrations only to the intended environment.

## Required controls for new features

### DDoS and resource exhaustion

1. Use Cloudflare's edge DDoS protection for the deployed hostname. Configure WAF managed rules and targeted rules for sensitive routes; use bot or challenge controls where traffic patterns justify them.
2. Apply application rate limits to login, registration, OTP/email, search, report generation, upload/download, and any endpoint that triggers external services or expensive database work. Use separate scopes for distinct actions and return `429` with `Retry-After`.
3. Bound request body sizes, file sizes, pagination, query complexity, and processing time. Reject oversized or malformed input before expensive work. Avoid unbounded loops, fan-out, and synchronous work that can be queued or scheduled.
4. Cache only deliberately public, non-personal responses. Keep authenticated and sensitive responses private and non-cacheable.
5. Monitor request volume, error rates, rate-limit responses, Worker CPU, D1/R2 usage, and email/provider spend. Set alerts and document an operator response path. Edge limits and application controls reduce abuse; no app setting guarantees availability during a large attack.

### SQL injection and data access

- Validate path, query, body, and state-transition inputs on the server with schemas.
- Use bound values for every raw SQL statement. Review changes to raw SQL, especially dynamic filters and `ORDER BY` clauses.
- Select explicit fields and return allow-listed DTOs, not database rows or secrets. Enforce ownership in the query or immediately around the data operation to prevent IDOR.
- Keep D1 constraints (unique, foreign key, check, and not-null) for invariants that must hold even if application logic fails.

### File privacy and directory/path safety

- Keep the R2 bucket private. Serve a file only through an authorized Worker route after checking both file metadata and the user's access to its parent record. Do not issue long-lived public or bearer URLs.
- Stream bulk submission archives only to an authorized classroom owner. Include the latest submission files only, and use sanitized server-generated relative paths; never expose storage keys or public URLs.
- Generate random storage keys and restrict keys to known purpose prefixes. Treat original filenames as display metadata only; normalize and encode them for downloads.
- Enforce allow-listed extensions and MIME types, byte limits while streaming (not only `Content-Length`), and signature checks for supported formats. Reject mismatches and unsupported formats. Do not execute or render arbitrary uploaded content inline; use attachment disposition and `nosniff` where appropriate.
- Do not map user input to a filesystem path. If local file storage is introduced, canonicalize and verify the resolved path remains under a fixed storage root; reject traversal, absolute paths, symlinks escaping the root, and archive entries that escape their extraction directory.
- Make file cleanup retryable and reconcile D1 metadata with R2 objects. Log file IDs/request IDs and outcomes, not file contents or credentials.

## Other vulnerability protections

- **XSS:** Render user text as text. Avoid unsafe HTML insertion; if rich text is required, sanitize with a maintained allow-list sanitizer. Keep the nonce-based CSP and test it when adding scripts or third-party integrations.
- **CSRF and CORS:** Keep cookie-based mutations behind same-origin Origin/Referer validation and the required request header. Allow only the intended same origin; never use wildcard credentialed CORS. Preserve secure, HttpOnly, SameSite session-cookie settings.
- **Session and credential safety:** Keep signing keys in Worker secrets; validate JWT algorithm, issuer, audience, expiry, and session revocation. Never store session tokens in localStorage/sessionStorage. Hash passwords with a reviewed implementation; make OTPs short-lived, single-use, attempt-limited, and stored only as a hash/HMAC.
- **IDOR and privilege escalation:** Take actor identity from the verified session, role from D1, and ownership from server-side relationships. Do not accept role, owner, or authorization decisions from client payloads.
- **SSRF and open redirects:** Do not fetch arbitrary user-provided URLs. If outbound URL fetching is added, allow-list destinations and block private, loopback, link-local, and metadata-service addresses after DNS resolution. Redirect only to validated same-site paths or fixed provider callback URLs.
- **Error and log handling:** Return generic external errors with a request ID. Do not log passwords, cookies, authorization headers, JWTs, OTPs, secrets, file contents, or unnecessary personal data. Keep logs structured and access-controlled.
- **Dependencies and deployment:** Keep dependencies updated, review lockfile changes, run type/lint/security checks before release, require HTTPS, restrict Cloudflare API tokens and account access, and have a tested backup/restore process for important D1 data.

## Security review checklist

For each new API route or file feature, confirm:

- [ ] Authentication is required where data is private; role and ownership checks are server-side.
- [ ] Body, query, path, and state changes are validated and bounded.
- [ ] Database values are parameterized; dynamic identifiers use allow-lists.
- [ ] Sensitive or costly operations have an appropriate rate limit.
- [ ] Responses expose only intended DTO fields and are not publicly cached.
- [ ] File access uses private R2 and authorization; keys are generated and never derive from user paths.
- [ ] CSRF, XSS, error, and logging behavior remain safe.
- [ ] Tests cover unauthorized access, malformed inputs, abuse limits, and relevant boundary cases.

For each deployment, confirm:

- [ ] Correct environment-specific D1, R2, secrets, and OAuth callback are configured.
- [ ] Cloudflare edge DDoS/WAF controls and monitoring are enabled for the production hostname.
- [ ] No secrets or production identifiers were committed; HTTPS and security headers are verified.
- [ ] Backups, restore procedure, and incident contacts are known.

See also: [architecture](architecture.md) for application boundaries and [workflow](workflow.md) for development and release steps.
