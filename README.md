# TernSkool

TernSkool is a Next.js App Router application scaffolded with vinext for Cloudflare Workers.

For account setup, staged deployment, and the current capacity assessment, see the [Cloudflare deployment guide](docs/cloudflare-deployment.md).
The GitHub Actions pipeline and release procedure are documented in [CI/CD](docs/ci-cd.md) and [GitHub releases](docs/github-releases.md).

## Project layout

- `src/app/` — public, intern, instructor, and versioned API routes
- `src/components/` — shared and role-specific UI
- `src/features/` — auth, QDTR, classroom, attendance, and reports
- `src/server/` — auth, services, data access, validation, and integrations
- `src/db/` — Drizzle schema and database helpers
- `migrations/` — reviewed D1 SQL migrations
- `public/` — static assets

The Cloudflare scaffold uses `cloudflare.config.ts` for typed Worker configuration and `wrangler.jsonc` for local D1 and Wrangler binding configuration. Both files define matching rate-limit bindings. `.dev.vars` is ignored by Git; copy `.dev.vars.example` and replace its placeholder values with local-only secrets.

## Database schema

`drizzle.config.ts` points Drizzle Kit to `src/db/schema.ts` and the `migrations/` output directory using the SQLite dialect. The committed initial migration defines the base D1 tables and their constraints. Use `createDatabase(env.DB)` from `src/lib/db.ts` for typed Drizzle access; it accepts the configured D1 binding and schema, not a standalone database URL or pool.

Local development uses an isolated simulated D1 database and R2 bucket; it never connects to shared or production resources. Preview/staging and production use separate Worker names, D1 databases, and R2 buckets. Their checked-in identifiers and names are explicit placeholders, not provisioned resources.

Before a non-local deploy, set `TERNSKOOL_STAGING_D1_ID`, `TERNSKOOL_STAGING_D1_NAME`, and `TERNSKOOL_STAGING_FILES_BUCKET`, or the corresponding `TERNSKOOL_PRODUCTION_*` values. Set `TERNSKOOL_STAGING_GOOGLE_CALLBACK_URL` and `TERNSKOOL_PRODUCTION_GOOGLE_CALLBACK_URL` to each environment's exact HTTPS callback URL when enabling Google sign-in. The deploy scripts reject missing or placeholder resource values. Use Cloudflare Worker secrets (not checked-in vars) for `HEALTH_CHECK_TOKEN`, `SESSION_JWT_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `OTP_HMAC_SECRET`, `RESEND_API_KEY`, and `RESEND_FROM_EMAIL`. A new Worker must be created and given these secrets before its first CI code deployment; follow [the Cloudflare deployment runbook](docs/cloudflare-deployment.md). Use a unique random OTP secret of at least 32 characters for each environment. Local development reads secrets from `.dev.vars`; `GOOGLE_CALLBACK_URL` defaults to `http://localhost:5173/api/v1/auth/google/callback` and can be overridden in local `.env`.

`wrangler.jsonc` contains matching placeholder resource entries for local D1 commands. Replace the staging/production D1 values locally with the provisioned IDs before running remote D1 commands; never commit real resource identifiers. Apply reviewed migrations only after confirming the selected environment. The local seed uses fake `.invalid` addresses and disabled accounts without passwords; never apply it to staging or production.

Generate UUID/ULID keys in the Worker. Store Intern IDs as five-character text, target and attendance durations as integer minutes, business dates as `YYYY-MM-DD`, and timestamps as UTC ISO 8601 text. Attendance services must use the configured campus timezone (`APP_TIMEZONE`, default `Asia/Manila`) for local dates and weekdays. Server-side validation and authorization must enforce rules that span rows or depend on timezone, including completed attendance for daily reports, evaluation eligibility, and classroom ownership. Report and submission versions retain prior evidence; file bytes remain in private R2 storage.

## Available scripts

- `npm run dev` — start the local development server
- `npm run build` — build the Worker output
- `npm run start` — preview the built Worker locally
- `npm run preview` — build and preview
- `npm run deploy:dry-run` — build production configuration and validate the deployment without uploading
- `npm run deploy:staging` / `npm run deploy:production` — validate resource configuration and deploy that environment
- `npm run cf-typegen` — generate local Cloudflare Worker types
- `npm run db:generate` — generate a SQLite migration from the Drizzle schema when it changes
- `npm run db:check` — validate the committed Drizzle migration history
- `npm run db:migrate:local` — apply committed migrations to the local D1 database
- `npm run db:seed:local` — insert disabled, non-authenticating sample records into local D1
- `npm run typecheck` / `npm run lint` — run TypeScript and ESLint checks
- `npm test` — run shared unit and component tests
- `npm run test:browser` — build and run Chromium browser tests against the local Worker

## Landing page motion

