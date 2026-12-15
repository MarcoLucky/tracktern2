Security Guide
This guide records the security controls used by Tracktern and the requirements for new features and deployments. Security checks must run on the server; browser validation and hidden UI controls are for usability only. This document does not configure Cloudflare account-level protections by itself.

Principles: deny by default, enforce on the server, grant least privilege, validate everything that crosses a trust boundary, and assume any secret that touched a client or a git commit is compromised.
Contents
1. Current application controls
2. Security baseline (20 controls)
3. Required controls for new features
4. Other vulnerability protections
5. Security review checklist
6. Incident response: leaked secret
Current application controls
- Request and browser protections: The Worker adds security headers, a per-request ID, a nonce-based Content Security Policy, and no-store behavior for API responses. Cross-origin API requests and unsafe mutations without the expected same-origin checks are rejected.
- Authentication and authorization: Protected operations must resolve the session against D1 and load the active user's role from D1. Enforce role and record ownership in server services/DAL for every read and write. Never rely on a client-side route guard.
- Rate limits: Worker rate-limit bindings currently cover authentication (5 requests/minute), OTP operations (3/minute), public QDTR lookup/join (10/minute), and file-upload intents (10/minute). These are approximate, location-scoped edge limits, not a complete DDoS defense. Apply a limit to every costly or abuse-prone public endpoint and tune it against expected traffic.
- SQL injection: Use Drizzle query builders or D1 prepared statements with .bind(...). Never build SQL by concatenating/interpolating request data. For dynamic sort or column names, map user choices to a fixed server-side allow-list; bind parameters cannot safely substitute identifiers.
- Private files and object paths: User files belong in private R2. Authenticate and authorize each upload/download against the owning user and parent record. Generate opaque object keys on the server with a fixed purpose prefix; never use a submitted filename or path as a storage key or local filesystem path. Enforce purpose-specific size/type policy, inspect file signatures where supported, verify stored metadata, and use safe download headers. Do not expose public bucket URLs or directory listings.
- Secrets and environments: Keep secrets in Cloudflare secret storage or local ignored .dev.vars, never in source control or browser bundles. Keep local, staging, and production Worker, D1, R2, OAuth callback, and secret configurations separate. Apply migrations only to the intended environment.
Security baseline (20 controls)
Every control below is a requirement for the app and for any new feature. Where Tracktern's stack (Cloudflare Workers, D1, R2) differs from the generic form of a control, the stack-specific rule is stated.
#	Control	Group
1	Hide API keys	Secrets
2	Purge git secrets	Secrets
3	Use public DB key only (never expose DB credentials)	Secrets
4	Enable Row-Level Security (or its enforced equivalent)	Data access
5	Encrypt sensitive data	Data protection
6	Enforce server-side auth	Data access
7	Lock record access	Data access
8	Block field tampering	Data access
9	Secure JWT cookies	Sessions
10	Hash passwords	Sessions
11	Rate limit login	Abuse protection
12	Bot protection	Abuse protection
13	Parameterize queries	Injection
14	Validate all input	Injection
15	Escape user content	Injection
16	Restrict file uploads	Files and responses
17	Trim API responses	Files and responses
18	Add security headers	Transport
19	Force HTTPS	Transport
20	Scan dependencies	Supply chain


