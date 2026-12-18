# Pair 16-R1 — Google Drive Integration for Daily Accomplishment Report Storage

**Project:** Ternskool (formerly TrackTern in the architecture documents)  
**Architecture baseline:** v2.0  
**Revision:** 16-R1, proposed implementation specification  
**Priority:** High  
**Type:** Feature enhancement / storage integration  
**Issue IDs:** BE-16-R1 and FE-16-R1  
**Execution order:** Backend first, then frontend  
**Affected existing pairs:** 05, 10, 16, 17, 21, 22, 23 and 24; future Admin monitoring integration.

> This task is an additive revision to the existing project, not a request to rebuild the system. Preserve completed features and existing task identifiers. The actual repository has not been inspected; reconcile proposed route names, schema fields, file paths and status values with the existing implementation before coding. All checkboxes are implementation work, not claims of completed work.

## 1. Summary and scope

Replace Cloudflare R2 as the storage destination for **new daily accomplishment report images** with the intern's own authorized Google Drive account. Interns connect Google Drive from Ternskool, select or capture images inside the accomplishment editor, upload them, and view them again inside Ternskool without opening Google Drive manually.

D1 remains the source of truth for academic records, daily report text, attendance references, file metadata, ownership, attachment relationships, weekly generation and submission states. Only image bytes for new daily accomplishment attachments move to Google Drive. The final weekly PDF, including embedded images, remains in private R2 as an independent academic record.

This is a hybrid storage design. It does not change the rule that daily accomplishments are saved privately and only weekly accomplishment PDFs are submitted to instructors. Existing R2 images remain readable; there is no mandatory migration of historical image bytes.

### 1.1 Goals

- Reduce application-owned image storage by using each intern's Google Drive quota.
- Keep the current calendar and report editing experience.
- Preserve access to submitted weekly PDFs even if an intern deletes source images or revokes Google authorization.
- Support email/password and Google-login users without mixing login authorization with Drive authorization.
- Maintain classroom isolation, private file access, backward compatibility, scalability and safe deployment.

### 1.2 Out of scope

- Migrating all R2 content or replacing the entire file module.
- Storing official submitted weekly PDFs solely in personal Google Drive.
- Instructor or Admin browsing of personal Drive accounts.
- Public Drive sharing links, unrestricted Drive scopes, continuous full-Drive synchronization, or importing unrelated files.
- Reintroducing daily submission, daily approval or daily instructor feedback.
- Changing attendance timestamps, rendered hours, grades, classroom permissions or other academic decisions.
- Implementing a new backend server or a new database.

## 2. Storage distribution

| Data/category | Storage | Rule |
|---|---|---|
| Daily accomplishment title, description, date | Cloudflare D1 | Existing private daily record |
| Attendance link and effective rendered minutes | Cloudflare D1 | Derived from canonical eligible DTR, not client input |
| New daily accomplishment images | Intern's Google Drive | Application-created private files |
| Legacy accomplishment images | Existing private R2 | Read through existing provider adapter |
| Image metadata, IDs, checksums and relationships | Cloudflare D1 | Authoritative application references |
| OAuth credentials | Encrypted server-side D1 records; encryption keys in Worker Secrets | Never returned to browser |
| Generated weekly preview and final submitted PDF | Private R2 under existing report lifecycle | Immutable submitted version; temporary previews subject to retention |
| Weekly submission state and version snapshots | Cloudflare D1 | Existing academic workflow |
| Profile, requirements, support and template assets | Existing provider | Unchanged |

## 3. Business rules and end-to-end workflow

1. Intern connects a Google account using a separate Drive authorization flow from the Google Drive storage card in Intern Settings. Google sign-in alone does not imply Drive consent.
2. System records the verified connection and prepares a private application folder in that account.
3. Intern opens the accomplishment calendar, selects an eligible completed DTR date (including permitted weekends), and enters the title and activities. Date, membership and rendered minutes are server-derived.
4. Intern selects images. Ternskool validates the files, uploads to the authorized Drive folder, and saves verified references in D1. Text-only reports remain possible without Drive unless an existing classroom policy requires images.
5. Intern saves the daily accomplishment privately. No instructor submission occurs at this step.
6. Intern chooses a Monday–Sunday week in the configured campus timezone. The system loads the required saved daily entries and attachment references, fetches verified image bytes from the appropriate provider, and generates a complete PDF using the applicable published document format.
7. Intern previews/downloads the generated PDF and explicitly submits it. A current Drive connection is required to submit; when disconnected, the submission attempt opens a connect prompt and the intern retries manually after OAuth. Generation alone is not submission. The exact generated PDF and source version snapshot are preserved in private R2/D1.
8. Instructor reviews the weekly PDF using existing permissions. The instructor does not need any access to the intern's personal Google account.
9. Existing report locking and revision rules remain in effect. When weekly revision is permitted, the intern can repair/replace eligible attachments and regenerate a new PDF without altering prior submissions.

```mermaid
flowchart TD
    A[Intern connects Google Drive] --> B[Create or reuse private Ternskool folders]
    B --> C[Select eligible DTR date]
    C --> D[Enter daily accomplishment]
    D --> E[Validate and upload images to Drive]
    E --> F[Persist verified asset references in D1]
    F --> G[Save private daily report]
    D -->|Text only where permitted| G
    G --> H[Select week and generate PDF]
    H --> I[Retrieve Drive and legacy R2 bytes]
    I --> J[Verify integrity and source versions]
    J --> K[Generate private PDF preview]
    K --> L[Explicit weekly submission]
    L --> M[Preserve official PDF in R2]
    M --> N[Instructor review]
```

### Architecture boundaries

```mermaid
flowchart LR
    U[Intern browser] --> W[Next.js / Cloudflare Worker]
    W --> A[Authorization and report services]
    A --> D[(D1 primary: metadata and records)]
    A --> S[Storage provider adapter]
    S --> G[Intern Google Drive API]
    S --> R[Private R2: legacy images and weekly PDFs]
    A --> P[Existing PDF renderer]
    P --> S
    P --> R
    I[Instructor browser] --> W
    W -->|Authorized submitted PDF| R
    A -. Conditional .-> Q[Queues / reconciliation]
```

The existing edge distribution, CDN, indexing, optional Redis, read replicas, and release pipeline remain in place. Private file traffic must bypass public shared caches. D1 and R2 remain required for this feature; Drive is not the new system of record.

---

# BE-16-R1 — Google Drive Integration, File Storage and Daily Accomplishment APIs

**Scope:** OAuth, Google Drive REST integration, multi-provider storage, additive D1 migrations, secure image retrieval, upload lifecycle, weekly report integration and operational controls.

**Standards:** Next.js App Router, TypeScript, Cloudflare Workers, Cloudflare D1, Drizzle ORM/SQLite, private R2, existing API envelope and authorization, Architecture v2.0. Use the existing project runtime and file service. Keep backend secrets outside client bundles.

**Summary:** Introduce a server-controlled Google Drive provider for new daily accomplishment images while preserving all existing R2 reads and official PDF submissions.

## 4. Backend tasks

### 4.1 Google Cloud configuration

- [ ] Configure the project's Google Cloud project and enable Google Drive API v3.
- [ ] Configure Google Auth Platform consent/branding, audience, authorized domains, data access and OAuth clients; satisfy applicable publishing/verification requirements before production.
- [ ] Register the exact HTTPS callback URL for each environment; separate staging and production OAuth clients and preferably projects to isolate credentials and consent.
- [ ] Configure staging test users. Confirm that the production app is not inadvertently left in Testing mode, where Drive refresh tokens may expire after seven days for external apps.
- [ ] Request only the necessary Drive access: `https://www.googleapis.com/auth/drive.file`. Use the minimum identity scopes (`openid`, `email`) needed for verified account linking; do not request full Drive access.
- [ ] Review the applicable Google API user-data policies, privacy notice, consent disclosures, retention and disconnect behavior before launch.

