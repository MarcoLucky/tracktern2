# CI/CD pipeline

This repository uses GitHub Actions in `.github/workflows/ci.yml` to check changes and deploy the Cloudflare Worker. It uses the existing Vinext/Cloudflare CLI setup and `npm` scripts; it does not deploy to Cloudflare Pages or OpenNext.

## What runs and when

| GitHub event | Pipeline behavior |
| --- | --- |
| Pull request | Installs locked dependencies, prepares local D1, generates Cloudflare types, runs typecheck, lint, environment/binding and dead-code checks, coverage tests, Playwright browser tests, production build, deploy dry run, and Worker bundle-size check. No Cloudflare credentials are exposed. |
| Push to any branch | Runs the same verification checks. |
| Successful push to `qa-branch` | After verification passes, deploys to the protected `staging` GitHub environment, then calls `/api/v1/health/ready`. Other branch pushes run verification only. |
| Published stable GitHub Release | Runs verification against the release tag. If it passes and the protected `production` environment is approved, checks that the tag matches `package.json`, deploys production, then checks readiness. Pre-releases run verification only. |
| Manual workflow dispatch | Runs verification. If **Deploy the selected commit to staging** is checked and the selected branch is `qa-branch`, deploys that commit to staging and checks readiness. |

Any failed verification step blocks deployment. This includes the coverage test suite and Playwright browser tests. The workflow does not currently run `npm audit`; review dependency advisories separately before production. For the account setup, exact dashboard paths, migration/recovery procedure, and user-flow smoke checklist, follow [the Cloudflare deployment runbook](./cloudflare-deployment.md).

Only `qa-branch` can deploy to the staging Worker, either automatically after a successful push or through a manual dispatch selecting that branch. The default branch and other branches run verification only.

## Configure GitHub environments

In the repository, open **Settings > Environments** and create `staging` and `production`.

For each environment, add the following **variables**. Values must match the corresponding provisioned Cloudflare resource and the checked-in `cloudflare.config.ts` / `wrangler.jsonc` configuration:

| Variable | Staging | Production |
| --- | --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account ID for staging | Cloudflare account ID for production |
| `TERNSKOOL_STAGING_D1_ID` / `TERNSKOOL_PRODUCTION_D1_ID` | D1 UUID | D1 UUID |
| `TERNSKOOL_STAGING_D1_NAME` / `TERNSKOOL_PRODUCTION_D1_NAME` | D1 database name | D1 database name |
| `TERNSKOOL_STAGING_FILES_BUCKET` / `TERNSKOOL_PRODUCTION_FILES_BUCKET` | Private R2 bucket name | Private R2 bucket name |
| `TERNSKOOL_STAGING_GOOGLE_CALLBACK_URL` / `TERNSKOOL_PRODUCTION_GOOGLE_CALLBACK_URL` | Exact staging OAuth callback URL | Exact production OAuth callback URL |
| `STAGING_BASE_URL` / `PRODUCTION_BASE_URL` | Staging origin, without a trailing slash | Production origin, without a trailing slash |

For each environment, add these **secrets**:

| Secret | Purpose |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | Cloudflare API token used by `cf deploy`; use a narrowly scoped token and separate staging and production values. |
| `HEALTH_CHECK_TOKEN` | Bearer token used only by the post-deploy readiness check. It must match the Worker secret for that environment. |

The Worker also requires its runtime secrets to be configured in Cloudflare Worker settings before the readiness check can pass: `SESSION_JWT_SECRET`, `OTP_HMAC_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, and `RESEND_FROM_EMAIL`, as well as `HEALTH_CHECK_TOKEN`. Keep staging and production values distinct. GitHub Actions does not copy these runtime secrets into the Worker.

Set the `production` environment's **Required reviewers** and deployment branch/tag restrictions before using release deployment. Environment protection is the approval gate; without it, a published release can deploy as soon as verification succeeds.

## Database migrations

The workflow deliberately does **not** apply remote D1 migrations automatically. Review and apply migrations to staging first, validate the deployed application, then apply production migrations as an explicit release operation. This avoids applying an unreviewed or incompatible schema change merely because code was pushed or a tag was published.

The Wrangler config contains placeholder remote resource identifiers until you provision your account. Make sure the intended environment is selected and its `wrangler.jsonc` settings point to the correct database before running remote migration commands. Never run a production migration with local or staging settings.

## How to read a pipeline run

1. Open the repository's **Actions** tab and select the `CI/CD` workflow run.
2. The `verify` job must pass before any deploy job starts.
3. For staging or production, review the environment approval prompt when one is configured.
4. Inspect the deploy and readiness-check logs. The readiness check should return a successful JSON response with `"status":"ready"`.
5. If verification or readiness fails, deployment is not considered successful; inspect the failing step and Cloudflare Worker metrics before retrying.

The pipeline deploys the current Worker code and checks that required configuration, D1, and R2 are available. It does not prove a specific concurrent-user capacity, automatically run migrations, or replace application smoke tests and monitoring.