Landing animations use GSAP plugins as follows: Navigation—ScrollTrigger; Hero—SplitText and ScrollTrigger; Benefits—ScrollTrigger; Features—ScrollTrigger; Roles—Flip; How It Works—ScrollTrigger; FAQ—GSAP core; CTA—ScrollTrigger. Animations are scoped per section, honor reduced-motion preferences, and do not hide page content before JavaScript runs.

## API and security foundation

The public route group provides the TernSkool shell and branded not-found page. Shared controls and page states live in `src/components/shared/`. New public routes should use the `(public)` route group; protected layouts should remain separate and must authorize on the server before returning private data.

The Worker entry point in `src/worker.ts` adds security headers and a per-request ID. HTML uses a per-request CSP script nonce and is not shared-cached; API responses use `Cache-Control: no-store`. Cross-origin `/api/v1` requests are rejected. State-changing requests require a same-origin `Origin` (or, when absent, `Referer`) and the `X-TernSkool-Request: 1` header. Preflights accept only the same origin and the small documented method/header allowlist; no wildcard CORS is enabled.

Versioned API handlers should use `handleApi`, `success`, `parseJson`, `parseQuery`, `parsePath`, and `RequestError` from `src/server/http.ts`; request schemas use Zod. Return explicit DTOs rather than Drizzle rows. Errors include a stable code, safe message, optional field errors, and request ID. The browser `apiRequest` client returns the success envelope (including request ID and pagination metadata) and normalizes failures without displaying raw server error text. Forms can use `useApiRequest` for field/form errors, retry timing, and duplicate-submit prevention.

Protected portal layouts resolve the `ternskool_session` cookie on the server. `resolveSession` accepts only HS256 JWTs with issuer `ternskool`, audience `ternskool-web`, and `sub`, `sid`, `jti`, `iat`, and `exp` claims, then checks the matching `auth_sessions` row and active D1 user. The D1 `jti_hash` is the lowercase hexadecimal SHA-256 digest of the token's `jti`. Role comes from the D1 user record, never the JWT or browser.

Use `requireActor`/`requireRole` and the ownership-scoped DAL functions in `src/server/dal/access.ts` for protected operations. Use `enforceRateLimit` in sensitive routes with the appropriate Worker binding. Starter Cloudflare limits are 5 requests/minute for auth, 3/minute for OTP sends, and 10/minute for public QDTR lookup. Cloudflare enforcement is approximate and location-scoped; D1 enforces OTP challenge expiry, single use, attempt limits, and resend limits. See `docs/architecture.md` for the verification, recovery, and retry contracts. `/api/hello` remains a scaffold endpoint, not a versioned API contract.

### Verify locally

1. Use Node.js 22.23+ or 24.22+, run `npm ci`, then `Copy-Item .dev.vars.example .dev.vars` and replace the local-only placeholders. Install Chromium once with `npx playwright install chromium`.
2. Run `npm run cf-typegen` and `npm run db:migrate:local` to prepare local bindings. Run `npm run db:seed:local` only when sample records are useful. Then run `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run deploy:dry-run`, and `npm run test:browser`. Browser tests start and stop a local preview on port 41739.
3. Run `npm run dev`, then open the local URL printed by Vite. `/api/v1/health/live` returns the liveness response without checking dependencies. `/api/v1/health/ready` requires a bearer token, validates configuration, and checks D1 and R2 without writing data:

   ```powershell
   curl.exe -i -H "Authorization: Bearer <HEALTH_CHECK_TOKEN>" http://localhost:<port>/api/v1/health/ready
   ```

4. The Worker-native vinext adapter is retained. The App Router, Route Handler response envelope, request validation, session/revocation checks, D1-scoped role/ownership guards, Cloudflare rate limiting, strict origin/CSRF checks, security headers, redacted error logs, and D1/R2 access have focused tests against Wrangler's local Workers-compatible runtime. The authorized readiness check performs a D1 query and an R2 `head` against local bindings. OTP delivery tests use a mocked Resend endpoint; a live deployment still needs a verified domain and delivery smoke test. QDTR actions and production upload flows remain later feature work. No PDF renderer has been selected.

5. To check the mutation guard against a running local server, replace `<port>` with its printed port:

   ```powershell
   curl.exe -i -X POST -H "Origin: https://example.com" -H "X-TernSkool-Request: 1" http://localhost:<port>/api/hello
   ```

   The response should be `403` with a safe error and request ID. This is a security check, not an authentication or business API. No migrations are needed for the health probes.

The D1 schema tests start Wrangler's local Workers-compatible D1 proxy in an isolated, non-persistent database, apply the committed migration and local seed, and verify the core table set, foreign keys, and uniqueness/check constraints.

Use the generated scripts above; do not deploy during initial setup.