Proposed environment names (reconcile with existing configuration):

```dotenv
GOOGLE_DRIVE_CLIENT_ID=
GOOGLE_DRIVE_CLIENT_SECRET=
GOOGLE_DRIVE_REDIRECT_URI=
GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY=
GOOGLE_DRIVE_ENABLED=false
DAILY_ATTACHMENT_MAX_FILES=5
DAILY_ATTACHMENT_MAX_FILE_SIZE_MB=5
```

Store client secret and encryption keys in Cloudflare Worker Secrets. Keep configuration environment-specific. Use independent encryption keys and OAuth credentials for staging and production. Never commit real secrets or log them. The feature flag controls new Drive connections/uploads, not the ability to read previously created Drive assets.

### 4.2 Google Drive account connection

- [ ] Reuse existing Google OAuth utilities where suitable, but keep login and storage authorization separate. Email/password interns may connect Drive without changing their login method.
- [ ] Implement OAuth authorization code flow with offline access; use PKCE with S256 and a one-time, short-lived state challenge bound to the initiating intern session, intended redirect and environment.
- [ ] Require an authenticated active intern to initiate connection. Validate origin/CSRF on mutation routes and reject callbacks with missing, expired, reused, mismatched or invalid state.
- [ ] Exchange code server-side; verify issuer, audience, expiry, nonce where used, stable Google subject (`sub`), verified email and granted scopes. Never link by email alone.
- [ ] Store only necessary account metadata and encrypted refresh credentials. Use authenticated encryption (e.g. AES-GCM with unique nonces, versioned key and associated connection context); keep keys in Worker Secrets.
- [ ] Check the verified account's `about.get` storage quota before saving a connection. Reject a Google-reported `usage >= limit`; allow connection when quota is unavailable or unknown, and surface that state without requesting broader Drive scopes.
- [ ] Refresh access tokens automatically when needed. Bound concurrent refresh attempts and handle revocation and `invalid_grant` safely. Never overwrite a valid refresh token with a missing token on re-consent.
- [ ] Prevent duplicate active connections and races between connect/reconnect/disconnect. Require explicit confirmation for a different account; never relink old file IDs to a new Google identity.
- [ ] Preserve existing login sessions and authentication behavior. If Drive consent is denied, allow the user to continue using non-Drive features.
- [ ] Audit connection state changes and safe error categories without logging tokens, authorization codes, raw provider responses or private file content.
- [ ] On disconnect, stop application access, clear cached tokens and securely remove stored credentials. Attempt grant revocation as appropriate to the separate Drive client; warn if revocation cannot be confirmed and provide Google account permissions guidance. Do not delete user files or invalidate ordinary login unnecessarily.

### 4.3 Folder management

Proposed organization in the user's My Drive:

```text
My Drive/
└── Ternskool/
    ├── OJT Classroom A/
    │   └── Daily Accomplishments/
    │       └── 2026-12/
    │           ├── 2026-12-07/
    │           │   ├── accomplishment_01.jpg
    │           │   └── accomplishment_02.jpg
    │           └── 2026-12-08/
    │               └── accomplishment_01.jpg
    └── OJT Classroom B/
        └── Daily Accomplishments/
```

- [ ] Create/reuse root, classroom, daily-accomplishments, month and date folders; create child folders on demand.
- [ ] Use stable D1 connection and membership identifiers in logical paths; human-readable names are display labels only. Store Drive folder IDs in D1; do not search by name as the sole identity.
- [ ] Use Drive folder MIME type `application/vnd.google-apps.folder`, app-managed metadata and durable operation IDs for reconciliation. Guard concurrent folder creation and handle ambiguous network outcomes.
- [ ] Detect deleted, trashed or inaccessible folders. Recreate for future uploads when allowed without claiming old images were restored.
- [ ] Keep all files/folders private. Do not add anyone/public permissions; do not use shared public URLs. Avoid inheriting unintended access from a folder moved into a shared location; verify the destination's allowed policy or fail safely.
- [ ] Do not modify, list or delete unrelated personal Drive files.

### 4.4 Multi-provider file service

Extend the existing file service rather than duplicating it. The server chooses the provider by category; the browser never decides which account, folder or storage provider to use.

```ts
type StorageProvider = "R2" | "GOOGLE_DRIVE";

// Illustrative service contract. Reuse actual repository input and result types.
interface StorageProviderService {
  upload(input: UploadInput): Promise<StoredFile>;
  download(file: StoredFile): Promise<Response>;
  getMetadata(file: StoredFile): Promise<FileMetadata>;
  delete(file: StoredFile): Promise<void>;
}
```

| Category | Provider for new writes |
|---|---|
| `DAILY_ACCOMPLISHMENT_IMAGE` | GOOGLE_DRIVE when enabled; existing behavior while feature is disabled |
| `WEEKLY_ACCOMPLISHMENT_PDF` | R2 |
| `PROFILE_IMAGE` | Existing provider |
| `REQUIREMENT_ATTACHMENT` | Existing provider |
| `SUPPORT_TICKET_ATTACHMENT` | Existing provider |
| `DOCUMENT_TEMPLATE_ASSET` | Existing provider |

- [ ] Add Drive REST adapter using Worker-compatible `fetch()`; preserve the R2 adapter.
- [ ] Implement verified upload, download, metadata lookup and eligible trash/removal operations. Resolve read provider from the stored asset, not the current feature flag.
- [ ] Use fixed Google API hosts, validated stored IDs, explicit timeouts, bounded retries with exponential backoff/jitter and provider quota/error mapping.
- [ ] Use multipart or resumable upload where appropriate. Keep credentials and resumable session URLs server-side; do not expose provider tokens in upload DTOs.
- [ ] Reserve an upload operation and asset ID before contacting Google. Bind idempotency key to actor, daily report and payload hash. Reserve attachment count atomically so parallel uploads cannot exceed limits.
- [ ] Use an operation-specific provider ID (e.g. pre-generated Drive file ID where supported) or appProperties and reconciliation to resolve uncertain outcomes. D1 uniqueness alone cannot guarantee no duplicate remote file after a lost response.
- [ ] After successful upload, verify provider result and persist asset + relationship + operation state using a conditional D1 transaction/batch compatible with the actual adapter.
- [ ] Recheck report editability, active connection, membership and reserved slot before finalizing. On conflict, do not attach the uploaded object; reconcile/trash orphan application-owned objects under the correct account.
- [ ] Handle Drive success followed by D1 failure, lost responses, duplicate clicks, interrupted mobile uploads and stale operations. Retry with the same operation key; return existing success for identical completed operations.
- [ ] Do not silently fall back to R2 when a Drive-enabled upload fails. If a rollback disables new Drive uploads, explicitly document the temporary upload policy and keep both read paths working.

### 4.5 Image upload and validation

- [ ] Require an authenticated authorized intern, active membership, eligible completed DTR and editable owned daily report. Reuse existing attendance and report policy services.
- [ ] Accept JPEG, PNG and WebP initially; validate magic bytes, supported decoding, file size, image dimensions and bounded decoded size. Reject executable/SVG/unsupported files and mismatched MIME types.
- [ ] Compress/resize using a proven Worker-compatible implementation or client-side preprocessing with server validation. Strip unnecessary EXIF/GPS metadata where practical; never claim stripping without testing.
- [ ] Generate internal unique asset ID, safe display filename, and SHA-256 for the exact validated bytes stored. Do not confuse SHA-256 with any provider MD5 checksum.
- [ ] Upload only to the authenticated intern's known application folder. Verify the provider result and persist MIME, size, checksum and Drive file ID before marking `AVAILABLE`.
- [ ] Support bounded concurrency, upload cancellation where safe and progress/error DTOs. Clean up partial/abandoned operations using reconciliation and retention policy.

