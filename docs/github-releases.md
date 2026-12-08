# Create a GitHub release

The production pipeline is triggered only when a GitHub Release is **published**. It requires the release tag to match the `version` in `package.json`, runs the CI checks against that tag, and deploys through the protected `production` environment.

## Before creating a release

1. Merge the changes you intend to release into the repository's default branch.
2. Confirm the latest default-branch CI run is green. The release workflow repeats verification, so a failed test/build blocks production deployment.
3. Review pending D1 migrations and decide when they will be applied. Migrations are not automatically run by the deployment workflow.
4. Update the version using semantic versioning:

   ```powershell
   npm version patch --no-git-tag-version
   ```

   Use `minor` for backward-compatible new functionality or `major` for breaking changes instead of `patch` when appropriate. This updates `package.json` and `package-lock.json`; commit both files. The current starting version is `0.1.0`.
5. Open a pull request for the version bump, wait for required checks, and merge it to the default branch.

## Publish the release in GitHub

1. In the repository, open **Releases > Draft a new release**.
2. Choose **Create new tag** and enter the exact tag `vX.Y.Z` matching the merged `package.json` version. For example, version `0.1.1` requires tag `v0.1.1`.
3. Set **Target** to the commit on the default branch containing that version bump.
4. Use the same version for the release title, such as `TernSkool v0.1.1`.
5. Add release notes describing user-visible changes, fixes, and any required database migration or operator action. Review automatically generated notes before publishing.
6. Publish the stable release. Marking it as a pre-release runs verification only and does not deploy to production.

## What happens next

1. GitHub starts the `CI/CD` workflow for the published tag.
2. The workflow checks the tag against `package.json`, then verifies fresh local D1 migrations and seed data, generates Cloudflare types, runs typecheck and lint, checks environment/binding parity and unused code, runs unit/API contract tests with at least 60% statement, branch, function, and line coverage across `src/server` and `src/shared`, runs browser accessibility and link checks, builds, and performs a Cloudflare deploy dry-run plus a 2,500 KiB compressed Worker bundle budget check.
3. If all checks pass, GitHub requests approval from the `production` environment's required reviewers.
4. After approval, the workflow deploys with `npm run deploy:production` and checks `/api/v1/health/ready`.
5. Check the workflow's **Actions** run and the Cloudflare Worker deployment/metrics. Follow up with the application's login, OAuth, and important user-flow smoke tests.

A tag or GitHub Release is not a successful deployment by itself. Treat it as deployed only after the workflow and readiness check succeed.

## If a release fails

- **Tag mismatch:** Check out the release commit, verify `package.json` and `package-lock.json`, then publish a release with a tag exactly matching `v` plus the package version.
- **Quality checks fail:** Fix the issue, merge a new version bump, and publish a new patch/minor/major release as appropriate. Do not bypass failing checks to force production.
- **Approval is waiting:** A production environment reviewer must approve or reject the deployment in the Actions run.
- **Deploy or readiness fails:** Inspect the Cloudflare deploy log, bindings, runtime secrets, configured base URL, and Worker metrics. Repair the underlying issue and rerun the workflow only after validating the target environment.
- **Rollback:** Do not blindly redeploy an older version after a database migration. First verify that the old application code is compatible with the current schema. Prefer a forward-fix release when schema compatibility is uncertain.
