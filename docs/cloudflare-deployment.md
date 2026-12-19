# TernSkool production deployment and launch runbook

This runbook is for the repository as configured: Vite + vinext, Cloudflare Workers, D1/Drizzle, private R2, Resend, Google OAuth, and a one-minute scheduled Worker trigger. Deploy with this repository's `cf` CLI and GitHub Actions workflow. This project does **not** deploy through OpenNext or Cloudflare Pages. The older [deployment.md](./deployment.md) contains OpenNext examples; do not copy its adapter or commands into this project.

This document describes how to prepare, deploy, verify, and recover the service. It does not mean the checked-out project has passed its release gates or that a Cloudflare account has been provisioned. The previous audit found failing unit/browser tests and high/critical dependency advisories. Resolve those findings against the exact release commit, then rerun the checks below. Do not publish production just because a build or readiness endpoint passes.

Cloudflare and GitHub occasionally rename dashboard menus. The click paths below follow their current documentation; if a label differs, use the linked official product documentation and verify the account, environment, Worker, and resource name before saving.

## 0. Release decision and required values

Do not begin a production release until all boxes are true:

- [ ] The worktree is clean and the intended commit is merged to the default branch.
- [ ] CI is green for that commit; tests, browser checks, dependency audit, typecheck, lint, build, and deploy dry-run have been reviewed.
- [ ] The latest release candidate has been deployed to staging and passed the user-flow checklist in this runbook.
- [ ] Staging and production have separate D1 databases, R2 buckets, OAuth clients, secrets, and GitHub environments.
- [ ] The exact migration set has been tested against representative populated staging data; backups and a restore/recovery procedure are verified.
- [ ] Production environment approval and tag restrictions are enabled in GitHub.
- [ ] Public domain, email sender, user privacy/support information, monitoring, and on-call ownership are ready.
- [ ] The product owner has approved the release, data migration, expected user impact, and rollback decision-maker.

Fill in a private deployment worksheet before using the dashboard. Do not paste secret values into this file or commit the worksheet.

| Value | Staging example | Production example |
| --- | --- | --- |
| Worker name | `ternskool-staging` | `ternskool-production` |
| D1 name and UUID | `ternskool-staging` + real D1 UUID | `ternskool-production` + real D1 UUID |
| Private R2 bucket | `ternskool-staging-files` | `ternskool-production-files` |
| Public application origin | `https://staging.example.com` | `https://app.example.com` |
| Google callback URI | `https://staging.example.com/api/v1/auth/google/callback` | `https://app.example.com/api/v1/auth/google/callback` |
| Verified email sender | e.g. `TernSkool <no-reply@notify.example.com>` | e.g. `TernSkool <no-reply@notify.example.com>` |
| GitHub environment | `staging` | `production` |

Replace every example domain with a domain you own. Never reuse staging data or credentials in production. Resource IDs are configuration identifiers, not credentials, but keep account-specific values in the private deployment worksheet and GitHub environment variables where practical.

## 1. Verify the release artifact locally

Open VS Code at the repository root. In **Terminal > New Terminal**, use PowerShell and confirm the current directory is this repository. Do not run deployment commands from a different checkout.

```powershell
git status --short
node --version
npm --version
npm ci
npm run cf-typegen
npm run typecheck
npm run lint
npm test
npm run test:browser
npm run db:check
npm run build
npm run deploy:dry-run
npm audit
```

Run the build and deploy dry-run one after the other, not concurrently; both write Cloudflare build output. `npm ci` uses the committed `package-lock.json`. The CI workflow currently runs type generation, typecheck, lint, unit tests, build, and dry-run, but does not run `npm run test:browser` or `npm audit`; run those explicitly and treat failures/advisories as release blockers until fixed or formally reviewed.

`npm run deploy:dry-run` builds production configuration without deploying. It does **not** prove Cloudflare authentication, account selection, actual D1/R2 resource IDs, secrets, custom domains, email delivery, or migration safety.

For local Worker secrets, copy [.dev.vars.example](../.dev.vars.example) to `.dev.vars` and fill it with local-only test values. Keep `.dev.vars` and `.env` out of Git. Cloudflare's local tooling uses either `.dev.vars` or `.env`; do not assume both are loaded together. Do not use production values in local development.

### Required release checks

- Tests must pass on the same commit to be released. Do not skip, quarantine, or relabel failures simply to unblock deployment.
- `npm audit` must be reviewed against the current lockfile. Do not blindly run `npm audit fix --force`; resolve updates with compatibility tests and review the lockfile diff.
- Review the complete migration SQL and generated snapshots. `npm run db:check` checks the Drizzle migration history; it does not prove a populated-database migration is reversible or safe under live traffic.
- `npm run test:browser` is a local Playwright suite, not a current CI gate. Run it before staging and keep the result with the release evidence.
- The package manifest currently uses some `latest` dependency selectors. Use `npm ci` from the lockfile for release builds and review dependency changes before refreshing the lock.

## 2. Prepare Cloudflare account, billing, and domain