| Proposed initial limit | Value |
|---|---|
| Images per daily report | 5 |
| Max original size | 5 MB/image (define exact byte limit consistently) |
| Recommended compressed size | 300 KB–1 MB |
| Recommended longest dimension | 1920 px |
| Formats | JPEG, PNG, WebP |
| Concurrent uploads per intern | 2 |

Limits are configurable proposals, not measured capacity guarantees. Validate upload, decode and weekly PDF resource usage in the actual Workers runtime, especially for seven-day weeks and multiple simultaneous jobs.

### 4.6 Secure image retrieval

```http
GET /api/v1/files/{assetId}/preview
```

Server flow: authenticate → resolve internal asset ID → check current ownership, membership and permitted report scope → resolve persisted provider/account → refresh token if necessary → retrieve verified bytes → respond privately.

For Drive binary files, the adapter uses:

```http
GET https://www.googleapis.com/drive/v3/files/{fileId}?alt=media
Authorization: Bearer <server-side-access-token>
```

- [ ] Never accept arbitrary provider IDs or URLs from the client. Use stored file references only.
- [ ] Validate current authorization on the authoritative database path before any provider fetch. Reject cross-intern, wrong-class and Admin academic access. Instructors review the final weekly PDF, not private daily source attachments.
- [ ] Stream or bound-buffer file bytes depending on validation needs. Verify actual type, size and integrity before embedding in a PDF; detect changed content and surface `MODIFIED` rather than accepting it silently. For previews, avoid serving unverified changed bytes as original evidence.
- [ ] Return verified content type and private headers. Use a safe content-disposition filename for download.

```http
Cache-Control: private, no-store
X-Content-Type-Options: nosniff
```

- [ ] Bypass public CDN/cache rules for all private preview/download, OAuth and authenticated API paths. No public Drive URLs, raw object keys or OAuth tokens in browser DTOs.
- [ ] Return stable errors for missing, trashed, inaccessible, changed or temporarily unavailable files. A Drive 404 may indicate missing or inaccessible content; do not claim definite deletion without evidence.

## 5. Database requirements (D1 / Drizzle)

Use additive, reviewed SQLite-compatible migrations. Inspect existing tables, constraints, status enums and migration history. Use existing TEXT IDs, UTC ISO timestamps, local business dates and integer rendered minutes. Avoid duplicate entity tables. The following is a target dictionary, not a drop-in migration against an unknown repository.

### 5.1 `google_drive_connections` (new)

| Column | Type | Constraint/meaning |
|---|---|---|
| id | TEXT | PK |
| user_id | TEXT | NOT NULL FK users.id |
| google_account_id | TEXT | Verified Google subject, NOT NULL |
| google_email | TEXT | Verified display email, NOT NULL |
| encrypted_refresh_token | TEXT | Nullable after disconnect; authenticated ciphertext and nonce |
| granted_scopes | TEXT | NOT NULL, normalized scope list |
| encryption_key_version | INTEGER | NOT NULL |
| root_folder_id | TEXT | Nullable provider root ID |
| status | TEXT | CHECK enum below |
| last_verified_at | TEXT | Nullable UTC |
| connected_at | TEXT | NOT NULL UTC |
| disconnected_at | TEXT | Nullable UTC |
| created_at | TEXT | NOT NULL UTC |
| updated_at | TEXT | NOT NULL UTC |

```ts
type GoogleDriveConnectionStatus =
  | "CONNECTED" | "RECONNECT_REQUIRED" | "DISCONNECTED" | "ERROR";
```

```sql
CREATE INDEX idx_drive_connections_user_status
ON google_drive_connections(user_id, status);

CREATE UNIQUE INDEX idx_drive_connections_active_user
ON google_drive_connections(user_id)
WHERE status IN ('CONNECTED', 'RECONNECT_REQUIRED', 'ERROR');
```

One current active/recoverable connection per intern. Retain historical connection rows to resolve old assets. On reconnect of the same verified subject, reuse the correct historical connection or explicitly restore its authorization; do not associate old assets with an unrelated account. Add revision/conditional update protection against concurrent connection operations.

The current implementation uses one `drive_connections` row for the active account and `drive_connection_history` rows keyed by `(user_id, subject)` for previously connected accounts. The active row's `switching` flag is set only by the explicit Switch Google account action. Drive objects retain their original Google subject; old credentials are read-only for their existing files, and new uploads use only the active subject. Migration `0025_drive_account_switching.sql` adds the history table and switching flag.

### 5.2 `google_drive_folders` (new)

| Column | Type | Constraint/meaning |
|---|---|---|
| id | TEXT | PK |
| connection_id | TEXT | NOT NULL FK google_drive_connections.id |
| membership_id | TEXT | Nullable FK classroom_memberships.id |
| parent_folder_id | TEXT | Nullable self-FK (internal ID) |
| google_folder_id | TEXT | Provider folder ID, nullable only during creation |
| folder_type | TEXT | CHECK enum |
| logical_path | TEXT | NOT NULL, stable internal path |
| status | TEXT | PENDING, AVAILABLE, MISSING or FAILED |
| created_at | TEXT | NOT NULL UTC |
| updated_at | TEXT | NOT NULL UTC |

```ts
type GoogleDriveFolderType =
  | "ROOT" | "CLASSROOM" | "DAILY_ACCOMPLISHMENTS" | "MONTH" | "DATE";
```

Unique `(connection_id, logical_path)`; index `(membership_id, folder_type)` as justified by query plans. Enforce that parent, membership and connection belong to the same intended owner. Reconcile provider creation before marking `AVAILABLE`.

### 5.3 `file_assets` (extend existing)

| Field | Type | Rule |
|---|---|---|
| id | TEXT | Existing PK |
| owner_user_id | TEXT | Existing owner FK |
| category | TEXT | Include daily accomplishment image category |
| storage_provider | TEXT | R2 or GOOGLE_DRIVE; legacy default R2 |
| r2_object_key | TEXT | Existing R2 reference; reconcile existing name |
| google_drive_file_id | TEXT | Nullable provider file ID |
| google_drive_connection_id | TEXT | Nullable FK google_drive_connections |
| google_drive_folder_id | TEXT | Nullable FK google_drive_folders (internal record ID) |
| original_filename | TEXT | Safe display name |
| mime_type | TEXT | Validated content type |
| size_bytes | INTEGER | Nonnegative byte count |
| checksum | TEXT | SHA-256 of stored bytes; legacy nullable if not available |
| status | TEXT | Existing enum extended as required |
| last_verified_at | TEXT | Nullable UTC |
| created_at | TEXT | Existing timestamp |
| updated_at | TEXT | Existing timestamp |

```ts
type FileAssetStatus =
  | "PENDING" | "UPLOADING" | "AVAILABLE" | "FAILED"
  | "MISSING" | "ACCESS_REVOKED" | "MODIFIED" | "DELETED";
```

Provider invariants: available R2 assets require their R2 key; available Drive assets require Drive file ID, matching connection and verified metadata. Pending operations may temporarily lack provider IDs. Never silently change the provider or contents of a finalized asset. Use DB CHECKs where compatible with existing schema and enforce cross-table invariants in service/DAL. Do not rewrite old submitted records.

```sql
CREATE INDEX idx_file_assets_owner_category
ON file_assets(owner_user_id, category);

CREATE INDEX idx_file_assets_provider_status
ON file_assets(storage_provider, status);

CREATE UNIQUE INDEX idx_file_assets_drive_file
ON file_assets(google_drive_connection_id, google_drive_file_id)
WHERE google_drive_file_id IS NOT NULL;
```

### 5.4 Daily report attachments (reuse existing relation)

| Field | Type | Rule |
|---|---|---|
| id | TEXT | PK |
| daily_report_id | TEXT | FK daily_accomplishment_reports.id; use version relation if present |
| file_asset_id | TEXT | FK file_assets.id |
| sort_order | INTEGER | Stable order, nonnegative |
| created_at | TEXT | UTC |