Secrets and keys
1. Hide API keys
- Store every secret (JWT signing key, OTP HMAC key, email/provider keys, OAuth client secrets, encryption keys) with wrangler secret put or in local, git-ignored .dev.vars. Never in wrangler.toml/`wrangler.jsonc` vars, source files, tests, fixtures, or docs.
- Never prefix a secret with a client-exposed prefix (for example VITE_, NEXT_PUBLIC_, PUBLIC_). Anything in the browser bundle is public.
- Call third-party APIs from the Worker, never from the browser. Expose only a purpose-built Worker endpoint to the client.
- Use separate keys per environment (local, staging, production), with the minimum scopes each needs. Rotate on a schedule and immediately on suspicion of exposure.
- Verify before release that built client assets contain no key patterns (see control 20 tooling).
2. Purge git secrets
- Git-ignore .dev.vars, .env*, *.pem, *.key, and local database/export files. Commit only .dev.vars.example with placeholder values.
- Run secret scanning at three layers: a pre-commit hook (for example gitleaks), a CI job on every pull request, and the repository host's push protection/secret scanning.
- A secret that was ever committed is compromised, even if the commit was deleted or the branch was force-pushed. Rotate first, purge second. Purging history only removes the copy; it does not make the leaked value safe. Follow Incident response: leaked secret.
3. Use public DB key only
- The browser never receives database credentials. D1 and R2 are reached only through Worker bindings; do not issue D1/R2 API tokens, account IDs with write access, or connection strings to the client.
- Only values that are designed to be public may ship in the client, such as an OAuth client ID or a Turnstile site key. Treat the name "public key" as a property of the credential's design, not a label to apply to a secret.
- If a backend-as-a-service with a public/anon key is ever adopted (for example Supabase), that key is safe only when Row-Level Security is enabled with deny-by-default policies on every table; the service-role/secret key stays server-only. Do not adopt it without completing control 4 first.
Data access and protection
4. Enable Row-Level Security
- D1 (SQLite) has no native Row-Level Security. In this stack, RLS is replaced by an enforced equivalent: no handler or service may query the database except through the DAL, and every DAL function takes the verified actor and scopes the query to what that actor may access.
- Build scoping into shared helpers (for example ownedBy(actor) predicates) so ownership is part of the WHERE clause, not a check after the fact. Reads of a list return only the actor's records; writes include the ownership predicate and verify the affected-row count.
- Deny by default: a new table has no accessible query path until a scoped DAL function and a test exist for it. Add a lint rule or review check that forbids importing the raw database client outside the DAL.
- If any component moves to Postgres, enable RLS on every table in an exposed schema, use FORCE ROW LEVEL SECURITY, write explicit per-role policies, and test them with real non-owner roles.
5. Encrypt sensitive data
- In transit: HTTPS everywhere (control 19). At rest: rely on Cloudflare's default encryption for D1 and R2, and do not treat that as a replacement for access control.
- For fields that would cause serious harm if a database dump leaked (government IDs, contact details beyond what the product needs, third-party tokens), use application-level encryption with AES-256-GCM via WebCrypto: a unique random 96-bit IV per value, a key held in a Worker secret, a stored key ID for rotation, and authenticated data binding the ciphertext to its record and field.
- Do not encrypt what should be hashed: passwords use a password hash (control 10); OTPs and tokens are stored only as an HMAC/hash.
- For lookup on an encrypted field, store a keyed HMAC blind index, not plaintext.
- Collect and retain the minimum personal data needed, and delete it when it is no longer needed. Never log sensitive values.
6. Enforce server-side auth
- Every protected route resolves the session against D1 and loads the active user's role from D1. A missing, expired, revoked, or disabled-account session returns 401; an insufficient role returns 403.
- Client route guards and hidden buttons are usability only. Assume every API endpoint will be called directly by an attacker.
- Actor identity comes from the verified session only, never from a request body, header, or query parameter.
7. Lock record access
- Authorization is checked per record: ownership or membership is derived from server-side relationships (for example classroom owner, enrolled student, submission author), never from a client-supplied owner ID.
- Include the ownership condition in the query itself. For records the actor cannot access, return 404 (not 403) where record existence would otherwise leak.
- Use opaque, non-sequential IDs. They reduce enumeration but are not authorization.
- Required test for every new route: user A attempts to read, update, and delete user B's record, and a low-privilege role attempts a high-privilege action. Both must fail.
8. Block field tampering (mass assignment)
- Use strict schemas that reject unknown keys. Never pass a request body directly into an insert or update, and never spread it into a database object.
- Maintain an explicit allow-list of writable fields per operation. Server-controlled fields are never accepted from the client: id, role, ownerId/`userId`, status, grade/`score`, createdAt/`updatedAt`, deletedAt, storage keys, and verification flags.
- Validate state transitions on the server (for example a submission cannot go from locked back to draft by a student). Use constraints and optimistic concurrency where concurrent edits matter.
- Required test: send extra and forbidden fields in the body and confirm they are rejected or ignored and nothing changes.
- Treat browser-reported geolocation as untrusted input, not proof of physical presence. Classroom location enforcement is an explicit best-effort policy: validate each fresh coordinate, reported accuracy and server-computed distance against an instructor-approved locked pin; never describe the result as verified proof because browser GPS can be spoofed. Keep enforcement OFF by default and require an active slot before enabling.
- The web platform does not expose a dependable way to identify or disable GPS-spoofing browser extensions or developer overrides. Do not add extension scanning, browser fingerprinting or DevTools detection as a security control; require independent device attestation or an on-site signal for stronger verification.
- Treat `attendance_location_checks` created from browser-reported coordinates as unverified proximity evidence; do not rely on them independently as proof of attendance.
- Attendance location evidence includes the browser-reported coordinates, accuracy, computed distance, matched saved pin, and radius only when the classroom requires locations.
Sessions and credentials
9. Secure JWT cookies
- Deliver the session in a cookie with Secure, HttpOnly, and SameSite=Lax (or Strict where flows allow). Prefer the __Host- prefix (requires Secure, Path=/, and no Domain attribute).
- Never store session tokens in localStorage or sessionStorage, and never expose them to client JavaScript.
- JWTs and D1 sessions expire five hours after login. Rotation cannot extend the original session lifetime.
- Pin the signing algorithm; verify signature, issuer, audience, and expiry on every request. Keep signing keys in Worker secrets and support key rotation.
- Use short-lived tokens, and check the session record in D1 so logout, role change, and account disable revoke access immediately. A password change revokes other sessions and rotates the current session without signing it out.
- Keep CSRF protection (same-origin Origin/Referer validation plus the required request header) on all cookie-authenticated mutations.
10. Hash passwords
- Use a reviewed implementation with a per-user random salt and stored parameters. Preferred: Argon2id if it fits the Worker CPU budget. Otherwise scrypt, or PBKDF2-HMAC-SHA256 via WebCrypto with a current work factor (OWASP guidance: at least 600,000 iterations) and tune against measured Worker CPU time.
- Compare in constant time. Re-hash on login when parameters are upgraded. Optionally add a pepper stored as a Worker secret.
- Enforce a sensible minimum length, allow long passphrases, and reject known-breached passwords where feasible. Do not impose arbitrary composition rules or silently truncate.
- Never log, return, or email passwords. Reset links and OTPs are short-lived, single-use, attempt-limited, and stored only as a hash/HMAC.
Abuse protection
11. Rate limit login
- Keep the edge rate limit on authentication (currently 5 requests/minute) and add application-level limits keyed per account identifier and per IP, so credential stuffing across many accounts and attacks on one account are both slowed.
- Apply progressive back-off or a temporary lockout after repeated failures, without allowing an attacker to lock out a victim indefinitely (prefer delay plus challenge over hard lockout).
- Return 429 with Retry-After. Use identical responses and similar timing for "unknown user" and "wrong password" so accounts cannot be enumerated. Apply the same discipline to registration, password reset, and OTP.
- Log and alert on failed-login spikes without logging the submitted credentials.
12. Bot protection
- Put Cloudflare Turnstile (or an equivalent challenge) on login, registration, OTP/email requests, password reset, and public join/lookup forms.
- Always verify the Turnstile token on the server through the siteverify endpoint. Tokens are single-use and short-lived. Check the response success and expected hostname/action, and fail closed if verification is unavailable on sensitive routes. A client-only widget protects nothing.
- Enable WAF managed rules and bot controls for the production hostname, and add targeted rules for sensitive routes. Bot protection supplements rate limits; it does not replace them.
Injection and input
13. Parameterize queries
- Use Drizzle query builders or D1 prepared statements with .bind(...) for every query. Never concatenate or interpolate request data into SQL.
- Dynamic ORDER BY, column, and table names come from a fixed server-side allow-list, because bind parameters cannot substitute identifiers.
- Raw SQL changes require explicit review. Keep D1 constraints (unique, foreign key, check, not-null) as a backstop.
14. Validate all input
- Validate path, query, header, body, and state-transition input on the server with a schema library. Check type, format, length, range, and enum membership; reject unknown fields.
- Bound everything: request body size, array lengths, string lengths, pagination (limit capped, default applied), and query complexity. Reject malformed or oversized input before doing expensive work.
- Validate again after normalization (trim, case-fold, Unicode normalization). Client-side validation is a convenience, not a control.
15. Escape user content
- Render user text as text. Do not use dangerouslySetInnerHTML, innerHTML, or equivalent. If rich text is required, sanitize with a maintained allow-list sanitizer on the server and again at render.
- Keep the nonce-based CSP and re-test it whenever scripts or third-party integrations are added. Avoid unsafe-inline and unsafe-eval.
- Encode for the output context: HTML, attribute, URL, JavaScript, and HTTP header values (including Content-Disposition filenames). Neutralize spreadsheet formula injection (values starting with =, +, -, @) in any CSV/XLSX export.
- Validate redirect targets and user-supplied URLs (only http/`https`; no javascript: or data:).
Files and responses
16. Restrict file uploads
- Keep R2 private. Authenticate and authorize each upload and download against the user and the parent record. Never issue public or long-lived bearer URLs.
- Allow-list extensions and MIME types per purpose, enforce byte limits while streaming (not only Content-Length), and check file signatures (magic bytes) for supported formats. Reject mismatches and unsupported formats.
- Generate random storage keys on the server under fixed purpose prefixes. Treat the original filename as display metadata only; normalize and encode it for downloads. Never map user input to a filesystem path.
- Serve downloads with Content-Disposition: attachment and X-Content-Type-Options: nosniff. Do not render uploaded content inline from the app origin.
- Rate-limit upload intents (currently 10/minute), cap per-user quota, and reconcile D1 metadata with R2 objects so orphans are cleaned up. Consider malware scanning where files are shared between users.
17. Trim API responses
- Select explicit columns and return allow-listed DTOs. Never return raw database rows, passwordHash, OTP/HMAC values, tokens, storage keys, internal IDs that are not needed, or other users' personal data.
- Role-shape responses: a student, teacher, and admin may see different fields of the same entity.
- Keep authenticated and sensitive responses Cache-Control: no-store. Return generic error messages with a request ID, with no stack traces, SQL errors, or file paths.
- Cap list sizes with pagination so responses cannot be used to bulk-exfiltrate data.
Transport and supply chain
18. Add security headers
- Set on every response, and verify in staging and production:
  - Content-Security-Policy with a per-request nonce, object-src 'none', base-uri 'none', and frame-ancestors 'none' (or a specific allow-list)
  - Strict-Transport-Security: max-age=31536000; includeSubDomains (add preload only after confirming every subdomain is HTTPS)
  - X-Content-Type-Options: nosniff
  - Referrer-Policy: strict-origin-when-cross-origin (or stricter)
  - Permissions-Policy disabling unused features (camera, microphone, payment); geolocation is limited to self and requested only for required DTR actions
  - Cross-Origin-Opener-Policy: same-origin and Cross-Origin-Resource-Policy: same-origin
  - Cache-Control: no-store on API and authenticated responses
