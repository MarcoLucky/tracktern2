# Google Drive storage setup

TernSkool uses a web OAuth client to save daily accomplishment images in each consenting intern’s My Drive. Interns connect from the **Google Drive storage card in Intern Settings**. The application creates its own folders. You only need one client per environment, and you do not need to collect interns’ folder IDs.

The callback rejects an account when Google reports that its storage usage has reached the account limit. If quota data is unavailable, the account can still connect; Google quota errors during upload are surfaced and offer account switching.

## Get the client ID and secret

1. Open Google Cloud Console and select a project for the Drive integration. Use a dedicated project per environment, separate from Google sign-in, so revoking Drive consent is isolated from login grants. [Google Cloud Console](https://console.cloud.google.com/)
2. Open **APIs & Services → Library**, search for **Google Drive API**, open it and select **Enable**. [Drive API library entry](https://console.cloud.google.com/apis/library/drive.googleapis.com)
3. Under **Google Auth Platform → Branding**, configure the application name, support email and contact details. Configure your domains and privacy information for publication. Under **Audience**, choose Internal only when all intended interns belong to the same eligible Workspace organization. For an external staging app in Testing, add the Google accounts you will use under **Test users**. Testing-mode refresh tokens for an external app requesting Drive access can expire after seven days. [Configure consent](https://developers.google.com/workspace/guides/configure-oauth-consent) · [Refresh token expiration](https://developers.google.com/identity/protocols/oauth2#expiration)
4. Under **Data Access**, configure the identity scopes for OpenID and email and the file scope `https://www.googleapis.com/auth/drive.file`. The last scope covers files the user authorizes the app to manage. [Google Drive scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)
5. Open **Google Auth Platform → Clients → Create client**. Select **Web application**. Give it an environment-specific name. Under **Authorized redirect URIs**, add the full callback shown below. For staging and production, use the exact public HTTPS origin that interns open in their browser. Select **Create** and copy the **Client ID** and **Client secret** from the client creation dialog. Store the secret immediately. [Create OAuth credentials](https://developers.google.com/workspace/guides/create-credentials)

| Environment | Authorized redirect URI |
|---|---|
| Local | `http://localhost:5173/api/v1/intern/drive/callback` |
| Staging or production | `https://<your-app-host>/api/v1/intern/drive/callback` |

## Configure the Worker

For local development, copy the new entries from `.dev.vars.example` into your ignored `.dev.vars`. For hosted Workers, set values on the matching environment. Configure sensitive values as Worker secrets. Keep `GOOGLE_CLIENT_ID` and the other sign-in settings separate.

| Setting | Value |
|---|---|
| `GOOGLE_DRIVE_CLIENT_ID` | Web client ID from step 5 |
| `GOOGLE_DRIVE_CLIENT_SECRET` | Web client secret from step 5, stored as a secret |
| `GOOGLE_DRIVE_REDIRECT_URI` | Exact URI registered in step 5 |
| `GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY` | Independent 32-byte base64url key, stored as a secret |
| `GOOGLE_DRIVE_ENABLED` | `false` initially, then `true` in the environment being tested |

For hosted builds, the Cloudflare configuration reads the callback and flag from the GitHub deployment environment. Set `TERNSKOOL_STAGING_GOOGLE_DRIVE_REDIRECT_URI` and `TERNSKOOL_STAGING_GOOGLE_DRIVE_ENABLED` for staging; the flag must be explicitly `true` or `false`. Use the corresponding `TERNSKOOL_PRODUCTION_` names for production. GitHub Actions forwards these values to `cf deploy`. Set the client ID, client secret and encryption key on that Worker under **Settings > Variables and Secrets** as secrets with the exact unprefixed names in the table. Keep the callback configured during rollback so the deployment retains the bindings for reads. Local development uses the unprefixed names from `.dev.vars`.

Generate the encryption key once on a trusted machine. This command prints a secret. Save it to your secret manager and the corresponding Worker environment.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Keep a recoverable copy. Replacing this key makes saved refresh credentials unreadable. A planned key rotation requires re-encryption or intern reconnection. Apply migrations `0024_google_drive_storage.sql` and `0025_drive_account_switching.sql` before serving the updated Worker. For local D1 run `npm run db:migrate:local`. Use the existing reviewed migration and deployment procedure for hosted environments.

## Verify the integration in staging

1. Set the staging flag to true, restart or redeploy the Worker, sign in as a test intern and connect a staging test Google account from Intern Settings. Confirm that the storage card shows the correct email.
2. Open a completed DTR date, add an image, save the daily report, reload and open the attachment. Check the private TernSkool folder in that account. The editor accepts JPEG, PNG and WebP images up to 5 MiB and saves a resized JPEG. Daily PDF attachments continue to use R2.
3. Generate a weekly PDF containing both a legacy R2 image and a Drive image. Open the PDF and verify that both are visible.
4. Trash the Drive image **after preview and before submission**. Submission should fail and leave the weekly report editable. Restore the original file and retry. If you replace the attachment or change the daily entry, regenerate and preview the new PDF before submitting.
5. After submission, disconnect Drive and open the submitted PDF as the assigned instructor. Confirm that the archived images remain visible. Check that another intern cannot open the private daily attachment.
6. Switch to a second test Google account. Verify old-account images remain readable and new uploads use only the selected account. Verify weekly submission is blocked while disconnected and scheduled auto-submit skips and notifies without disabling the preference.
7. Set the staging flag to false and verify an authorized existing Drive read with the original account connected. With the flag off, new image uploads use the existing private R2 path. Keep the OAuth configuration, encryption key, Drive metadata and provider-aware Worker in place for historical reads.

For a redirect mismatch, compare the browser host, scheme, port and callback path with the registered URI. For expired consent, reconnect the original Google account. Production enablement requires a production client, the intended audience and publishing status, and successful staging checks.

## Maintenance and verification

The connection endpoint is `/api/v1/intern/drive`. GET returns status, POST starts consent and DELETE disconnects the account. The callback is a separate GET route. The existing upload-intent, file download and weekly-report endpoints continue to accept application IDs. D1 migration 0024 adds `drive_connections`, `drive_folders` and `drive_objects`. The Google file IDs and encrypted refresh credentials stay on the Worker side.

A Drive image is bound to the intern, Google account, upload intent, expected folder and SHA-256 checksum. The weekly generation worker reads the image bytes and embeds them. Manual and automatic submission repeat the Drive checks, verify the private R2 PDF and check the D1 source snapshot during the submission transaction. Google can still change a file after the final provider read. Instructors open the already archived version.

Run `npm run typecheck`, `npm run lint`, `npm test`, `npm run db:check`, `npm run check:environment` and `npm run build` locally. The mixed-storage regression in `tests/accomplishments.test.ts` uses local D1 and R2 with a simulated Google provider. It covers consent state, image upload, mixed-provider generation, submission failure after external deletion or modification, and instructor access after disconnection. Use the staging procedure above to verify real Google consent, Workspace policies and Worker limits for your account.