Unique `(daily_report_id, file_asset_id)`; index report/date/version reads. If the existing model attaches images to immutable daily report versions, retain that design and attach replacement assets to a new version rather than modifying a previously snapshotted version. Do not expose pending operations as available attachments.

### 5.5 `file_upload_operations` (new or reuse durable idempotency table)

| Field | Type | Rule |
|---|---|---|
| id | TEXT | PK |
| user_id | TEXT | FK users.id |
| file_asset_id | TEXT | FK file_assets.id |
| daily_report_id | TEXT | FK daily report |
| idempotency_key | TEXT | NOT NULL |
| request_hash | TEXT | NOT NULL, binds scope and content |
| storage_provider | TEXT | R2 or GOOGLE_DRIVE |
| provider_file_id | TEXT | Nullable until known |
| status | TEXT | RESERVED, UPLOADING, AVAILABLE, FAILED, RECONCILE_REQUIRED, EXPIRED |
| attempt_count | INTEGER | Default 0 |
| last_error_code | TEXT | Safe nullable error code |
| expires_at | TEXT | UTC |
| created_at | TEXT | UTC |
| updated_at | TEXT | UTC |

Unique `(user_id, idempotency_key)`; index `(status, expires_at)` for reconciliation. Reuse of key with different request hash returns conflict. Keep operation keys long enough for expected retries. Do not delete a record while the external outcome is uncertain.

### 5.6 Weekly snapshot extension

Reuse existing `weekly_accomplishment_reports`, `weekly_report_items`, format-version and generated-file references. The generation snapshot must include exact daily report IDs/versions, ordered asset IDs and verified checksums, applicable format version and effective DTR values/version markers. Use a versioned snapshot JSON or existing relational snapshot entities. No new academic submission table is required solely for Drive. A legacy asset without a recorded checksum may have a verified generation-time hash captured in the new snapshot; do not claim that proves its historical integrity.

```mermaid
erDiagram
    USERS ||--o{ GOOGLE_DRIVE_CONNECTIONS : authorizes
    USERS ||--o{ CLASSROOM_MEMBERSHIPS : joins
    GOOGLE_DRIVE_CONNECTIONS ||--o{ GOOGLE_DRIVE_FOLDERS : contains
    GOOGLE_DRIVE_CONNECTIONS o|--o{ FILE_ASSETS : owns_provider_reference
    GOOGLE_DRIVE_FOLDERS o|--o{ FILE_ASSETS : contains
    CLASSROOM_MEMBERSHIPS ||--o{ DAILY_ACCOMPLISHMENT_REPORTS : owns
    DAILY_ACCOMPLISHMENT_REPORTS ||--o{ DAILY_REPORT_ATTACHMENTS : includes
    FILE_ASSETS ||--o{ DAILY_REPORT_ATTACHMENTS : references
    FILE_ASSETS ||--o{ FILE_UPLOAD_OPERATIONS : tracks
    CLASSROOM_MEMBERSHIPS ||--o{ WEEKLY_ACCOMPLISHMENT_REPORTS : submits
    WEEKLY_ACCOMPLISHMENT_REPORTS ||--o{ WEEKLY_REPORT_ITEMS : snapshots
    FILE_ASSETS o|--o{ WEEKLY_ACCOMPLISHMENT_REPORTS : generated_pdf
```

## 6. API contracts

All paths below are relative to `/api/v1`. Preserve current envelopes, error conventions, API versioning and CSRF controls; reuse existing endpoints where equivalent. Route names are proposed, not claims about existing code.

### 6.1 Integration APIs

| Method/path | Access | Purpose/input |
|---|---|---|
| POST `/integrations/google-drive/connect` | Active intern | Create one-time OAuth challenge; return authorization URL |
| GET `/integrations/google-drive/callback` | Valid challenge + initiating session | Verify code/state, complete linking, redirect to Accomplishment Reports |
| GET `/integrations/google-drive/status` | Intern | Own connection state, verified email, capabilities |
| POST `/integrations/google-drive/reconnect` | Intern | Begin new authorization; verify same subject or require explicit account switch |
| POST `/integrations/google-drive/disconnect` | Intern | Confirm disconnect; stop access and clear credentials |
| GET `/integrations/google-drive/storage` | Intern | Optional provider-reported quota/usage; unknown when unavailable |

Example status response (adapt envelope):

```json
{
  "success": true,
  "data": {
    "connected": true,
    "email": "intern@example.com",
    "provider": "GOOGLE_DRIVE",
    "status": "CONNECTED",
    "connectedAt": "2026-12-09T08:00:00Z",
    "previousAccounts": 1
  }
}
```

Never return tokens, internal folder IDs, raw provider file IDs or unrelated personal Drive information. Quota represents the provider's reported storage scope, not necessarily Ternskool usage. Do not assume a fixed 15 GB allowance.

### 6.2 Daily accomplishment and file APIs

| Method/path | Access/purpose |
|---|---|
| GET `/intern/accomplishments/calendar` | Own membership/date-range calendar; metadata only |
| GET `/intern/daily-reports/{id}` | Own report and ordered attachment metadata |
| POST `/intern/daily-reports` | Save/create private eligible daily record; no daily submission |
| PATCH `/intern/daily-reports/{id}` | Update owned editable record with expected version |
| POST `/intern/daily-reports/{id}/attachments` | Validated upload; derive provider, owner, date and destination server-side |
| GET `/files/{id}/preview` | Authorized private image bytes |
| GET `/files/{id}/download` | Authorized private file download |
| DELETE `/intern/daily-reports/{id}/attachments/{assetId}` | Remove eligible attachment; preserve referenced evidence |
| POST `/intern/weekly-reports/generate` | Existing generation endpoint with Drive/R2 retrieval |
| Existing weekly submit/review endpoints | Preserve current permissions, status and exact generated PDF binding |

If no persisted daily ID exists yet, first create a private draft using the existing report workflow, then attach files. A draft is not a submission. Handle cancellation/unsaved changes and orphan cleanup explicitly.

Example upload:

```http
POST /api/v1/intern/daily-reports/{id}/attachments
Content-Type: multipart/form-data; boundary=<browser-generated-boundary>
Idempotency-Key: <unique-operation-id>
```

Form field: `file` (validated JPEG/PNG/WebP bytes). When using browser `FormData`, let the browser set the multipart boundary.

```json
{
  "success": true,
  "data": {
    "id": "asset_001",
    "filename": "accomplishment_01.jpg",
    "storageProvider": "GOOGLE_DRIVE",
    "mimeType": "image/jpeg",
    "sizeBytes": 350000,
    "status": "AVAILABLE",
    "previewUrl": "/api/v1/files/asset_001/preview"
  }
}
```

### 6.3 Error mapping

| HTTP | Code | Expected frontend behavior |
|---|---|---|
| 401 | UNAUTHENTICATED | Existing login/session handling |
| 403 (or scoped 404) | FILE_ACCESS_DENIED | No file bytes or existence leakage |
| 409 | GOOGLE_DRIVE_NOT_CONNECTED | Connect prompt |
| 409 | GOOGLE_DRIVE_RECONNECT_REQUIRED | Reconnect prompt |
| 409 | REPORT_LOCKED | Refresh report, read-only view |
| 409 | FILE_CONTENT_MODIFIED | Replace or explicitly repair eligible attachment |
| 409 | IDEMPOTENCY_CONFLICT | Do not retry different data with same key |
| 409 | REPORT_VERSION_CONFLICT | Reload and reconcile changes |
| 404 | GOOGLE_DRIVE_FILE_MISSING | Unavailable placeholder; repair/retry |
| 413 | FILE_TOO_LARGE | Show size limit |
| 415 | INVALID_FILE_TYPE | Show accepted formats |
| 422 | ATTACHMENT_LIMIT_REACHED | Show remaining slots |
| 409 | GOOGLE_DRIVE_STORAGE_FULL | Free space/change eligible storage account through recovery flow |
| 429 | GOOGLE_DRIVE_RATE_LIMITED | Bounded retry, respect Retry-After when supplied |
| 503 | GOOGLE_DRIVE_UNAVAILABLE | Preserve text and provide retry |

