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

Use the generated scripts above; do not deploy during initial setup.
