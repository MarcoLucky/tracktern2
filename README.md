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

The Cloudflare scaffold uses `cloudflare.config.ts` for Worker configuration. `.dev.vars` is ignored by Git and should contain only local secrets.

## Database schema

`drizzle.config.ts` points Drizzle Kit to `src/db/schema.ts` and the `migrations/` output directory using the SQLite dialect. Generate and review migrations with `npx drizzle-kit generate`; do not apply them to a remote database without review.

The `DB` binding in `cloudflare.config.ts` uses the remote `tracktern-dev` D1 database during development. App reads and writes affect that shared Cloudflare database and require network access and Cloudflare authentication. Apply reviewed migrations to it with `npx wrangler d1 migrations apply tracktern-dev --remote`.

For an isolated local database, change the binding's `dev.remote` to `false` and apply migrations with `npx wrangler d1 migrations apply tracktern-dev --local --persist-to .cloudflare\state`. Without `--persist-to`, Wrangler uses a separate `.wrangler` database. `wrangler.jsonc` is for Wrangler D1 commands, while `cloudflare.config.ts` remains the Worker configuration; keep their D1 IDs in sync.

The `FILES` R2 binding uses a locally simulated `tracktern-files-local` bucket during development, separate from remote R2 buckets. A real, private bucket and appropriate binding configuration are required before deploying file storage remotely; authorize file access in the Worker.

Generate UUID/ULID keys in the Worker. Store Intern IDs as five-character text, target and attendance durations as integer minutes, business dates as `YYYY-MM-DD`, and timestamps as UTC ISO 8601 text. Attendance services must use the configured campus timezone (`APP_TIMEZONE`, default `Asia/Manila`) for local dates and weekdays. Server-side validation and authorization must enforce rules that span rows or depend on timezone, including completed attendance for daily reports, evaluation eligibility, and classroom ownership. Report and submission versions retain prior evidence; file bytes remain in private R2 storage.

## Available scripts

- `npm run dev` — start the local development server
- `npm run build` — build the Worker output
- `npm run start` — preview the built Worker locally
- `npm run preview` — build and preview
- `npm run deploy` — deploy the Worker
- `npm run cf-typegen` — generate Cloudflare Worker types
- `npm test` — run shared unit and component tests
- `npm run test:browser` — run the Chromium browser tests against the built Worker

## Shared public foundation

The public route group provides the TrackTern shell and branded not-found page. Shared controls and page states live in `src/components/shared/`. New public routes should use the `(public)` route group; protected layouts should remain separate and must authorize on the server before returning private data.

The Worker entry point in `src/worker.ts` adds security headers and a per-request ID. HTML uses a per-request CSP script nonce and is not shared-cached. All state-changing requests require a same-origin `Origin` (or, when absent, `Referer`) and the `X-Tracktern-Request: 1` header. The shared `apiRequest` client sends this header and same-origin cookies for mutations and only accepts `/api/v1/*` URLs. It normalizes errors without displaying raw server error messages. Forms can use `useApiRequest` to prevent duplicate submissions and display its error and field messages with the shared controls.

New versioned API handlers should use `handleApi`, `success`, `parseJson`, and `RequestError` from `src/server/http.ts`, and return only allow-listed DTOs. Error and validation messages passed to `RequestError` must be safe for users; authentication and recovery handlers must use generic messages that do not reveal whether an account exists. Never send secrets, password hashes, OTPs, or session tokens to the browser. The existing `/api/hello` remains a scaffold endpoint, not a versioned API contract.

The foundation does **not** implement login, registration, recovery, QDTR, session verification, role guards, or rate limiting. These must be implemented and enforced on the Worker when those modules are added; the UI components and CSRF check do not replace authorization or rate limits. No business records are created and no migration is required by this foundation.

### Verify locally

1. Run `npm ci`, then `npx playwright install chromium` once for browser tests.
2. Run `npm test`, `npx tsc --noEmit --incremental false`, `npm run build`, and `npm run test:browser`. The browser tests start and stop a local preview on port 41739.
3. Run `npm run dev`, then open the local URL printed by Vite. The home page and unknown routes use the public shell. The starter `GET /api/hello` returns its original JSON.
4. To check the mutation guard against a running local server, replace `<port>` with its printed port:

   ```powershell
   curl.exe -i -X POST -H "Origin: https://example.com" -H "X-Tracktern-Request: 1" http://localhost:<port>/api/hello
   ```

   The response should be `403` with a safe error and request ID. This is a security check, not an authentication or business API. No environment variables or database migration are needed for these checks, although the existing development D1 binding is configured to use the remote database as described above.

Use the generated scripts above; do not deploy during initial setup.