Map actual Google response reasons, not only HTTP status. Never surface raw Google credentials, private IDs or unredacted provider errors. Distinguish transient quota/rate limits from exhausted user storage and revoked access.

## 7. Weekly accomplishment report integration (BE-17 extension)

- [ ] Keep the existing Monday–Sunday selection, configured timezone, eligible DTR rules and required-daily-entry validation.
- [ ] Require an active Drive connection for manual weekly submission. Reject the server-side request if disconnected; the UI prompts the intern to connect and requires an explicit retry after OAuth.
- [ ] When scheduled auto-submit finds no active Drive connection, skip without disabling the intern's auto-submit preference and notify the intern with a link to Accomplishment Reports.
- [ ] Load ordered saved daily report versions and associated attachments; read legacy R2 bytes via existing adapter and Drive bytes via the correct authorized connection.
- [ ] Verify each selected image's exact byte checksum, size and MIME; fail clearly with affected date and internal asset ID if missing, modified, inaccessible or unsupported. Never silently omit images.
- [ ] Embed actual validated bytes, not external links, in the PDF. Preserve the published classroom weekly format and existing report layout; provide a deterministic attachment section if the format has no image block, subject to the existing template rules. Test wrapping, page breaks, orientation and image sizes.
- [ ] Bind the generated file to exact source versions, verified checksums, effective DTR values and format version. Keep a generation ID, hash and status as supported by existing report schema.
- [ ] Use a fresh authoritative read and conditional submission to prevent accepting an outdated generated preview after a Ternskool-side source edit. Submit the same bytes the intern previewed, never silently regenerate during submit.
- [ ] An external Drive edit after successful generation cannot change the frozen PDF bytes. If existing policy requires sources to remain valid until submission, explicitly revalidate before submit and reject/regenerate on mismatch; never claim Drive and D1 are atomically locked.
- [ ] Persist the final PDF in private R2 and preserve all submitted versions under school retention policy. Verify authorized R2 retrieval before completing the submission state transition. Reconcile orphan PDF objects on failure.
- [ ] Instructor sees only the official weekly submission and its embedded images. Revoking Drive access or deleting original images must not affect historical submitted PDF availability.
- [ ] For queued PDF generation, recheck connection status, authorization, source versions and job idempotency at execution time; bound parallel fetches and retry transient failures. Use the existing synchronous path if it meets runtime limits; do not introduce queues unnecessarily.

```mermaid
flowchart TD
    A[Select week] --> B[Load required saved daily versions]
    B --> C[Resolve attachment metadata]
    C --> D{Provider}
    D -->|Drive| E[Fetch Drive bytes]
    D -->|R2| F[Fetch legacy bytes]
    E --> G[Verify integrity]
    F --> G
    G --> H{All selected files valid?}
    H -->|No| I[Show affected dates and repair actions]
    I --> B
    H -->|Yes| J[Generate PDF and snapshot]
    J --> K[Preview exact private PDF]
    K --> L[Explicit submit and version guard]
    L --> M[Preserve submitted PDF in R2]
    M --> N[Instructor review]
```

## 8. File lifecycle and disconnect behavior

| Situation | Required behavior |
|---|---|
| Remove draft attachment | Unlink eligible relationship; trash app-created Drive object only after confirming no live or retained reference requires it |
| Delete image directly in Drive | Mark missing/inaccessible when detected; do not falsely restore |
| Replace image directly in Drive | Mark modified on checksum mismatch; require explicit repair/new asset |
| Disconnect | Stop Drive access, clear credentials, retain metadata; never delete personal files |
| Reconnect same verified Google identity | Restore access to still-existing app-managed assets; verify each on demand |
| Switch to a different identity | Use the newly selected account for future uploads; preserve the previous account credential for its existing assets; never copy or relink old files |
| Delete source after weekly submission | Frozen R2 PDF remains available |
| Instructor requests revision | Allow eligible new attachment/version and new PDF; retain previous submitted PDF |
| Drive storage full | Do not connect a Google-reported full account; also block a failed upload only when Google confirms quota exhaustion. Offer account switching and preserve text and existing file links |
| Provider outage | Preserve text and existing D1 data; bounded retry; existing R2 PDFs still readable |
| Upload succeeds but report save fails | Reconcile or retain private draft; no false success or orphan exposure |
| Folder missing | Prepare replacement folder for future uploads; old missing assets remain missing |

Physical deletion is separate from unlinking. Respect retention, reference counts, current version locks, school policy and the user's Drive ownership. No automatic permanent deletion of unrelated Drive files. Do not run cleanup with an unrelated reconnected account.

---

# FE-16-R1 — Google Drive Connection UI and Daily Accomplishment Attachments

**Scope:** Accomplishment Reports, Accomplishment Calendar, Daily Accomplishment Editor, attachment previews, weekly generation and connection error handling; existing instructor weekly review integration.