1. Sign in at [Cloudflare Dashboard](https://dash.cloudflare.com/). Use the account that will own the Workers, D1 databases, R2 buckets, and DNS zone.
2. Select the intended account from the account selector. Verify the account name and account ID before creating resources. Do not assume the account last used in the browser or CLI is correct.
3. Open **Billing** from the account menu and confirm an appropriate Workers plan, payment method, usage limits, and budget owner. Review current [Workers limits and pricing](https://developers.cloudflare.com/workers/platform/limits/) and [D1 limits](https://developers.cloudflare.com/d1/platform/limits/). Do not interpret a free daily request allowance as a concurrency guarantee.
4. Choose separate hostnames before deployment, for example `staging.example.com` and `app.example.com`. Decide who owns DNS, incident response, email delivery, and customer support.

### Add or verify the DNS zone

If the domain is not already active in the selected Cloudflare account:

1. In the Cloudflare dashboard, click **Add a site** (or **Add domain**) and enter the apex domain, such as `example.com`.
2. Select the plan, continue, and review the DNS records Cloudflare found. Do not remove mail, verification, or existing website records without confirming their owner and purpose.
3. Cloudflare will show the assigned nameservers. Sign in separately to the domain registrar, open the domain's **Nameservers** or **DNS** settings, replace the current nameservers with the exact Cloudflare nameservers, and save.
4. Return to Cloudflare and wait for the zone status to show **Active**. DNS activation and certificate issuance can take time.

Do not change nameservers during an unrelated production release. Preserve existing MX, SPF, DKIM, and DMARC records so domain email continues to work.

## 3. Create isolated D1 and R2 resources

Create one resource set for staging and another for production. Do not use the example UUIDs or `replace-me` names in [wrangler.jsonc](../wrangler.jsonc).

### Create staging and production D1 databases

For each environment:

1. In the Cloudflare dashboard, select the correct account.
2. In the left navigation, open **Storage & databases > D1 SQL database**. If the menu has moved, use the dashboard search for **D1**.
3. Click **Create database**.
4. Enter the exact name from the worksheet (`ternskool-staging` or `ternskool-production`).
5. If a location hint or jurisdiction is offered, select it only after checking the application's data-residency requirements and the intended user population.
6. Click **Create**. Open the database details and copy its UUID. Verify the name and UUID together before saving them in the matching GitHub environment.
7. Repeat for the other environment. Never point both Workers at the same D1 database.

From a repository PowerShell terminal, verify the Cloudflare CLI account before remote commands:

```powershell
npx wrangler whoami
npx wrangler d1 list
```

If the account is wrong, stop. Do not create or migrate anything until the identity is corrected.

### Create private R2 buckets

For each environment:

1. In the Cloudflare dashboard, select the correct account.
2. Open **Storage & databases > R2 Object Storage**. If the menu has moved, search the dashboard for **R2**.
3. Click **Create bucket**.
4. Enter a unique lowercase bucket name, such as `ternskool-staging-files` or `ternskool-production-files`.
5. Keep the bucket private. Do **not** enable public access, attach a public R2 custom domain, or publish direct object URLs for private uploads or reports.
6. Click **Create bucket** and verify the name in the bucket list.
7. Repeat for the other environment.

The application accesses R2 through the `FILES` Worker binding and authenticated application routes. D1 backups do not back up R2 objects; create and test a separate retention/backup process for important uploaded and generated files before retaining production data.

### Keep the two configuration sources aligned

The deploy config reads these environment-specific values:

| GitHub environment variable | Staging | Production |
| --- | --- | --- |
| D1 UUID | `TERNSKOOL_STAGING_D1_ID` | `TERNSKOOL_PRODUCTION_D1_ID` |
| D1 name | `TERNSKOOL_STAGING_D1_NAME` | `TERNSKOOL_PRODUCTION_D1_NAME` |
| R2 bucket | `TERNSKOOL_STAGING_FILES_BUCKET` | `TERNSKOOL_PRODUCTION_FILES_BUCKET` |
| Google callback | `TERNSKOOL_STAGING_GOOGLE_CALLBACK_URL` | `TERNSKOOL_PRODUCTION_GOOGLE_CALLBACK_URL` |
| Google Drive enabled (`true` or `false`) | `TERNSKOOL_STAGING_GOOGLE_DRIVE_ENABLED` | `TERNSKOOL_PRODUCTION_GOOGLE_DRIVE_ENABLED` |
| Google Drive callback (required when enabled) | `TERNSKOOL_STAGING_GOOGLE_DRIVE_REDIRECT_URI` | `TERNSKOOL_PRODUCTION_GOOGLE_DRIVE_REDIRECT_URI` |

`cloudflare.config.ts` uses those values for `cf deploy`. `wrangler.jsonc` is also used for remote D1 migration commands and currently contains placeholders for the remote environments. Before running a remote migration, replace the selected environment's D1 name/UUID and R2 bucket name in `wrangler.jsonc` with the actual provisioned resources. Compare them character-for-character with the matching GitHub variables. Do not run a remote migration while the selected config still has a zero UUID or a `replace-me` name. Do not change local resource bindings to production.

The deploy guard in [validate-deploy-env.mjs](../scripts/validate-deploy-env.mjs) rejects missing or placeholder CI resource values, but it does not confirm that the values point to the intended account. The post-deploy health check also cannot prove that the correct production account was selected. Verify both independently.

The rate-limit bindings (`AUTH_RATE_LIMITER`, `OTP_RATE_LIMITER`, `QDTR_RATE_LIMITER`, `FILES_RATE_LIMITER`) are configured by `cloudflare.config.ts`. After deploying, verify that all four appear under the Worker bindings. The current code assigns distinct namespace IDs to local, staging, and production; do not edit or reuse them casually.

## 4. Configure email delivery in Resend

Use an owned sending subdomain where possible, for example `notify.example.com`.

1. Sign in to [Resend](https://resend.com/).
2. Open **Domains** and click **Add Domain**.
3. Enter the sending domain/subdomain. Choose a region consistent with your data and customer requirements.
4. Open the new domain's **Records** tab. Copy the exact DNS records Resend provides for DKIM and SPF/return-path verification.
5. In Cloudflare, select the matching DNS zone, open **DNS > Records**, click **Add record**, and enter each record's type, name, and value exactly as shown in Resend.
6. Keep email authentication records **DNS only** (not proxied). Do not add a second conflicting SPF record; merge an authorized sender into the existing SPF record only if your mail administrator instructs you to.
7. Return to Resend **Domains**, open the domain, and wait for the verification status to become **Verified**. Follow Resend's current [domain verification guide](https://resend.com/docs/add-a-domain) if a record remains pending.
8. Configure a DMARC policy after reviewing how it will affect all senders using the domain.
9. In Resend, open **API Keys**, create an application key with the narrowest sending permission the dashboard offers, and copy it directly to the password manager. Do not save it in this repository.
10. Set `RESEND_FROM_EMAIL` to an address at the verified domain. It must match the sender domain Resend has verified.

Test email only with staging recipients you control. Confirm registration verification, password recovery, and account-change emails arrive and have correct links before launch.

## 5. Configure Google sign-in (if enabled for users)

The callback must match exactly. The application accepts the path `/api/v1/auth/google/callback`; production and staging must use HTTPS. If Google sign-in is intentionally disabled, leave all three Google settings unset for that Worker. Do not configure only one or two of them.

For each environment, use a separate Google OAuth client:

1. Open [Google Cloud Console OAuth Clients](https://console.developers.google.com/auth/clients) and select the intended Google Cloud project. Use separate projects or clients for staging and production.
2. Open **Google Auth Platform > Branding**. Set the user-facing application name, support email, authorized domain, home page, and privacy policy URL. Save the changes.
3. Open **Google Auth Platform > Audience**. Choose the audience that matches your product. If the app is in testing mode, add only controlled staging test accounts as test users. Complete Google's publishing/verification process before allowing the intended production audience.
4. Open **Google Auth Platform > Clients** and click **Create client**.
5. Select **Web application**, enter a recognizable name such as `TernSkool staging`, and add the exact callback URI under **Authorized redirect URIs**:
   - Staging: `https://staging.example.com/api/v1/auth/google/callback`
   - Production: `https://app.example.com/api/v1/auth/google/callback`
6. Click **Create**. Copy the client ID and client secret into the password manager. Do not put the client secret into GitHub variables, source files, or browser code.
7. Store each environment's client ID and secret as Worker secrets in the next section. Set the corresponding `TERNSKOOL_*_GOOGLE_CALLBACK_URL` GitHub variable to the same exact HTTPS URI.
8. Test the entire redirect/callback flow using a staging account. A `redirect_uri_mismatch` usually means protocol, hostname, port, or path differs between Google, the Worker variable, and the requested URL.

Google's current [OAuth client setup guide](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid) describes redirect URI requirements and app branding.

## 6. Create GitHub deployment environments and protect releases

The workflow is [.github/workflows/ci.yml](../.github/workflows/ci.yml). It deploys staging only after a successful push to `qa-branch`, or a manual dispatch selecting `qa-branch`. Other branches run verification only. A published, non-prerelease GitHub Release triggers production after verification and any configured environment approval. Remote migrations are **not** applied by the workflow.

### Create `staging` and `production`

Repeat these steps for each environment:

1. Open the GitHub repository home page.
2. Click **Settings** under the repository name. If the tab is hidden, open the repository's **More** menu and choose **Settings**.
3. In the left sidebar, under **Code and automation**, click **Environments**.
4. Click **New environment**, enter exactly `staging`, then click **Configure environment**. Repeat later with exactly `production`; names are referenced by the workflow and must match.
5. For `production`, open **Deployment protection rules**, select **Required reviewers**, add the release approver(s), enable **Prevent self-review**, and click **Save protection rules**. Disable administrator bypass where the repository plan offers that control.
6. Under **Deployment branches and tags**, choose **Selected branches and tags**:
   - `staging`: allow only `qa-branch`.
   - `production`: add a **Tag** rule matching stable release tags such as `v*`. The workflow separately rejects prereleases; reviewers must still verify that the tag points to the approved commit.
7. Add the environment variables and secrets from the tables below.

GitHub environment protection and private-repository availability depend on the repository's GitHub plan. Verify that reviewers and branch/tag restrictions are active on the actual environment; creating an environment alone does not protect it. See [GitHub's environment setup guide](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments).

### Add the variables to the matching environment

In the environment page, scroll to **Environment variables**, click **Add variable**, enter the name and value, and click **Add variable**. Do not include a trailing slash in the base URL.

| Variable | `staging` value | `production` value |
| --- | --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare staging account ID | Cloudflare production account ID |
| `TERNSKOOL_STAGING_D1_ID` / `TERNSKOOL_PRODUCTION_D1_ID` | Staging D1 UUID | Production D1 UUID |
| `TERNSKOOL_STAGING_D1_NAME` / `TERNSKOOL_PRODUCTION_D1_NAME` | Staging D1 name | Production D1 name |
| `TERNSKOOL_STAGING_FILES_BUCKET` / `TERNSKOOL_PRODUCTION_FILES_BUCKET` | Staging private bucket | Production private bucket |
| `TERNSKOOL_STAGING_GOOGLE_CALLBACK_URL` / `TERNSKOOL_PRODUCTION_GOOGLE_CALLBACK_URL` | Exact staging callback URI | Exact production callback URI |
| `TERNSKOOL_STAGING_GOOGLE_DRIVE_ENABLED` / `TERNSKOOL_PRODUCTION_GOOGLE_DRIVE_ENABLED` | Set explicitly to `true` or `false` | Set explicitly to `true` or `false` |
| `TERNSKOOL_STAGING_GOOGLE_DRIVE_REDIRECT_URI` / `TERNSKOOL_PRODUCTION_GOOGLE_DRIVE_REDIRECT_URI` | Exact staging Drive callback URI when enabled | Exact production Drive callback URI when enabled |
| `STAGING_BASE_URL` / `PRODUCTION_BASE_URL` | Staging origin, no trailing slash | Production origin, no trailing slash |

The names in the table are deliberately environment-specific: enter only the names for the environment being edited. `STAGING_BASE_URL` and `PRODUCTION_BASE_URL` are origins such as `https://staging.example.com`, not health endpoint paths.

### Add the GitHub Actions secrets

In the same environment page, scroll to **Environment secrets**, click **Add Secret**, enter the name and value, then click **Add secret**:

| Secret | Staging | Production |
| --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | Token restricted to the required Cloudflare account/resources | Separate production-scoped token where possible |
| `HEALTH_CHECK_TOKEN` | Random value of at least 32 characters | Different random value of at least 32 characters |

The `HEALTH_CHECK_TOKEN` GitHub secret must equal the `HEALTH_CHECK_TOKEN` Worker secret for that same environment. Generate and store both using a password manager; do not reuse the value across staging and production.

### Create a least-privilege Cloudflare API token

1. In Cloudflare, open **My Profile > API Tokens** (or **Account API Tokens** from the account settings).
2. Click **Create Token**.
3. Under **Permission policies**, choose the Cloudflare Workers edit template if it covers the deployment. If the CLI reports a missing permission for a required binding/resource, add only the specific permission needed.
4. Scope the token to the one Cloudflare account used by the GitHub environment. Do not use the Global API Key.
5. Click **Continue to summary**, review the permissions and account scope, then create the token.
6. Copy the token once into the password manager. In GitHub, add it as `CLOUDFLARE_API_TOKEN` under the appropriate environment's **Environment secrets**.
7. Use a separate production token if feasible. Rotate a token immediately if it appears in logs, shell history, chat, source, or a screenshot.

Cloudflare's [GitHub Actions authentication guide](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/) describes the token and account-ID requirements. The account ID is not a secret, but it must match the account containing the Worker and resources.

## 7. Add runtime secrets to each Cloudflare Worker

GitHub Actions does **not** copy application secrets from GitHub into Cloudflare. They are separate from `CLOUDFLARE_API_TOKEN` and must be present on the Worker before its readiness check can pass.

The Worker names in `cloudflare.config.ts` are `ternskool-staging` and `ternskool-production`. Renaming the application does not rename an existing Cloudflare Worker: `ternskool-staging` is a new deployment target, and any secrets on the previous Worker must be entered again for this Worker. Keep the existing staging D1 database and R2 bucket by leaving their actual names and IDs in the matching GitHub environment variables; rename those external resources only as a separate data migration. The first `cf deploy` requires all declared secret bindings, but a Worker that does not exist cannot receive secrets separately. Before the first CI deployment, create a basic Worker in **Workers & Pages > Create application > Create Worker**, name it exactly `ternskool-staging`, and deploy it. Do not connect this dashboard Worker to a separate Git build; GitHub Actions is already the deployment pipeline. Add the secrets below to that Worker, then rerun the staging GitHub Actions job. Alternatively, bootstrap the application itself with `cf deploy --mode staging --secrets-file <private-env-file>` from a trusted terminal. Keep the file outside Git and delete it securely after use. Verify that the first CI code deployment preserves the secrets. Use the same process separately for production when that release is ready.

For each Worker:

1. In Cloudflare, open **Workers & Pages**.
2. Under **Overview**, select `ternskool-staging` or `ternskool-production`.
3. Open **Settings > Variables and Secrets**.
4. Under **Variables and Secrets**, click **Add**.
5. Choose type **Secret**, enter one exact variable name below, paste its value from the password manager, and save/deploy the change.
6. Repeat for each secret. Confirm names only in the list; secret values should remain hidden.
7. After updating secrets, wait for the Worker deployment to complete and call the authenticated readiness endpoint.

Required secrets:

| Worker secret | Requirement |
| --- | --- |
| `HEALTH_CHECK_TOKEN` | Random, at least 32 characters. Must match the GitHub environment's same-named secret. |
| `SESSION_JWT_SECRET` | Random, at least 32 characters; unique per environment. Changing it invalidates existing signed sessions. |
| `OTP_HMAC_SECRET` | Random, at least 32 characters; unique per environment. |
| `RESEND_API_KEY` | Resend API key for the matching environment/account. |
| `RESEND_FROM_EMAIL` | Sender address at a Resend-verified domain. |
| `GOOGLE_CLIENT_ID` | Google OAuth web client ID for this environment. Required by the current deployment config. |
| `GOOGLE_CLIENT_SECRET` | Matching Google OAuth web client secret. Required by the current deployment config. |

The current `cloudflare.config.ts` declares both Google client bindings as required. Set the matching `TERNSKOOL_STAGING_GOOGLE_CALLBACK_URL` or `TERNSKOOL_PRODUCTION_GOOGLE_CALLBACK_URL` GitHub environment variable to the exact HTTPS callback URI registered for that client. To deploy without Google sign-in, first change the configuration and readiness validation to make all three settings optional; empty placeholder secrets will not satisfy the current deployment check.

`APP_ENV`, `APP_TIMEZONE`, and `GOOGLE_CALLBACK_URL` are supplied by the deployment config; the callback URL comes from the matching GitHub variable. Session issuer/audience have application defaults. Do not manually set a different issuer, audience, timezone, or callback in the dashboard unless the code/config is changed and reviewed as part of the same release.

## 8. Prepare and apply D1 migrations safely

Migrations are a separate operator action. The deploy workflow will not apply them automatically. Do not use `npm run db:migrate:local` for Cloudflare's remote databases; it is explicitly local-only.

### Rules before any production migration

- Review every pending SQL file and its snapshot in the release commit.
- Prefer expand/contract changes: add compatible tables/columns first, deploy code that can run with old and new schema, backfill, and remove old fields only in a later release after old code is no longer deployed.
- The current migration set includes table rebuilds and data copies. Test those migrations on representative staging data, check row counts and foreign keys, and rehearse the recovery process before touching production.
- Do not assume a code rollback can undo a database change. Cloudflare Worker rollback does not revert D1 schema or restore R2 objects.
- If an operation is not backward-compatible or cannot be proven safe under live traffic, plan a maintenance window and an explicit forward/recovery plan. Do not improvise a table rename or manual SQL edit in production.

### Create an encrypted, off-repository pre-migration D1 export

Make sure the selected CLI account is correct and the command targets the intended database. Store exports outside the repository in a restricted, encrypted location. They contain user data; do not commit, email, or attach them to a ticket.

Example for staging (replace the database name only after verifying it):

```powershell
npx wrangler whoami
npx wrangler d1 info ternskool-staging --env staging
npx wrangler d1 time-travel info ternskool-staging --env staging

$backupRoot = Join-Path $env:USERPROFILE 'TernSkoolBackups'
New-Item -ItemType Directory -Force $backupRoot | Out-Null
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupFile = Join-Path $backupRoot "ternskool-staging-$stamp.sql"
npx wrangler d1 export ternskool-staging --remote --output $backupFile --env staging
if (-not (Test-Path $backupFile)) { throw 'D1 export file was not created.' }
Get-Item $backupFile | Select-Object FullName,Length,LastWriteTime
```

Repeat for production immediately before a production migration, using the production D1 name and `--env production`. Keep the current Time Travel bookmark and export location in the restricted release record. Confirm the D1 database uses the production storage backend before relying on Time Travel; `wrangler d1 info` reports the database version.

Cloudflare [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) is point-in-time recovery, not an R2 backup. Its retention depends on the Cloudflare plan and restoring is destructive: it overwrites the database and cancels in-flight queries. Test recovery on staging first.

### Apply staging migrations

1. Confirm `wrangler.jsonc` staging values match the staging D1 name/UUID and staging R2 bucket.
2. List pending migrations and verify the target:

   ```powershell
   npx wrangler whoami
   npx wrangler d1 info ternskool-staging --env staging
   npx wrangler d1 migrations list ternskool-staging --remote --env staging
   ```

3. Review the pending migrations and obtain approval from the data owner.
4. Apply only the reviewed migration set:

   ```powershell
   npx wrangler d1 migrations apply ternskool-staging --remote --env staging
   ```

5. List migrations again. Run a foreign-key check and examine any output:

   ```powershell
   npx wrangler d1 migrations list ternskool-staging --remote --env staging
   npx wrangler d1 execute ternskool-staging --remote --env staging --command "PRAGMA foreign_key_check;"
   ```

6. Verify existing record counts, representative records, file metadata references, and the main application flows. Keep the old staging application compatible until the migration is verified.

### Production migration order

1. Confirm the exact release commit and SQL files match the staging-tested release.
2. Obtain change approval and announce any planned user impact.
3. Export production D1, record the Time Travel bookmark, verify the R2 recovery plan, and verify exact production resource names/IDs.
4. Run `npx wrangler whoami`, `npx wrangler d1 info ternskool-production --env production`, and `npx wrangler d1 migrations list ternskool-production --remote --env production`. Stop if any output identifies staging, local, or an unexpected account/database.
5. Apply the already staging-tested migrations using `--env production`. Do not paste production data into a local/test database.
6. Verify the applied migration list, foreign keys, readiness, and a small set of non-destructive application flows.
7. Only then publish/approve the production application release that depends on the new schema, unless the reviewed deployment plan explicitly proves another order is compatible.

The `--env` flag does not make an incorrect database safe. Verify the selected account and actual D1 UUID before pressing `y` at a migration confirmation prompt.

## 9. Deploy and verify staging

The preferred path is the existing GitHub Actions workflow:

1. Push only changes intended for staging to `qa-branch`; its push triggers deployment after `verify` passes. Other branches run verification only.
2. Open the repository's **Actions** tab.
3. Select the **CI/CD** workflow and open the run for the `qa-branch` commit.
4. Open the `deploy-staging` job. Confirm it runs only after `verify`.
5. Wait for **Deploy Worker** and **Check staging readiness** to finish successfully.
6. Open the Cloudflare dashboard, select **Workers & Pages > ternskool-staging > Settings > Bindings**. Confirm the `DB`, `FILES`, and four rate-limit bindings refer to staging resources only.
7. Open **Settings > Triggers** and confirm the one-minute Cron trigger is present.

To deploy staging manually, use a PowerShell terminal at the release checkout, authenticate with `npx cf auth login`, and set the staging process variables from the private worksheet. The D1 UUID and bucket must be real values:

```powershell
$env:TERNSKOOL_STAGING_D1_ID = '<staging-d1-uuid>'
$env:TERNSKOOL_STAGING_D1_NAME = 'ternskool-staging'
$env:TERNSKOOL_STAGING_FILES_BUCKET = 'ternskool-staging-files'
$env:TERNSKOOL_STAGING_GOOGLE_CALLBACK_URL = 'https://staging.example.com/api/v1/auth/google/callback'
$env:TERNSKOOL_STAGING_GOOGLE_DRIVE_ENABLED = 'true'
$env:TERNSKOOL_STAGING_GOOGLE_DRIVE_REDIRECT_URI = 'https://staging.example.com/api/v1/intern/drive/callback'
npm run deploy:staging
```

Do not run this with production values. The staging deploy guard checks the resource variables, and `cf deploy` updates the Worker. Local manual deploys are not a substitute for the GitHub review workflow.

If using a staging custom domain, first open **Workers & Pages > ternskool-staging > Settings > Domains & Routes > Add > Custom Domain**, enter the staging hostname, and click **Add Custom Domain**. Cloudflare requires an active zone and creates the DNS record/certificate. Do not remove an existing DNS record unless you verified it is the intended hostname. See [Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/).

Set `STAGING_BASE_URL` to the origin that the workflow should probe. The readiness check is:

```powershell
$env:HEALTH_CHECK_TOKEN = '<staging-health-check-token>'
curl.exe --fail --silent --show-error `
  -H "Authorization: Bearer $env:HEALTH_CHECK_TOKEN" `
  "$env:STAGING_BASE_URL/api/v1/health/ready"
```

Expect HTTP 200 and JSON containing `"success":true` and `"data":{"status":"ready",...}`. The token must be in the Authorization header, never in a URL. Do not paste the response, token, or sensitive account details into a public issue.

For a manual staging deployment from GitHub instead:

1. Open **Actions > CI/CD**.
2. Click **Run workflow**.
3. Select `qa-branch` (or a commit on that branch).
4. Check **Deploy the selected commit to staging after checks pass**.
5. Click **Run workflow** and review the `verify`, `deploy-staging`, and readiness steps.

If this is the first code deployment to a Worker created in the dashboard, `cf deploy` can stop because its existing settings differ from `cloudflare.config.ts`. Verify the staging GitHub variables above, move the three Google Drive credentials to Worker **Secrets**, and remove the obsolete `GOOGLE_DRIVE_REDIRECT_URL` dashboard variable. Check that Drive remains enabled in the generated config and that preview URLs stay disabled. Then run the workflow manually from `qa-branch` with both **Deploy the selected commit to staging after checks pass** and **One-time staging deployment that replaces conflicting Dashboard configuration** checked. This invokes `cf deploy --force` for that run only. Subsequent push deployments run without `--force` and will stop on unexpected dashboard changes.

If the manual **Run workflow** control is unavailable because the default branch has an older workflow, add `STAGING_RECONCILE_CONFIG` with value `true` under the GitHub `staging` environment's **Environment variables**, then push this workflow change to `qa-branch`. That push selects **Reconcile staging Worker configuration** and runs `cf deploy --force`. After the deployment and readiness check succeed, delete `STAGING_RECONCILE_CONFIG` so later pushes use the normal conflict check. Rerunning a workflow from an older commit will not pick up this new condition.

### Staging user-flow checklist

Use test accounts and test email addresses owned by the team. Do not use real student/intern records or production files.

- [ ] Open `/` over HTTPS. Confirm the landing page loads, navigation links work, and no browser console/network errors appear.
- [ ] Check the public pages at desktop, tablet, and narrow mobile widths. Confirm text, dialogs, tables, buttons, and navigation remain usable.
- [ ] Register one staging Intern and one staging Instructor. Verify email delivery, code entry, validation errors, login, logout, and password recovery.
- [ ] If Google login is enabled, complete a staging OAuth round trip for both expected roles; test cancellation and invalid-state handling.
- [ ] As Instructor, create a classroom, configure its settings, and create/rotate an invite code.
- [ ] As Intern, join that classroom, review the correct classroom, and exercise the attendance/time-in/time-out flow. Test location permission denied and allowed if location attendance is enabled.
- [ ] Submit a daily accomplishment, edit a draft, attach a supported file, submit, and confirm the Instructor sees the correct report.
- [ ] Review/approve a report and request a revision. Verify the Intern sees the expected feedback and status.
- [ ] Generate a weekly PDF, wait for the job to reach a terminal/ready state, view/download it through the authenticated route, and verify an unauthorized account cannot access it.
- [ ] Exercise requirement upload/submission and private file preview/download. Confirm no bucket or object is publicly accessible.
- [ ] Exercise attendance correction and review if enabled; confirm the history and resulting totals match expectations.
- [ ] Verify Resend delivery for registration, reset, and account-change messages; check sender, links, and spam placement.
- [ ] In Cloudflare **Workers & Pages > ternskool-staging > Observability**, inspect errors and invocations during the flows. Confirm no secret, OTP, access token, or private file URL is logged.
- [ ] Let at least one scheduled-job interval pass and confirm Cron/recovery work does not duplicate or corrupt jobs.

The asynchronous weekly report generation path is dispatched after an accepted request; polling can also wake a queued job, and the one-minute Cron trigger is a recovery/retry path. Verify a new or resumed job leaves `QUEUED` promptly, not only after waiting for Cron.

## 10. Production release: exact GitHub screens and order

Do not publish a release until staging passes all checks, production secrets/resources are verified, and any required production migration has been applied safely.

### Protect the default branch and release tags

1. In the repository, open **Settings > Rules > Rulesets** (or **Settings > Branches** if using classic branch protection).
2. Create a branch ruleset for the default branch.
3. Require pull requests, required review(s), and the successful CI `verify` status check before merge.
4. Block force pushes and branch deletion unless the repository owner has a documented exception.
5. If available, create a tag ruleset for `v*` release tags to restrict who can create, update, or delete them.
6. Save the rules and test that a pull request cannot merge while `verify` is failing.

GitHub's [branch protection guide](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/managing-a-branch-protection-rule) covers the current settings.

### Build a versioned release

1. Open a PR containing the reviewed release commit and version bump. The GitHub Release tag must match `v` plus `package.json`'s version (for example, version `0.1.0` requires tag `v0.1.0`).
2. Wait for the PR's **CI/CD / verify** job. Confirm the exact source commit and inspect any dependency/migration changes.
3. Merge only after staging migration and user-flow evidence are attached to the release record.
4. On GitHub, open **Releases > Draft a new release**.
5. Under **Choose a tag**, create/select the exact `vX.Y.Z` tag. Set **Target** to the approved commit on the default branch.
6. Enter a clear release title and operator-facing release notes. Include user-visible changes, migration identifiers, backup reference, known limitations, and smoke-test owner.
7. Leave **Set as a pre-release** unchecked for a production release. A prerelease runs verification only.
8. Click **Publish release**. This triggers the production workflow; it does not itself mean deployment is complete.
9. Open **Actions > CI/CD** and select the run for the published release. Confirm the tag/version check and `verify` pass.
10. In the `deploy-production` job, check the pending deployment is for the `production` environment and the intended tag/commit. A configured reviewer must approve it. Do not approve from a notification without checking the commit and migration record.
11. After approval, monitor **Deploy Worker** and **Check production readiness**. The readiness step must return success. If it fails, follow the incident and rollback section below; the deployment may already be live.

The workflow's tag check verifies the tag text matches `package.json`; it does not prove the tag points to the staged commit. GitHub tag restrictions and human review must enforce that.

### Attach/confirm the production domain

1. In Cloudflare, open **Workers & Pages > ternskool-production > Settings > Domains & Routes**.
2. Click **Add > Custom Domain**.
3. Enter the approved production hostname (for example, `app.example.com`) and click **Add Custom Domain**.
4. Wait for the DNS record and certificate to become active. Confirm HTTPS in a browser.
5. In GitHub, open **Settings > Environments > production > Environment variables** and edit `PRODUCTION_BASE_URL` to the final origin (no trailing slash). Save it.
6. Run a new controlled workflow or perform the readiness request against the public origin. Confirm that registration/login and expected links use the production hostname, not staging or `workers.dev`.

Do not point a domain at an unverified Worker. A Worker rollback does not undo D1 migrations, DNS changes, secrets, or R2 object changes.

## 11. Production smoke test and user launch readiness

After deployment and domain activation, perform a short, controlled smoke test with designated test accounts before announcing general availability:

- [ ] `GET /api/v1/health/live` responds as live.
- [ ] Authenticated `GET /api/v1/health/ready` returns ready; an invalid/missing token is rejected.
- [ ] Landing page, registration, verification email, login, logout, and password recovery work on the canonical HTTPS origin.
- [ ] Google OAuth succeeds if enabled and returns to the exact production callback/domain.
- [ ] Create/join one approved test classroom; validate attendance and one daily report from Intern submission through Instructor review.
- [ ] Generate and download one weekly report PDF; ensure job completion and private-file authorization.
- [ ] Verify emails are from the verified sender and links do not point to staging.
- [ ] Verify the production Worker is bound to the production D1/R2/rate-limit resources only.
- [ ] Check Cloudflare logs, error rate, CPU/duration, D1 query/size metrics, R2 operations, scheduled jobs, and Resend logs.
- [ ] Remove or clearly label test accounts and test records according to the agreed retention policy.

Before public onboarding, the product owner must provide users with a real support contact, a privacy notice explaining account data, attendance/location data and file handling, and clear onboarding instructions. Review legal and education-sector obligations with the responsible organization; this runbook is not legal advice. Do not advertise capacity, uptime, or data retention guarantees that have not been tested and approved.

## 12. Monitoring and operational screens

Immediately after the first staging deployment, and again after production:

1. In Cloudflare, open **Workers & Pages > ternskool-staging** (or `ternskool-production`) > **Observability**.
2. Confirm Worker Logs/Observability is enabled. If it is disabled, enable the supported setting for this Worker and deploy the configuration change before launch.
3. Review **Logs**, **Invocations**, errors, HTTP 5xx responses, CPU time, duration, and request volume during smoke tests.
4. Enable **Workers Issues** and configure an alert/notification destination owned by the on-call team. Set an actionable occurrence threshold and test delivery.
5. Open **Storage & databases > D1 SQL database > [environment database]** and review size, query activity, and errors.
6. Open **R2 Object Storage > [environment bucket]** and review operation/storage metrics.
7. Open the Resend **Logs** page and confirm successful delivery and bounce/rejection behavior.
8. Record alert destinations, responsible people, and escalation steps in the team's restricted operations handbook.

Worker console output in this app is structured JSON, but logs are not a substitute for alerts or an on-call process. Avoid logging personal data, location coordinates, credentials, OTPs, full email bodies, or file contents. See [Cloudflare Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/) and [Workers Issues](https://developers.cloudflare.com/workers/observability/issues/).

### Scale and cache settings

- Do **not** turn on D1 read replicas yet. The app does not currently use the D1 Sessions API. Enabling replicas alone will not route its reads and could create authorization/read-after-write consistency problems.
- Do not add cache rules that override `no-store` for APIs, authenticated pages, private R2 files, or user-specific responses.
- A traditional load balancer or second Worker sharing the same D1 primary does not increase D1 write capacity.
- No distributed 100,000-user capacity test is evidenced. Before claiming a target, define active request rate and workload mix, run a gradually ramped test only against isolated staging, set spend/error stop conditions, and record D1/R2/Worker/provider metrics. Never load-test production or third-party systems without explicit authorization.

## 13. Rollback and incident response

### Decide whether code rollback is safe

1. Stop the release announcement and assign one incident lead.
2. Record the release tag, deployed Worker version ID, time, migration IDs, current D1 Time Travel bookmark, and relevant error/request IDs. Do not include secrets or user data in the incident channel.
3. Determine whether the incident is code-only, schema/data corruption, a binding/secrets problem, DNS, or a third-party email outage.
4. Check the compatibility of the last known-good code with the **current** D1 schema and bindings before changing traffic. If compatibility is uncertain, prefer a forward-fix or a controlled maintenance window over blind rollback.

### Roll back Worker code only when schema-compatible

1. In Cloudflare, open **Workers & Pages > ternskool-production > Deployments**.
2. Identify the last known-good deployment and verify its version/time.
3. Click the three-dot menu on that version and choose **Rollback**.
4. Confirm the rollback. Cloudflare routes 100% of traffic to that version; binding/resource settings are not automatically rolled back.
5. Re-run readiness and the production smoke checklist. Monitor logs and errors.

Cloudflare retains a limited number/time window of Worker versions; do not treat version rollback as a permanent release archive. See [Cloudflare Worker rollbacks](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/). Rollback may be incompatible with changed schema or bindings, and older pages may still request newer static assets during propagation.

### Restore D1 only for confirmed data/schema damage

D1 Time Travel restore is destructive and overwrites the database in place; it can cancel in-flight queries and discard valid writes made after the selected point. It does not restore R2 objects.

1. Obtain explicit incident-owner and data-owner approval. Notify affected operators and arrange a tested maintenance/read-only mechanism; do not invent one during the incident.
2. Export the current database to a secure location and record the current bookmark before restoring.
3. Identify the exact restore timestamp/bookmark using `npx wrangler d1 time-travel info ternskool-production --env production`. Confirm it is within the database's retention window and corresponds to the desired state.
4. Rehearse the restore against staging first. Ensure there is an independent R2 recovery plan for affected uploads/PDFs.
5. Only an authorized operator should run the documented Cloudflare restore command after re-verifying account, database name, timestamp, and approval. Do not use `--skip-confirmation`.
6. Verify schema/migration ledger, foreign keys, record counts, application readiness, and smoke flows before reopening writes.
7. Preserve the pre-restore export/bookmarks and incident notes. If the restore made things worse, stop and use the recorded subsequent bookmark only under the recovery plan.

Do not use a database restore to fix an ordinary UI or Worker-code regression. Prefer code rollback when the schema is compatible; otherwise prepare a forward fix.

### After the incident

- Notify users/stakeholders through the approved channel with impact and next update time.
- Preserve Cloudflare/GitHub logs, deployment IDs, migration output, and backup records under the data-handling policy.
- Reconcile user writes lost during any restore from the approved source of truth; do not silently discard or fabricate records.
- Write a short incident review with cause, timeline, affected flows/data, recovery, and preventive action.

## 14. Troubleshooting

| Symptom | First checks |
| --- | --- |
| `deploy:*` refuses placeholders | Check the matching GitHub environment variables or PowerShell `TERNSKOOL_*` variables, then verify the D1 UUID/name and bucket in Cloudflare. Do not substitute a local ID. |
| GitHub job says environment not found/unprotected | Open **Settings > Environments**, create the exact `staging` / `production` name, configure protection rules, and add secrets/variables. |
| Readiness returns 401 | `HEALTH_CHECK_TOKEN` is missing or differs between the GitHub environment and that Worker. Set it in the request header, not URL. |
| Readiness returns 503 | Check all required Worker secrets, `DB`/`FILES`/rate-limit bindings, D1 access, R2 access, timezone, and callback configuration. The public response intentionally does not identify a secret value. Inspect Worker Observability privately. |
| Google reports `redirect_uri_mismatch` | Compare Google Authorized redirect URI, GitHub `TERNSKOOL_*_GOOGLE_CALLBACK_URL`, public origin, protocol, and exact callback path. |
| Email not delivered | Check Resend domain verification, DNS records, API key, `RESEND_FROM_EMAIL`, Resend Logs, and whether staging recipient restrictions apply. |
| Migration command shows wrong account/DB or no expected pending migrations | Stop before confirmation. Run `npx wrangler whoami`, `npx wrangler d1 info <database> --env <environment>`, inspect `wrangler.jsonc`, and compare UUID/name with the worksheet. |
| A Worker version rollback is blocked or causes errors | Bindings or schema may have changed. Do not retry blindly; forward-fix or follow the approved recovery plan. |
| Browser tests fail but CI is green | CI does not currently run the Playwright browser suite. Treat the failure as unresolved; reproduce and fix before production. |

## 15. User support and recurring operational checklist

Keep a restricted launch record with:

- [ ] Production hostname, Worker name, Cloudflare account ID, D1 name/UUID, R2 bucket, and verified binding names.
- [ ] Release tag/commit, deployment version ID, migration IDs, approver, and deployment time.
- [ ] Encrypted D1 export location, Time Travel bookmark, and independently tested R2 recovery reference.
- [ ] Resend sending domain, sender address, support contact, and email delivery test result (not API key).
- [ ] OAuth client/project owner, callback URI, consent-screen status, and rotation owner (not client secret).
- [ ] Monitoring/alert destination, on-call contact, incident lead, and escalation path.
- [ ] Privacy/support/onboarding URLs and the owner who can update them.

At least monthly and before major releases, verify account access, billing alerts, test email delivery, recovery instructions, GitHub environment reviewers, and backup/restore access. Rehearse a staging Worker rollback and D1 restore. Do not rehearse destructive restore commands against production.

## Official references

- [Cloudflare Workers dashboard deployment](https://developers.cloudflare.com/workers/get-started/dashboard/)
- [Cloudflare D1 getting started](https://developers.cloudflare.com/d1/get-started/)
- [Cloudflare D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/)
- [Cloudflare D1 export/import](https://developers.cloudflare.com/d1/best-practices/import-export-data/)
- [Cloudflare D1 Time Travel and backups](https://developers.cloudflare.com/d1/reference/time-travel/)
- [Create private R2 buckets](https://developers.cloudflare.com/r2/buckets/create-buckets/)
- [Cloudflare Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/)
- [Cloudflare custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)
- [Cloudflare API token for GitHub Actions](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/)
- [Cloudflare Worker logs and observability](https://developers.cloudflare.com/workers/observability/logs/workers-logs/)
- [Cloudflare Worker rollbacks](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)
- [GitHub environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
- [GitHub branch protection](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/managing-a-branch-protection-rule)
- [Google OAuth client setup](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid)
- [Resend domain verification](https://resend.com/docs/add-a-domain)