- Do not add permissive CORS. Allow only the intended origin; never combine Access-Control-Allow-Origin: * with credentials.
19. Force HTTPS
- In Cloudflare: enable Always Use HTTPS and Automatic HTTPS Rewrites, set SSL/TLS mode to Full (strict), and set a minimum TLS version of 1.2 (prefer 1.3).
- Enable HSTS (control 18). Mark all cookies Secure. Register only https:// OAuth callback URLs and use HTTPS for every outbound provider call.
- Reject or redirect plain HTTP at the edge. Never serve mixed content.
20. Scan dependencies
- Run npm audit (or osv-scanner) in CI on every pull request and on a schedule. Fail the build on high or critical issues that affect production code, and track exceptions with an owner and an expiry date.
- Enable automated update PRs (Dependabot or Renovate). Install with npm ci from a committed lockfile and review lockfile diffs; scrutinize new packages, maintainers, and install scripts.
- Keep dependencies few. Prefer maintained, widely used libraries for cryptography, auth, sanitization, and parsing. Do not write your own.
- Enable repository code scanning and secret scanning. Run type, lint, and security checks before release.
Required controls for new features
DDoS and resource exhaustion
1. Use Cloudflare's edge DDoS protection for the deployed hostname. Configure WAF managed rules and targeted rules for sensitive routes; use bot or challenge controls where traffic patterns justify them.
2. Apply application rate limits to login, registration, OTP/email, search, report generation, upload/download, and any endpoint that triggers external services or expensive database work. Use separate scopes for distinct actions and return 429 with Retry-After.
3. Bound request body sizes, file sizes, pagination, query complexity, and processing time. Reject oversized or malformed input before expensive work. Avoid unbounded loops, fan-out, and synchronous work that can be queued or scheduled.
4. Cache only deliberately public, non-personal responses. Keep authenticated and sensitive responses private and non-cacheable.
5. Monitor request volume, error rates, rate-limit responses, Worker CPU, D1/R2 usage, and email/provider spend. Set alerts and document an operator response path. Edge limits and application controls reduce abuse; no app setting guarantees availability during a large attack.
SQL injection and data access
- Validate path, query, body, and state-transition inputs on the server with schemas.
- Use bound values for every raw SQL statement. Review changes to raw SQL, especially dynamic filters and ORDER BY clauses.
- Select explicit fields and return allow-listed DTOs, not database rows or secrets. Enforce ownership in the query or immediately around the data operation to prevent IDOR.
- Keep D1 constraints (unique, foreign key, check, and not-null) for invariants that must hold even if application logic fails.
File privacy and directory/path safety
- Keep the R2 bucket private. Serve a file only through an authorized Worker route after checking both file metadata and the user's access to its parent record. Do not issue long-lived public or bearer URLs.
- Stream bulk submission archives only to an authorized classroom owner. Include the latest submission files only, and use sanitized server-generated relative paths; never expose storage keys or public URLs.
- Generate random storage keys and restrict keys to known purpose prefixes. Treat original filenames as display metadata only; normalize and encode them for downloads.
- Enforce allow-listed extensions and MIME types, byte limits while streaming (not only Content-Length), and signature checks for supported formats. Reject mismatches and unsupported formats. Do not execute or render arbitrary uploaded content inline; use attachment disposition and nosniff where appropriate.
- Do not map user input to a filesystem path. If local file storage is introduced, canonicalize and verify the resolved path remains under a fixed storage root; reject traversal, absolute paths, symlinks escaping the root, and archive entries that escape their extraction directory.
- Make file cleanup retryable and reconcile D1 metadata with R2 objects. Log file IDs/request IDs and outcomes, not file contents or credentials.
Production browser exposure and source-code protection
The goal is to prevent unnecessary exposure of Tracktern's original project files, folder structure, source code, internal paths, configuration, and debug information through browser DevTools (Console, Sources, Network), View Source, and direct HTTP requests. This is defense in depth, not an authorization mechanism.
- Production builds only: Deploy the verified Next.js production build through the existing Cloudflare Worker adapter. Never expose a development server, hot-reload/HMR endpoints, development overlays, or debug/inspection endpoints on a public hostname. Keep local debugging available locally; protect any non-public preview environment with access controls.
- Disable public browser source maps: Explicitly retain productionBrowserSourceMaps: false in the existing Next.js configuration. Verify the actual adapter/build output, including third-party assets and any custom bundler settings, does not publish browser-accessible source maps, inline source maps, original source content, or source-map references (sourceMappingURL, SourceMap, X-SourceMap). Do not deploy client .map files to publicly served static assets. If source maps are needed for error monitoring, retain or upload them privately to an authorized service; never make them public.
- Keep backend code server-only: Keep the DAL, Drizzle schema/migrations, Worker bindings, authorization, attendance and geofence enforcement, grade calculations, signing keys, and private file handling outside the client import graph. Mark applicable Next.js server modules with import 'server-only' and verify that accidental client imports fail the build. Keep Client Components limited to presentation, interaction, and authorized API calls. Pass only explicitly allowed, necessary DTO fields to the browser, including through Server Component props, hydration data, and React Server Component payloads.
- Publish only intended assets: Configure Cloudflare static asset serving to use the adapter's intended public output, not the repository root, entire .next directory, or server bundle directory. Do not expose .git, .env*, .dev.vars*, application source directories, private documentation, configuration files, migrations, logs, backups, or dependency source trees as static files. Deny directory listings and unintended file access; preserve legitimate routes, /_next/static/ assets and deliberately public files. Do not rely on robots.txt to protect files.
- Minimize client-side implementation disclosure: Use the normal optimized, minified production output and framework-generated asset names. Avoid unnecessary absolute paths, developer usernames, repository names, debug metadata, and original folder paths in public bundles and responses. Do not rename application routes or restructure the project solely to obscure them. Minification reduces readability but does not provide confidentiality.
- Sanitize browser console and error output: Remove development-only console logging and debugging statements from production client code using the existing supported build tooling or a reviewed logging wrapper. Never log secrets, tokens, private records, request/response bodies containing personal data, storage keys, or internal paths. Display safe user-facing errors and request IDs, not server stack traces, SQL errors, or environment details. Preserve useful sanitized browser diagnostics and access-controlled server-side logs; do not globally override console methods or disable security monitoring.
- Do not attempt to block DevTools: Do not disable F12, keyboard shortcuts, right-click, Inspect Element, or View Source; do not use debugger loops or anti-debugging scripts. Users control their browsers, and such measures are bypassable, harm accessibility, and do not protect source code. Do not add JavaScript obfuscation as a substitute for secure architecture.
- Residual visibility is expected: HTML, CSS, shipped JavaScript, public assets, client-visible routes, and network requests remain inspectable. Even without source maps, some module names or paths can remain in compiled assets. Never assume an endpoint is secure because it is difficult to discover; preserve server-side authentication, actor-scoped DAL queries, authorization, strict validation, and rate limits on every protected operation (controls 4, 6–8, 11, 14, 17). Do not send any secret or server-only logic to the browser.
Production exposure verification (required before release)
- Inspect the actual public asset manifest and emitted browser bundles for .map files, inline maps, source-map references, embedded original source, sensitive paths, secrets and debug statements. Add a CI release gate for unintended source exposure and secret scanning; scope the check to publicly served output rather than private server artifacts.
- On the deployed staging and production hostnames, inspect DevTools Sources, Console and Network, page source, and relevant response headers as a signed-out visitor and as both supported roles. Confirm no original repository tree is reconstructed through public source maps and no server-only modules, secrets, or private records are delivered. Check successful and failed requests, including unauthorized access.
- Request representative unintended paths (such as /.git/HEAD, /.env, /.dev.vars, known private config/source files, and .map URLs derived from deployed assets). Confirm that private contents are not returned; expect a denial or not-found response where appropriate, and inspect response bodies to distinguish an application fallback page from a file disclosure. Verify origin/Worker and asset routing protections, not just browser behavior.
- If source maps or private artifacts were previously deployed, remove them from the served output and purge affected Cloudflare caches and accessible deployment copies. Treat exposed secrets as compromised and follow the incident-response procedure below.
- Re-test authentication, authorized downloads, application navigation, attendance, reports, and production error handling after build/deployment changes. Record actual checks and findings; block release on unintended private source, secret, or sensitive-data exposure. A clean console or absent source map alone is not evidence that the application is secure.
References: Next.js production browser source maps and Next.js server/client data security. Verify configuration against the installed Next.js version and the repository's Cloudflare adapter before implementation.
Other vulnerability protections
- XSS: See controls 15 and 18.
- CSRF and CORS: Keep cookie-based mutations behind same-origin Origin/Referer validation and the required request header. Allow only the intended same origin; never use wildcard credentialed CORS. Preserve secure, HttpOnly, SameSite session-cookie settings (control 9).
- Session and credential safety: See controls 9 and 10. Keep signing keys in Worker secrets and never store session tokens in localStorage/`sessionStorage`.
- IDOR and privilege escalation: See controls 6, 7, and 8. Take actor identity from the verified session, role from D1, and ownership from server-side relationships. Do not accept role, owner, or authorization decisions from client payloads.
- SSRF and open redirects: Do not fetch arbitrary user-provided URLs. If outbound URL fetching is added, allow-list destinations and block private, loopback, link-local, and metadata-service addresses after DNS resolution. Redirect only to validated same-site paths or fixed provider callback URLs.
- Error and log handling: Return generic external errors with a request ID. Do not log passwords, cookies, authorization headers, JWTs, OTPs, secrets, file contents, or unnecessary personal data. Keep logs structured and access-controlled.
- Dependencies and deployment: See controls 19 and 20. Also restrict Cloudflare API tokens and account access (least-privilege tokens, MFA on all accounts), and have a tested backup/restore process for important D1 data.
Security review checklist
For each new API route or file feature, confirm:
- [ ] Authentication is required where data is private; role and ownership checks are server-side (6, 7).
- [ ] Data is read and written only through the DAL with actor-scoped queries; no raw database access in handlers (4).
- [ ] Body, query, path, and state changes are validated, bounded, and strict; unknown and server-controlled fields are rejected (8, 14).
- [ ] Database values are parameterized; dynamic identifiers use allow-lists (13).
- [ ] Sensitive or costly operations have an appropriate rate limit, and public forms verify a bot challenge server-side (11, 12).
- [ ] Responses expose only intended DTO fields and are not publicly cached (17).
- [ ] User content is rendered as text or sanitized; exports neutralize formula injection (15).
- [ ] File access uses private R2 and authorization; keys are generated and never derive from user paths; type, size, and signature checks apply (16).
- [ ] Sensitive fields are encrypted or hashed as appropriate, and none are logged (5, 10).
- [ ] No secret, key, or token appears in code, config, client bundle, logs, or tests (1, 2, 3).
- [ ] CSRF, error, and logging behavior remain safe.
- [ ] Tests cover unauthorized access (including user A vs. user B), malformed inputs, field tampering, abuse limits, and relevant boundary cases.
For each deployment, confirm:
- [ ] Correct environment-specific D1, R2, secrets, and OAuth callback are configured.
- [ ] Cloudflare edge DDoS/WAF/bot controls and monitoring are enabled for the production hostname (12).
- [ ] Always Use HTTPS, Full (strict) TLS, HSTS, and all security headers are verified on the live hostname (18, 19).
- [ ] Secret scanning passed on the full diff and history; no secrets or production identifiers were committed (1, 2).
- [ ] Dependency scan has no unresolved high/critical findings; lockfile changes were reviewed (20).
- [ ] Backups, restore procedure, and incident contacts are known.
- [ ] Production browser exposure checks passed: no public source maps, original private source files, internal server paths in error output, development endpoints, or secrets in client artifacts; static asset boundaries and server-side access controls verified on the deployed hostname (see Production browser exposure and source-code protection).
Incident response: leaked secret
1. Revoke and rotate immediately. Replace the exposed key with the provider and update the Worker secret in every affected environment. Treat the old value as public.
2. Assess exposure. Check provider logs and access logs for use of the key between exposure and rotation. If a JWT signing key leaked, rotate it to invalidate all sessions; if the OTP/encryption key leaked, follow the key-rotation procedure and re-encrypt affected data.
3. Remove from history. Use git filter-repo (or BFG) to remove the value from all branches and tags, force-push, and ask collaborators to re-clone. Enable push protection so it cannot recur.
4. Clean up copies. Check forks, pull request branches, CI logs, build artifacts, and published bundles.
5. Record and improve. Note what happened, the time to rotate, and the control that failed (for example a missing pre-commit hook), then fix that control.