**Standards:** Existing Ternskool UI tokens, Inter typography and current brand color (architecture baseline #004798 if still applicable), Next.js App Router, TypeScript, existing API client, responsive design and accessibility. Server-derived permissions and status; use real API responses, not mock success states.

**Summary:** Allow interns to connect their personal storage and manage images inside the existing accomplishment flow without opening Drive. Preserve all weekly review and submission behavior.

## 9. Frontend tasks and screen behavior

### 9.1 Intern Settings > Google Drive storage

Show the connection card in Intern Settings. When an intern selects an image in Accomplishment Reports while Drive is disconnected, show a card explaining how to connect or reconnect in Settings, and require the image to be selected again after authorization.

```text
Intern Settings > Google Drive storage
--------------------------------------------------
Google Drive                      Not connected
Connect Drive to upload images and submit weekly reports.
[Connect Google Drive]

Connected state:
Google Drive                      Connected
Account: intern@example.com
[Switch Google account] [Disconnect]
Reconnect-required state: [Reconnect Google Drive]
--------------------------------------------------
```

| Element | Behavior |
|---|---|
| Connect Google Drive | Show only when the intern has no connected account; POST connect and redirect to verified Google authorization URL |
| Connected email | Display verified identity, not editable text |
| Status | Loading, connected, disconnected, reconnect required, error |
| Switch Google account | Explicit account chooser; use the new account for future uploads and retain old account access for its existing images; do not copy files |
| Reconnect | Start consent flow for the same verified subject; use Switch Google account for a different identity |
| Disconnect | Confirm impact on future uploads and source-image access; official PDFs unaffected |
| Refresh status | Recheck safe server status; no uncontrolled polling |
| Storage quota | Reject connection only when Google confirms usage has reached the account limit; unknown quota does not block connection |

- [ ] Integrate real endpoints, display pending/disabled state and handle callback success, denied consent, expired challenge and errors.
- [ ] Return to Accomplishment Reports after success. Preserve ordinary login and existing saved report text.
- [ ] Explain that image bytes use the user's Google quota, while academic report content and official PDFs remain in Ternskool.
- [ ] After Google confirms that an upload failed because storage is full, show an actionable Switch Google account option. Do not infer quota from an unknown or unavailable quota response.
- [ ] Keep prior account credentials available for reading its existing files; new uploads use only the active account.

### 9.2 Accomplishment Calendar

- [ ] Preserve month navigation and eligible completed DTR selection, including valid weekend dates.
- [ ] Display No DTR, eligible/no report, saved, locked and attachment issue states using existing calendar conventions. Weekly submission status is separate; remove any individual daily approval interpretation.
- [ ] Show attachment counts or image indicator and known missing/modified/access-revoked warnings.
- [ ] Fetch calendar metadata only. Never load all images or query Drive per cell. Lazy-load actual previews on opening a report.
- [ ] Clicking eligible date opens existing editor; locked date opens read-only report; ineligible date cannot create a report. Server revalidates all actions.

### 9.3 Daily Accomplishment Editor

```text
Daily Accomplishment — December 9, 2026
DTR: 8 rendered hours (read only)
Task title: [________________________]
Activities: [________________________]
Attachments (2/5)  —  Google Drive
[Image 1] [Image 2] [+ Add images]
[Preview] [Remove] [Retry if failed]
[Cancel]                  [Save Accomplishment]
```

- [ ] Reuse task title, activities, auto-selected DTR/date and read-only rendered hours.
- [ ] Support file picker, mobile camera/gallery and desktop drag-and-drop. Show accepted formats, count and size limits before selection.
- [ ] Show local preview, optional compression progress, per-image upload progress or indeterminate state, verified success, Retry, Remove and full-size accessible modal.
- [ ] Bind upload operations to the persisted private draft/report. Retry same file with same idempotency key; replacing data uses a new operation key.
- [ ] If Drive is disconnected and image upload is requested, show Connect Google Drive prompt. Persist unsaved text safely through the authorization redirect (prefer existing server-side private draft); do not promise selected local file handles survive navigation. Ask user to reselect files if needed.
- [ ] Allow text-only save without Drive unless existing classroom policy requires attachments.
- [ ] Save only through the real daily report API; never send daily submission or approval actions.
- [ ] While uploads are pending, prevent a misleading complete-save state. Permit explicit text-only save when policy allows and the user removes/cancels unresolved attachments; explain what is saved.
- [ ] Show unsaved changes warning when navigating away. Cancel preserves existing saved data; handle temporary draft/attachment cleanup via backend lifecycle rather than deleting previously saved content.
- [ ] On version conflict, preserve unsaved inputs where possible, reload current data and let user reconcile. Locked reports have no edit/remove/upload action.

### 9.4 Attachment states

| State | UI behavior |
|---|---|
| Selected | Local preview, not yet saved |
| Compressing | Processing indicator |
| Uploading | Per-file progress; cancel if supported |
| Uploaded/available | Show verified success only after Drive upload + D1 persistence |
| Failed | Error reason, Retry and Remove |
| Missing | Unavailable placeholder; repair/retry |
| Modified | Warn original content changed; require eligible replacement |
| Access revoked | Reconnect prompt; preserve references |
| Locked | Read-only preview; no replacement/removal |

Avoid leaking private data through cached thumbnails or client logs; use authorized same-origin image endpoints, revoke local object URLs when no longer needed, and do not use an image optimizer that publishes or shared-caches authenticated image bytes.

### 9.5 Weekly report generation screen (FE-17 extension)

- [ ] Preserve existing week selection, required daily entries, missing entry prompts and weekly review statuses.
- [ ] For each date show title/summary, effective hours, attachment count and readiness/known issue state. Readiness is provisional until server verification.
- [ ] Show relevant connected-account state and list exact affected images/dates if provider validation fails. Offer retry/reconnect or open eligible daily editor to remove/replace image.
- [ ] Generate Weekly PDF invokes real generation endpoint. Show bounded loading/queued progress; avoid repeated submission on clicks or refresh. For queued jobs, use existing authorized job status mechanism.
- [ ] Display the exact generated PDF with actual embedded images. Preserve Preview, Download and Submit to Instructor buttons.
- [ ] If daily content, attachments, template or effective DTR values change under the existing snapshot policy, invalidate outdated preview and require regeneration.
- [ ] If the intern attempts submission while Drive is disconnected, show a card-style connect prompt; after OAuth, require the intern to return and retry submission manually.
- [ ] On submit, display confirmed success only after backend records submission; reflect locked/under-review state. Do not treat PDF generation as submission.
- [ ] Instructor revision allows eligible updates/new PDF; prior submitted version remains unchanged.

### 9.6 Instructor interface

- [ ] Preserve weekly submission queue, View PDF, Download PDF, approval and revision actions.
- [ ] Instructor receives final R2 PDF with embedded images through existing scoped permissions. No access to intern's personal Drive, no Drive consent or token exchange for instructor review.
- [ ] Do not add daily accomplishment review, daily approval or independent source-image browsing.
- [ ] Preserve owner/co-instructor VIEW_ONLY/EDIT permissions where implemented; no role expansion through this feature.

### 9.7 Responsive and accessible design

- [ ] Follow existing desktop, tablet and mobile styles; responsive image grids and touch-friendly controls.
- [ ] Reuse design tokens, shared buttons, dialogs, forms, toasts and mobile/tablet filter-popup conventions. No horizontal overflow at 360 px.
- [ ] Keyboard-accessible picker, preview modal focus trap/return focus, labelled controls and accessible upload progress/status announcements.
- [ ] Provide intentional loading, empty, failed, forbidden, stale and retry states. Preserve editor text on provider errors.

---

## 10. Security and privacy requirements (both issues)

| Control | Required implementation |
|---|---|
| Least privilege | Drive `drive.file` and minimal identity scopes; no full-Drive access |
| OAuth | One-time session-bound state, PKCE, validated callback, verified Google identity and scopes |
| Token protection | Encrypted refresh token, separate environment keys, key versioning, no client token exposure |
| File authorization | Fresh role/ownership/membership checks before provider requests |
| Upload security | Real type/signature, size/decode limits, safe names, no arbitrary URLs |
| Integrity | SHA-256 of actual bytes, immutable snapshot and conflict handling |
| Cache | Private/no-store; no shared CDN/optimizer caching of private content |
| Request protection | CSRF/origin, rate limits, bounded retries, idempotency |
| Audit | Connection, disconnection, upload, removal, provider errors, generation and meaningful access events |
| Admin | Redacted operations only; no academic mutations or personal Drive browsing |

- [ ] No OAuth tokens, authorization codes, encryption secrets, raw provider errors, image content or private URLs in logs or analytics.
- [ ] Never use Redis or a read replica's stale state as authority for ownership, revocation, editability or submission.
- [ ] Recheck authorization on every private download and queued operation. Avoid long-lived public or bearer download links.
- [ ] Use explicit application-managed file IDs and fixed API hosts to prevent IDOR and SSRF.
- [ ] Review data minimization and Google consent/retention rules. Explain personal Drive deletion risks; preserve official institutional PDFs independently.

## 11. Scalability and reliability (Architecture v2.0)

| Component | Integration requirement |
|---|---|
| Cloudflare edge / Workers | Stateless REST adapter; no process-local durable coordination assumptions |
| D1 | Indexed owner/provider/status and relationship queries; authoritative writes and revocation checks |
| D1 read replicas | Optional non-critical read paths; consistent/fresh reads for security and submission |
| Redis | Optional short-lived non-sensitive metadata/availability hints; no token or authorization authority |
| CDN | Public static assets only; explicit bypass for private image/PDF/API/OAuth routes |
| Cloudflare Queues | Conditional PDF jobs and upload reconciliation; idempotent consumers, bounded retry and dead-letter handling |
| Rate limits | Per-intern upload concurrency, request budget, provider quota handling |
| Monitoring | Latency, quota/rate-limit errors, connection/upload failures, reconciliation backlog and PDF failures |

- [ ] Calendar/dashboard query count must not scale with individual image retrieval; load metadata in bounded indexed queries.
- [ ] Bound concurrent image fetches and total decoded bytes during PDF generation. Test memory, CPU and request budgets with representative weekly images and permitted weekends.
- [ ] Apply timeouts and backoff with jitter; do not retry permanent invalid consent, storage-full or validation failures blindly. Honor retry guidance where supplied.
- [ ] Record redacted metrics and correlation IDs. Show unknown provider health when telemetry is unavailable or stale.
- [ ] Use existing queue/outbox/Cron mechanisms where appropriate. If synchronous rendering is not viable at expected capacity, enable the conditional queue design rather than increasing concurrency without bounds.
- [ ] Maintain service degradation: text-only editing and R2 weekly PDF access continue during Drive outages where policy permits.

## 12. Future Admin integration

Extend existing Admin System Health and Issue Tickets when those modules are implemented; this is not a prerequisite to core intern functionality.

- [ ] Show Drive/OAuth integration status with source and last checked time; UNKNOWN for unavailable/stale telemetry.
- [ ] Provide aggregate counts of connected accounts, reconnect-required states, upload failures, missing assets, rate limits, latency and PDF generation failures.
- [ ] Allow support categorization and redacted correlation IDs. Existing ticket flow handles technical issues and guides user reconnection/repair.
- [ ] No Admin token viewing, personal Drive browsing, attachment deletion/replacement, account impersonation, attendance mutation or report approval. Academic decisions remain with authorized instructor.

## 13. TDD and acceptance tests

Write a failing focused test first, implement minimum behavior, refactor, then run the relevant suite. Mock Google HTTP responses in automated tests; use a separate staging test OAuth client and dedicated consenting test Google accounts for live integration tests. Use actual D1/Workers-compatible integration tests for constraints and races. No live test results are claimed by this document.

| ID | Scenario | Expected result |
|---|---|---|
| GD-01 | Valid connection | Verified subject, scope and encrypted connection persisted |
| GD-02 | Consent denied | No new connection; login/text preserved |
| GD-03 | Invalid/replayed OAuth state | Reject without linking |
| GD-04 | Expired code | Safe error, restart connect |
| GD-05 | Expired access token | Refresh and retry within limits |
| GD-06 | Revoked refresh token | Reconnect required; no repeated blind retries |
| GD-07 | Concurrent folder creation | Single canonical active reference; reconcile remote duplicates |
| GD-08 | Valid JPEG upload | Drive bytes verified; D1 attachment available |
| GD-09 | Invalid file | Reject before provider write |
| GD-10 | Oversized image | Reject with size error |
| GD-11 | Attachment count exceeded | Reject including parallel reservations |
| GD-12 | Duplicate upload | Same asset returned; no duplicate attachment or unresolved duplicate object |
| GD-13 | Storage full | Actionable error, text preserved |
| GD-14 | Unauthorized preview | Denied before Drive request |
| GD-15 | Cross-intern file access | Denied without existence leakage |
| GD-16 | Deleted/inaccessible image | Unavailable status and repair action |
| GD-17 | Modified bytes | Integrity mismatch, no silent substitution |
| GD-18 | Disconnect | Application stops accessing Drive, files not deleted |
| GD-19 | Same-account reconnect | Existing still-accessible files work |
| GD-20 | Different account | Old assets not silently relinked |
| GD-21 | Weekly PDF with Drive images | Actual bytes embedded, correct format and order |
| GD-22 | Weekly PDF with legacy R2 images | Existing workflow works; mixed provider test also passes |
| GD-23 | Selected image missing | Generation blocked with date/asset-specific error |
| GD-24 | Source deletion after submit | Historical R2 PDF bytes/hash unchanged |
| GD-25 | Instructor opens weekly PDF | Scoped access without intern Drive credentials |
| GD-26 | Text-only save | Works without Drive when permitted |
| GD-27 | Provider outage | Bounded retry, no false success, existing records preserved |
| GD-28 | Concurrent upload limit | Enforced across Worker instances |
| GD-29 | Private image through CDN | No shared-cache exposure |
| GD-30 | Admin academic mutation | Denied |
| GD-31 | Drive write succeeds, D1 fails | Reconcile without duplicate attachment/object exposure |
| GD-32 | Staging configured with production OAuth | Environment/deployment guard blocks release |
| GD-33 | Mobile upload | Usable responsive UI, progress and retry |
| GD-34 | Disconnect during queued generation | No unauthorized further retrieval; safe failed/stale job |
| GD-35 | Daily report changes after generation | Stale preview cannot be submitted under snapshot rules |

Additional regression/edge acceptance:

| ID | Scenario | Expected result |
|---|---|---|
| GD-36 | Feature flag turned off after Drive uploads | Existing Drive reads and weekly generation still work |
| GD-37 | OAuth callback from wrong intern/environment | Rejected |
| GD-38 | Idempotency key reused with different payload | Conflict, no second write |
| GD-39 | Report locked while upload in flight | No unauthorized attachment finalization; reconcile orphan |
| GD-40 | Delete attachment still referenced by retained version | No unsafe physical deletion |
| GD-41 | Provider rate limit/timeout | Bounded retry and safe error; no false completed upload |
| GD-42 | Existing R2-only DB migration | Data retained, all old images and PDFs readable |
| GD-43 | PDF with maximum images/week | Renderer within validated resource budget or safe queue/error flow |
| GD-44 | OAuth redirect while editor contains unsaved text | Text preserved; prompt to reselect files if necessary |
| GD-45 | External image changed after preview | Frozen PDF cannot change; source revalidation policy enforced |
| GD-46 | Ordinary Google login after Drive disconnect | Existing login still works |

---
## 14. Migration and backward compatibility

Do not automatically transfer existing R2 images into personal Drive accounts. Follow the v2.0 expand-first migration and release policy.

1. Inspect actual schema, routes, asset references, versions, existing login flow and PDF renderer. Record current tests and data invariants.
2. Back up D1 and verify recovery evidence. Preserve R2 objects. Review migration against a populated test database and fresh database.
3. Add connection, folder and operation tables; add provider metadata to existing asset model. Backfill legacy assets as R2 without changing object references. If SQLite constraints require table rebuild, test foreign keys and data preservation explicitly.
4. Deploy both-provider-compatible read code with new Drive writes disabled. Verify legacy images, weekly PDFs, authentication and attendance still work.
5. Configure staging OAuth, secrets, callbacks and test accounts. Test Drive connection, upload, read, reconnect, disconnect, mixed-provider PDF and error scenarios.
6. Deploy compatible production code and migration with flag disabled. Validate health and compatibility before enabling new writes.
7. Enable for a limited cohort of eligible interns; monitor error rates, latency, orphan operations and PDF success. Expand only after acceptance gates pass.
8. If rollout fails, turn off new Drive writes and connections, retain both-provider reads and repair/reconcile using forward-compatible code. Rollback only to a version that understands Drive assets already created. Never restore an old D1 snapshot over newer attendance/submissions as a routine rollback.

| Existing data | Expected behavior |
|---|---|
| Attendance and rendered hours | Unchanged |
| Daily reports and versions | Retained |
| Historical R2 images | Retained and accessible through R2 adapter |
| Existing submitted PDFs | Immutable and accessible |
| New eligible images after enablement | Drive storage |
| Users and login sessions | Preserved where compatible |
| Other file categories | Existing storage policy unchanged |

## 15. CI/CD and deployment requirements

Use the existing Cloudflare deployment v1.2 runbook and Architecture v2.0 release policy. Do not create a competing deployment pipeline.

- [ ] Configure separate staging and production OAuth clients, callback URLs, encryption secrets, D1/R2 resources and test accounts. Check target/environment mapping before release; never use production credentials in PR jobs.
- [ ] Configure OAuth consent/publishing and verify callback URLs using staging before enabling production.
- [ ] Add mocked integration, authorization, versioning and compatibility tests to the existing GitHub Actions CI suite; run lint, type-check, relevant unit/integration tests and production build.
- [ ] Review additive migrations and run staging migrations before staging deployment. Test old and new code compatibility where a gradual rollout can mix versions.
- [ ] On approved merge, deploy staging automatically using existing CI/CD. Verify Drive flow, R2 legacy reads, mixed-provider PDF, instructor review, private cache headers, recovery and regression tests.
- [ ] Require manual production approval/release control and a reviewed migration/recovery plan. Preserve the staging-tested commit and release evidence.
- [ ] Deploy with `GOOGLE_DRIVE_ENABLED=false`, verify health, then enable controlled new writes after acceptance. The flag must not disable existing Drive reads; distinguish read compatibility from new upload routing.
- [ ] Monitor redacted provider failures and PDF generation success after enablement; establish rollback thresholds from observed staging/load-test results. Reconcile unresolved uploads before expanding rollout.
- [ ] Do not silently roll back to R2-only readers, reset D1, delete historical R2 content or revoke sessions unnecessarily.

## 16. Suggested repository structure

Adapt to actual paths; create files only when necessary. The existing folder layout, DTO conventions, and Worker adapter take precedence.

```text
src/
├── app/
│   ├── (intern)/
│   │   └── ... existing settings, calendar and weekly report screens
│   └── api/v1/
│       ├── integrations/google-drive/
│       │   ├── connect/route.ts
│       │   ├── callback/route.ts
│       │   ├── status/route.ts
│       │   ├── reconnect/route.ts
│       │   ├── disconnect/route.ts
│       │   └── storage/route.ts
│       ├── intern/daily-reports/[id]/attachments/
│       │   ├── route.ts
│       │   └── [assetId]/route.ts
│       ├── files/[id]/
│       │   ├── preview/route.ts
│       │   └── download/route.ts
│       └── intern/weekly-reports/generate/route.ts (extend)
├── features/
│   ├── settings/connected-storage/ (extend)
│   ├── accomplishments/ (extend calendar and editor)
│   └── weekly-reports/ (extend generation/readiness UI)
├── server/
│   ├── services/
│   │   ├── googleDriveAuth.ts
│   │   ├── googleDriveFolders.ts
│   │   ├── fileStorage/ (extend existing provider service)
│   │   │   ├── googleDrive.ts
│   │   │   └── r2.ts (reuse)
│   │   ├── uploadReconciliation.ts (reuse existing job mechanism)
│   │   └── reportRendering.ts (extend)
│   └── dal/ (extend typed D1 queries)
└── ... existing schema and environment validation

drizzle/                  # reviewed additive migrations
tests/                    # provider mocks, D1/Worker, E2E and regression tests
.github/workflows/        # extend existing CI, not a competing deployment workflow
docs/                     # this task and deployment runbook
```

## 17. Dependencies and sequential task distribution

### BE-16-R1 — Depends on

- BE-01: Cloudflare Worker and runtime foundation.
- BE-02: D1/Drizzle schema foundation and migration process.
- BE-03: Shared API contracts and security controls.
- BE-05: Existing authentication and Google OAuth foundation.
- BE-07 / BE-08: Classroom membership and permission rules.
- BE-10: Existing file storage and private download foundation.
- BE-13 and applicable revisions: Eligible attendance/DTR rules.
- BE-16: Private daily accomplishment storage and version rules.
- BE-17 and BE-17-T where implemented: Existing weekly PDF generation, format publishing and submission snapshot.

### FE-16-R1 — Depends on

- BE-16-R1: Verified API/schema/authorization contract and focused test results.
- FE-02 / FE-03: Design system, API client and feedback states.
- FE-05: Existing sign-in experience.
- FE-10: Existing upload and file preview components.
- FE-16: Existing accomplishment calendar and daily editor.
- FE-17 and FE-17-T where implemented: Existing weekly generation, submission and format UI.

### Execution order

| Order | Work item | Completion gate |
|---:|---|---|
| 1 | BE-16-R1 discovery and migration | Actual contracts mapped; legacy compatibility proven |
| 2 | BE-16-R1 OAuth, folders, storage and uploads | Connection/upload/read/security tests pass |
| 3 | BE-16-R1 weekly integration and lifecycle | Mixed provider PDFs and immutable history verified |
| 4 | FE-16-R1 connected storage and editor | Real API integration and responsive states |
| 5 | FE-16-R1 weekly and instructor regression | Generate/preview/submit/review works end to end |
| 6 | Extend Pair 22/23/24 release work | Audit, regression, staged migration and safe rollout |
| 7 | Future Admin work | Operational metrics and support without academic access |

Do not reopen or duplicate original pairs; apply necessary extensions to their existing modules. Affected Pair 21 work is limited to safe failure notifications/outbox integration where already needed. If the original weekly feature is incomplete, treat its contract as a dependency rather than implementing a separate weekly module.

## 18. Done when — acceptance criteria

### Backend issue (BE-16-R1)

- [ ] A consenting test intern can connect and reconnect the same Google identity; email/password and Google sign-in both retain existing login behavior.
- [ ] New daily image bytes are verified in the intern's own Google Drive, not R2; D1 contains only metadata/references for those images.
- [ ] Repeated/concurrent requests cannot produce conflicting connections, duplicate canonical folders or attachments above the configured limit. Uncertain external writes are reconciled.
- [ ] Authorized private preview/download succeeds; wrong user, wrong class, locked mutation and Admin academic access fail without exposing provider credentials.
- [ ] Legacy R2 assets and existing submitted PDFs remain accessible after migration; unrelated R2 categories are unchanged.
- [ ] Weekly PDF with both Drive and R2 images is generated with embedded bytes and correct snapshot. Missing/modified/inaccessible selected files produce actionable failures.
- [ ] Explicit submit preserves the exact previewed PDF in R2; later source deletion, account disconnection or template changes do not alter it. Stale Ternskool previews are rejected according to snapshot policy.
- [ ] File lifecycle, idempotency, quota/outage handling, revocation and provider-specific authorization are verified.
- [ ] Fresh and populated D1 migrations and relevant test/build commands pass in the actual runtime. No secrets are committed or logged.

### Frontend issue (FE-16-R1)

- [ ] Intern Settings shows connect only while no account is connected, plus verified status, reconnect, switch and disconnect controls. The Accomplishment Report editor prompts disconnected interns when they select an image.
- [ ] Weekly manual submission requires Drive; disconnected attempts show a connect prompt and require a manual retry after OAuth. Scheduled auto-submit skips and notifies without disabling the preference.
- [ ] A confirmed storage-full upload failure offers account switching; old-account images remain readable and future uploads use the new account.
- [ ] Intern can select eligible dates, enter text, upload images from mobile/desktop, view them after reload, retry/remove eligible attachments and save privately.
- [ ] Text-only editing works without Drive where permitted; consent redirect and provider failures do not discard saved/draft text.
- [ ] Calendar uses metadata and lazy previews; displays accurate states without daily submission or approval actions.
- [ ] Weekly flow displays attachment readiness and failures, generates exact PDF, previews/downloads and submits separately; instructor can review without Drive access.
- [ ] Locked and stale states match server decisions. Existing design, responsive layouts and accessibility conventions are maintained.
- [ ] Relevant lint/type-check/tests/build and end-to-end staging checks are executed and observed; no fabricated test claims.

### Pair completion and handoff

- [ ] Both backend and frontend criteria pass with documented evidence.
- [ ] Handoff lists actual changed files, migrations, API contracts and examples, reused modules, commands/results, known limitations and rollback procedures.
- [ ] Feature remains disabled until staging integration, security and compatibility gates pass; production enablement is a separate approved release.
- [ ] Record any outstanding policy decisions (attachment requirement, upload/retention limits, external source revalidation policy, consent and school privacy rules) before production enablement.

## 19. Reference documentation for implementers

The following official Google documentation is supplied as implementation reference; verify current requirements and account configuration before production:

- Drive API authorization scopes: https://developers.google.com/workspace/drive/api/guides/api-specific-auth
- OAuth 2.0 for web server applications: https://developers.google.com/identity/protocols/oauth2/web-server
- Drive upload guide: https://developers.google.com/workspace/drive/api/guides/manage-uploads
- Drive download guide: https://developers.google.com/workspace/drive/api/guides/manage-downloads
- Drive error handling: https://developers.google.com/workspace/drive/api/guides/handle-errors
- Google API Services User Data Policy: https://developers.google.com/terms/api-services-user-data-policy

**Final implementation instruction:** Keep this revision limited to daily accomplishment image storage and required integration changes. Do not replace academic records, weekly R2 archival, attendance rules, or the existing CI/CD architecture. This file is a task specification for implementation, not deployed code or verified migration output.
