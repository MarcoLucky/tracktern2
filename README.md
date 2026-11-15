# Tracktern

Tracktern is a Next.js App Router application scaffolded with vinext for Cloudflare Workers.

## Project layout

- `src/app/` — public, intern, instructor, and versioned API routes
- `src/components/` — shared and role-specific UI
- `src/features/` — auth, QDTR, classroom, attendance, and reports
- `src/server/` — auth, services, data access, validation, and integrations
- `src/db/` — Drizzle schema and database helpers
- `migrations/` — reviewed D1 SQL migrations
- `public/` — static assets

The Cloudflare scaffold uses `cloudflare.config.ts` for typed Worker configuration and `wrangler.jsonc` for D1 migration commands. `.dev.vars` is ignored by Git; copy `.dev.vars.example` and replace its placeholder values with local-only secrets.

## Database schema

`drizzle.config.ts` points Drizzle Kit to `src/db/schema.ts` and the `migrations/` output directory using the SQLite dialect. The committed initial migration defines the base D1 tables and their constraints. Use `createDatabase(env.DB)` from `src/lib/db.ts` for typed Drizzle access; it accepts the configured D1 binding and schema, not a standalone database URL or pool.

Local development uses an isolated simulated D1 database and R2 bucket; it never connects to shared or production resources. Preview/staging and production use separate Worker names, D1 databases, and R2 buckets. Their checked-in identifiers and names are explicit placeholders, not provisioned resources.

Before a non-local deploy, set `TRACKTERN_STAGING_D1_ID`, `TRACKTERN_STAGING_D1_NAME`, and `TRACKTERN_STAGING_FILES_BUCKET`, or the corresponding `TRACKTERN_PRODUCTION_*` values. The deploy scripts reject missing or placeholder values. Create separate resources for each environment and use Cloudflare secrets (not checked-in vars) for `HEALTH_CHECK_TOKEN`, `SESSION_JWT_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `RESEND_API_KEY`; set them with `npx wrangler secret put <NAME> --env staging` or `--env production`. Local development reads them from `.dev.vars`.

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

## Shared public foundation

The public route group provides the TrackTern shell and branded not-found page. Shared controls and page states live in `src/components/shared/`. New public routes should use the `(public)` route group; protected layouts should remain separate and must authorize on the server before returning private data.

The Worker entry point in `src/worker.ts` adds security headers and a per-request ID. HTML uses a per-request CSP script nonce and is not shared-cached. All state-changing requests require a same-origin `Origin` (or, when absent, `Referer`) and the `X-Tracktern-Request: 1` header. The shared `apiRequest` client sends this header and same-origin cookies for mutations and only accepts `/api/v1/*` URLs. It normalizes errors without displaying raw server error messages. Forms can use `useApiRequest` to prevent duplicate submissions and display its error and field messages with the shared controls.

New versioned API handlers should use `handleApi`, `success`, `parseJson`, and `RequestError` from `src/server/http.ts`, and return only allow-listed DTOs. Error and validation messages passed to `RequestError` must be safe for users; authentication and recovery handlers must use generic messages that do not reveal whether an account exists. Never send secrets, password hashes, OTPs, or session tokens to the browser. The existing `/api/hello` remains a scaffold endpoint, not a versioned API contract.

The foundation does **not** implement login, registration, recovery, QDTR, session verification, role guards, or rate limiting. These must be implemented and enforced on the Worker when those modules are added; the UI components and CSRF check do not replace authorization or rate limits.

### Verify locally

1. Use Node.js 22.23+ or 24.22+, run `npm ci`, then `Copy-Item .dev.vars.example .dev.vars` and replace the local-only placeholders. Install Chromium once with `npx playwright install chromium`.
2. Run `npm run cf-typegen` and `npm run db:migrate:local` to prepare local bindings. Run `npm run db:seed:local` only when sample records are useful. Then run `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run deploy:dry-run`, and `npm run test:browser`. Browser tests start and stop a local preview on port 41739.
3. Run `npm run dev`, then open the local URL printed by Vite. `/api/v1/health/live` returns the liveness response without checking dependencies. `/api/v1/health/ready` requires a bearer token, validates configuration, and checks D1 and R2 without writing data:

   ```powershell
   curl.exe -i -H "Authorization: Bearer <HEALTH_CHECK_TOKEN>" http://localhost:<port>/api/v1/health/ready
   ```

4. The Worker-native vinext adapter is retained. The App Router, Route Handler response envelope, CSP/security headers, cookie-header preservation, and D1/R2 access have focused checks; the authorized readiness check performs a D1 query and an R2 `head` against the local bindings. OAuth callback and production upload flows are not implemented in this foundation, so they are not represented as completed behavior; the adapter exposes standard Route Handler, request, response, and R2 APIs for those later features, which must receive their own end-to-end tests. No PDF renderer has been selected. Cloudflare Workers do not support native Node-API PDF dependencies; the Worker-compatible alternative is a pure JavaScript/WebAssembly renderer, while a hosted generation service would require a separate architecture decision.

5. To check the mutation guard against a running local server, replace `<port>` with its printed port:

   ```powershell
   curl.exe -i -X POST -H "Origin: https://example.com" -H "X-Tracktern-Request: 1" http://localhost:<port>/api/hello
   ```

   The response should be `403` with a safe error and request ID. This is a security check, not an authentication or business API. No migrations are needed for the health probes.

The D1 schema tests start Wrangler's local Workers-compatible D1 proxy in an isolated, non-persistent database, apply the committed migration and local seed, and verify the core table set, foreign keys, and uniqueness/check constraints.

Use the generated scripts above; do not deploy during initial setup.
