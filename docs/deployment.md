# TernSkool — Deploy v1 and configure CI/CD, step by step

**Guide revision:** 1.2 | **Application:** v1.0.0 | **Architecture:** v2.0 | **Date:** 3 December 2026

This walkthrough is the operational entry point to the retained technical runbook in Part II. It uses the existing TernSkool repository, Next.js on Cloudflare Workers, D1/Drizzle, private R2, Resend and Google OAuth. Do not create a new Next.js project or deploy a static Pages export. It assumes a Windows developer using VS Code/PowerShell, a private GitHub repository, and a first release of the core Intern/Instructor application. Admin remains off until its independent release gates pass, unless you explicitly decide to include and test it in v1.

**Important:** The exact repository, package manager, adapter, account plan, domain, and live bindings were not supplied. Commands use npm and example names; verify them against your actual project. Dashboard paths are based on official documentation, not direct access to your dashboard. Cloudflare has introduced a Worker **Domains** tab; older layouts may still show **Settings > Domains & Routes**. If a button is missing, consult the linked official documentation rather than choosing an unrelated product. No live infrastructure has been created or changed.

## Part 0 — Copy-ready code and configuration (new in v1.2)

**Read this before Part I.** This is the code companion for the same deployment procedure, not a new project or a replacement for TernSkool's business logic. Use the file paths shown above each block. If you already have a file, merge the changes rather than replacing working authentication, database, middleware, adapter, or test code. This part supersedes older illustrative script signatures and workflow examples in Parts I–II. Install **only one** GitHub workflow (0.9 below); the older optional production workflow is retained for reference only and must not be enabled with this starter.

The copy-ready examples assume npm, a `src/app` Next.js layout, `wrangler.jsonc`, and an already working **OpenNext** adapter. The architecture also permits vinext; if your existing repo uses vinext, preserve it and replace only the adapter-specific build/deploy/upload and binding-access code with the tested equivalents. Do not install both. Exact dependency versions, bindings, runtime secret names, routes, schema, fixtures and existing test configuration must be checked in your actual repository. All placeholders deliberately fail or must be replaced. Do not run remote commands until the named target is confirmed. The scripts below are starter code; passing their checks does not prove business correctness, account authorization, or zero downtime.

### 0.1 Files you will create or update in VS Code

Open your project root, right-click in Explorer > **New Folder** or **New File**, and use these paths. Existing files take precedence where a merge is indicated.

```text
TernSkool/
  .github/workflows/ternskool-ci.yml
  .gitignore
  .nvmrc
  package.json
  wrangler.jsonc
  open-next.config.ts                 # existing OpenNext config; merge if needed
  deployment/targets.json            # reviewed IDs, not passwords
  deployment/production-evidence.json # local-only, never commit
  scripts/release/stamp.mjs
  scripts/release/guard.mjs
  scripts/release/migrations.mjs
  scripts/release/backup-check.mjs
  scripts/release/smoke.mjs
  src/generated/release.ts             # generated; never hand-edit
  src/app/api/health/live/route.ts
  src/app/api/health/ready/route.ts
  tests/                               # retain existing TDD test suite
  drizzle/ or migrations/              # retain actual SQL migration history
```

VS Code > Terminal > New Terminal (PowerShell). Verify the existing versions. The following adds only the parser used by the guard; do not reinstall an adapter unnecessarily.

```powershell
node -v
npm -v
npm ls next wrangler @opennextjs/cloudflare vinext
npm run
npm install --save-dev --save-exact jsonc-parser@3.3.1
```

If the repo has a different lockfile/package manager, use its matching commands. Commit the updated lockfile. For `.nvmrc`, enter the exact Node version proven to work in your repo and supported by its framework/adapter. To create it from a tested local Node version:

```powershell
node -p "process.versions.node" | Set-Content -Encoding ascii .nvmrc
```

### 0.2 `.gitignore` and secret management

Append to the existing `.gitignore` (do not remove other entries):

```gitignore
node_modules/
.next/
.open-next/
.wrangler/
.env
.env.*
!.env.example
.dev.vars
.dev.vars.*
!.dev.vars.example
src/generated/release.ts
deployment/production-evidence.json
deployment/recovery/
playwright-report/
test-results/
```

`.dev.vars.example` documents **names only**. Check existing source code for actual names. Do not add variables just because they appear here. The local development credentials must be distinct from production.

```dotenv
JWT_SECRET=
OTP_HMAC_SECRET=
RESEND_API_KEY=
GOOGLE_CLIENT_SECRET=
```

In the terminal, use `git status --ignored` and `git ls-files` to check that secret files are not tracked. If already committed, rotate/revoke the secret and follow a reviewed history-cleanup procedure. Production secrets are entered via Cloudflare Worker > Settings > Variables and Secrets > Add > Secret, or (only during isolated bootstrap / deliberate rotation):

```powershell
# Set the selected account ID to the independently reviewed value first.
$env:CLOUDFLARE_ACCOUNT_ID = 'REPLACE_STAGING_ACCOUNT_ID'
npx wrangler secret put JWT_SECRET --env staging
npx wrangler secret put OTP_HMAC_SECRET --env staging
npx wrangler secret put RESEND_API_KEY --env staging
npx wrangler secret put GOOGLE_CLIENT_SECRET --env staging
```

Replace staging with production only after selecting its account and verifying the production target. Use only secret names consumed by your app; do not rotate a live JWT secret during an ordinary release. The commands prompt privately. Never include real values in `wrangler.jsonc`, `NEXT_PUBLIC_*`, GitHub logs, or this guide.

### 0.3 `wrangler.jsonc` — separate D1/R2 and runtime settings

Use the following **baseline template** for OpenNext. Merge it into the actual working config. Replace account IDs, D1 IDs, names, actual migration directory, URLs and tested compatibility date. Use exact DB and R2 binding names consumed by the existing DAL/file service. Local tests use a separate local config or local emulator; never point local development at live production. Use independently controlled Cloudflare accounts for automatic staging deployment unless you can prove equally strong credential scope. The guard below intentionally requires separate account IDs for automatic staging. Both environments start route-less; attach a real custom domain only after Access and secret setup per Part I. The `routes` change must also be reflected in the reviewed targets inventory before the next deployment.

```jsonc
{
  "$schema": "node_modules/wrangler/config-schema.json",
  "name": "ternskool-local",
  "main": ".open-next/worker.js",
  "compatibility_date": "2026-12-03", // replace with actual tested date
  "compatibility_flags": ["nodejs_compat"],
  "assets": { "directory": ".open-next/assets", "binding": "ASSETS" },
  "observability": { "enabled": true },
  "workers_dev": false,
  "preview_urls": false,
  "env": {
    "staging": {
      "name": "ternskool-staging",
      "account_id": "REPLACE_STAGING_ACCOUNT_ID",
      "workers_dev": false,
      "preview_urls": false,
      "routes": [],
      "vars": {
        "APP_ENV": "staging",
        "APP_URL": "https://staging.example.com",
        "APP_TIMEZONE": "Asia/Manila",
        "ADMIN_ENABLED": "false"
      },
      "d1_databases": [{
        "binding": "DB", "database_name": "ternskool-staging-db",
        "database_id": "REPLACE_STAGING_D1_UUID", "migrations_dir": "migrations"
      }],
      "r2_buckets": [{"binding": "FILES", "bucket_name": "ternskool-staging-files"}]
    },
    "production": {
      "name": "ternskool-production",
      "account_id": "REPLACE_PRODUCTION_ACCOUNT_ID",
      "workers_dev": false,
      "preview_urls": false,
      "routes": [],
      "vars": {
        "APP_ENV": "production",
        "APP_URL": "https://ternskool.example.com",
        "APP_TIMEZONE": "Asia/Manila",
        "ADMIN_ENABLED": "false"
      },
      "d1_databases": [{
        "binding": "DB", "database_name": "ternskool-production-db",
        "database_id": "REPLACE_PRODUCTION_D1_UUID", "migrations_dir": "migrations"
      }],
      "r2_buckets": [{"binding": "FILES", "bucket_name": "ternskool-production-files"}]
    }
  }
}
```

When Access is configured for the actual hostname, change only the respective `routes` array. Example (replace the domain):

```jsonc
"routes": [{"pattern": "staging.YOUR-REAL-DOMAIN", "custom_domain": true}]
```

`ADMIN_ENABLED` is a proposed server-only flag; a string in Wrangler does not implement a feature gate. Wire it to existing Admin route/API authorization and navigation. Never let a client-supplied flag grant permissions. Retain any existing adapter cache bindings, outbox Cron triggers and service bindings only after checking environment isolation. Do not run Cron/queue consumers during route-less bootstrap. Review the **entire** config before approval, including inherited settings and optional bindings. For `open-next.config.ts`, use your current config; the minimal OpenNext default when none exists is:

```ts
import { defineCloudflareConfig } from '@opennextjs/cloudflare';
export default defineCloudflareConfig();
```

Do not replace a configured cache adapter. Verify `npx opennextjs-cloudflare --help` and `npx wrangler --help` using installed versions. OpenNext supports Windows via WSL for reliable builds when native Windows tooling fails; use the same lockfile and tested Node there. Official: [OpenNext setup](https://opennext.js.org/cloudflare/get-started), [CLI](https://opennext.js.org/cloudflare/cli), [Wrangler environments](https://developers.cloudflare.com/workers/wrangler/environments/).

### 0.4 `deployment/targets.json` and `scripts/release/guard.mjs`

Create a second, reviewed inventory using the actual Cloudflare dashboard account IDs, Worker names, D1 database IDs and R2 bucket names. Do not blindly copy incorrect config values into the allowlist. These IDs are not API tokens; if your institution treats them as confidential, store the inventory privately and inject it through an approved mechanism. The inventory includes a SHA-256 of the entire normalized Wrangler config so added bindings/vars/triggers cannot go unnoticed by this local guard. After reviewing the full config, calculate the hash in PowerShell:

```powershell
node -e "const f=require('node:fs');const c=require('node:crypto');console.log(c.createHash('sha256').update(f.readFileSync('wrangler.jsonc','utf8').replace(/\r\n/g,'\n')).digest('hex'))"
```

Paste the hash in `configSha256`. Use actual IDs and hostnames; change `routesEnabled` only after the corresponding route was reviewed. When the config changes, obtain a fresh independent review and update the hash. Hashing does not replace permission scoping or checking the dashboard.

```json
{
  "configSha256": "REPLACE_WITH_REVIEWED_64_CHARACTER_HASH",
  "staging": {
    "accountId": "REPLACE_STAGING_ACCOUNT_ID",
    "worker": "ternskool-staging",
    "databaseId": "REPLACE_STAGING_D1_UUID",
    "databaseName": "ternskool-staging-db",
    "bucket": "ternskool-staging-files",
    "origin": "https://staging.example.com",
    "routesEnabled": false
  },
  "production": {
    "accountId": "REPLACE_PRODUCTION_ACCOUNT_ID",
    "worker": "ternskool-production",
    "databaseId": "REPLACE_PRODUCTION_D1_UUID",
    "databaseName": "ternskool-production-db",
    "bucket": "ternskool-production-files",
    "origin": "https://ternskool.example.com",
    "routesEnabled": false
  }
}
```

**`scripts/release/guard.mjs`** — fail closed on mismatches; no remote mutation. Requires the `jsonc-parser` dependency above. The account environment variable must be explicitly set by the operator or staging job. This code covers the baseline D1/FILES names. Extend it for every additional binding, including adapter cache, KV, queues and service targets; a config hash is an approval aid, not proof of correct remote credentials.

```js
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { parse } from 'jsonc-parser';

const fail = (message) => { throw new Error(`Release blocked: ${message}`); };
const target = process.argv[2];
if (!['staging', 'production'].includes(target)) fail('explicit staging or production required');
if (process.argv.length !== 3) fail('unexpected arguments');
if (target === 'production' && (process.env.CI || process.env.GITHUB_ACTIONS)) {
  fail('production is manual-only in this guide');
}
const inventory = JSON.parse(readFileSync('deployment/targets.json', 'utf8').replace(/^\uFEFF/, ''));
const text = readFileSync('wrangler.jsonc', 'utf8').replace(/\r\n/g, '\n');
const hash = createHash('sha256').update(text).digest('hex');
if (hash !== inventory.configSha256) fail('unreviewed Wrangler configuration');
const errors = [];
const config = parse(text, errors, { allowTrailingComma: true });
if (errors.length || !config?.env) fail('invalid Wrangler configuration');
const a = inventory.staging, b = inventory.production;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
for (const x of [a, b]) {
  if (!x || !/^[a-f0-9]{32}$/i.test(x.accountId) || !uuid.test(x.databaseId)) fail('replace account and DB placeholders');
  if (typeof x.routesEnabled !== 'boolean') fail('explicit route approval required');
  const u = new URL(x.origin);
  if (u.protocol !== 'https:' || u.origin !== x.origin || /(^|\.)example\.com$/i.test(u.hostname) || /YOUR|REPLACE/i.test(x.origin)) fail('real HTTPS origin required');
}
for (const key of ['worker', 'databaseId', 'databaseName', 'bucket', 'origin']) {
  if (!a[key] || !b[key] || a[key] === b[key]) fail(`environment collision: ${key}`);
}
if (target === 'staging' && process.env.GITHUB_ACTIONS && a.accountId === b.accountId) fail('automatic staging requires isolated account credentials');
if (process.env.CLOUDFLARE_ACCOUNT_ID !== inventory[target].accountId) fail('selected account does not match reviewed target');
// Check both environments, not just the target.
for (const name of ['staging', 'production']) {
  const e = config.env[name], x = inventory[name];
  if (!e || e.name !== x.worker || e.account_id !== x.accountId) fail(`${name}: Worker/account mismatch`);
  if (e.workers_dev !== false || e.preview_urls !== false) fail(`${name}: alternate public URLs must be disabled`);
  if (e.vars?.APP_ENV !== name || e.vars?.APP_URL !== x.origin || e.vars?.APP_TIMEZONE !== 'Asia/Manila') fail(`${name}: runtime vars mismatch`);
  const db = e.d1_databases?.filter(v => v.binding === 'DB') ?? [];
  const r2 = e.r2_buckets?.filter(v => v.binding === 'FILES') ?? [];
  if (db.length !== 1 || db[0].database_id !== x.databaseId || db[0].database_name !== x.databaseName || db[0].remote === true) fail(`${name}: DB mismatch`);
  if (r2.length !== 1 || r2[0].bucket_name !== x.bucket || r2[0].remote === true) fail(`${name}: R2 mismatch`);
  if (e.route || !Array.isArray(e.routes)) fail(`${name}: explicit routes array required`);
  const expected = x.routesEnabled ? [{ pattern: new URL(x.origin).hostname, custom_domain: true }] : [];
  if (e.routes.length !== expected.length || e.routes.some((r,i) => r.pattern !== expected[i].pattern || r.custom_domain !== true)) fail(`${name}: unexpected routing`);
}
if (config.route || config.routes?.length || config.d1_databases?.some(v => [a.databaseId,b.databaseId].includes(v.database_id)) || config.r2_buckets?.some(v => [a.bucket,b.bucket].includes(v.bucket_name))) fail('unsafe default routing or live bindings');
console.log(`Local configuration guard passed for ${target}. Verify actual account, remote bindings, secrets and release lock separately.`);
```

Run from repo root after configuring inventory. If guard fails, investigate. Never comment out the checks to make a release succeed. Before any migration/deployment also run `npx wrangler whoami`, check the account, actual remote DB and R2 in the dashboard and ensure no other production release is underway. The script intentionally does not claim to inspect remote state or credentials. A staging token must not have any production-account access.

### 0.5 Build SHA and health endpoints

The smoke check must verify the deployed commit, not merely receive HTTP 200. The build generates a source module from the checked-out Git SHA. It does not read private env vars and does not expose secrets. Generate it before typecheck, tests or builds; do not commit the generated file.

**`scripts/release/stamp.mjs`**

```js
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
if (!/^[a-f0-9]{40}$/i.test(sha)) throw new Error('Invalid Git SHA');
if (process.env.GITHUB_SHA && process.env.GITHUB_SHA !== sha) throw new Error('Checked-out commit mismatch');
mkdirSync('src/generated', { recursive: true });
writeFileSync('src/generated/release.ts', `// Generated; do not edit.\nexport const RELEASE_SHA = ${JSON.stringify(sha)};\n`);
console.log('Release SHA generated:', sha);
```

**`src/app/api/health/live/route.ts`** — Next.js App Router. If existing endpoints already serve this purpose, extend them and change smoke paths consistently. Allow these minimal endpoints through ordinary app auth middleware; staging Access still protects the entire staging host. Expose no database IDs, credentials, student information, stack traces or internal diagnostic messages. Rate-limit readiness requests appropriately.

```ts
import { RELEASE_SHA } from '../../../../generated/release';
export const dynamic = 'force-dynamic';
export async function GET() {
  return Response.json({ status: 'ok', release: RELEASE_SHA }, {
    headers: { 'Cache-Control': 'private, no-store' },
  });
}
```

**`src/app/api/health/ready/route.ts`** — OpenNext-only binding access. Replace `DB` with the repo's real binding name; use existing `CloudflareEnv` typing if available. This performs a read-only connectivity probe, not a complete schema or file-health check. The short response deadline does not cancel an underlying D1 query. Real migration and R2 readiness checks remain separate.

```ts
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { RELEASE_SHA } from '../../../../generated/release';
export const dynamic = 'force-dynamic';
export async function GET() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const { env } = await getCloudflareContext({ async: true });
    const db = (env as unknown as { DB: { prepare(sql: string): { first(): Promise<unknown> } } }).DB;
    const result = await Promise.race([
      db.prepare('SELECT 1 AS ready').first(),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), 2000); }),
    ]);
    if (!result) throw new Error('not ready');
    return Response.json({ status: 'ready', release: RELEASE_SHA }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return Response.json({ status: 'unavailable', release: RELEASE_SHA }, { status: 503, headers: { 'Cache-Control': 'private, no-store' } });
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
```

Use [OpenNext bindings](https://opennext.js.org/cloudflare/bindings) for your version. Add a readiness check of actual expected migration/schema state via existing DAL if required; do not expose private detail publicly. Verify both URLs in local Worker preview before deployment.

### 0.6 `scripts/release/smoke.mjs` — exact SHA, cache and unauthorized access checks

This is a runnable **read-only smoke test**, not a substitute for the TernSkool TDD's authenticated scenario suite. It refuses unexpected hostnames and redirects (including redirects to an Access login page). Use a dedicated staging Access service token for automation. For production, only use an approved direct public hostname or approved launch Access service token; no real student accounts or mutating calls. The final API path is from Schema v2.0 and must match your actual implementation. A 401/403 response should come from the app, not Cloudflare Access; confirm the expected API error envelope manually and extend assertion to match the existing exact error code.

```js
import { readFileSync } from 'node:fs';
const target = process.argv[2];
if (!['staging','production'].includes(target)) throw new Error('Explicit smoke target required');
const inventory = JSON.parse(readFileSync('deployment/targets.json','utf8').replace(/^\uFEFF/,''));
const origin = inventory[target].origin;
if (process.env.BASE_URL !== origin || new URL(origin).protocol !== 'https:') throw new Error('Unexpected smoke origin');
const expected = process.env.EXPECTED_SHA;
if (!expected || !/^[a-f0-9]{40}$/i.test(expected)) throw new Error('EXPECTED_SHA required');
const headers = { Accept: 'application/json' };
const id = process.env.CF_ACCESS_CLIENT_ID, secret = process.env.CF_ACCESS_CLIENT_SECRET;
if (Boolean(id) !== Boolean(secret)) throw new Error('Incomplete Access credentials');
if (id) { headers['CF-Access-Client-Id'] = id; headers['CF-Access-Client-Secret'] = secret; }
async function request(path) {
  const url = new URL(path, origin);
  if (url.origin !== origin) throw new Error('Cross-origin request blocked');
  return fetch(url, { headers, redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(10000) });
}
for (const [path, status] of [['/api/health/live','ok'],['/api/health/ready','ready']]) {
  const response = await request(path);
  if (response.status !== 200 || !response.headers.get('content-type')?.includes('application/json')) throw new Error(`Health failed: ${path} (${response.status})`);
  if (!/\bno-store\b/i.test(response.headers.get('cache-control') ?? '')) throw new Error('Health must not be cached');
  const body = await response.json();
  if (body.status !== status || body.release !== expected) throw new Error(`Unexpected deployed release/state: ${path}`);
}
const denied = await request('/api/v1/intern/accomplishments/calendar?month=2026-12');
if (![401,403].includes(denied.status) || !denied.headers.get('content-type')?.includes('application/json')) throw new Error(`Private calendar did not return expected API denial (${denied.status})`);
if (!/\bno-store\b/i.test(denied.headers.get('cache-control') ?? '')) throw new Error('Private denial must not be shared-cached');
console.log(`Read-only smoke passed for ${target} at expected release ${expected}.`);
```

If the actual route returns a different established denial status/envelope, reconcile it with the security contract instead of loosening the test to accept arbitrary responses. Never print the response body or credentials on error. In staging, also run the full authenticated tests from the TDD (intern daily Save, weekly Preview/Submit, instructor review, attendance concurrency, file ownership, role restrictions and so on). Provide synthetic test accounts and approved cleanup. Do not use smoke alone to approve production. A canary receives multiple SHAs by design: this strict smoke test is for staging/100% versions, not random mixed-traffic requests. Use version-specific telemetry or reviewed version-override tests during canaries.

### 0.7 Migration manifest and recovery evidence code

Keep one migration runner. The guide assumes reviewed SQLite SQL applied by Wrangler's D1 migration runner and its existing ledger. Drizzle can generate SQL; do not also run another migration runner against the same changes. Use `migrations_dir` / migration pattern appropriate to your existing layout. Never change a previously applied migration file or generate new SQL in a live production release job. Example additive migration (illustration only; do not add duplicate indexes or columns):

```sql
-- Illustrative only: verify actual column/table names and existing indexes first.
CREATE INDEX IF NOT EXISTS idx_attendance_membership_date
ON attendance_records (membership_id, attendance_date);
```

**`scripts/release/migrations.mjs`** — inventories SQL hashes and checks that the exact files match operator-approved evidence. It is not a SQL parser, does not infer expand compatibility and does not query the remote ledger. Compare the actual remote pending list to the approved evidence before executing migrations. SQL reviewed in Git, existing ledger and old/new tests are still mandatory.

```js
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { parse } from 'jsonc-parser';
const mode = process.argv[2];
const target = process.argv[3];
if (!['staging','production'].includes(target) || !['manifest','check'].includes(mode)) throw new Error('Usage: migrations.mjs manifest|check <target>');
const cfg = parse(readFileSync('wrangler.jsonc','utf8'));
const dir = cfg.env[target].d1_databases.find(v => v.binding === 'DB')?.migrations_dir;
if (!dir) throw new Error('Explicit migration directory required');
function scan(root) {
  return readdirSync(root, { withFileTypes: true }).flatMap(e => {
    const path = join(root,e.name);
    if (e.isSymbolicLink()) throw new Error('Symlink in migration directory');
    return e.isDirectory() ? scan(path) : e.isFile() && e.name.endsWith('.sql') ? [path] : [];
  });
}
const files = scan(dir).map(path => ({
  path: relative(dir,path).replaceAll('\\','/'),
  sha256: createHash('sha256').update(readFileSync(path,'utf8').replace(/\r\n/g,'\n')).digest('hex')
})).sort((a,b) => a.path.localeCompare(b.path,'en'));
if (!files.length) throw new Error('No SQL migrations found');
if (mode === 'manifest') { console.log(JSON.stringify(files,null,2)); }
else {
  if (target !== 'production' || process.env.CI || process.env.GITHUB_ACTIONS) throw new Error('Manual production evidence check only');
  const ev = JSON.parse(readFileSync('deployment/production-evidence.json','utf8').replace(/^\uFEFF/,''));
  const sha = execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
  const db = cfg.env.production.d1_databases.find(v => v.binding === 'DB');
  if (ev.releaseSha !== sha || ev.databaseId !== db.database_id || ev.expandCompatible !== true || ev.stagingVerified !== true) throw new Error('Missing approval/compatibility evidence');
  if (!Array.isArray(ev.migrationManifest) || ev.migrationManifest.length !== files.length || files.some((f,i) => ev.migrationManifest[i].path !== f.path || ev.migrationManifest[i].sha256 !== f.sha256)) throw new Error('SQL differs from reviewed manifest');
  if (!Array.isArray(ev.approvedPendingMigrations)) throw new Error('Record approved pending migrations (empty if none)');
  console.log('Manifest matches reviewed release. Manually compare remote pending ledger and review SQL before applying.');
}
```

Manifest scans all `.sql` files in the configured folder; if your runner uses a narrower glob or nested Drizzle folder, reconcile the manifest with the actual runner before relying on it. Normalize only line endings; preserve all other SQL. For production, after verifying account/guard, capture the manifest and current recovery point without changing data:

```powershell
npm run release:migrations:manifest -- production
npx wrangler d1 migrations list DB --env production --remote
npx wrangler d1 time-travel info DB --env production
npx wrangler deployments list --env production
```

The D1 Time Travel command is documented [here](https://developers.cloudflare.com/d1/reference/time-travel/). Verify pinned CLI help and target. Capture the actual bookmark and recovery retention window; retain private R2 backup/restore evidence separately. An empty DB at bootstrap is documented as such, not a fake recovery point. Never automatically restore a database over new attendance writes. Create **local-only** `deployment/production-evidence.json` using actual records. This is an operator attestation, not a signed approval or actual backup. Do not commit it or set booleans until the corresponding tests/steps really pass.

```json
{
  "releaseSha": "REPLACE_WITH_APPROVED_GIT_SHA",
  "databaseId": "REPLACE_WITH_PRODUCTION_D1_UUID",
  "stagingVerified": false,
  "expandCompatible": false,
  "approvedPendingMigrations": [],
  "migrationManifest": [],
  "recoveryRecordedAt": "REPLACE_WITH_UTC_ISO_TIMESTAMP",
  "d1Bookmark": "REPLACE_WITH_ACTUAL_BOOKMARK",
  "r2RecoveryEvidence": "REPLACE_WITH_PRIVATE_RECOVERY_REFERENCE",
  "priorVersionId": "REPLACE_WITH_PRIOR_VERSION_ID_OR_FIRST_RELEASE",
  "operator": "REPLACE_WITH_AUTHORIZED_RELEASE_OWNER"
}
```

Paste the actual array printed by `release:migrations:manifest` as `migrationManifest`; fill `approvedPendingMigrations` with reviewed filenames from the remote ledger, and record successful old/new compatibility + staging test evidence. R2 recovery must cover existing submitted PDFs/attachments (record verified empty state for first release if genuinely empty). Keep the prior version ID or `FIRST_RELEASE` only for genuine bootstrap. Record evidence immediately before the operation, not from an older release.

**`scripts/release/backup-check.mjs`** — only checks that recovery evidence is recorded and recent; does **not** take or verify a backup remotely. Use the preceding Time Travel command and actual approved R2 recovery procedure first.

```js
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
if (process.argv[2] !== 'production' || process.env.CI || process.env.GITHUB_ACTIONS) throw new Error('Manual production only');
const targets = JSON.parse(readFileSync('deployment/targets.json','utf8').replace(/^\uFEFF/,''));
const ev = JSON.parse(readFileSync('deployment/production-evidence.json','utf8').replace(/^\uFEFF/,''));
const sha = execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
if (ev.releaseSha !== sha || ev.databaseId !== targets.production.databaseId) throw new Error('Wrong recovery target');
for (const key of ['d1Bookmark','r2RecoveryEvidence','priorVersionId','operator']) {
  if (typeof ev[key] !== 'string' || !ev[key].trim() || /REPLACE|TODO/i.test(ev[key])) throw new Error(`Missing ${key}`);
}
if (!/^[a-f0-9-]{16,}$/i.test(ev.d1Bookmark)) throw new Error('Record actual D1 bookmark');
const elapsed = Date.now() - Date.parse(ev.recoveryRecordedAt);
if (!Number.isFinite(elapsed) || elapsed < 0 || elapsed > 3600000) throw new Error('Record fresh recovery evidence (within one hour)');
console.log('Recovery evidence fields present. Operator must verify actual recoverability before changing data.');
```

If your D1 bookmark has a different documented format, adapt validation to the actual format. If the database is genuinely new and a bookmark cannot be obtained, stop and document the bootstrap exception with the release owner instead of fabricating a bookmark; the ordinary upgrade guard remains fail-closed.

### 0.8 `package.json` — wire the code into scripts

Merge these entries under the existing `scripts` object. Retain your existing `build`, `lint`, `test:unit`, `test:integration`, and authenticated `test:e2e:staging` scripts and their actual test runners. Do not paste this JSON as your entire package file. Do not claim that a dummy test command passing is evidence. Where missing, implement actual tests from TDD v2.0 first. Example TypeScript check is provided; use the repo's ESLint/Next versions for lint. `release:upload` accepts `-- --env production`, not the older positional signature. For standard builds the stamp runs first, and CI also stamps before typecheck. For local development after cloning, `npm run release:stamp` once before starting the app.

```json
{
  "scripts": {
    "release:stamp": "node scripts/release/stamp.mjs",
    "typecheck": "tsc --noEmit",
    "build:worker": "npm run release:stamp && opennextjs-cloudflare build",
    "release:guard": "node scripts/release/guard.mjs",
    "release:migrations:manifest": "node scripts/release/migrations.mjs manifest",
    "release:migrations:check": "node scripts/release/migrations.mjs check",
    "release:backup": "node scripts/release/backup-check.mjs",
    "deploy:staging": "npm run release:guard -- staging && opennextjs-cloudflare deploy --env staging",
    "release:upload": "opennextjs-cloudflare upload",
    "smoke:staging": "node scripts/release/smoke.mjs staging",
    "smoke:production": "node scripts/release/smoke.mjs production"
  }
}
```

For example, if your repo actually uses Vitest and Playwright with distinct suites, commands might be `vitest run --config vitest.unit.config.ts`, `vitest run --config vitest.integration.config.ts`, and `playwright test --config playwright.staging.config.ts`. These files/runners are **not known to exist**. Use the real configs; Workers/D1 integration must actually exercise a Workers-compatible runtime. For authenticated staging tests pass the actual approved test credentials and Access headers via the test runner; never run the full mutating suite on production. The code above provides a complete infrastructure smoke test, not a fabricated full academic test suite.

### 0.9 `.github/workflows/ternskool-ci.yml` — automatic CI and staging only

In GitHub > TernSkool > Settings > Environments > staging, add **environment secrets** `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET`, and any existing approved synthetic test credentials (example `STAGING_TEST_TOKEN` only if your actual tests use it). Add environment variable `BASE_URL`. In repository Settings > Secrets and variables > Actions > Variables add `STAGING_DEPLOY_ENABLED` = `false`; enable only after hard credential isolation, domain, Access, scripts and tests are verified. No production secrets in GitHub. If GitHub plan does not support environment gates/secrets, keep automatic staging disabled or use strictly isolated repo-level staging secrets with verified workflow trust. If staging and production share an account, the supplied guard intentionally blocks automatic staging; keep CI and manual staging instead, or provision separate accounts.

The pinned action references below are example versions, **not** an assertion they are the latest or have been security-audited. Verify each SHA against the official action release and review any security update before enabling; upgrade pins and rerun CI together. The workflow builds twice from the same tested source SHA and pinned lockfile; use environment-neutral builds, or independently test differing public build inputs. No production job or untrusted PR secret access. The staging job re-checks `main` with the GitHub API rather than relying on persisted checkout credentials. Its migration command only runs against the isolated staging database. The environment secret must not have any production access.

```yaml
name: TernSkool CI and staging
on:
  pull_request:
    branches: [main]
  push:
    branches: [main]
  workflow_dispatch:
permissions:
  contents: read
jobs:
  ci:
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683 # v4.2.2
        with:
          persist-credentials: false
      - uses: actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4.4.0
        with:
          node-version-file: .nvmrc
          cache: npm
      - run: npm ci
      - run: npm run release:stamp
      - run: npm run lint
      - run: npm run typecheck
      - run: npm run test:unit
      - run: npm run test:integration
      - run: npm run build:worker
  staging:
    needs: ci
    if: github.ref == 'refs/heads/main' && github.event_name != 'pull_request' && vars.STAGING_DEPLOY_ENABLED == 'true'
    runs-on: ubuntu-latest
    timeout-minutes: 45
    environment: staging
    concurrency:
      group: ternskool-staging
      cancel-in-progress: false
    steps:
      - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683
        with:
          persist-credentials: false
      - uses: actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020
        with:
          node-version-file: .nvmrc
          cache: npm
      - run: npm ci
      - run: npm run build:worker
      - name: Reject stale main commit
        env:
          GH_TOKEN: ${{ github.token }}
        run: |
          set -euo pipefail
          current=$(gh api "repos/$GITHUB_REPOSITORY/git/ref/heads/main" --jq '.object.sha')
          test "$current" = "$GITHUB_SHA"
      - name: Apply staging migrations and deploy
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
        run: |
          npm run release:guard -- staging
          npx wrangler d1 migrations list DB --env staging --remote
          npx wrangler d1 migrations apply DB --env staging --remote
          npm run deploy:staging
      - name: Verify staging release and private-route denial
        env:
          BASE_URL: ${{ vars.BASE_URL }}
          EXPECTED_SHA: ${{ github.sha }}
          CF_ACCESS_CLIENT_ID: ${{ secrets.CF_ACCESS_CLIENT_ID }}
          CF_ACCESS_CLIENT_SECRET: ${{ secrets.CF_ACCESS_CLIENT_SECRET }}
        run: npm run smoke:staging
      - name: Run actual authenticated staging E2E
        env:
          BASE_URL: ${{ vars.BASE_URL }}
          STAGING_BASE_URL: ${{ vars.BASE_URL }}
          EXPECTED_SHA: ${{ github.sha }}
          CF_ACCESS_CLIENT_ID: ${{ secrets.CF_ACCESS_CLIENT_ID }}
          CF_ACCESS_CLIENT_SECRET: ${{ secrets.CF_ACCESS_CLIENT_SECRET }}
          STAGING_TEST_TOKEN: ${{ secrets.STAGING_TEST_TOKEN }}
        run: npm run test:e2e:staging
```

Add any browser install command required by your existing runner (e.g. `npx playwright install --with-deps chromium` before authenticated E2E if using Chromium). Do not invent a passing test script if the suite is absent. The workflow deliberately fails when a required script is missing. The initial `STAGING_DEPLOY_ENABLED=false` permits CI-only development before staging is configured. See [GitHub secure use](https://docs.github.com/en/actions/reference/security/secure-use), [Cloudflare GitHub Actions](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/). Keep a single controller; disconnect Cloudflare Builds or other automatic deploy hooks for these Workers.

### 0.10 Exact command sequence to run after installing these files

**Local:** Open VS Code terminal in repo root. If no dependencies installed use npm ci (after committing parser/lockfile). All required tests must exist. For OpenNext preview use the pinned adapter's verified preview command and local-only bindings.

```powershell
npm ci
npm run release:stamp
npm run lint
npm run typecheck
npm run test:unit
npm run test:integration
npm run build:worker
npx opennextjs-cloudflare preview
```

Stop preview with Ctrl+C before further commands. Use the appropriate environment-neutral local config; never attach production D1/R2 to local preview. Commit only reviewed source and config with the feature branch/PR flow in Part I. Once the staging target has been provisioned and tested, use the following manual staging bootstrap or deploy (do not deploy simultaneously with GitHub Actions):

```powershell
$env:CLOUDFLARE_ACCOUNT_ID = 'REPLACE_STAGING_ACCOUNT_ID'
npx wrangler whoami
npm run release:guard -- staging
npx wrangler d1 migrations list DB --env staging --remote
# Apply only after reviewing actual pending staging migrations:
npx wrangler d1 migrations apply DB --env staging --remote
npm run build:worker
npm run deploy:staging
```

After attaching the protected staging domain and updating approved config, set actual smoke values. Supply Access secrets securely to the current process or run via the configured GitHub staging environment (do not type real secrets in a saved command or commit them).

```powershell
$env:BASE_URL = 'https://staging.YOUR-REAL-DOMAIN'
$env:EXPECTED_SHA = (git rev-parse HEAD).Trim()
npm run smoke:staging
npm run test:e2e:staging
```

If you have not attached the domain yet, smoke cannot pass; finish Part I Steps 5–8. Only after verified staging should you enable GitHub automatic staging; set repository variable `STAGING_DEPLOY_ENABLED=true`, run Actions, and confirm production deployment is unchanged. Remove staging credentials from the current terminal before production work. Use a separate trusted terminal and operator login/token.

**First production v1.0.0:** Follow Part I Step 10 for the temporary Access restriction, no public routes/preview, runtime secret setup and launch. On your trusted PC, pick the exact staged SHA. Do not execute placeholders; substitute values from the successful staging run and Cloudflare dashboard. Ensure working tree and lockfile are clean; no extra uncommitted code can enter build. Establish a release lock with your team.

```powershell
$approved = 'REPLACE_WITH_APPROVED_SHA'
git fetch origin main
git switch --detach $approved
git status --short
npm ci
npm run build:worker
$env:CLOUDFLARE_ACCOUNT_ID = 'REPLACE_PRODUCTION_ACCOUNT_ID'
npx wrangler whoami
npm run release:guard -- production
npx wrangler d1 migrations list DB --env production --remote
npm run release:migrations:manifest -- production
npx wrangler d1 time-travel info DB --env production
```

At this point STOP. Fill the evidence file (0.7), verify the actual DB and exact migration list, record R2 recovery evidence, check production routing and old/new compatibility. If genuinely empty bootstrap lacks a bookmark, follow the documented exception rather than bypassing a failed ordinary-release check. Only then:

```powershell
npm run release:migrations:check -- production
npm run release:backup -- production
# After successful checks and manual review:
npx wrangler d1 migrations apply DB --env production --remote
# FIRST release only, no existing production users; no public route until verified:
npx opennextjs-cloudflare deploy --env production
```

PowerShell does not automatically stop on every failed native command in every version. Run commands individually and stop whenever `$LASTEXITCODE` is nonzero; do not paste a whole release sequence blindly. Add runtime secrets, protect and attach domain, reconcile config (including reviewed hash/inventory) and verify again following Part I. If the route attachment changes source config, review and stage-test the final exact commit and record the actual deployed SHA before opening the service. Do not use the bootstrap deploy command on a normal upgrade.

**After v1 — future feature deployment:** Use the same reviewed SHA, guard, migration manifest, evidence and checks above; compare live pending migrations. Apply only when reviewed and needed. Upload candidate without traffic changes using pinned OpenNext CLI (verify help and cache/asset behavior):

```powershell
npm run release:guard -- production
npm run release:migrations:check -- production
npm run release:backup -- production
npx wrangler deployments list --env production
npm run release:upload -- --env production
npx wrangler versions list --env production
```

Do not run upload if the adapter cannot safely upload without changing traffic or sharing incompatible cache/assets. Confirm active version did not change. Use actual version IDs and only after proving Next.js asset/server-action/API compatibility in staging:

```powershell
$old = 'REPLACE_WITH_PRIOR_STABLE_VERSION_UUID'
$new = 'REPLACE_WITH_CANDIDATE_VERSION_UUID'
npx wrangler versions deploy "${old}@95%" "${new}@5%" --env production
# Stop and review telemetry before each subsequent command.
npx wrangler versions deploy "${old}@75%" "${new}@25%" --env production
npx wrangler versions deploy "${old}@50%" "${new}@50%" --env production
npx wrangler versions deploy "${new}@100%" --env production
```

If version skew is not proven, do not mix versions. Prefer a tested compatible 100% promotion with new feature server-disabled and pilot flags later. Cloudflare's [gradual deployment](https://developers.cloudflare.com/workers/versions-and-deployments/gradual-deployments/) and [asset skew](https://developers.cloudflare.com/workers/versions-and-deployments/version-skew/) rules apply. During mixed traffic observe version-specific logs/metrics, not a random strict SHA smoke. After 100% and stabilization, run read-only smoke with production URL and expected approved SHA. Check the TDD release checklist. Tag only after success:

```powershell
$env:BASE_URL = 'https://ternskool.YOUR-REAL-DOMAIN'
$env:EXPECTED_SHA = $approved
npm run smoke:production
# Use unique actual release version and verify target before tagging:
git tag -a v1.0.0 $approved -m 'TernSkool v1.0.0'
git push origin v1.0.0
```

For a later compatible feature use `v1.1.0` (or next actual version); a patch `v1.0.1` as applicable. Do not reuse an existing tag. No tag-triggered production workflow is enabled here.

**Rollback:** If prior Worker supports current schema and bindings, stop rollout, disable new server feature flag, verify the previous version ID and return traffic to it. Do not run SQL down migrations or restore over user records. Inspect version and smoke after rollback.

```powershell
npx wrangler deployments list --env production
npx wrangler versions deploy "${old}@100%" --env production
# Alternative if supported and verified: npx wrangler rollback $old --env production
```

Refer to [Worker versions](https://developers.cloudflare.com/workers/versions-and-deployments/) and [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/). This restores code traffic only. Preserve D1/R2 and all new valid attendance records. If incompatible, disable affected feature and fix forward. Record actual incidents/metrics and approval in your restricted release ledger.

### 0.11 Mandatory checks and growth features

- Test the guard with intentionally swapped staging/production IDs and unreviewed config; it must fail. Test the SHA probe with a wrong expected SHA; it must fail. Test the manifest with altered SQL; it must fail. Test CI with a failing unit test before enabling automatic staging.
- Review existing query plans/indexes, cache headers, CDN cache rules, WAF/rate limits, private R2 downloads, and school data retention. Do not cache protected HTML, APIs, PDF, QDTR or session responses. Keep all private data server-authorized. Never accept a flag from an untrusted client to grant Admin access.
- Optional Redis, D1 replicas, queues and dedicated load balancing are growth features per Architecture v2.0; no unnecessary installation for v1. Any adapter cache bucket, service binding, queue or Cron added to Wrangler needs separate per-env configuration, guard extension, migration/release review and TDD verification. Keep durable outbox behavior from the core architecture.
- Actual source repository, adapter and account details are unavailable in this document. The code is a conditional starter for the deployment layer; domain-specific API/tests and data migrations must be reconciled with the real code. Do not start production release until the checks are genuinely green. No live changes or deployment have been performed.

---

## Part I — Click-by-click walkthrough

### 0. Understand what will happen

```text
Your PC -> feature branch -> GitHub pull request -> CI tests
                                                |
                                         merge to main
                                                |
                                       automatic staging deploy
                                                |
                                   staging test + release approval
                                                |
                                     production version upload
                                                |
                                     manual production promotion
```

CI = automated tests/build. CD = repeatable deployment. Production uses its own D1, R2, secrets and hostname. Staging changes do not go live merely because a PR was merged. Production remains manually promoted; later you may automate candidate preparation behind a verified GitHub approval gate.

| Environment | Worker | D1 | R2 | Example hostname |
|---|---|---|---|---|
| Local | local runtime | emulator | emulator | localhost |
| Staging | ternskool-staging | ternskool-staging-db | ternskool-staging-files | staging.example.com |
| Production | ternskool-production | ternskool-production-db | ternskool-production-files | ternskool.example.com |

Replace `example.com` with a domain you own. You can use a protected workers.dev URL for staging if you lack a domain; set the app URL and OAuth callback accordingly and do not accidentally open version URLs. For the production public application, a custom domain is recommended, not a prerequisite for Workers. If production already exists, do not create a replacement Worker/database: inventory and use the actual existing resources, and follow the upgrade procedure instead of the first-release bootstrap.

### 1. VS Code — confirm your app is deployable first

1. Open VS Code > **File > Open Folder** > select your existing TernSkool project (the folder containing `package.json`).
2. Open **Terminal > New Terminal**. Select PowerShell or Git Bash. Run these read-only checks:

```powershell
node -v
npm -v
git --version
git status
git remote -v
Get-Content package.json
Get-ChildItem -Force
npm run
```

3. Find `wrangler.jsonc` / `wrangler.toml` / `cloudflare.config.ts`, `package-lock.json` (or actual package-manager lockfile), and the existing migration directory. Check the adapter dependencies/scripts: `@opennextjs/cloudflare` indicates OpenNext; `vinext` indicates vinext. Do not install a second adapter. For OpenNext, the sample commands in Part II apply after verifying the pinned CLI. For vinext, use the existing build output and deploy scripts; [Cloudflare Next.js guide](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/) and [OpenNext maintenance guide](https://developers.cloudflare.com/workers/framework-guides/web-apps/opennext/) explain the respective workflows.
4. Run `npm run release:stamp` after adding the Part 0 code. Confirm Node version matches the repo and CI; create `.nvmrc` containing the actual tested Node version if absent. Use `npm ci` only if the npm lockfile exists and is current. Run `npm run lint`, `npm run typecheck`, `npm run test:unit`, `npm run test:integration`, `npm run build:worker` after mapping those script contracts (Part II §4). If any is missing or fails, implement/fix it first; do not bypass it. Run the project's local Worker preview and complete the TDD v2.0 gates. Never use the production database for local tests.
5. Check `.gitignore` includes `.dev.vars`, `.dev.vars.*`, `.env`, `.env.*` (allow only sanitized examples as needed), `.wrangler/`, build output and `node_modules/`. Review staged files with `git diff --cached` before committing. If a secret was previously committed, revoke/rotate it; ignoring the file now is not enough.

**Checkpoint:** Local runtime works, actual migrations and tests are known, Pair 16/17 changes are tested (daily Save private; only weekly PDF submitted), other enabled core modules are ready, and no credentials are tracked.

### 2. GitHub — prepare the existing repository

Open [GitHub](https://github.com/) and sign in. If TernSkool already has a remote repository, keep it. Otherwise, click **+ > New repository**, enter `TernSkool`, select **Private**, leave initialization unchecked for an existing local Git project, and click **Create repository**. Copy its HTTPS/SSH URL. Do not create a second remote if `origin` exists.

For a genuinely uninitialized/unconnected local project only, after reviewing `.gitignore`:

```powershell
git init
git add .
git diff --cached
git commit -m "Prepare TernSkool for v1 release"
git branch -M main
git remote add origin https://github.com/YOUR-ACCOUNT/TernSkool.git
git push -u origin main
```

If Git already tracks your project, skip `git init` and use your normal branch/PR workflow. Never force push to replace history. Keep the repository private; do not change visibility just to unlock a GitHub feature. Enable account MFA.

### 3. Cloudflare — create and inventory resources

Open [Cloudflare Dashboard](https://dash.cloudflare.com/). Select your intended account. Use its sidebar search if product grouping differs. Enable MFA, inspect account plan and billing limits, and verify you're authorized to store school records.

**3A. Domain (recommended):** Account home > **Domains** (or Websites) > **Add a domain / Onboard domain**. Enter the real domain, choose the appropriate plan, review existing DNS records (especially mail), and follow the nameserver instructions at your registrar if required. Wait until Cloudflare reports the zone active. Do not overwrite a working school domain or change nameservers without its owner's approval. See [domain onboarding](https://developers.cloudflare.com/fundamentals/manage-domains/add-site/).

**3B. D1:** Account sidebar > **D1 SQL Database** (under Storage & databases or equivalent) > **Create database**. Enter `ternskool-staging-db`, create it, open it and copy its UUID from its details or the binding instructions. Repeat for `ternskool-production-db` only if not already present. Record each database ID independently in a restricted deployment inventory. Leave Console alone; do not manually paste a schema or run development seeds.

**3C. R2:** Account sidebar > **R2 object storage** > **Create bucket**. Enter `ternskool-staging-files`; choose the approved location/storage defaults; create. Repeat for `ternskool-production-files` only if missing. Open each bucket > **Settings** > inspect public access and custom domains. Public development URL (`r2.dev`) must remain disabled and no public custom domains should be attached. Intern PDFs, logos and evidence must pass application authorization. If R2 requires billing setup, review the terms before enabling it.

You can alternatively create missing resources in the VS Code terminal, not both ways:

```powershell
npx wrangler login
npx wrangler whoami
npx wrangler d1 list
npx wrangler r2 bucket list
# Only if missing, after checking the account:
npx wrangler d1 create ternskool-staging-db
npx wrangler d1 create ternskool-production-db
npx wrangler r2 bucket create ternskool-staging-files
npx wrangler r2 bucket create ternskool-production-files
```

The CLI opens the browser for authorization; verify the selected account. Do not use `@latest` for routine deployments; keep Wrangler pinned in your repository. Save account ID, Worker names, D1 UUIDs, bucket names, hostnames and allowed binding names. If using separate accounts for hard staging isolation, repeat setup in the appropriate account and ensure `CLOUDFLARE_ACCOUNT_ID` and token match each target. Do not grant staging credentials production rights.

### 4. VS Code — configure named environments and prepare scripts

Open the existing Wrangler configuration. Merge Part II §3.1 into it, keeping the actual adapter entry point/assets/compatibility date, all bindings and migration path. If using vinext or another config format, translate the same isolation rules instead of replacing the file with OpenNext settings. Confirm D1 binding name (example `DB`), R2 binding (example `FILES`), `APP_URL`, `APP_ENV`, `APP_TIMEZONE=Asia/Manila`, and every other existing runtime setting. Named environments must repeat non-inherited bindings/vars; do not accidentally inherit a production ID. Disable public preview URLs and `workers.dev` unless explicitly chosen and protected. Keep Redis/replicas/Queues off by default unless verified and needed; the durable outbox still applies.

For first bootstrap, keep both environments' `routes` empty, `workers_dev: false`, `preview_urls: false`; do not set a public custom domain yet. Production Cron/queue processing must remain disabled until runtime configuration is verified. Later add actual custom domains to the source config and reconcile with the dashboard (configuration is the source of truth). Do not leave a placeholder domain in the config.

Check `package.json` scripts. The following are **OpenNext-only illustrative additions**, not a replacement for existing scripts:

```json
{
  "build:worker": "opennextjs-cloudflare build",
  "deploy:staging": "opennextjs-cloudflare deploy --env staging",
  "release:upload": "opennextjs-cloudflare upload"
}
```

Verify `npx opennextjs-cloudflare --help` and each subcommand against the pinned version; the manual production upload uses `npm run release:upload -- --env production` for this sample. Use the Part 0.8 signature consistently; the older positional interface is superseded. For vinext, keep its actual verified scripts and use its supported upload path. If the adapter does not support candidate uploads safely, keep manual compatible flagged deployments rather than guessing a command.

Use the concrete release guard, smoke, migration-manifest and recovery-evidence scripts in Part 0. Implement the actual application test suite in your repository. Guard checks must fail on wrong account, Worker, D1 ID, R2 bucket, other bindings, public preview, placeholders, incompatible migration or ongoing release. A script guard is not a substitute for scoped credentials. Use local migrations and test a populated synthetic DB before remote migration.

### 5. First staging deployment (manually, once)

Use the checked-out reviewed commit, terminal at the repo root. Confirm `wrangler whoami` and the staging resource inventory. Run local checks and the guard before applying migrations. Commands assume binding `DB` and the established migration folder.

```powershell
npm ci
npm run lint
npm run typecheck
npm run test:unit
npm run test:integration
npm run build:worker
npm run release:guard -- staging
npx wrangler d1 migrations list DB --env staging --remote
npx wrangler d1 migrations apply DB --env staging --remote
npm run deploy:staging
```

This creates the staging Worker if new, while routes/public URLs are disabled. If the script cannot create a route-less Worker with the existing adapter, use the dashboard's **Workers & Pages > Create application > Hello World** to create an isolated placeholder named `ternskool-staging` (disable public/preview URLs before adding any real app bindings or data), then deploy the actual reviewed build. Never connect Git during this bootstrap.

Cloudflare > **Workers & Pages > ternskool-staging > Settings > Variables and Secrets > Add**. Choose **Secret**, enter the actual runtime name/value, save/deploy as required. Repeat for every secret. Example names: `JWT_SECRET`, `RESEND_API_KEY`, `GOOGLE_CLIENT_SECRET`, existing OTP HMAC key, any file signing keys. Google client ID can be a runtime variable; use the real names from code. Generate independent high-entropy signing keys using a password manager or `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` in a private terminal. Never share or capture output. Do not reuse production JWT/OTP keys. You can also use `npx wrangler secret put JWT_SECRET --env staging` and enter the value at the prompt; check that the Worker has no public route before changing secrets. Secret changes can deploy versions; do not use them for an ordinary canary release.

Open staging Worker > **Bindings** (or Settings > Bindings). Confirm `DB` points to staging UUID and `FILES` to staging bucket; check other bindings too. Open **Deployments** and confirm a version exists. Check **Settings > Builds**; no connected Git repo should be automatically deploying this Worker.

### 6. Protect staging and attach a URL

Before exposing staging, set up Access. Cloudflare > **Zero Trust > Access controls > Applications > Add an application** > **Self-hosted** (public hostname / self-hosted and private option wording varies). Add the intended staging hostname and protect all paths. Under **Access policies**, add an **Allow** policy limited to your test/developer email identities; deny everyone else by default. Save. For CI E2E, add a scoped service token through Access service credentials and a **Service Auth** policy for that token only if the test client supports it. Store client ID/secret as staging-only CI secrets. Do not replace the app's own authentication with Access.

Cloudflare > **Workers & Pages > ternskool-staging > Domains** (older: **Settings > Domains & Routes**) > **Add > Custom domain**, enter your staging hostname and confirm. Alternatively, declare that exact route in Wrangler and deploy after Access is ready. Cloudflare creates the DNS record; wait for active HTTPS. Update config to match and redeploy if needed. If using a protected workers.dev hostname instead, use the Worker Domains tab's Access protection before enabling it, and confirm preview URLs are disabled. Test in an incognito browser: unapproved visitors cannot load the site; approved testers still need TernSkool login. Check no alternate URL bypasses Access. [Access instructions](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/) · [Worker custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/).

### 7. Configure Resend and Google OAuth

**Resend:** [Resend dashboard](https://resend.com/) > **Domains > Add Domain**. Enter your approved sending subdomain, copy required DNS records to Cloudflare > select zone > **DNS > Records > Add record**, then return to Resend and verify the domain. Follow the exact generated DNS values (never replace existing mail records blindly). Resend > **API Keys > Create API Key**, use a sending-only scoped key if available, store it in Worker secrets. Separate staging and production keys; staging sends only to a test inbox/allowlist, with other recipients blocked by server configuration. Do not put keys in browser env or GitHub unless a strictly necessary isolated test requires one.

**Google:** [Google Cloud Console](https://console.cloud.google.com/) > select project > **Google Auth Platform > Branding / Audience** to complete app setup; use test users for staging where applicable. **Clients > Create client > Web application**. Set the exact callback path read from your project's route handler (do not invent `/api/auth/callback`); e.g. `https://staging.YOUR-DOMAIN/<actual-callback>`. Add authorized JavaScript origin only if the existing implementation uses it. Create a separate production OAuth client with the production URL/callback. Store secret in the corresponding Worker; configure real client ID/runtime URL. Configure authorized domains and audience/publishing as required by Google. Test login and role restrictions with approved test accounts. [OAuth setup](https://developers.google.com/identity/protocols/oauth2/web-server).

### 8. Staging verification before CI/CD

Open staging, run automated staging tests from the repository (`npm run test:e2e:staging`), and manually exercise the PRD screens. Confirm all of these before any production access:

- Registration/login, email OTP/reset, Google sign-in, session expiry/revocation; Intern/Instructor access denied for wrong role or class.
- Classroom setup/join, roster, weekend permission, location lock/reset, DTR time-in/time-out, QDTR parity, correction review, private requirements/files.
- Accomplishment Calendar daily Save visible only to intern; weekly readiness/missing dates, correct Monday–Sunday PDF, Preview/Download not submission, explicit Submit, instructor review, preserved previous PDFs; monthly export/progress; dashboards, grades, notifications.
- Security/cache isolation, mobile/tablet, concurrent attendance, duplicate retries, indexes/query plans, load/rollback rehearsal; Admin MFA, support, monitoring and no academic writes only if enabled.
- Cloudflare Worker **Metrics** and **Observability**: verify errors/latency and actual release SHA; D1 dashboard: correct DB and migration results. Test a previous browser build after a new staged version.

Keep evidence in a restricted release ledger; no real student data in staging or GitHub logs.

### 9. GitHub Actions — configure automation, not live deployment

**Default recommended for v1:** automatic CI + staging, manual production. Do not give the normal GitHub workflow a production credential. This is particularly useful for a solo developer/private repository. Part II's optional automated candidate-preparation job is an upgrade only if you have verified a real approval gate.

**9A. Cloudflare token:** Cloudflare dashboard > **Account API tokens** > **Create Token** > Permission policies > Custom dropdown > **Edit Cloudflare Workers**. Name it `ternskool-staging-ci`. Restrict to the staging Worker/resources where available. Grant D1 migration permission only for staging and the necessary R2/route operations only when required. Read the confirmation screen carefully; if the token would edit production in the same account, do not put it in CI. Use a separate staging account or keep staging deploy manual until scope is safe. Account-wide token plus distinct names is not hard isolation. Copy token once into GitHub, never into files. Find the account ID in Cloudflare account details/overview or `wrangler whoami`. [Official token setup](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/).

**9B. GitHub environments:** repo > **Settings > Environments > New environment** > `staging` > **Configure environment**. Under deployment branches/tags, restrict to `main` if supported. Under **Environment secrets > Add secret**, add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, staging test credentials and Access service token as necessary. Under environment variables add `BASE_URL` = actual staging URL. Create `production` only if using the advanced approval-based workflow later. GitHub's private repository environment/reviewer capabilities vary by plan. If environments are unavailable, a staging-only repository secret is acceptable only with strictly staging-scoped credentials and trusted workflow authors; use repo **Settings > Secrets and variables > Actions > New repository secret**, and **Variables** for `BASE_URL`. Do not upload production credentials. If hard staging scope cannot be enforced, use CI tests only and manually deploy staging.

**9C. Workflow:** Use the authoritative v1.2 code in Part 0.9. The older starter below is retained for reference only; do not install it. VS Code Explorer > create `.github/workflows/ternskool-ci.yml`. Use the following starter after the script contracts are implemented. This is a template requiring your actual lockfile, Node version, test commands and staging Access credentials. Pin external actions to reviewed full commit SHAs before use; readable major tags below are placeholders. Do not also enable Part II's full workflow (one controller only).

```yaml
name: TernSkool CI and staging
on:
  pull_request:
    branches: [main]
  push:
    branches: [main]
  workflow_dispatch:
permissions:
  contents: read
jobs:
  ci:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version-file: .nvmrc
          cache: npm
      - run: npm ci
      - run: npm run lint
      - run: npm run typecheck
      - run: npm run test:unit
      - run: npm run test:integration
      - run: npm run build:worker
  staging:
    needs: ci
    if: github.ref == 'refs/heads/main' && github.event_name != 'pull_request' && vars.STAGING_DEPLOY_ENABLED == 'true'
    runs-on: ubuntu-latest
    environment: staging
    concurrency:
      group: ternskool-staging
      cancel-in-progress: false
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version-file: .nvmrc
          cache: npm
      - run: npm ci
      - run: npm run build:worker
      - name: Reject stale staging run
        run: |
          git fetch origin main
          test "$(git rev-parse origin/main)" = "$GITHUB_SHA"
      - name: Deploy only to staging
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
        run: |
          npm run release:guard -- staging
          npx wrangler d1 migrations list DB --env staging --remote
          npx wrangler d1 migrations apply DB --env staging --remote
          npm run deploy:staging
      - name: Verify exact staged commit and behavior
        env:
          STAGING_BASE_URL: ${{ vars.BASE_URL }}
          STAGING_TEST_TOKEN: ${{ secrets.STAGING_TEST_TOKEN }}
          CF_ACCESS_CLIENT_ID: ${{ secrets.CF_ACCESS_CLIENT_ID }}
          CF_ACCESS_CLIENT_SECRET: ${{ secrets.CF_ACCESS_CLIENT_SECRET }}
          EXPECTED_SHA: ${{ github.sha }}
        run: npm run test:e2e:staging
```

The E2E runner must actually consume these env vars and send Access headers as needed; not just ping a URL. It must compare an app-provided release identifier to `EXPECTED_SHA` (implement that metadata during build/deploy) and fail on mismatch. Builds using public env settings must be separately tested and hashed. For private repo without environments, remove `environment: staging` only if you have safe repository-level staging secrets; otherwise remove the entire staging job and keep CI. Configure repo **Settings > Secrets and variables > Actions > Variables > New repository variable** `STAGING_DEPLOY_ENABLED=false` initially; set `true` only after scoped credentials and guard/E2E are ready. No production job in this starter. Never run `pull_request_target` with untrusted PR code or credentials. Use GitHub's default read-only workflow permissions.

**9D. Enable and verify:** Commit on a branch, push, open repo **Pull requests > New pull request** > base `main`, compare your branch > **Create pull request**. Open **Checks** or **Actions** > select `TernSkool CI and staging` > select run > `ci`. All steps must be green. A red step blocks merge; click it to inspect the log without exposing credentials. Merge the approved PR; after enabling the staging variable, view the new main run and `staging` job. Verify Cloudflare > staging Worker > **Deployments**, and verify the production Worker version is unchanged.

**9E. Protect main:** GitHub repo > **Settings > Rules > Rulesets > New ruleset > New branch ruleset** (or **Settings > Branches > Add branch protection rule** where available). Name `protect-main`, target `main`, set enforcement Active. Require pull request before merging, require successful status checks (select the actual `ci` check after first run), block force pushes and deletion; require review if you have an independent reviewer. Save/create. If you are a solo dev, do not require an impossible self-approval; use a documented checklist and independent reviewer when available. Private plan limitations may prevent enforcement; keep manual release review and credentials outside CI. Do not assume the rule is active until a test PR proves it. [GitHub rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository).

**9F. Avoid double deployments:** Cloudflare > **Workers & Pages > each Worker > Settings > Builds > Git repository > Disconnect** if connected and GitHub Actions is the controller. Confirm and remove any overlapping deploy hooks. Do not select Cloudflare's automatic Git deployment for `main` in addition to this workflow. [Cloudflare Builds](https://developers.cloudflare.com/workers/ci-cd/builds/).

### 10. Deploy v1.0.0 to production (first time only)

Do this after staging CI and the acceptance checklist are green. If production already has users, skip the bootstrap and use Step 11. Choose a release outside attendance/report peaks. Record the exact approved commit SHA from GitHub **Actions > successful main run** and the staging release ID. Confirm no unfinished rollout, Admin flag off unless approved, and the production app is not yet publicly routed. On your PC:

```powershell
git fetch origin main
git switch --detach APPROVED_SHA
npm ci
npm run build:worker
npx wrangler whoami
npm run release:guard -- production
npx wrangler d1 migrations list DB --env production --remote
```

Replace `APPROVED_SHA` with the actual SHA (not a branch that can move). Review SQL and the actual production UUID, not just the binding label. For a new DB, record the empty state/recovery evidence; for any existing DB, capture a recovery point and R2 evidence before change. Never reset or seed production. Apply only approved pending migrations:

```powershell
npx wrangler d1 migrations apply DB --env production --remote
# OpenNext ONLY; verify your actual adapter and no public routes:
npx opennextjs-cloudflare deploy --env production
```

For vinext use the verified production bootstrap command from your actual adapter; do not run OpenNext against vinext. Use the same no-public-route provisioning sequence as staging. If the app cannot initially start without secrets, create an isolated route-less placeholder Worker, install secrets and deploy the app. No production cron/queue consumer should run until the proper bindings and runtime are ready.

**Cloudflare screens, in order:**

1. **Workers & Pages > ternskool-production > Settings > Variables and Secrets > Add**: set all real production runtime secrets (unique JWT/OTP keys, Resend key, OAuth secret, etc.). Do not copy staging values. Verify app-specific flags and configuration. Preserve keys in subsequent normal releases.
2. **Bindings**: verify `DB` = production database UUID, `FILES` = private production bucket, and all other resources belong to production. **Deployments**: record the active version ID. **Settings > Builds**: ensure there is no competing automatic deployment.
3. **Zero Trust > Access controls > Applications**: before attaching a hostname, configure temporary restricted Access for the production hostname to the approved release testers. Then open **Worker > Domains > Add > Custom domain** (older: Settings > Domains & Routes). Add `ternskool.YOUR-DOMAIN`; keep preview URLs and unused workers.dev off. Mirror the exact route in committed Wrangler config and reconcile any redeploy with the tested commit and reviewed config. Confirm TLS and no alternate public entry. If using workers.dev instead, protect it before enabling and verify intended public access policy for launch.
4. Open the restricted site. Verify the expected release ID, correct production URL, cookies, minimal liveness/readiness (actual route; architecture proposes `/api/health/live`, `/api/health/ready` or existing compatible aliases), email to a controlled address, OAuth, private file handling and authorization. Use only approved synthetic/release test accounts and isolated test classes; never create fake attendance for real students. Verify production readiness and no secret in browser sources or logs. Confirm Cron/queues only run against production after activation, not duplicated.
5. Under **Metrics / Observability**, inspect HTTP errors, Worker exceptions, latency and D1 readiness. Verify database row counts/references and R2 recovery evidence. On the domain's **Caching > Cache Rules**, ensure protected routes/API/QDTR/files bypass shared caching; immutable versioned assets only may be cached. Configure reviewed WAF/rate limits without locking out campus shared IPs. Do not buy Redis or separate load balancing just for launch.
6. Once all checks pass, remove only the temporary launch restriction on the intended public production hostname (do not remove staging Access or any Admin security requirement). Test from an incognito browser and monitor. TernSkool authentication remains mandatory for protected app routes. First launch has no previous stable production version; if it fails, restrict access and fix forward without deleting records.
7. GitHub > repository **Releases > Draft a new release**: create tag `v1.0.0` targeting the exact deployed SHA; title `TernSkool v1.0.0`; add release notes and publish only once stable. If using CLI, verify the commit and existing tag first, then `git tag -a v1.0.0 APPROVED_SHA -m "TernSkool v1.0.0"` and `git push origin v1.0.0`. Keep tag creation separate from deployment automation; creating a tag must not trigger an uncontrolled deploy.

**Checkpoint:** Production is live, staging is still isolated, version and release SHA recorded, and subsequent merges to main do not change production.

### 11. Add your next feature without affecting the live application

Example: improve the Intern progress page after v1. In VS Code terminal:

```powershell
git switch main
git pull --ff-only origin main
git switch -c feature/progress-improvements
# Edit and test your code locally, then review:
git status
git diff
# Stage only intended files (example):
git add src tests
# Also stage reviewed migration/docs/config files if changed.
git diff --cached
git commit -m "Improve intern progress workflow"
git push -u origin feature/progress-improvements
```

GitHub > **Pull requests > New pull request** > main as base > compare your feature branch > **Create pull request**. Review **Files changed** (including migration SQL), **Checks**, and independent review if available. Merge only after passing CI. GitHub **Actions > TernSkool CI and staging**: confirm `ci` and `staging` succeeded for the merged SHA. Open staging and test existing + new flows. At this point users on production still see v1.

**Data migration gate:** if the feature adds columns or tables, first test fresh and populated migrations and verify both old and new app versions work against the expanded schema. Do not drop/rename fields in a regular feature release. Large indexes/backfills require a reviewed low-traffic window. If there is no DB change, skip production migration. If there is, capture D1 recovery bookmark and R2 evidence, check pending ledger and apply the reviewed additive migration using the explicit production environment (Part II §6). Do not assume Worker rollback reverses SQL.

**Manual production promotion (default):** maintain an operational release lock until complete; reject stale SHA or concurrent candidate. Use the exact tested SHA, pinned dependencies and matching environment-neutral build inputs, or test independently built environment-specific artifacts. Keep new feature server-side OFF and ordinary APIs compatible. The following assumes a previously deployed Worker and the OpenNext script example in Step 4. Adapt it to the verified actual adapter and script signatures.

```powershell
git fetch origin main
git switch --detach APPROVED_SHA
npm ci
npm run build:worker
npm run release:guard -- production
npm run release:migrations:check -- production
npm run release:backup -- production
npx wrangler deployments list --env production
# If approved pending migrations exist, inspect and apply as in Part II §6.
# Upload candidate WITHOUT routing live traffic:
npm run release:upload -- --env production
npx wrangler versions list --env production
```

The build/release scripts must record actual SHA, candidate ID, old stable ID, migration IDs and hashes. Do not use `wrangler deploy` for candidate upload; it normally switches 100% of traffic immediately. Verify the upload did not change the live deployment in **Cloudflare > Workers & Pages > ternskool-production > Deployments**.

If your verified adapter supports version skew protection (old Next.js assets, APIs, server actions and sessions work across both releases), use the Deployments version controls where available; the CLI's interactive command is the reliable alternative. Open the production Worker's **Metrics** tab to observe version-specific traffic and errors. From the terminal (actual version IDs required):

```powershell
npx wrangler versions deploy OLD_ID@95% NEW_ID@5% --env production
# After reviewing evidence, not simply waiting a fixed time:
npx wrangler versions deploy OLD_ID@75% NEW_ID@25% --env production
npx wrangler versions deploy OLD_ID@50% NEW_ID@50% --env production
npx wrangler versions deploy NEW_ID@100% --env production
```

At each stage, check health/errors/latency, attendance commits, login/session behavior and PDF correctness. Stop on integrity/security failure. With low traffic, use controlled smoke tests and sufficient sample rather than assuming percentages are meaningful. Canary is request-based, not necessarily user-based; if skew protection is not proven, do not mix versions. Use a tested backward-compatible 100% release with the feature disabled, then pilot the flag for specific approved users/classes. Do not implement feature flags as caller-controlled roles or rely on stale caches for access. Enable more users only after verification. Tag a stable compatible feature `v1.1.0`, a patch `v1.0.1` as applicable; return to `main` before your next feature branch.

### 12. Optional: automate production candidate preparation (advanced, after v1)

Keep the manual procedure above unless the account provides an enforceable approval boundary. GitHub repo > **Settings > Environments > New environment > production**. Under deployment protection rules choose **Required reviewers**, add independent authorized reviewers, enable **Prevent self-review** when an independent reviewer is available, restrict deployment branch to `main`, and disable bypass if supported. Verify the job actually pauses on an unapproved test. On many private repository plans, required reviewers are unavailable; never make the repository public just for this. In that case leave production secrets on the operator's machine/password manager and use Step 11. [GitHub environment plans and configuration](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments).

If protection is available, add distinct scoped production secrets only under **production > Environment secrets**. Review and replace the starter workflow with Part II §4's full example, implement the exact scripts, and set `PROD_RELEASE_ENABLED=true` only after bootstrap and controlled rehearsal. Ensure the production job rejects unfinished release/stale candidate, and manual promotion remains locked. Use **Actions > run > Review deployments > select production > Approve and deploy** only after examining the approved SHA, staging evidence, migration/backups and live impact. The job uploads a candidate, not 100% traffic; Step 11 still controls traffic. A production migration is already a live change even before candidate traffic, so it needs approval and compatibility. Keep `STAGING_DEPLOY_ENABLED` gating or equivalent guard in the advanced staging job as well. No duplicate pipeline.

### 13. Roll back if a future release fails

1. Disable the new feature server-side and stop further traffic changes. Cloudflare > **Workers & Pages > ternskool-production > Deployments**; record active and prior stable IDs. In **Metrics / Observability** inspect error version and affected routes. Preserve evidence and keep sensitive data out of logs.
2. If the old version supports current schema, bindings, secrets, queued jobs and assets, return 100% traffic to it using deployment rollback controls, or terminal:

```powershell
npx wrangler deployments list --env production
npx wrangler rollback OLD_ID --env production
```

Verify actual version and smoke checks. Do not delete D1 or R2, do not re-run development seeds, and do not automatically restore a D1 bookmark. Database restore can erase legitimate attendance since the bookmark; it is a separate incident recovery procedure with reconciliation and school approval. If old version is incompatible, keep feature off and forward-fix. For first-ever release there is no known-good prior app version, so keep access restricted and fix forward.
3. Create `fix/<incident>` from reviewed main, implement/test, PR, staging, approved production release. Document version, issue, impact, recovery and verified record integrity. Instructor retains academic correction authority; Admin cannot fix DTR by changing timestamps.

### 14. Quick daily checklist and troubleshooting

| What you see | What to check |
|---|---|
| GitHub CI fails | Actions > run > failed job > exact failed step; repair code/test, not disable tests |
| Staging job skipped | `STAGING_DEPLOY_ENABLED`, main branch, successful CI and environment policy |
| Wrangler auth error | correct account ID, token scopes/expiry, local `wrangler whoami`; do not expose token |
| Missing D1 table | correct staging/prod UUID, `migrations list` and reviewed ledger; never reset live DB |
| Google redirect mismatch | Google Auth Platform > Clients > exact redirect URI from app route |
| OTP/email not arriving | Resend domain verification, API scope, outbox and staging allowlist |
| PDF fails | private R2 binding, Worker compatibility, generation status; do not overwrite old submission |
| Production changed on merge | disable competing Builds/deploy hooks; inspect Actions/Deployments, contain and roll back compatibly |
| Reviewer menu unavailable | private-plan restrictions; keep manual production, no prod secret in normal CI |
| Old users see stale screen/error | inspect old assets, API compatibility, cache rules and skew; do not globally cache private pages |

## Part II — Retained technical runbook (architecture v2.0)

The following original runbook preserves the detailed configuration, script contracts, migration rules, capacity plan, optional advanced CI/CD and release evidence checklist. Part I's staging-only automation with manual production is the default. Part II §4's full workflow is an alternative, not an additional workflow. Any reference to production automatic candidate preparation assumes a verified required-reviewer protection gate; if unavailable, keep it disabled. Reconcile actual script arguments (Step 4) before use.

### Original technical runbook — Safe Cloudflare Deployment & CI/CD

**Application release:** v1.0.0 (proposed first production tag)  
**Architecture:** TernSkool v2.0, retaining v1.9 and Admin A1.0  
**Date:** 03 December 2026  
**Stack:** Next.js App Router / TypeScript, Cloudflare Workers, D1 + Drizzle, private R2, Resend, Google OAuth, GitHub Actions; optional Upstash Redis and Cloudflare Queues.

> **Purpose:** Release the first verified TernSkool version, then add features without exposing unfinished code or staging data to current users. This is a runbook, not a deployment already performed. Zero downtime or zero impact cannot be guaranteed; isolation, backward compatibility, gradual rollout, and rollback reduce risk. Do not copy placeholders or example commands into production without reconciling the repository, account, adapter, and actual resource IDs.

## 1. Release scope and responsibilities

- Finish and verify core Pairs 01–24 and v1.8 additions (13-R1, 13-R2, 17-T); check optional 08-R1 if implemented. The owner previously reported completing Pairs 16 and 17; apply their v1.9 private daily Save / weekly-only PDF submission revisions and regression tests before release. Do not assume the repository currently passes these checks.
- The first production release may be core Intern + Instructor, including public QDTR. Admin A1.0 stays behind a server-enforced feature gate until its separate pairs, MFA, permissions, and additive migration are ready. If the owner chooses to include Admin in v1, complete ADM-01–13 first. Admin never modifies academic data.
- Keep the existing verified runtime adapter. Architecture v1.9 Appendix C.9 allows vinext or OpenNext following compatibility tests. **Command examples below use OpenNext only as a conditional example**; if the repo uses vinext, use its pinned CLI's verified build/upload/deploy commands in the same scripts. Do not convert the project just to follow this guide.
- Release owner approves the SHA, migration report, rollback target, and traffic changes; an independent reviewer is preferred. If working alone, use a deliberate manual release checklist and separate deploy credentials. Confirm school privacy/retention and access rules.

## 2. Environment design (never share writable resources)

| Resource | Local / PR checks | Staging | Production |
|---|---|---|---|
| Worker | Local workerd / isolated preview | `ternskool-staging` | `ternskool-production` |
| URL (examples) | localhost | `staging.example.com` | `ternskool.example.com` |
| D1 | local emulator, synthetic seed | `ternskool-staging-db` | `ternskool-production-db` |
| R2 | local / disposable | `ternskool-staging-files` | `ternskool-production-files` |
| Redis (optional) | disabled/mock | dedicated staging store | dedicated production store |
| Queues/DLQ (optional) | local | staging-only queues | production-only queues |
| Resend | fake sender/test inbox | test credentials and recipient allowlist | verified sender domain and production API key |
| OAuth | local callback | separate OAuth client/callback | production OAuth client/callback |
| Secrets | `.dev.vars` ignored by Git | staging-only secrets | prod-only secrets |
| Data | synthetic | synthetic or approved anonymized copy | actual authorized users |
| Access | developer | Cloudflare Access or equivalent restricted login | ordinary TernSkool auth; dedicated Admin MFA when enabled |

Staging must not send messages to real students, consume prod queues, share a session signing key, read private prod files, or apply prod migrations. Production canary versions are **not** staging: they share the production data and must be schema compatible. Protect preview/version URLs, disable unnecessary public `workers.dev` access, and verify no alternate URL bypasses WAF or app authorization. If OAuth or QDTR depends on an external callback, test the chosen access policy instead of exposing staging broadly.

## 3. Prepare Cloudflare (one-time)

1. Confirm account ownership, MFA, billing/quota alerts, and an appropriate Workers/D1/R2 plan for tested traffic. Do not assume unlimited capacity; a single D1 primary can become the bottleneck.
2. Add the actual domain to Cloudflare DNS if using a custom domain. Complete nameserver/ownership verification as applicable. Use HTTPS and a valid certificate. Configure Worker Custom Domains or existing routes separately for staging and production. Verify there is no route conflict or shared staging cookie scope.
3. Check existing resources before creating anything. If a production D1 or R2 already exists, inventory it and preserve it; do not create a replacement database simply because this example uses a different name.
4. Create only missing resources. From the repository with pinned Wrangler installed, use the following commands interactively with the intended account; save actual output IDs. Use `npx wrangler whoami` and inspect the account first.

```bash
# ONE-TIME provisioning examples. Skip resources already created.
npx wrangler whoami
npx wrangler d1 create ternskool-staging-db
npx wrangler d1 create ternskool-production-db
npx wrangler r2 bucket create ternskool-staging-files
npx wrangler r2 bucket create ternskool-production-files
```

5. Private R2: disable public bucket access (including `r2.dev` and public custom domains); authorize every file download through current session and reference graph. Verify both old and newly generated weekly PDFs retain exact bytes. Keep R2 recovery/versioned copies according to approved retention; a D1 backup does not include R2 bytes.
6. Enable Workers observability and set up alerts for errors, latency, D1 rows read/overload, queue lag, and PDF/email failures. Logs must not contain student report contents, tokens, OTPs, raw GPS or secrets. Configure route limits/WAF carefully; shared campus Wi-Fi must not block all legitimate students by IP alone.
7. Verify Resend sender domain DNS and use distinct keys. Configure Google OAuth exact redirect URLs and consent settings; preserve existing login behavior. Confirm APP_TIMEZONE is `Asia/Manila` unless the school's configured value differs.

### 3.1 Wrangler configuration example (OpenNext only)

Merge this into the actual `wrangler.jsonc`; **not** a replacement for existing bindings, routes, compatibility settings, Cron, adapter cache configuration, or migrations layout. This illustrates explicit named environments. Use the existing binding names consumed by your code, migration directory and tested compatibility date. Do not use a top-level production binding as a default. Require explicit `--env staging` or `--env production` in deployment scripts. The placeholder domains are not to be registered.

```jsonc
{
  "$schema": "node_modules/wrangler/config-schema.json",
  "name": "ternskool-local",
  "main": ".open-next/worker.js",
  "compatibility_date": "2026-12-03", // replace with the repo's tested date
  "compatibility_flags": ["nodejs_compat"],
  "assets": { "directory": ".open-next/assets", "binding": "ASSETS" },
  "observability": { "enabled": true },
  "workers_dev": false,
  "preview_urls": false,
  "env": {
    "staging": {
      "name": "ternskool-staging",
      "workers_dev": false,
      "preview_urls": false,
      "routes": [{ "pattern": "staging.example.com", "custom_domain": true }],
      "vars": { "APP_ENV": "staging", "APP_URL": "https://staging.example.com", "APP_TIMEZONE": "Asia/Manila" },
      "d1_databases": [{ "binding": "DB", "database_name": "ternskool-staging-db", "database_id": "REPLACE_STAGING_UUID", "migrations_dir": "migrations" }],
      "r2_buckets": [{ "binding": "FILES", "bucket_name": "ternskool-staging-files" }]
    },
    "production": {
      "name": "ternskool-production",
      "workers_dev": false,
      "preview_urls": false,
      "routes": [{ "pattern": "ternskool.example.com", "custom_domain": true }],
      "vars": { "APP_ENV": "production", "APP_URL": "https://ternskool.example.com", "APP_TIMEZONE": "Asia/Manila" },
      "d1_databases": [{ "binding": "DB", "database_name": "ternskool-production-db", "database_id": "REPLACE_PRODUCTION_UUID", "migrations_dir": "migrations" }],
      "r2_buckets": [{ "binding": "FILES", "bucket_name": "ternskool-production-files" }]
    }
  }
}
```

Wrangler variables and resource bindings are non-inheritable: repeat all required environment-specific bindings and vars (including any adapter cache bucket, queues, feature flags, service bindings and version metadata). Check resolved config, not only the source template. Local test config must use local or disposable resources. For nested Drizzle migration folders, reconcile the installed Wrangler `migrations_pattern` support or flatten into a reviewed consistent migration history; never apply both Drizzle and Wrangler migration runners to the same changes independently. Do not modify applied SQL files.

### 3.2 Runtime secrets and credentials

Store secrets as Worker runtime secrets, not in `vars`, `NEXT_PUBLIC_*`, source, screenshots, logs or CI artifacts. Names below are examples; reuse repository names. Enter values at prompts, separately for each environment. If production Worker does not exist yet, provision it through the first-release procedure using a safe initial deployment with no public route before secrets are installed; verify secret update behavior (it may create/deploy a version). Do not rotate production keys as part of ordinary feature releases.

```bash
npx wrangler secret put JWT_SECRET --env staging
npx wrangler secret put RESEND_API_KEY --env staging
npx wrangler secret put GOOGLE_CLIENT_SECRET --env staging
# Repeat for production with distinct values after provisioning its Worker.
npx wrangler secret put JWT_SECRET --env production
npx wrangler secret put RESEND_API_KEY --env production
npx wrangler secret put GOOGLE_CLIENT_SECRET --env production
```

Use an independent Admin session signing/audience configuration and protected MFA secret handling when Admin is released. Include existing OTP HMAC, OAuth client ID/config and any file signing secrets required by actual code. Preserve existing JWT signing/verification keys across ordinary versions so users are not unexpectedly logged out. For planned rotation, support key IDs, old-key verification during overlap, and revocation. Use host-only Secure HttpOnly cookies with appropriate SameSite; do not scope staging cookies to the production domain.

## 4. Git and CI/CD setup

Use GitHub Actions as the **single release controller**. If the repo is connected to Cloudflare Workers Builds, disable production automatic deployments and any overlapping staging deployment triggers. Do not allow every push to `main` to run an unconditional `wrangler deploy` on production. Cloudflare builds may be used for isolated previews only if they have no production bindings.

```text
feature/* or fix/*
  -> pull request to main
  -> CI: lint, types, unit, integration, migration test, Worker build
  -> review + merge main
  -> CI deploys separate staging (same SHA) and runs E2E
  -> production environment approval (manual)
  -> compatible expand migration + upload candidate version
  -> release owner smoke / approve traffic step
  -> gradual traffic or compatible flagged deploy
  -> monitor / promote 100% / record version and tag
```

### GitHub configuration

- Protect `main`: PR required, passing CI, review, no force push, no direct bypass; protect release tags. Branch `feature/<ticket>` from current `main`, not from old deployed code; resolve merge conflicts locally and test.
- Create GitHub Environments `staging` and `production`. Restrict production to protected `main`; configure required reviewers and prevent self-review if supported by your GitHub plan. If unavailable, do not silently automate production: keep the prod deployment job disabled and use the explicit manual operator procedure after review, with credentials outside untrusted CI.
- Create separate restricted Cloudflare deployment tokens and account IDs. Store `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as environment secrets. Minimum permissions for the actual tasks (Workers script edit, D1 migration access, and required binding operations); do not use Global API Key. If account-level token permissions cannot restrict a Worker or D1 by name, staging/prod tokens alone are not a hard security boundary; use separate Cloudflare accounts where practical and enforce explicit binding allowlists and review. Separate migration credentials where supported. Rotate/revoke leaked tokens.
- No Cloudflare token or production secret in pull_request jobs; never execute untrusted PR code with privileged `pull_request_target`. Use least GitHub workflow permissions and pin external Actions to verified full commit SHAs before adoption; sample major tags below are readable placeholders for that review.
- Serialize the full main release workflow. Do not cancel an in-flight migration or traffic change; GitHub may replace pending runs, so only release the staging-tested current approved commit. Manual promotion must hold the same operational release lock until the candidate is promoted or discarded. Do not approve another upload while a rollout is pending.

### Required repository scripts (implement before enabling workflow)

These are proposed script contracts, not existing files. Map them to actual package scripts and test runner. Do not use `--if-present` for required gates, because a missing test could pass silently.

| Script | Required behavior |
|---|---|
| `npm run lint`, `npm run typecheck`, `npm run test:unit` | Nonzero on failures; include core + enabled Admin tests. |
| `npm run test:integration` | Local Workers-compatible D1/R2; fresh and populated migrations; atomic attendance and report tests. |
| `npm run build:worker` | Pinned adapter build, no deployment. OpenNext example `opennextjs-cloudflare build`; retain existing Next `build` script. |
| `npm run release:guard -- staging/production` | Resolve named Worker, D1 UUID, R2 and all optional binding IDs against reviewed explicit allowlist; reject placeholders, mixed environments, unauthorized domains and missing secrets/config. Verify current expected release and fail closed. No secret output. |
| `npm run release:migrations:check -- production` | Compare pending SQL to reviewed migration manifest; allow only compatible expand migrations in ordinary release; reject unapproved destructive SQL and unreviewed existing changes; check backup/bookmark and old/new compatibility evidence. Manual review still required. |
| `npm run deploy:staging` | Deploy built adapter to staging only; OpenNext example `opennextjs-cloudflare deploy --env staging` (verify installed CLI). |
| `npm run test:e2e:staging` | Use staging synthetic credentials only; login, attendance, weekly PDF, permissions, exports and actual runtime. Validate release ID equals GitHub SHA. |
| `npm run release:backup -- production` | Record Time Travel bookmark or validated recovery point and protected R2 reference/backup evidence before migration; fail on missing evidence. No full student data in public artifacts. |
| `npm run release:upload -- --env production` | Upload built candidate, no traffic change; OpenNext example `opennextjs-cloudflare upload --env production` (verify pinned CLI, skew and artifact handling). Record candidate version ID, prior version ID, SHA and schema compatibility. Never call `wrangler deploy` here. Initial production bootstrap is separate. |

For vinext, implement the equivalent verified scripts using its own build and supported version-management path. The CLI syntax/asset upload behavior must be tested with the pinned adapter; if unable to safely upload and stage a version, keep production release manual and use a tested compatible flagged deployment, not a guessed command.

### Optional advanced example workflow: `.github/workflows/ternskool-release.yml` (historical reference; do not install with v1.2)

This is a **template**, not executable until the scripts above exist and the environment gates are configured. It uses npm; use the repository's pinned package manager and Node version. Use repository build inputs that do not encode a staging endpoint in the browser bundle: relative same-origin API routes and server runtime configuration are preferred. Builds that embed environment-specific public values must be independently tested with those values; record artifact hashes and keep the same source SHA/lockfile. For stronger reproducibility, promote a signed immutable build artifact with environment-neutral inputs, if the adapter supports it.

```yaml
name: TernSkool CI and release preparation
on:
  pull_request:
    branches: [main]
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read

concurrency:
  group: ternskool-${{ github.event_name == 'pull_request' && github.ref || 'main-release' }}
  cancel-in-progress: false

jobs:
  ci:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version-file: .nvmrc
          cache: npm
      - run: npm ci
      - run: npm run lint
      - run: npm run typecheck
      - run: npm run test:unit
      - run: npm run test:integration
      - run: npm run build:worker

  staging:
    needs: ci
    if: github.ref == 'refs/heads/main' && github.event_name != 'pull_request' && vars.STAGING_DEPLOY_ENABLED == 'true'
    runs-on: ubuntu-latest
    environment: staging
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version-file: .nvmrc
          cache: npm
      - run: npm ci
      - run: npm run build:worker
      - name: Guard and deploy staging only
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
        run: |
          npm run release:guard -- staging
          npx wrangler d1 migrations list DB --env staging --remote
          npx wrangler d1 migrations apply DB --env staging --remote
          npm run deploy:staging
      - name: Verify staged SHA and full workflow
        env:
          STAGING_BASE_URL: ${{ vars.BASE_URL }}
          STAGING_TEST_TOKEN: ${{ secrets.STAGING_TEST_TOKEN }}
          EXPECTED_SHA: ${{ github.sha }}
        run: npm run test:e2e:staging

  prepare-production:
    needs: staging
    # Set repository variable only AFTER first production bootstrap and gates.
    if: github.ref == 'refs/heads/main' && vars.PROD_RELEASE_ENABLED == 'true'
    runs-on: ubuntu-latest
    environment: production # configure required manual approval
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version-file: .nvmrc
          cache: npm
      - name: Reject a stale queued release
        run: |
          git fetch origin main
          test "$(git rev-parse origin/main)" = "$GITHUB_SHA"
      - run: npm ci
      - run: npm run build:worker
      - name: Expand schema and upload candidate (no live traffic switch)
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
        run: |
          npm run release:guard -- production
          npm run release:migrations:check -- production
          npm run release:backup -- production
          npx wrangler d1 migrations list DB --env production --remote
          npx wrangler d1 migrations apply DB --env production --remote
          npm run release:upload -- --env production
      - name: Record candidate for manual promotion
        run: echo 'Candidate uploaded; follow approved traffic promotion checklist.' >> "$GITHUB_STEP_SUMMARY"
```

`STAGING_DEPLOY_ENABLED` and `PROD_RELEASE_ENABLED` are repository variables, initially unset/false. Enable staging only after the scoped credentials and tests are ready; production remains disabled unless an enforceable approval gate is verified. The protected production environment must actually enforce approval; a job's `environment:` name alone is not a security gate. Record candidate version and previous stable version in the restricted release ledger or GitHub summary from the upload script. `release:guard` must also reject an existing unfinished rollout. Production migration is a live change even though candidate upload does not route traffic; run it only after approval and tested compatibility. If no pending migrations, do not mutate schema. For a large index/backfill or exceptional migration, disable this normal job and use a separately approved operational change window. No automatic downgrade migration.

## 5. First deployment (v1.0.0)

### 5.1 Staging rehearsal

- [ ] Lock dependency versions and adapter; commit `.nvmrc`, lockfile and reviewed Wrangler config without secrets. Validate production build locally, not only `next dev`.
- [ ] Run `npm ci`, lint, typecheck, unit/integration tests and Worker build. Verify local synthetic data, migration history and test results. Build with the actual adapter and runtime compatibility date.
- [ ] Provision staging resources and secrets; deploy to staging using the same reviewed SHA. Apply migrations in staging first; verify exact resource binding and no production data access.
- [ ] E2E: register/verify, OAuth and session revocation; classroom enroll/settings; weekday and allowed weekend attendance; geofence and QDTR parity; correction approval; daily Save stays private; weekly readiness, generate/preview, explicit submit, review/revision and prior PDF preservation; monthly DTR, progress, evaluation, notifications; private file access, permission denial and responsive UI. If Admin enabled, test separate MFA, support tickets and complete denial of academic mutations.
- [ ] Test a prior browser build against the candidate when applicable; check old JS/CSS, API contracts, cookies, queued jobs and compatibility. Validate actual Worker CPU/memory and PDF sizes. Stress-test staging with synthetic users; do not simulate thousands of users against production.
- [ ] Rehearse rollback in staging; ensure previous app version still works after additive migration; simulate duplicate requests, queue retries, Redis/D1/R2 failure and version skew. Record evidence and outstanding blockers.

### 5.2 Production bootstrap (one time only)

If the project is already live, **skip bootstrap** and follow Section 7. Inspect existing data, Worker deployments, and bound resource IDs. Do not reinitialize an existing D1. For a genuinely new production Worker, `versions upload` is not a substitute for initial creation/deployment.

1. Choose and record the exact staging-verified SHA, release owner approval, actual production Worker/resource IDs, migration list and recovery evidence. Ensure `PROD_RELEASE_ENABLED=false`.
2. For a new empty database, apply the reviewed migrations to the intended prod binding only after verification. Do not run development seeds, reset, drop tables, or copy staging test accounts into production. For an existing database, use Section 6.
3. Create/deploy the initial Worker **without public routes** (or with explicit access restriction) and install runtime secrets; this is a controlled bootstrap, not automatic PR deployment. Use a reviewed bootstrap config that has no live route or public URL. Then configure the verified custom domain and remove temporary access only after checks. Check all secret changes and bindings before activation. Example (OpenNext only, after verifying configuration and bootstrap access restrictions):

```bash
npm ci
npm run build:worker
npm run release:guard -- production
# Inspect the target and pending migrations before applying them.
npx wrangler d1 migrations list DB --env production --remote
npx wrangler d1 migrations apply DB --env production --remote
# FIRST deploy only. Before running, confirm the active reviewed config
# has NO public production routes, workers_dev or public preview URLs,
# or has a tested explicit access restriction. Do not use the public-domain
# example from Section 3.1 unchanged for the bootstrap.
npx opennextjs-cloudflare deploy --env production
```

4. Validate readiness, private assets, OAuth callback, email delivery to a controlled test inbox, restricted production smoke account, server-side role/permission rules, and production database state. Avoid creating fake attendance in real classes; use an approved isolated test class only if required. Check HTTPS, WAF, private no-store responses, cache bypass, actual domain and version ID. Configure Cron/queues with the intended prod resources and ensure only one scheduler consumes work.
5. Open public access after approval; monitor errors and D1 usage, publish school-approved release information, record active Worker version, migration ledger, deployment SHA and tag. Protect release tag; create `v1.0.0` only after release succeeds. There is no previous stable Worker to roll back to on first launch: if severe issue occurs, keep access restricted/disable new features, correct forward and preserve any real data.
6. Enable `PROD_RELEASE_ENABLED=true` only when protected environment and candidate upload process are proven. Keep Admin feature off until its own gates pass.

## 6. Database change strategy (protect current users)

**Expand → migrate/backfill → switch → contract in a later release.** The old and new Workers may both serve traffic and use the same production D1 during a release. SQL changes are not rolled back by Worker rollback.

Example: adding an optional report field (illustrative; use real schema and reviewed migration):

```sql
-- Release A: additive. Old code keeps working.
ALTER TABLE daily_report_versions ADD COLUMN optional_summary TEXT;
-- Release B: new code reads NULL safely; backfill only if policy allows.
-- Release C or later: enforce/retire old field only after old code and jobs are gone.
```

- Preserve attendance IDs, original timestamps, accepted effective minutes, report version IDs, file checksums, account/session state, and audit history. Do not regenerate historical weekly PDFs or backfill unavailable snapshots with invented data.
- Test migrations against a fresh database and a representative populated synthetic/anonymized database. Compare counts, FK checks, unique constraints and query plans. For role CHECK migration to support ADMIN, verify all user references, session and role constraints in staging. Rebuild SQLite tables only via a reviewed migration with compatibility and recovery plan.
- Before approved prod migration, record deployment version, commit, current migration ledger, time-travel bookmark and R2 recovery evidence. Use pinned Wrangler help to confirm command syntax and plan retention. Example:

```bash
npx wrangler d1 migrations list DB --env production --remote
npx wrangler d1 time-travel info DB --env production
# after reviewing the target, backup evidence and SQL:
npx wrangler d1 migrations apply DB --env production --remote
```

- Apply only pending approved changes. A migration failure may leave previous successful migrations applied; inspect ledger and data before retry. Never edit already-applied SQL or assume the entire batch rolled back.
- Backfill in bounded idempotent batches using checkpoint/cursor, conditional updates and reconciliation. Schedule large index builds/backfill outside attendance deadlines; abort on overload. Keep current writes valid throughout. Validate old/new code and queue payloads against expanded schema.
- No destructive schema changes in ordinary CI/CD. Contract migrations (drop/rename/change constraint) require a later release, rollback-window closure, completed backfill, old sessions/clients/jobs compatibility assessment and separately approved recovery plan.
- D1 Time Travel is disaster recovery, not everyday rollback. Restoration to a past time can discard legitimate new time-ins, reports and tickets. Restrict writes as necessary, document incident, preserve/export current state where feasible, use an isolated recovery copy or reviewed recovery procedure, reconcile post-bookmark writes and R2 references, and obtain explicit approval before any live restore. Do not automatically issue a restore command.

## 7. How to add a new feature safely after v1

```bash
# Local development; start from reviewed main.
git switch main
git pull --ff-only origin main
git switch -c feature/BE-18-progress-export
# implement, test locally, then commit
# git add <reviewed files>
git commit -m "Add progress export with backward-compatible contract"
git push -u origin feature/BE-18-progress-export
```

Open a PR, review actual SQL and changes, ensure CI passes, then merge. The staging job deploys only the separate staging environment. Production release preparation requires explicit approval after staging passes. New feature flags default disabled; add a server-side flag provider or durable config, default deny, and check flag plus normal role/ownership permission on the server. Pilot by validated user/class allowlist (never caller-supplied role). Keep attendance, auth, and existing API behavior working when the flag is off. Do not use eventual-consistency cache for immediate security kill switches; prefer a primary-backed check for critical gates. A flag change is operationally audited. No auto enable all users merely because code was uploaded.

### 7.1 Production promotion and version skew

1. Verify candidate is the exact approved staging SHA, migration is compatible, previous version exists and binding/secret changes are compatible. Record old and new version IDs, release owner, flag state and timestamps. Never use a guessed version ID.
2. Candidate upload does not route traffic, but version preview URLs can use production bindings. Leave public preview URLs disabled unless an explicitly protected test method is configured. Avoid running mutating tests on production versions.
3. Cloudflare traffic percentages apply to **requests**, not necessarily whole user sessions. Next.js RSC/Server Actions/static assets may have version skew. Retain prior version assets; use adapter-supported skew protection and test old HTML, old JS, new server actions, redirects, cookies and API responses. OpenNext has documented skew options; verify your own adapter. If not proven, use an old/new compatible 100% deployment with the feature OFF, then enable to a small verified cohort. This is not a guarantee of no disruption.
4. If skew compatibility is proven and feature stays OFF by default, use Cloudflare dashboard **Workers & Pages → production Worker → Deployments** (verify exact current UI) to choose candidate and split. CLI examples below use Wrangler's documented version commands. Ensure correct named environment and account every time. `OLD_ID`, `NEW_ID` are placeholders for real version IDs; inspect before each promotion. Use an interactive confirmation rather than unattended percentage jumps.

```bash
npx wrangler deployments list --env production
# After substituting exact version IDs:
npx wrangler versions deploy OLD_ID@95% NEW_ID@5% --env production
# ONLY after metrics and smoke tests pass:
npx wrangler versions deploy OLD_ID@75% NEW_ID@25% --env production
npx wrangler versions deploy OLD_ID@50% NEW_ID@50% --env production
npx wrangler versions deploy NEW_ID@100% --env production
```

Suggested observation gates, not automatic timers: 5% → 25% → 50% → 100%. Observe at least a meaningful request sample for the affected routes and a normal traffic period (proposed 15–30 minutes per step, longer during low traffic). With few users, targeted synthetic smoke plus controlled cohort is more meaningful than percentages. Compare version-specific errors/latency, D1 overload, sessions, queue backlog, PDF correctness and attendance commits. Hold if evidence insufficient. Immediately stop on security or data integrity failure. Do not roll out in an attendance peak or report deadline without a specific reviewed reason.

Some Worker settings, route changes, Cron, secrets or Durable Object migrations have separate deployment semantics; do not bundle them with a normal gradual code rollout. Confirm current provider behavior and test any such change separately. Consumer Worker and job payload upgrades need their own compatible release order; do not assume HTTP traffic splitting controls queue or Cron consumers.

### 7.2 Complete and tag

Once 100% candidate traffic is healthy and feature flag is gradually enabled with approval, record actual version IDs, migration IDs, flags, test evidence and dashboard snapshots (redacted). Tag the release commit after successful rollout. Use semantic versioning, e.g. v1.0.1 fix, v1.1.0 compatible feature. Keep previous stable version and assets throughout the rollback window. Do not delete bindings or secrets used by rollback candidates. Close the release lock only when complete or explicitly abandoned.

## 8. Rollback and incident response

| Symptom | Immediate action | Follow-up |
|---|---|---|
| New feature error | Disable feature flag; stop canary progression | Check version-specific telemetry; fix in new branch |
| New Worker causes widespread failure | Route 100% to known stable compatible version | Verify current schema/bindings and smoke; retain live writes |
| D1 migration failure | Stop promotion; inspect applied migration ledger, data and old app | Forward-fix reviewed SQL; no automatic restore |
| Redis outage | Disable cache / circuit breaker; throttle heavy dashboards | Keep auth, DTR and submit on D1 primary |
| Queue backlog or duplicate | Pause affected consumer or reduce concurrency if safe; retain outbox | Reconcile leases, idempotency and DLQ before replay |
| R2/PDF failure | Block generation/submission where file not READY | Preserve saved entries and immutable old PDFs; reconcile orphan objects |
| Suspected data loss / leak | Halt affected writes or restrict access, preserve evidence, revoke compromised access | Incident owner + school-approved recovery; do not overwrite new records |

Worker rollback example, only when prior code supports **current** schema and binding/secret configuration and queued payloads. The prior version must actually exist. Use dashboard if command is unsupported in pinned CLI.

```bash
npx wrangler deployments list --env production
npx wrangler rollback OLD_ID --env production
# Alternatively set OLD_ID to 100% using versions deploy if appropriate.
```

After rollback: confirm readiness, current deployed version, session behavior, valid attendance write confirmation (controlled account), weekly PDF download/checksum, outbox backlog, and D1 row counts; check real users' errors. Keep current D1 and R2 intact. If old code cannot safely read or write expanded data, keep the new feature disabled and deploy a forward fix rather than revert incompatibly. Document timeline, affected features, observed records, cause, remediation and prevention. Instructor owns any academic correction decision. Admin may monitor/investigate only.

## 9. Scale safely after launch

| Capability | v1 decision | When to expand |
|---|---|---|
| Edge traffic routing / compute replicas | Cloudflare Workers automatic scaling | Separate load balancer only for independent origins with tested health/failover |
| CDN | Cache immutable public assets only; no protected HTML/API/QDTR/PDF | Tune asset hit rate, test old asset availability and private cache bypass |
| D1 indexes | Required: review actual plans, scoped queries and unique constraints | Add targeted indexes only with measured improvement |
| D1 read replicas | Optional, after read-load evidence | Enable managed replication, use Sessions API only for stale-tolerant reads after current primary authorization |
| Redis | Optional Upstash REST cache-aside for bounded redacted aggregates | Separate env, TTL/jitter, scoped keys, timeout/bypass, invalidation on canonical commit |
| Queues | Durable outbox mandatory; optional Cloudflare Queues | Offload email/PDF generation after load evidence; bounded consumers, retries, DLQ, immutable source and idempotency |
| Write scaling | One canonical D1 primary | Profile write bottlenecks; consider carefully scoped partitions or DB migration only if needed |

For Redis, follow the v2.0 S04 contract and store `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` as environment-specific runtime secrets. Keep disabled until outage and leakage tests pass. A cache failure must not affect core attendance. Do not store session tokens, roles, OTP, location, saved daily report contents or PDFs in Redis. Enable D1 replicas only for allowed projections; direct primary for revocation, membership, attendance, report eligibility and submission. Replica lag and stale caches must not be used to decide hours or permissions.

Provisional capacity scenarios: 500 and 5,000 interns arriving over five minutes (about 1.7 and 16.7 attendance actions/s, excluding verification, audits and dashboard calls); test 2x expected burst and simultaneous weekly PDFs. Proposed p95 API reads <500 ms, DTR writes <1 s excluding user verification time, 5xx <0.5%, no lost/duplicate confirmed attendance. These are test targets, not measured claims. Monitor current plan quotas, storage and queue retention; revise based on actual data. Admin operational views show UNKNOWN for stale health data, with no academic writes.

## 10. Release evidence checklist

- [ ] Exact commit SHA, lockfile, adapter/runtime version and build artifact hash recorded.
- [ ] CI and actual staging E2E results pass; core feature and permission tests, private daily Save and weekly-only submission verified.
- [ ] Production environment guard passed; names, binding IDs, domain, secrets, OAuth/Resend and flags reviewed. No preview or staging can reach production data.
- [ ] Minute Cron is enabled only on the intended Worker environments; staging verifies async generation retry/lease recovery and Asia/Manila weekly deadlines before production rollout.
- [ ] Pending migrations reviewed, expand-compatible, backup/bookmark + R2 recovery evidence verified; no seed/reset.
- [ ] Old and new code/asset/API compatibility verified; prior stable version and rollback plan recorded; first bootstrap exception noted.
- [ ] Approval and release lock held. Production upload candidate ID recorded; flags disabled by default; traffic steps separately approved.
- [ ] Error/latency/data integrity metrics and synthetic smoke checks reviewed at each step. Stop on critical incident.
- [ ] Release tag, current version, migrations and flag rollout logged; rollback window and incident owner recorded.
- [ ] No real student records disclosed in logs, tickets, test data or public artifacts.

## 11. Official implementation references

Checked 03 December 2026. Confirm provider plan features and pinned CLI help before performing commands.

- [Cloudflare Workers: environments](https://developers.cloudflare.com/workers/wrangler/environments/) and [configuration](https://developers.cloudflare.com/workers/wrangler/configuration/)
- [Cloudflare GitHub Actions CI/CD](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/)
- [OpenNext adapter](https://developers.cloudflare.com/workers/framework-guides/web-apps/opennext/) and [OpenNext skew protection](https://opennext.js.org/cloudflare/howtos/skew)
- [Worker versions and deployments](https://developers.cloudflare.com/workers/versions-and-deployments/), [gradual deployments](https://developers.cloudflare.com/workers/versions-and-deployments/gradual-deployments/), [static asset skew](https://developers.cloudflare.com/workers/versions-and-deployments/version-skew/), [rollback](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)
- [Wrangler Worker commands](https://developers.cloudflare.com/workers/wrangler/commands/workers/), [D1 commands and migrations](https://developers.cloudflare.com/d1/wrangler-commands/), [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)
- [D1 read replication](https://developers.cloudflare.com/d1/best-practices/read-replication/), [D1 indexes](https://developers.cloudflare.com/d1/best-practices/use-indexes/), [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)
- [Workers cache behavior](https://developers.cloudflare.com/workers/reference/how-the-cache-works/), [Cloudflare Load Balancing](https://developers.cloudflare.com/load-balancing/), [Queues delivery guarantees](https://developers.cloudflare.com/queues/reference/delivery-guarantees/)
- [Upstash Redis for Workers](https://upstash.com/docs/redis/quickstarts/cloudflareworkers)

**Limitations:** Repository, actual runtime adapter, GitHub plan, Cloudflare account/bindings, domain, migration history, traffic and live DB were not supplied. No provisioning, migrations, tests, production deployment, GitHub workflow installation or live rollback was performed. Part 0 now includes concrete starter source code and authoritative YAML; app-specific tests, adapter compatibility, recovery procedures and actual deployment still require adaptation and rehearsal before use. Keep this file version-controlled under `docs/deployment/` and update the release ledger after each real deployment.

