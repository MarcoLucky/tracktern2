TrackTern Implementation Standards
Version 1.8 — 28 November 2026

This file retains the supplied Sections 8.4–17 and Appendices A–D (excerpt from the architecture specification) and aligns them with System Architecture Design v1.8 and architecture.md. Pair 13 is reported complete. Revision requirements are planned work, not claims of implementation. Keep existing repository conventions and verified runtime behavior. For existing implementation-specific authentication, OTP, session lifetime, attendance undo and duration rules, follow the supplied architecture.md and actual verified repository contract rather than older general examples in this excerpt. Public registration does not require instructor approval; password-based registration still follows the email-verification account-creation flow in architecture.md.

The supplied excerpt began mid-endpoint; the preceding correction-rejection endpoint is POST /api/v1/corrections/{requestId}/reject (owning Instructor; reject and store feedback).
8.4 Classroom, requirement, and announcement endpoints
METHOD + PATH ACCESS PURPOSE
GET /api/v1/intern/classrooms Intern
List own current/historical
classroom memberships.
POST /api/v1/classroommemberships/join Intern Join with classroom invitation code.
GET
/api/v1/classrooms/{classroomId}/int
ern-view
Enrolled Intern Read class information, own class
data, and permitted tabs.
GET /api/v1/instructor/classrooms Instructor List own classrooms.
POST /api/v1/instructor/classrooms Instructor
Create classroom and generate
invite code.
PATCH
/api/v1/instructor/classrooms/{classr
oomId}
Owning Instructor Update class metadata/settings.
POST
/api/v1/instructor/classrooms/{classr
oomId}/invite-code/rotate
Owning Instructor Regenerate invite code.
GET
/api/v1/instructor/classrooms/{classr
oomId}/interns
Owning Instructor Read class roster and progress.
POST
/api/v1/instructor/classrooms/{classr
oomId}/requirements
Owning Instructor Create requirement.
GET /api/v1/intern/requirements Enrolled Intern List current classroom
requirements.
POST
/api/v1/requirements/{requirementI
d}/submissions
Enrolled Intern Submit requirement files and
comment.
GET
/api/v1/instructor/requirements/{re
quirementId}/submissions
Owning Instructor Review submissions.
POST
/api/v1/submissions/{submissionId}/
review
Owning Instructor Accept a submitted version or request revision
for a submitted or accepted version with feedback.
POST
/api/v1/instructor/requirements/{requirementId}/
submissions/approve-all
Owning Instructor Accept all pending submissions for the
requirement, across all pages.
GET
/api/v1/instructor/requirements/{requirementId}/
submissions/download-all
Owning Instructor Stream a private ZIP containing the latest submitted files
for each Intern.
METHOD + PATH ACCESS PURPOSE
POST
/api/v1/instructor/classrooms/{classr
oomId}/announcements
Owning Instructor Create announcement.
GET /api/v1/intern/announcements Enrolled Intern Read active class announcements.
GET /api/v1/intern/dashboard Intern Return the authenticated Intern’s
rendered-hour summary, recent
DTR, reports, announcements, and
due-soon requirements.
GET /api/v1/instructor/dashboard Instructor Return KPI aggregates, currently
timed-in Interns, and managed
classrooms for the authenticated
Instructor only.
8.5 Accomplishment, progress, and evaluation endpoints
METHOD + PATH ACCESS PURPOSE
GET
/api/v1/intern/accomplishments/cale
ndar?month=YYYY-MM
Intern
Return No DTR, Open/ineligible, DTR only,
Saved and Included cells from the Intern's
own DTRs and weekly snapshots.
GET
/api/v1/intern/accomplishments/{report
Id}
Owning Intern
Read the saved daily record and its
read-only version history.
POST
/api/v1/intern/accomplishments Intern
Save a private daily record tied to the
Intern's eligible closed DTR.
PATCH
/api/v1/intern/accomplishments/{re
portId}
Owning Intern
Save a new immutable version using
expectedVersion; enforce weekly locks.
GET
/api/v1/instructor/classrooms/{classr
oomId}/accomplishments
Owning Instructor
List weekly reports only; never return
private daily content.
POST
/api/v1/intern/accomplishments/{re
portId}/submit
Retired
Return 410 DAILY_SUBMISSION_RETIRED;
no writes.
Legacy instructor daily review routes Retired
Return 410 DAILY_SUBMISSION_RETIRED;
no writes or notifications.
POST /api/v1/intern/weeklyreports/generate Intern
Generate weekly report PDF
snapshot.
POST /api/v1/intern/weeklyreports/{weeklyReportId}/submit Owning Intern Submit weekly report.
POST
/api/v1/weekly-reports/{weeklyRepo
rtId}/review
Owning Instructor Approve or request revision with
feedback.
METHOD + PATH ACCESS PURPOSE
GET /api/v1/intern/progress Intern Read totals and progress data.
GET
/api/v1/intern/progress/export.pdf Intern Generate/download PDF DTR report.
GET
/api/v1/instructor/classrooms/{classr
oomId}/evaluations
Owning Instructor List grades/evaluations.
POST
/api/v1/instructor/classrooms/{classr
oomId}/interns/{internUserId}/
evaluation
Owning Instructor Create evaluation; server rechecks
hours gate.
PATCH
/api/v1/evaluations/{evaluationId} Owning Instructor Update evaluation with audit trail.
8.6 File upload endpoints
METHOD + PATH ACCESS PURPOSE
POST /api/v1/files/upload-intents Authenticated
Authorize a specific upload and
return a short-lived signed upload
URL.
POST /api/v1/files/complete Authenticated Verify object metadata and create
file asset record.
GET /api/v1/files/{fileId}/download Authorized owner/class member Issue short-lived authorized
download or stream private file.
DELETE /api/v1/files/{fileId} Authorized owner / policy Mark file for deletion when not
referenced by submitted evidence.
8.7 Pagination, filtering, and caching
- Use page and pageSize for simple small lists; cap pageSize server-side. Instructor Currently Timed In uses 5
  rows per page. Use cursor pagination for long attendance/report history if offset becomes slow.
- Allow-list sort fields. Never interpolate arbitrary sort names or filters into SQL.
- Private responses use Cache-Control: no-store unless a reviewed cache policy explicitly permits caching.
- Return meta.pagination with page, pageSize, total, and totalPages where applicable.
- Cache public weather data and static public content only; do not cache intern-specific or instructor-specific data
  in a shared cache.
9. Frontend architecture and standards
9.1 Framework and rendering
- Use Next.js App Router with TypeScript. Use Server Components by default for pages and layouts.
- Use Client Components only when interaction requires event handlers, browser APIs, live clock updates,
  calendar controls, dialogs, file pickers, or local form state.
- Keep database clients, JWT signing keys, Resend, OAuth secrets, and object-storage credentials in server-only
  modules.
- Do not import server modules into Client Components. Share only DTO types and validation-safe types across
  the boundary.
- Use route groups for (public), (intern), and (instructor) without changing URL paths.
9.2 File and component naming
ITEM STANDARD EXAMPLE
React component files PascalCase .tsx InternDashboard.tsx,
DtrHistoryTable.tsx
Component names Match the file name function InternDashboard()
Non-component modules camelCase .ts attendanceApi.ts, formatDate.ts
Folders and route segments lowercase kebab-case accomplishment-reports/,
classroom-settings/
Types and interfaces PascalCase InternProfileDto,
CreateReportInput
Constants/enums PascalCase enum;
UPPER_SNAKE_CASE constants
AttendanceStatus,
MAX_UPLOAD_BYTES
CSS / styling
Use existing project styling
convention; avoid duplicate styling
systems
One shared button style, not pagespecific copies.
Tests Mirror feature/module name attendanceService.test.ts,
DtrPage.test.tsx
9.3 Reusable UI standards
- Build shared UI primitives first: Button, Input, Select, Textarea, Dialog, Modal, Card, Table, Pagination,
  StatusBadge, FileUpload, Calendar, Skeleton, EmptyState, ErrorState, ConfirmDialog, Toast.
- Use #004798 as the shared brand blue through the global color tokens and existing blue utility classes; do not
  introduce page-specific blue values. Keep semantic status colors separate from the brand palette.
- Avoid decorative microcopy such as eyebrow labels, tiny uppercase headers, module/access/phase captions, and
  small helper badges. Use the page heading and readable body copy for context; keep only essential status, data,
  validation, and accessibility text.
- Use a single EmptyState component with title, explanation, optional icon, and one primary action. Empty states
  must explain what is missing and how to create the first record.
- Use consistent status labels and visual colors for DTR, report, correction, and requirement statuses. Do not
  derive status from color alone; include text.
- Use fully opaque semantic fills and contrasting text for all StatusBadge variants; avoid pale or translucent
  status backgrounds.
- Tables require loading, empty, error, pagination, and mobile overflow behavior.
- Forms show field-level validation errors and disable duplicate submits while pending. Keep confirmation for
  irreversible or review actions.
- All interactive controls must support keyboard focus, meaningful labels, and readable contrast.
9.4 Data-fetching standards
- Server Components call the service/DAL directly for initial page data. Client Components call typed API
  wrappers that target Route Handlers.
- Do not make a client-side request to a public API merely to obtain data the server already has while rendering
  the same page.
- Keep request/response DTOs separate from Drizzle schema/table types.
- Display timestamps in the configured campus timezone. Treat API timestamps as ISO 8601 with timezone.
- Use the shared date formatter for user-visible dates across pages: Nov 19, 2026. For timestamps, keep
  the same date format and append the localized time.
- Use optimistic updates only for low-risk UI state. Attendance, report submission, correction approval, and
  grading require server confirmation.
9.5 Empty-state specification by page
PAGE EMPTY STATE REQUIRED
Intern Dashboard Each widget has its own empty state: no class, no DTR,
no reports, no announcements, no due-soon tasks.
My Class
No membership: show classroom-code form and join
instructions; no data inside individual tabs gets its own
empty state.
DTR
No class: show join-class message; no attendance: show
no records; no correction requests: show no pending
requests.
Accomplishment Reports No class: join class; no DTR: show no eligible dates; no
weekly reports: show create/generate guidance.
Requirements
No class: join class; no requirements: instructor has not
posted requirements; no template: omit download
action.
Progress
No class/no DTR: explain that records will appear after
attendance is recorded; disable PDF export.
Instructor Dashboard
No classrooms: create first classroom; no currently
timed-in: show none currently timed in; no pending
actions: show no pending reviews.
Instructor Classrooms No classrooms: show create classroom action; empty
roster: show share invitation-code instructions.
Instructor Requirements No submissions: show no submissions yet.
Instructor Corrections No pending corrections: show no requests awaiting
review.
PAGE EMPTY STATE REQUIRED
Grades & Evaluation No eligible interns: display target-hours requirement
and each intern’s remaining hours.
10. Backend architecture and standards
10.1 Route Handler rules
- Use Next.js App Router Route Handlers under src/app/api/v1/**/route.ts.
- Route Handler responsibilities: parse request, authenticate, validate, call service, map response, attach request
  ID/security headers.
- Use Zod (or one selected schema library) for body, query, and path validation. Validation must happen on the
  server even when the frontend also validates.
- Keep handlers thin. Business rules belong in application services; database queries belong behind the
  DAL/repository boundary.
- Return correct HTTP status codes: 200/201 success, 204 no content, 400 invalid request, 401 unauthenticated, 403
  unauthorized, 404 not found, 409 business conflict, 422 semantic validation when useful, 429 rate limit, 500
  unexpected.
- Do not return raw ORM objects; map to explicit DTOs.
10.2 Service-layer rules
- One service function per meaningful business action, not one generic service for an entire page.
- Service functions take typed, validated input and an explicit authenticated actor context.
- Service functions own policy checks such as membership weekend eligibility, classroom geofence eligibility, one-DTR-per-day, one-report-per-DTR, targethours gate, deadline, and status transitions.
- Use D1 batch() for supported multi-row atomic workflows. Protect concurrency with UNIQUE/CHECK constraints
  and conditional updates such as WHERE status = 'PENDING'; do not assume SELECT FOR UPDATE or PostgreSQL
  row-lock semantics.
- Services must be idempotent where clients may retry (upload completion, email retries, scheduled reminders,
  submission requests).
- Throw typed domain errors; convert them to stable API error codes at the transport layer.
10.3 DAL and repository rules
- Use a centralized DAL to resolve session, role, and ownership for protected reads.
- Mark sensitive server modules with server-only where supported so they cannot be accidentally imported into
  the client bundle.
- Select only fields the caller needs. Use DTO mapping to prevent accidental exposure.
- Scope queries in SQL/ORM itself (e.g. where instructorUserId = actor.id), not by fetching a broad result and
  filtering after.
- Use D1 batch() where multiple statements must commit or roll back together for attendance, user creation,
  correction approval, report submission, and evaluation.
- Keep reviewed SQL migrations in source control. Generate with Drizzle Kit or Wrangler, inspect the SQL, and
  apply with Wrangler D1 migrations; never reset or push schema changes directly to production.
10.4 Backend naming and file standards
ITEM STANDARD EXAMPLE
Route files route.ts in resource folder
app/api/v1/attendance/ [attendanceId]/correction-requests/ route.ts
Service modules camelCase by domain attendanceService.ts,
classroomService.ts
Functions verb + subject createInternAccount(),
approveDtrCorrection()
Database tables plural snake_case attendance_records,
weekly_report_items
Database columns snake_case attendance_date, target_minutes
Foreign keys referenced singular concept + _id classroom_id, intern_user_id
API paths plural kebab-case resource paths /api/v1/weekly-reports
JSON fields camelCase timeInAt, renderedHours,
internCode
Enums UPPER_SNAKE_CASE values NEEDS_REVISION,
CORRECTION_PENDING
10.5 Validation matrix
WORKFLOW SERVER VALIDATION
Intern registration
Name lengths, normalized valid email, password policy,
confirm password match, role fixed to INTERN, email
uniqueness, intern ID generation.
Instructor onboarding
Allow-listed INSTRUCTOR role selected at public signup,
valid name/email/password, normalized email
uniqueness, email-verification policy, immutable role;
no invitation or approval check.
QDTR
Five numeric ID characters, second-factor challenge,
challenge not expired/used, active membership,
campus-local date and membership weekend permission, classroom location policy (when enabled), allowed action state.
Join classroom
Authenticated INTERN, valid non-expired code,
classroom active, no duplicate membership, one active
membership v1.
WORKFLOW SERVER VALIDATION
Daily report
Report belongs to caller, DTR closed, report date
derived from DTR, title/activities valid, one per DTR, file
authorization.
Weekly report
Week belongs to membership, local week boundaries,
daily report ownership (including valid weekend DTR), correct published weekly format or default, immutable report/template snapshot integrity, no duplicate week.
Requirement submission
Requirement belongs to caller’s active class, deadline
policy, file ownership/scan/size/MIME, valid status
transition.
Correction approval
Instructor owns the class, request is still PENDING,
requested times are valid under original attendance date and historical policy, original location evidence is preserved, and the D1 update uses a
conditional state transition; no PostgreSQL row lock
semantics.
Evaluation Instructor owns class, intern is enrolled, accepted hours
= target, grade scale valid.
Account changes Authenticated owner, recent reauthentication/OTP,
email uniqueness, challenge unexpired and unused.

11. Security and privacy architecture
11.1 JWT session design
Required implementation pattern
JWT is a signed session credential, not a replacement for authorization. Store it only in a server-set cookie with
HttpOnly, Secure (production), SameSite=Lax or Strict, Path=/, and an explicit expiry. Never store JWTs in
localStorage or sessionStorage.
- Use a reviewed JWT library (e.g. jose) or an established auth library; do not write cryptography manually.
- JWT claims should be minimal: sub user ID, sid session ID, jti, iss, aud, iat, exp, and optionally role for
  fast routing. The database remains authoritative for current role/status.
- Recommended token lifetime: short rolling lifetime (for example 15-30 minutes) with an absolute session
  lifetime configured by the application. Align cookie expiry and database session expiry.
- Keep an auth_sessions row with hashed token identifier/verifier, user ID, issued/last-seen/expiry/revocation
  fields. Check that session is active for protected operations.
- Rotate session after login, password reset, email change, privilege change, and other sensitive reauthentication
  events.
- Logout revokes the database session and expires the cookie; deleting only the browser cookie is insufficient to
  invalidate a copied token.
- All production traffic uses HTTPS. Use HSTS once the production domain is stable.
11.2 Password and OTP rules
CONTROL STANDARD
Password storage
Argon2id or a maintained password-hashing library
with safe parameters; never plaintext or reversible
encryption.
Password policy
Require a reasonable minimum length and block
common/compromised passwords. Do not rely on
obscure composition rules alone.
OTP size and expiry Use 8 digits where usability permits; expire in 10
minutes; one-time use.
OTP storage
Store HMAC/hash using a server-only pepper/key;
never log or store raw OTP.
OTP limits
Maximum 5 attempts per challenge, resend cooldown
(e.g. 60 seconds), and hourly/IP/account rate limits.
Tune with real abuse testing.
Reset response
Generic “If an account exists, we sent instructions”
response to avoid account enumeration.
After reset Consume challenge, update password, revoke existing
sessions, and notify account owner via email.
11.3 Google OAuth rules
- Use the official Google OAuth flow through an established integration. Validate state/nonce and callback URL.
- Only accept provider email as verified when Google reports it verified.
- Google OAuth must follow the same public role-selection rule as password registration for a new account. It
  must not allow an existing account to switch between INTERN and INSTRUCTOR.
- Do not automatically merge separate accounts solely because email strings match; require an authenticated
  account-link flow.
- Request only the scopes needed for sign-in. Do not request access to Gmail, Drive, or unrelated Google data.
11.4 File security
- Allow-list extensions and MIME types per upload category; verify actual file signature where possible.
- Set maximum file size and maximum number of files; configure values with the school before launch.
- Upload to private storage using short-lived signed URLs and unpredictable object keys.
- Check object owner, storage key prefix, size, MIME, and checksum on completion; do not trust filename or client
  MIME alone.
- Scan files for malware when the selected storage/platform supports it; quarantine unscanned or failed files.
- Serve downloads only after authorization and with a short-lived signed URL or server stream; set safe contentdisposition and content-type.
- Do not use user-provided file names as storage paths. Store sanitized display names separately.
11.5 Web application controls
- Protect against CSRF for cookie-authenticated mutations using SameSite cookie settings plus Origin/Referer
  checks or a CSRF token strategy.
- Escape user content by default; sanitize allowed rich text.
- Use parameterized queries/ORM; never concatenate user input into SQL.
- Rate-limit login, OTP, public QDTR, classroom-code checks, file upload intent, and expensive PDF generation.
- Use security headers including Content-Security-Policy, X-Content-Type-Options, Referrer-Policy, and frameancestors policy.
- Log security-relevant outcomes but mask emails/IDs where practical and never log passwords, OTP values,
  JWTs, signed file URLs, or secrets.
- Return 404 for resources that do not belong to a user when revealing existence would create an IDOR leak.
11.6 Audit and privacy
- Audit account changes, classroom ownership/settings, invite-code rotation, attendance creation/time-out, DTR
  correction decisions, requirement reviews, report submission/review, and evaluations.
- Audit records identify actor, action, entity, timestamp, request ID, and minimal metadata.
- Define retention and deletion policy for user profiles, attendance evidence, uploaded reports, and audit logs
  with the school before production.
- Do not delete required OJT evidence when a classroom is archived. Use retention-aware soft archive and
  controlled export/deletion workflows.
12. Integrations and supporting services
12.1 Resend email service
- Initialize Resend once in a server-only integration module; API key is an environment secret.
- Centralize email templates: registration verification, OTP/password reset, email change confirmation, welcome,
  requirement due soon, announcement, correction outcome, report feedback, and evaluation notification.
- Email delivery failure must not silently lose a critical state change. Store an email delivery log and retry
  transient provider failures through an idempotent outbox/scheduled process.
- Verify sending domain before production; define a stable From address and Reply-To.
- Never include raw OTPs in logs, analytics, or error payloads.
12.2 Weather provider
- Weather is presentation-only context on QDTR and is not used to accept, reject, or prove attendance.
- Read weather location from a configured campus setting; weather must not request user geolocation. Event-based attendance geolocation is a separate policy, never derived from weather.
- Call weather API from server adapter, cache for 10-30 minutes, and return a minimal DTO.
- If provider is unavailable or rate-limited, show a neutral fallback background. Attendance continues normally.
12.3 Object storage
- Use a private Cloudflare R2 bucket for file bytes. R2 is private by default; do not enable public bucket access for
  student submissions or OJT evidence.
- Use separate prefixes/categories for profile images, classroom images, templates, submissions, daily report
  attachments, classroom document-format logos, weekly PDFs, and progress/monthly DTR exports.
- Keep object keys opaque; do not expose bucket internals in public DTOs.
- Set lifecycle policies for temporary exports and abandoned upload intents. Retain submitted evidence according
  to school policy.
12.4 Scheduled jobs and reminders
JOB SCHEDULE / TRIGGER BEHAVIOR
Due-soon reminders Daily at campus morning time
Find requirements whose deadline
falls within configured reminder
window; create notification/email
once per user/requirement/window.
Pending correction reminders Daily or configured cadence
Notify instructor of pending
requests; avoid sending repeat
emails for already-notified records.
Report feedback notification On instructor review
Notify intern when daily/weekly
report is approved or needs
revision.
OTP cleanup Hourly
Delete or mark expired challenges
after retention window; do not log
OTP values.
Session cleanup Daily
Mark expired sessions and remove
old revoked rows according to
retention policy.
Email retry Every few minutes
Retry transient failed email delivery
using idempotency key; cap
attempts and surface terminal
failures.
Abandoned file cleanup Daily Remove unreferenced, expired
upload objects after grace period.
Use Cloudflare Cron Triggers and a Worker scheduled() handler for reminders, email retries, expiry cleanup, and maintenance. Cron
schedules execute in UTC; jobs must be idempotent and must not depend on a browser being open.
13. Deployment and environment architecture
13.1 Environment progression
ENVIRONMENT PURPOSE RULES
Local development
Developer machine with Wrangler
local D1 state and local R2
simulation.
Use .dev.vars / local-only secrets
and local bindings; use local D1 and
R2 emulation. Never point local
development at production D1/R2 or
copy production data into
unprotected local files.
ENVIRONMENT PURPOSE RULES
Staging
Separate staging D1 database, R2
bucket, Worker environment, email
sender, OAuth callback, and JWT
secrets.
Run reviewed migrations and
feature smoke tests before
promoting to production.
Production Cloudflare Workers + production D1
- private R2.
  HTTPS only, least-privilege secrets,
  D1 recovery/export plan, R2
  lifecycle/versioning decision,
  alerting, verified Resend sender,
  and reviewed migration process.
13.2 Environment variables
App
NODE_ENV=
NEXT_PUBLIC_APP_URL=
APP_TIMEZONE=Asia/Manila
Cloudflare D1 (database is a Worker binding, not a connection URL)
D1_DATABASE_NAME=tracktern-dev # project metadata; D1 is attached as a Worker binding named DB
No DATABASE_URL or PostgreSQL connection pool is used by the Worker
Auth / JWT
AUTH_SECRET=
JWT_ISSUER=
JWT_AUDIENCE=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_CALLBACK_URL=
Resend
RESEND_API_KEY=
EMAIL_FROM=
Cloudflare R2 binding (configured in Worker project config; not exposed to browser)
R2_BUCKET_NAME=tracktern-files-dev
R2 binding name, e.g. FILES; actual binding is injected by the Worker runtime
Use separate dev / staging / production buckets
No R2 access key is needed for in-Worker R2 binding operations
Use scoped S3 credentials only for a separate signed-URL integration, if adopted
Weather / Worker Cron Triggers
WEATHER_API_BASE_URL=
WEATHER_API_KEY= # only if selected provider needs a key
CRON_JOB_SECRET= # only for any external webhook-triggered job; Cron Triggers use Worker scheduling
Optional caching / monitoring
Do not add Redis by default; use D1 for durable app records and optional Worker/KV caching only for non-sensitive data
ERROR_TRACKING_DSN=
Only variables prefixed with NEXT_PUBLIC_ may be included in the browser bundle, and only when the value is intentionally
public. Never prefix secrets with NEXT_PUBLIC_.
13.3 Release and database migration flow
1. Merge reviewed code to the release branch.
2. CI runs lint, type-check, unit tests, integration tests, and production build.
3. Confirm a current D1 Time Travel recovery point or export before risky migrations; confirm R2 evidenceretention/versioning policy as well.
4. Apply reviewed SQL migrations to the target D1 database with wrangler d1 migrations apply <database-name> -- remote; never use a local reset or development database against production.
5. Deploy the Next.js-on-Workers application using the selected adapter CLI (vinext cf deploy when applicable);
   verify health, auth, D1, Resend, private R2 upload/download, QDTR, Cron Triggers, and PDF export.
6. Monitor errors and query performance. Roll back application code when safe; apply forward database fixes
   when a migration cannot be reversed without data loss.
13.4 Backup and recovery
- Use D1 Time Travel and/or regular SQL exports according to the selected Cloudflare plan; test point-in-time
  restore/export recovery in a non-production environment.
- Define recovery point objective (RPO) and recovery time objective (RTO) with the school; document owner and
  escalation path.
- Back up object storage or enable versioning/lifecycle protection for submitted OJT evidence. Database backup
  without corresponding file backup is incomplete.
- Keep migration files and deployment configuration in version control.
- Run a restore drill before the system is used for an official OJT term.
14. Sequential issue order and completion gate
The detailed implementation backlog is in Section 5. Complete each backend issue before its matching frontend
issue, then proceed to the next pair. The order is BE-01 -> FE-01 -> BE-02 -> FE-02 and continues through BE-24 ->
FE-24, with BE-13-R1/FE-13-R1 and BE-13-R2/FE-13-R2 immediately after completed Pair 13 and BE-17-T/FE-17-T immediately before Pair 17. Keep original IDs (54 planned issues including the six additions); amend later pairs in place. There are no separate page-by-page module phases; each pair delivers one coherent business workflow
across the Worker/D1 contract and the user interface.
Pair completion rule
- Backend issue completion requires the D1 migration/schema changes (when needed), Worker
  endpoints/services, server-side validation, role and ownership checks, safe response DTOs, and focused tests to
  pass.
- Frontend issue completion requires integration with the matching real backend contract, accessible responsive
  UI, loading/empty/error/success states, and relevant browser tests.
- A pair is complete only after the integration flow works end-to-end and both issue Done When lists are verified.
- A later pair may be started only when its Depends on items are complete or an explicit interface contract has
  been agreed and recorded. Do not silently mock a missing dependency.
- The final pair includes production deployment, smoke tests, recovery/monitoring verification, user guides,
  developer runbooks, and project handover.
15. Testing and acceptance checklist
15.1 Critical business-rule tests
AREA MUST-PASS TESTS
Intern ID
Always exactly 5 numeric characters; uniqueness
under concurrent account creation; leading zero
retained; immutable to user.
AREA MUST-PASS TESTS
Role security
Intern cannot access instructor API; Instructor cannot
access another instructor’s classroom; public caller
cannot access private data.
QDTR
Valid weekday time-in succeeds; Saturday/Sunday rejected for disabled memberships and allowed for enabled memberships subject to other rules; ID-only is insufficient; duplicate time-in rejected; time-out without open entry rejected; challenge replay rejected. Required location checks pass only for eligible locked pins; missing, inaccurate or out-of-range coordinates fail closed.
Time calculation
Server time is authoritative; incomplete rows excluded;
accepted corrections change effective duration;
timezone display consistent.
Class membership
Invalid code rejected; duplicate join rejected; archived
class cannot be joined; intern sees only enrolled class
records.
Daily reports
No DTR date cannot be selected; report linked to correct
DTR; one report per DTR; revision/resubmission
preserves history.
Weekly reports
Monday–Sunday boundaries correct, including valid weekend reports; PDF uses the published weekly format or default and expected source records; duplicate weekly report prevented; source and format snapshot versions retained. Monthly DTR uses selected local month, canonical hours and its independent format.
Requirements/files
Unauthorized download denied; bad MIME/oversize
rejected; expired URLs fail; submission status and
feedback visible to correct parties.
Corrections
Pending request preserves original; only owner
instructor can review; duplicate review rejected;
approval is atomic.
Evaluation
Target-hours gate checked server-side; exact target
qualifies; below target rejected; only class owner can
evaluate.
OTP/session
OTP expires and is single-use; attempts limited; reset
revokes sessions; logout invalidates session; no token in
localStorage.
Email/notifications
Provider failures are logged and retried safely;
duplicate scheduler execution does not duplicate
notices.
15.2 Test layers
- Unit tests: pure business rules, date/time helpers, validators, ID generator, progress calculation, report grouping,
  status transitions.
- Integration tests: Worker + D1 batch/constraint behavior, D1 migrations, file metadata/R2 authorization, Resend
  adapter mocks, Google OAuth callback handling.
- API tests: status codes, schema validation, authorization, role boundaries, rate-limit responses, stable DTOs.
- End-to-end tests: real browser flows for intern registration, instructor setup, classroom join, QDTR, report
  upload, correction, and evaluation.
- Manual UAT: intern workflow and instructor workflow with representative school staff.
15.3 Definition of done for every issue
- Frontend page and backend service/API both complete; no mock-only behavior in the accepted feature.
- Loading, empty, error, disabled, success, and unauthorized states are implemented as applicable.
- Server validation and permission tests cover all mutations and reads.
- Database migration and indexes are committed; test data/seed changes are controlled.
- Audit events exist for sensitive changes.
- Responsive and keyboard interaction checks are complete.
- Module README or inline developer note explains the key flow, endpoints, and data ownership.
16. Risks, unresolved decisions, and launch checklist
16.1 Risks to manage
RISK IMPACT MITIGATION
ID-only QDTR misuse Someone may record attendance for
another intern.
Require second factor/QR challenge,
rate limits, one-use action token,
and audit trail.
Ambiguous class membership Attendance may be assigned to the
wrong classroom.
Enforce one active membership for
attendance in v1; require explicit
future design for multi-class
support.
Incorrect time calculation Progress and evaluation become
unreliable.
Server-authoritative time, timezone
rules, one calculation service, UTC
storage, automated edge-case tests.
Uncontrolled file uploads Malware, oversized objects,
unauthorized access.
Private storage, allow-list, size
limits, ownership checks,
scanning/quarantine, expiring
signed URLs.
Email delivery delay/failure OTP and feedback notices may not
arrive.
Generic retry/outbox process,
delivery log, provider monitoring,
support fallback.
Target-hours changes after
evaluation
Historical outcome may become
confusing.
Define policy before launch; audit
target changes and preserve
evaluation snapshot/basis.
RISK IMPACT MITIGATION
Data loss across DB and file storage Submissions/PDFs may become
detached.
Back up both, store immutable
object keys/checksums, periodic
orphan reconciliation and restore
tests.
Privacy leakage through broad
queries
Intern data can be exposed across
classes.
DAL ownership scoping, DTO allowlist, 404 policy, automated IDOR
tests.
16.2 Decisions that need stakeholder confirmation
- Instructor registration is public and creates the selected Instructor account immediately; no invitation or
  manual approval is required. Role changes after account creation are prohibited.
- Whether one active classroom per intern is acceptable for v1.
- Campus timezone and official rules for attendance rounding, grace periods, correction windows, and missed
  time-out.
- Whether rendered hours count immediately after time-out or only after instructor verification. This blueprint
  counts complete entries automatically and preserves correction review history.
- Whether target-hour changes apply to already evaluated interns and how that is shown.
- Grading scale and exact evaluation rubric.
- File types and maximum file sizes; Monthly DTR and Weekly Accomplishment Report use separate PDF formats under v1.8. Confirm editor limits, reported accuracy limited to 3,000 m, per-slot radius/any-one-pin policy, default PDF fallback, and audited instructor exception handling before release.
- Retention period and policy for attendance records, uploaded files, audit logs, and inactive accounts.
16.3 Production launch checklist
- Domain and HTTPS configured; HSTS enabled after validation.
- Production database provisioned, encrypted/backed up, and restore-tested.
- Migration history reviewed and applied.
- JWT signing secret and all API keys stored in protected environment configuration.
- Google OAuth production callback configured and tested.
- Resend sender domain verified; OTP and notification templates tested.
- Private object storage access policy tested; no public bucket exposure.
- QDTR second factor, per-member weekend permission, geofence enforcement, rate limits, and challenge replay protections tested; verify HTTPS/mobile geolocation and map attribution.
- Verify default-off migrations, locked-pin reset history, private logo access, format isolation, Worker PDF generation, and prior report snapshot preservation.
- Instructor onboarding and first classroom creation procedure documented.
- Monitoring, error alerts, email delivery alerts, and support contact are configured.
- Intern/instructor quick-start guides and data-retention notice are ready.
17. Technical references
The architecture recommendations below follow the official framework/provider documentation and security
guidance current at the time this document was prepared (12 November 2026). Confirm exact package versions
during implementation; lock dependencies and review release notes before upgrading.
REFERENCE URL USED FOR
Next.js App Router https://nextjs.org/docs/app App Router structure, layouts,
Server Components, and routing.
REFERENCE URL USED FOR
Next.js Authentication Guide https://nextjs.org/docs/app/guides/
authentication
Authentication, session
management, cookies,
authorization, DAL, and DTO
guidance.
Next.js Route Handlers https://nextjs.org/docs/app/gettingstarted/route-handlers
Route Handler conventions and
supported HTTP methods.
Next.js Data Security https://nextjs.org/docs/app/guides/
data-security
Server Actions security,
authorization, DAL isolation, and
safe server/client boundaries.
Next.js Server and Client
Components
https://nextjs.org/docs/app/gettingstarted/server-and-clientcomponents
Choosing Server Components and
Client Components.
Auth.js Google Provider https://authjs.dev/getting-started/
providers/google
Google OAuth provider
configuration and callback
conventions.
Resend - Next.js https://resend.com/nextjs
Resend integration with Next.js App
Router and server-side email
sending.
OWASP Session Management Cheat
Sheet
https://cheatsheetseries.owasp.org/
cheatsheets/
Session_Management_Cheat_Sheet.h
tml
Cookie protections, secure session
lifecycle, session revocation, and
token storage guidance.
OWASP Multifactor Authentication
Cheat Sheet
https://cheatsheetseries.owasp.org/
cheatsheets/
Multifactor_Authentication_Cheat_S
heet.html
OTP expiry, single-use handling,
attempt limits, and secure OTP
storage.
Cloudflare D1 constraints https://developers.cloudflare.com/
d1/sql-api/sql-statements/
SQLite-compatible constraints, SQL
statements, and supported D1 SQL
features.
Drizzle ORM - Cloudflare D1 https://orm.drizzle.team/docs/
sqlite/connect-cloudflare-d1
Drizzle ORM D1 driver, SQLite
dialect, and Worker binding usage.
Cloudflare D1 migrations https://developers.cloudflare.com/
d1/reference/migrations/
Reviewed SQL migration generation
and Wrangler migration
deployment.
Cloudflare Workers - Next.js / vinext https://developers.cloudflare.com/
workers/framework-guides/webapps/nextjs/
Current recommended Next.js
deployment path on Workers.
Cloudflare Workers - OpenNext
adapter
https://developers.cloudflare.com/
workers/framework-guides/webAlternative compatibility path; App
Router, Route Handlers, RSC, SSR
REFERENCE URL USED FOR
apps/opennext/ and streaming feature matrix.
Cloudflare D1 overview https://developers.cloudflare.com/
d1/
D1 SQL database overview, SQLite
semantics, Time Travel and plan
capabilities.
Cloudflare D1 Worker API https://developers.cloudflare.com/
d1/worker-api/d1-database/
D1 binding, prepared statements,
batch() and transaction semantics.
Cloudflare D1 local development https://developers.cloudflare.com/
d1/best-practices/localdevelopment/
Wrangler local D1 state and local
Worker testing.
Cloudflare D1 limits https://developers.cloudflare.com/
d1/platform/limits/
Current database size, query, rowsize, and Time Travel plan limits to
recheck before launch.
Cloudflare R2 Workers API https://developers.cloudflare.com/
r2/api/workers/workers-api-usage/
R2 binding, object operations, and
Worker-side authorization
requirements.
Cloudflare Workers Cron Triggers https://developers.cloudflare.com/
workers/configuration/crontriggers/
Scheduled Worker jobs and UTC
schedule behavior.
Cloudflare Workers Rate Limiting https://developers.cloudflare.com/
workers/runtime-apis/bindings/
rate-limit/
Rate-limit binding scope and
approximate/location-local
enforcement behavior.
Note: Use the Cloudflare-recommended vinext path for new Next.js-on-Workers work only after the feature compatibility proof-ofconcept in Appendix C. If a required feature is not compatible, evaluate the documented OpenNext adapter before committing to
deployment.
Appendix A. Feature-to-issue dependency map
Use this v1.8 master order; detailed issue dependencies remain in the approved backlog and revision tasks.
Pair	Feature/workflow	Issues	Dependency summary
01	Runnable application and Cloudflare Worker foundation	BE-01 / FE-01	None
02	D1 schema foundation and shared interface primitives	BE-02 / FE-02	Worker foundation
03	Shared API contracts and security foundation	BE-03 / FE-03	Worker and D1 foundation
04	Public registration and five-digit Intern ID	BE-04 / FE-04	D1 identity, API security
05	Authentication, JWT sessions and Google OAuth	BE-05 / FE-05	Registered identities
06	Email verification, Resend OTP and password recovery	BE-06 / FE-06	Identity, Resend configuration
07	Classroom lifecycle and membership	BE-07 / FE-07	Authentication and roles
08	Classroom overview, roster and settings	BE-08 / FE-08	Classroom membership and authorized reads
09	Classroom announcements	BE-09 / FE-09	Owned classroom and membership
10	Private R2 storage and reusable uploads	BE-10 / FE-10	D1 metadata and R2 binding
11	Shared profiles and account settings	BE-11 / FE-11	Identity, OTP, private files
12	Requirements and submissions	BE-12 / FE-12	Classrooms and private files
13	Attendance engine and DTR history (completed, as reported)	BE-13 / FE-13	Membership and approved identity verification
13-R1	Weekend attendance (new)	BE-13-R1 / FE-13-R1	Pairs 08, 13; shared API security
13-R2	Location slots, locked pins and geofence (new)	BE-13-R2 / FE-13-R2	Pair 13-R1 and Pair 08
14	Public landing page and QDTR integration (extend)	BE-14 / FE-14	Revised attendance service and public shell
15	DTR corrections (extend)	BE-15 / FE-15	Attendance and audit
16	Daily accomplishment reports (extend)	BE-16 / FE-16	Closed DTR and private files
17-T	Generic document format builder (new)	BE-17-T / FE-17-T	Pairs 01, 08, 10, 13-R2; before Pair 17
17	Weekly accomplishment reports and custom PDF (extend)	BE-17 / FE-17	Daily report versions, R2/PDF and Pair 17-T
18	Canonical progress and Monthly DTR PDF (extend)	BE-18 / FE-18	Accepted attendance/corrections and Pair 17-T
19	Role-specific dashboards	BE-19 / FE-19	Classroom, attendance, reports, requirements
20	Grades and evaluation	BE-20 / FE-20	Progress and target hours
21	Notifications and Cron jobs	BE-21 / FE-21	Outbox and domain events
22	Audit and record lifecycle (extend)	BE-22 / FE-22	Sensitive workflows including revisions
23	Security and QA (extend)	BE-23 / FE-23	All preceding issues
24	Staging, production and handover (extend)	BE-24 / FE-24	All previous pairs and acceptance


Appendix B. Suggested shared status enums
DOMAIN SUGGESTED VALUES NOTES
User status
PENDING_VERIFICATION, ACTIVE,
SUSPENDED, DISABLED
Applies equally to Intern and
Instructor. No instructor
approval_status field is used.
Classroom status ACTIVE, ARCHIVED
Archived classes are read-only for
historical evidence.
Membership status ACTIVE, COMPLETED, LEFT
Only one active membership is the
attendance target in v1.
Attendance status OPEN, COMPLETE, FLAGGED
A correction request is tracked
separately and does not erase
original attendance.
Correction status PENDING, APPROVED, REJECTED Review is one-time and audited.
Daily report status (legacy audit only) DRAFT, SUBMITTED, APPROVED,
NEEDS_REVISION
Retain historical values and versions;
active calendar state is derived from
saved versions and weekly snapshots.
Weekly report status GENERATED, SUBMITTED,
APPROVED, NEEDS_REVISION
Generated PDF is a report snapshot.
Requirement status OPEN, CLOSED, ARCHIVED
Late-submission rule is configured
explicitly.
Submission status SUBMITTED, ACCEPTED,
NEEDS_REVISION
Keep each resubmission version.
Evaluation status DRAFT, PUBLISHED
Published evaluation visible to
intern.
Appendix C. Cloudflare Workers + D1 implementation
architecture
This appendix supersedes any earlier PostgreSQL, Prisma, generic S3, or non-Cloudflare hosting assumptions in this
document. The chosen deployment platform is Cloudflare Workers; D1 is the relational database; R2 is the private
file store. Next.js remains the application framework, and Resend remains the email provider.
C.1 Target runtime and component boundaries
Recommended v1: deploy the Next.js application to a Cloudflare Worker. The Worker serves the public landing
page, Intern and Instructor portals, server-rendered routes, and versioned API Route Handlers under /api/v1. Keep
one modular-monolith deployment initially; do not split the API into a separate Worker unless a later operational
need justifies the added boundary.
- Browser: renders the UI and calls same-origin API routes. It never receives D1/R2 bindings, Resend credentials,
  Google client secret, JWT signing secret, OTP pepper, or private file keys.
- Next.js-on-Workers runtime: preferred new-project path is vinext, subject to an early compatibility proof-ofconcept. The existing Next.js App Router and page structure should remain the product-facing architecture.
- Worker application layer: Route Handlers, authentication/session resolution, role and ownership checks, Zod
  validation, application services, DAL, logging, and integration adapters.
- D1 binding DB: authoritative structured data. Access it only from the Worker environment; create a Drizzle
  instance from the request-scoped binding.
- R2 binding FILES: file bytes for profile images, class images, templates, submissions, attachments, and
  generated PDFs. Keep the bucket private and authorize every object read/write in Worker code.
- Resend: outbound email/OTP via server-side HTTPS calls. Google OAuth and the weather provider are also
  called server-side.
- Cron Triggers: scheduled reminders, outbox retries, expiry cleanup, and maintenance. Cron schedules execute
  in UTC; convert job windows to the configured campus timezone (default Asia/Manila).
  C.2 Cloudflare technology baseline
  AREA SELECTED TECHNOLOGY RULE
  Frontend + application runtime Next.js App Router + TypeScript on
  Cloudflare Workers
  Use vinext for a new Workers
  deployment after compatibility checks.
  Route Handlers remain the API
  boundary.
  Worker deployment Cloudflare Workers
  Use request-scoped environment
  bindings; pin runtime compatibility date
  and adapter/tool versions.
  Relational database Cloudflare D1
  SQLite-compatible SQL, bound as DB;
  no PostgreSQL server, connection pool,
  DATABASE_URL, or Postgres-only SQL.
  Database access Drizzle ORM (drizzle-orm/d1) + Drizzle
  Kit
  SQLite dialect; schema in TypeScript;
  generate and review SQL migrations
  before applying.
  File storage Cloudflare R2 Private bucket bound as FILES; D1
  stores file metadata and ownership only.
  Email Resend Server-side API calls, D1 email
  outbox/log records, idempotent retries.
  Authentication JWT signed with Web Crypto-compatible
  JOSE tooling
  HttpOnly cookie; D1 session record
  supports revocation and expiry checks.
  AREA SELECTED TECHNOLOGY RULE
  Scheduled tasks Workers Cron Triggers UTC schedules; jobs are idempotent and
  safe to retry.
  Abuse controls Workers Rate Limiting binding + D1
  challenge state
  The built-in limiter is approximate and
  location-scoped; enforce OTP attempts
  and one-use state in D1 as well.
  Optional cache Workers Cache API or KV for nonsensitive cache only
  Never use cache as the source of truth
  for sessions, OTPs, attendance,
  submissions, or grades.
  C.3 D1 schema and SQLite-compatible data types
  D1 uses SQLite semantics. Keep the existing logical entities and relationships, but use SQLite-compatible types and
  constraints rather than PostgreSQL-specific column types. The detailed entity list in Section 7 remains the domain
  model; apply these physical storage mappings:
  DOMAIN VALUE D1 STORAGE RULE / EXAMPLE
  Internal IDs and foreign keys TEXT
  Generate UUID/ULID strings in the
  Worker. Keep all PK/FK columns
  consistently TEXT.
  Five-digit Intern ID TEXT NOT NULL UNIQUE
  Example 04271; add
  CHECK(length(intern_code)=5 AND
  intern_code NOT GLOB '[^0-9]'). Never
  use INTEGER.
  Role/status/purpose TEXT + CHECK
  Restrict accepted values at the database
  boundary, for example INTERN /
  INSTRUCTOR and PENDING / APPROVED
  / REJECTED.
  Boolean flags INTEGER
  Store 0 or 1 with CHECK(column IN (0,1))
  when useful.
  Date / week boundaries TEXT
  Store canonical YYYY-MM-DD for
  attendance_date, week_start, and
  week_end.
  Timestamps TEXT
  Store ISO 8601 UTC strings (for example
  2026-11-12T15:14:31.000Z); convert to
  Asia/Manila for display/business-day
  rules.
  Hours and durations INTEGER
  Store target_minutes and
  duration_minutes, not floating-point
  hours. Convert to hours for display.
  JSON metadata TEXT
  Serialize validated JSON only for flexible
  audit metadata; do not turn relational
  fields into JSON blobs.
  Email normalization TEXT
  Persist a normalized email value (trim +
  lowercase) and enforce UNIQUE on it.
- Use SQLite/D1-supported foreign keys, unique indexes, check constraints, NOT NULL constraints, and targeted
  composite indexes. Keep migrations explicit and review generated SQL before applying it.
- Avoid PostgreSQL-only syntax and assumptions: UUID native type, TIMESTAMPTZ, JSONB, arrays, native enums,
  SERIAL, ILIKE, SELECT FOR UPDATE, and PostgreSQL row-level locking.
- Keep query results small. Add pagination to attendance, submissions, audit history, and notifications. Add
  indexes for classroom_id/status, membership_id/attendance_date, time_out_at, due dates, and normalized email.
  C.4 D1 access, batch writes, and concurrency rules
  A Worker obtains D1 from its environment binding, for example env.DB. A request-scoped helper can create the
  Drizzle handle with drizzle(env.DB). Do not create a long-lived network database pool; D1 is a binding, not a
  connection string.
  // Illustrative server-only helper (adapt to the selected Next.js-on-Workers adapter)
  import { drizzle } from 'drizzle-orm/d1';
  export function getDb(env: { DB: D1Database }) {
  return drizzle(env.DB);
  }
- Use prepared/bound statements through Drizzle or the D1 binding; never concatenate untrusted input into SQL.
- Use env.DB.batch([...]) for multiple related statements that must commit as one unit. D1 documents that batch
  statements execute sequentially and transactionally; a failing statement aborts/rolls back the sequence.
- For a single-row state transition, use a conditional UPDATE (WHERE id = ? AND status = ?) and check affectedrow metadata. Treat zero changed rows as a conflict or stale request.
- Do not rely on PostgreSQL row locks or SELECT FOR UPDATE. Design the DTR, correction, and report state
  machines around unique constraints, conditional updates, idempotency keys, and D1 batch semantics.
- Keep D1 mutations short. Do not attempt to hold a database transaction open while calling Resend, Google,
  weather APIs, or writing a large file to R2. Persist state first, then call the provider, and record/retry delivery
  separately.
  C.5 Five-digit Intern ID and core atomic workflows
  Intern account creation must allocate the five-digit ID in the Worker, never in the browser. Generate a zero-padded
  candidate in the range 00001-99999 using a cryptographically secure random source. Insert the user and intern
  profile in one D1 batch. If the unique intern_code constraint rejects a collision, retry with a new candidate a
  bounded number of times; do not expose database error details to the client.
  // Pseudocode only: the uniqueness constraint is the final collision guard
  for (let attempt = 0; attempt < MAX_ID_ATTEMPTS; attempt++) {
  const internCode = generateFiveDigitCode();
  try {
  await env.DB.batch([
  env.DB.prepare('INSERT INTO users (...) VALUES (...)').bind(...),
  env.DB.prepare('INSERT INTO intern_profiles (user_id, intern_code, ...) VALUES (?, ?, ...)')
  .bind(userId, internCode, ...),
  ]);
  return internCode;
  } catch (error) {
  if (!isUniqueInternCodeConflict(error) || attempt === MAX_ID_ATTEMPTS - 1) throw error;
  }
  }
  Other critical operations should follow the same pattern:
- Time-in: verify the applicable DTR challenge/session, active membership, server-local date, weekend permission and classroom location policy; insert one attendance row under UNIQUE(membership_id, attendance_date). Reject disabled weekend actions, failed required geofence checks, and duplicate/open records using Worker policy and D1 constraints/conditional writes.
- Time-out: recheck current weekend and required location policy, conditionally close only an OPEN record, calculate duration_minutes server-side, reject repeat timeout or invalid state, and record an audit event and accepted location check in the same supported atomic operation when applicable. Preserve existing eight-hour cap, 30-second portal undo and correction rules in architecture.md; no automatic hours for blocked/flagged entries.
- Correction approval: conditionally transition a PENDING request; preserve original/requested values; update
  the effective attendance values and add audit metadata as one D1 batch. Preserve original location evidence and historical weekend policy.
- Daily report submission: require one closed DTR and unique attendance_id; persist submission/status and audit
  metadata together. Weekly report snapshots store included daily report IDs and versions, exact format version (nullable for default) and generated PDF file reference.
- Evaluation: recompute accepted duration_minutes from D1 records at submission time; compare with
  classroom target_minutes; reject when target not reached. Never trust a dashboard total from the browser.
  C.6 R2 files, email, weather, and scheduled jobs
  R2 file storage
- Create separate R2 buckets for local/development, staging, and production. Bind the selected bucket to the
  Worker as FILES (or the configured binding name).
- Keep the R2 bucket private. Store only object metadata in D1: owner_user_id, object_key, category, content_type,
  size_bytes, checksum, scan_status, and created_at.
- Use unpredictable object keys and server-enforced prefixes by category. Never use a user-supplied filename as
  the object key. Store the original display name separately.
- For v1, authorize the upload intent in the Worker and stream acceptable uploads to R2 with strict size/type
  limits. For larger files, evaluate short-lived presigned upload URLs and verify object ownership, size, checksum,
  and content type at completion.
- For downloads, verify role, classroom membership, submission ownership, and file association before
  streaming the object or issuing a short-lived authorized URL. Do not expose evidence through a public r2.dev
  URL or public bucket domain.
- Keep a cleanup/reconciliation job for abandoned upload intents and unreferenced objects. Coordinate D1
  metadata deletion and R2 deletion with retryable states so a partial failure does not silently lose evidence.
  Resend and outbox
- Call Resend from the Worker using a Workers-compatible server-side HTTPS integration. Keep the API key in
  Worker secrets, never in a NEXT_PUBLIC_ variable.
- Write an email-outbox record in D1 when a workflow requires an email. A Cron Trigger processes pending
  records, sends with idempotency protection, and updates status/attempt metadata. Do not send an OTP in logs
  or store the raw OTP in D1.
  Weather and Cron Triggers
- Call the weather API from a Worker adapter. Cache only non-sensitive weather data (for example through
  Cache API or KV); weather must never be an attendance proof or gate.
- Use Cron Triggers for due-soon reminders, pending review reminders, email retries, expired OTP/session
  cleanup, and orphan-file reconciliation. Cron schedules run in UTC; calculate local business dates in
  APP_TIMEZONE.
- Make every scheduled task idempotent, bounded, observable, and safe to run more than once. Record
  last-run/result metadata and alert on repeated failure.
  C.7 Worker authentication, secrets, and bindings
- Issue a signed JWT with a Web Crypto-compatible JOSE implementation. Use Secure, HttpOnly, SameSite=Lax or
  Strict cookies with explicit expiry; never store bearer tokens in localStorage/sessionStorage.
- Persist a session record in D1 containing user_id, jti_hash, issued_at, expires_at, revoked_at, and minimal device
  metadata. Validate the session record on protected requests so logout, password reset, and account compromise
  can revoke sessions.
- Use the Worker to complete Google OAuth Authorization Code flow and verify state/nonce. Link by provider
  subject, not email alone; prevent a Google sign-in from changing INTERN/INSTRUCTOR role.
- Keep AUTH_SECRET, OTP_HMAC_SECRET, GOOGLE_CLIENT_SECRET, RESEND_API_KEY, and any webhook
  secret in Cloudflare Worker secrets. Public app URL, app timezone, and feature flags may be non-secret
  variables.
- Use Workers Rate Limiting for coarse edge abuse control, but remember its counts are approximate and
  location-scoped. Enforce OTP expiry, one-use consumption, max attempts, and challenge/session state in D1. If a
  strict globally coordinated rate limit becomes necessary, evaluate Durable Objects as a separate feature.
- Use separate D1 database IDs, R2 bucket names, OAuth callbacks, and secrets for local, staging, and production.
  Never allow preview deployments to write to production bindings.
  C.8 Worker project configuration and migration workflow
  A Cloudflare Worker project configuration should declare its compatibility date, D1 binding, R2 binding, and Cron
  Triggers. Example shape (replace identifiers and schedules with the actual environment-specific values):
  // Illustrative Wrangler JSONC shape for a dedicated Worker configuration
  {
  "name": "tracktern-app",
  "compatibility_date": "YYYY-MM-DD",
  "d1_databases": [{
  "binding": "DB",
  "database_name": "tracktern-production",
  "database_id": "<production-d1-id>",
  "migrations_dir": "migrations"
  }],
  "r2_buckets": [{
  "binding": "FILES",
  "bucket_name": "tracktern-files-production"
  }],
  "triggers": { "crons": ["0 1 * * *"] }
  }
  For a vinext project, use the project configuration and CLI generated by vinext init; do not blindly copy a Wrangleronly setup if the adapter manages configuration through cloudflare.config.ts. Keep the conceptual bindings and
  environment separation unchanged.
1. Define D1 schema in the Drizzle SQLite schema module. Generate SQL migration files with Drizzle Kit or create
   reviewed SQL migrations with Wrangler.
2. Run migrations against the local D1 emulator and run schema/data tests. Inspect generated SQL for
   unsupported SQLite/D1 statements.
3. Apply the same ordered migrations to the staging D1 database using Wrangler. Run smoke tests for login, user
   creation, class creation, QDTR, uploads, submissions, weekly PDF generation, and email delivery.
4. Back up/export or verify the recovery point for production D1 before a risky migration. Apply migrations as an
   explicit release step, then deploy the Worker.
5. Run production smoke tests and monitor Worker errors, D1 query latency/failures, R2 access errors, Cron
   failures, and Resend delivery outcomes.
   Illustrative D1 setup and migration commands (run with the Cloudflare account and database name for the target
   environment):
   npx wrangler d1 create tracktern-dev
   npx drizzle-kit generate
   npx wrangler d1 migrations apply tracktern-dev --local
   npx wrangler d1 migrations apply tracktern-staging --remote
   npx wrangler d1 migrations apply tracktern-production --remote
   Illustrative Drizzle Kit generation configuration:
   import { defineConfig } from 'drizzle-kit';
   export default defineConfig({
   schema: './src/db/schema.ts',
   out: './migrations',
   dialect: 'sqlite',
   });
   C.9 Next.js runtime adapter compatibility gate
   Cloudflare’s current documentation recommends vinext as the default path for new Next.js applications on
   Workers. vinext preserves common project directories such as app/, pages/, next.config.*, and public/, but
   reimplements the Next.js API on Vite and feature compatibility must be tested. Treat this as a deployment adapter
   choice, not a replacement of the product requirements or the chosen application architecture.
   - Task 2 proof-of-concept: create a small branch with the proposed Next.js App Router structure and run npx vinext check before building the full portal.
   - Verify the exact features TrackTern needs: Server Components, dynamic App Router pages, Route Handlers,
     cookies/headers, Google OAuth callback, JWT signing/verification, Resend fetch calls, D1 binding access, R2
     upload/download streaming, and PDF generation.
   - Test the actual intern/instructor protected layout, a D1 read/write route, a secure cookie round trip, and a small
     PDF streamed/stored in R2.
   - If any required feature is not compatible or stable enough, evaluate Cloudflare’s documented OpenNext
     adapter. Cloudflare documents App Router, Route Handlers, RSC, SSR, and streaming support in OpenNext; note
     its listed runtime limitations and pin the adapter version.
   - Once selected, pin the adapter and runtime versions. Do not mix vinext and OpenNext deployment instructions
     in one production pipeline.
C.10 Updated sequential implementation order
Follow Appendix A in order. For each pair, complete BE contract, migrations (if required), authorization and tests before matching FE integration. Both Done When lists must pass; Pair 13 is reported complete and must be preserved, not re-created. Insert R1/R2 and 17-T as new issues; extend existing later issues in place.

C.11 Operational limits and scale-up triggers
- Review the current Cloudflare plan limits before launch. D1 database size, query/subrequest limits,
  row/statement size, storage, and Time Travel retention vary by plan and can change.
- Track database size and heavy read paths. Keep list views paginated and use precomputed summary tables only
  when measurements justify them; summaries must be rebuildable from attendance and submission source
  records.
- If strict global coordination or high-contention serialization becomes necessary, evaluate Durable Objects for
  only that narrow responsibility. Do not introduce them pre-emptively for normal CRUD or attendance flows.
- Back up/export D1 and protect R2 evidence independently. A D1 restore does not automatically guarantee
  matching R2 object recovery; test both and run orphan/missing-object reconciliation.
- Document data retention, staff access, export, and deletion procedures for intern records and uploaded OJT
  evidence before production use.
  Appendix D. Registration Rules, Security Layers, and
  Public/Cross-Role Issue References
  This appendix complements Sections 4, 5, 8, 10, 11, and 12 and the sequential feature backlog in Section 5. Where
  older wording conflicts with this appendix, the rules below take precedence. TrackTern has two publicly selectable
  account types: Intern and Instructor. Instructor accounts are created immediately after successful registration
  validation; there is no invitation, proof code, or manual approval gate.
  D.1 Final registration and role model
- The public registration form contains an explicit Account Type selector with exactly two values: Intern and
  Instructor.
- The server validates the submitted value against the fixed enum. The role is written during the account-creation
  operation and cannot be changed through profile update, settings, Google callback, or arbitrary API payloads.
- Both roles are created immediately after the registration request passes server validation. If email verification is
  enabled, the same verification policy applies to both roles; email verification is not an Instructor approval
  process.
- Intern registrations create the user and intern profile plus a unique five-digit Intern ID. Instructor registrations
  create the user and instructor profile, without an Intern ID.
- An Instructor account may create classrooms and manage only classrooms whose instructor_user_id equals the
  authenticated Instructor user ID. It does not receive global administrator or access-to-all-classes privileges.
- An Intern account may manage only their own profile, DTR, reports, submissions, and membership. The
  browser cannot turn an Intern into an Instructor after account creation.
- For first-time Google sign-up, show the role selector before completing account creation. For returning Google
  users, use the role already stored in D1. Do not offer role switching during login.
  D.2 Defense-in-depth security architecture
  Security is enforced in multiple layers. Client-side checks improve usability only; the Worker and D1 constraints
  remain authoritative. D1 is not exposed to the browser. Cloudflare bindings are accessible only to server-side
  Worker code.
  SECURITY LAYER REQUIRED CONTROLS DONE WHEN / VERIFICATION
  Frontend / browser
  Use TypeScript and schema validation for
  form UX; repeat all validation on the
  Worker. Never ship secrets, JWT signing
  keys, Resend keys, Google client secrets, or
  privileged D1/R2 operations to the browser.
  Never place session tokens in
  localStorage/sessionStorage. Render user
  text as text; sanitize any intentionally
  supported rich text; avoid unsafe HTML
  injection. Use same-origin API calls and
  never treat hidden buttons or client route
  guards as authorization.
  Browser bundle scan shows no secrets; XSS
  payloads render harmlessly; direct API
  tests still reject unauthorized actions;
  protected pages show no private data when
  logged out.
  Backend / Worker API
  Authenticate every protected Route
  Handler. Load role and account status from
  the session-backed D1 user record. Enforce
  role and ownership at service/DAL
  boundaries for every read and write.
  Validate body, params, query, file
  metadata, and state transitions on the
  server. Use parameterized Drizzle
  queries/prepared statements; prevent mass
  assignment; return allow-listed DTOs only.
  Automated tests prove Intern/Instructor
  isolation, cross-user and cross-class IDOR
  attempts fail, invalid state transitions fail,
  CSRF/origin violations fail, input validation
  works, and secrets/OTP/JWTs never appear
  in logs.
  SECURITY LAYER REQUIRED CONTROLS DONE WHEN / VERIFICATION
  Add CSRF defenses for cookieauthenticated mutations (SameSite cookies
  plus Origin/Referer validation and a CSRF
  token where required). Use strict sameorigin CORS, generic auth/reset responses,
  rate limits, request IDs, security headers,
  and structured redacted logs.
  Authentication and sessions
  Use a reviewed JWT/JOSE library and
  strong secret from Worker secrets. Set a
  Secure, HttpOnly, SameSite cookie in
  production, use short-lived access sessions,
  and verify a matching non-revoked
  auth_sessions record on protected
  requests. Rotate session identifiers after
  login and sensitive account changes. Hash
  passwords with Argon2id or a reviewed
  Workers-compatible password-hashing
  implementation. Store only an HMAC/hash
  of OTPs, expire them, enforce one-time
  consumption and attempt limits, and
  invalidate sessions after password reset.
  Login/logout, expiry, revocation, password
  reset, email change, replay attempts, OTP
  brute-force limits, and session rotation
  pass automated tests.
  D1 / database
  Keep D1 bound only to the Worker as DB;
  never connect from browser code.
  Separate local, staging, and production
  database IDs. Apply least-privilege
  Cloudflare account/API-token access for
  operators and CI. Enforce UNIQUE, CHECK,
  NOT NULL, foreign keys, and indexes for
  critical identity and workflow invariants.
  Store Intern IDs as five-character TEXT. Use
  conditional UPDATE statements and D1
  batch() patterns instead of PostgreSQL row
  locks. Keep migrations reviewed and
  version-controlled; verify backups/exports
  and restore drills. Use bound parameters
  and never interpolate user input into SQL.
  A fresh local D1 database builds from
  migrations; database constraints reject
  duplicate/invalid values; injection tests
  pass; production bindings cannot be
  selected by local/preview environments;
  restore drill is documented and successful.
  R2 / file access
  Keep buckets private. Authorize upload
  intent and download access in the Worker
  before issuing a short-lived presigned URL
  or streaming a file. Use random object
  keys, server-enforced category prefixes,
  size and MIME allow-lists, signature checks
  where practical, checksums, metadata
  ownership checks, and safe download
  headers. Never use a public bucket or userprovided filename as an object key.
  Unauthorized users cannot read or replace
  files; expired URLs fail; spoofed/oversized
  files are rejected; D1 metadata and R2
  object references reconcile.
  Cloudflare account / deployment
  Use separate Worker environments, D1
  databases, R2 buckets, OAuth callbacks,
  and secrets for local, staging, and
  production. Store production secrets with
  Wrangler/Cloudflare secret management,
  not vars or source control. Restrict
  Cloudflare dashboard access and API
  tokens by purpose. Enable HTTPS, security
  headers, appropriate WAF/bot controls,
  observability, and alerts. Treat edge rate
  limiting as coarse protection; D1
  one-use/attempt state remains
  authoritative for OTP and QDTR challenges.
  No local/preview deployment points at
  production resources; secrets are not in
  Git; HTTPS and headers are verified;
  deploy permissions and alerts are tested.
  D.3 Mandatory security verification checklist
- SEC-01 - Security test: Public registration role selector
- Done When: Intern and Instructor can both register; invalid role values are rejected; Instructor account is
  created immediately without invite or approval.
- SEC-02 - Security test: Role immutability
- Done When: After creation, changing role through profile, settings, Google login, or a crafted API payload is
  rejected; database role remains unchanged.
- SEC-03 - Security test: Instructor ownership boundary
- Done When: Instructor A cannot list, read, update, evaluate, download, or delete Instructor B classroom
  data by guessing IDs.
- SEC-04 - Security test: Intern access boundary
- Done When: Intern cannot call instructor endpoints or read another intern records, submissions, files, or
  profile data.
- SEC-05 - Security test: Session security
- Done When: Cookies are HttpOnly/Secure/SameSite as appropriate; logout and reset revoke the D1 session;
  expired/revoked JWTs fail.
- SEC-06 - Security test: CSRF and origin
- Done When: Cross-site mutation requests and invalid Origin/Referer requests are rejected; CORS is limited
  to approved origins.
- SEC-07 - Security test: Injection and XSS
- Done When: SQL injection payloads do not alter queries; user-supplied text is escaped/sanitized and CSP is
  active.
- SEC-08 - Security test: OTP and QDTR abuse
- Done When: OTP and QDTR challenges expire, are one-time, have attempt limits, are rate-limited, and do
  not disclose whether an account exists.
- SEC-09 - Security test: Private files
- Done When: Cross-user and cross-class downloads fail; upload size/type/signature rules work; private R2
  objects have no public URL.
- SEC-10 - Security test: Data recovery and secrets
- Done When: Secrets are absent from Git/browser bundles/logs; D1 restore/export and R2 recovery
  procedures have been tested.
  D.4 Public and cross-role capabilities in the sequential backlog
  Public and cross-role capabilities are delivered as part of the relevant feature workflows. They are not a separate
  Shared/Public module or a page-by-page frontend workstream. Use these issue references to locate the shared
  foundation work within the complete sequential backlog.
  Tasks
- BE-01 / FE-01 - Worker runtime and public/protected application shell.
- BE-02 / FE-02 - D1 schema foundation and reusable design-system primitives.
- BE-03 / FE-03 - Shared API response/error contract, browser API client, security headers, CSRF/origin checks, and
  common protected-route handling.
- BE-04 / FE-04 - Public Intern and Instructor registration, immediate account creation, and five-digit Intern ID
  generation.
- BE-05 / FE-05 - Email/password login, JWT cookie sessions, Google OAuth, and role-aware routing.
- BE-06 / FE-06 - Resend email verification, OTP, forgot-password, and reset-password workflow.
- BE-07 / FE-07 - Classroom creation and membership.
- BE-08 / FE-08 - Classroom roster and settings.
- BE-09 / FE-09 - Classroom announcements.
- BE-10 / FE-10 - Private R2 storage and shared upload/download controls.
- BE-11 / FE-11 - Shared Intern/Instructor profile and settings.
- BE-12 / FE-12 - Requirements and submissions.
- BE-13 / FE-13 - Shared attendance engine and DTR history.
- BE-13-R1 / FE-13-R1 and BE-13-R2 / FE-13-R2 - Weekend permission and geofence policy.
- BE-14 / FE-14 - Public landing page, weather adapter, verified QDTR integration with the same attendance service.
  Done when
- The referenced issues are implemented in the master BE/FE sequence in Section 5 and satisfy their individual
  Done When checks.
- Both account types register immediately; Instructor registration has no invitation/manual approval gate; roles
  are immutable and Intern IDs are five digits.
- Public pages expose no private data or provider secrets; QDTR requires the approved second factor and serverside attendance rules.
- All shared API, security, form, upload, and empty/error-state behaviors are reused by later workflows rather
  than duplicated.
  D.5 Registration and public-entry acceptance criteria
- BE-01/FE-01 through BE-14/FE-14, including 13-R1 and 13-R2, satisfy the applicable Done When checks, with evidence
  attached to their issues or pull requests.
- Both account types can register publicly and immediately; no hidden invitation or manual approval gate
  remains in the UI, API, schema, or documentation.
- The selected role is immutable after registration, and all protected operations enforce server-side role and
  ownership checks.
- Security checklist SEC-01 through SEC-10 passes in local/staging tests before the release is approved.
Appendix E. Version 1.8 feature implementation standards (normative)
These additions supersede conflicting legacy weekday-only or fixed-layout PDF language. Keep existing authentication, D1, R2, styling, accessibility, and API conventions. Follow architecture.md and System Architecture Design v1.8.
E.1 Frontend: attendance and maps
- Reuse Instructor Classroom Settings, Interns tab, Intern My Class and DTR pages. Do not create duplicate roster/attendance modules. Add per-member Weekend Attendance switch with persisted state, pending/error states and confirmation when an open weekend record exists. No unconditional weekend UI disabling.
- Classroom Locations: named slots, configurable 1–3 km radius (default 1 km), enable switch, add/edit/deactivate actions and slot count. Disable enablement without active slots. Interns see their own available slots, company name, map-click/current-position setup, radius and confirmation of permanent lock; saved pins are read-only. Instructor Interns tab provides authorized reset with confirmation.
- Use OpenFreeMap via MapLibre GL JS in a browser-only Client Component. Keep attribution visible, provide responsive layout and keyboard-accessible non-map controls, handle tile load failures. Maps are display-only; do not depend on map availability for attendance authorization.
- Use browser Geolocation API over HTTPS with consent and a fresh reading for each required attendance action. Request only when required and after QDTR identity verification; when policy is OFF, do not request live coordinates. Reject readings with reported accuracy over 3,000 m and reported positions outside every active pin radius. Show setup, denied permission, unavailable/timeout, low accuracy, outside radius and retry/help states. Do not poll or track background location. Never show success until the shared server service accepts the action.
- Include valid weekend records in DTR history, corrections, daily calendar and weekly/monthly reports. Do not treat a disabled toggle or button as authorization.
E.2 Backend: attendance policy, evidence and migration
- Extend the existing service, schema and routes, not a separate attendance engine. Check active membership/ownership, authoritative server time and campus-local date, membership weekend permission, location policy and valid transition for Time In and Time Out. Preserve second-factor/session checks, one-record/day, existing 30-second portal undo, eight-hour limit, canonical minutes and correction safeguards.
- Store default-off policy flags as SQLite integers with CHECK constraints. Add active classroom slots (radius_m 1000–3000), locked membership pins and evidence rows. Validate coordinate finiteness/ranges; enforce at most one active pin per membership/slot, same-class ownership and audited instructor-only revocation. Retain revoked pins and deactivated slots when referenced.
- Validate location DTO and freshness, use Worker-side Haversine distance in meters, and accept if any eligible pin meets radius. Require accuracy <= 3,000 m and check reported-position distance against each active pin radius; test exact boundary. Missing/invalid coordinates fail closed. Browser geolocation is spoofable and is not proof of presence.
- Use version-guarded conditional writes and supported D1 batch patterns to prevent reset, policy toggle or slot races; test that failed transitions cannot leave orphan attendance evidence. Persist matched pin ID, distance, accuracy, radius, policy version and check timestamp, unique per attendance/action. Account for the existing portal undo workflow when adding evidence references; preserve audit without allowing unrelated deletions. Avoid storing precise live coordinates by default or logging them.
- If current policy blocks clock-out, direct the intern to correction/support; explicitly audit any instructor-approved exception. Do not invent evidence or automatically award hours. Existing valid weekend records keep historical eligibility even after a toggle changes.
- Use additive Drizzle migrations, preserve all existing data, test populated and fresh D1; deploy migrations before app changes with flags OFF by default. Check R2 retention and D1 recovery before release.
E.3 Document editor and renderer
- Provide distinct classroom format types MONTHLY_DTR and WEEKLY_ACCOMPLISHMENT. Reuse one focused Word-like editor with separate documents and allowed field catalogs. Blank printable page; toolbar for headings/text, font size, bold/italic/underline, alignment, private logo upload, tables, row/column controls, repeating rows, Insert Field, basic undo, save draft, preview and publish. Warn on unsaved changes; show draft/published status and loading/error feedback. No intern format editing.
- Validate bounded structured layout JSON on the Worker: supported nodes, page settings/margins, allowed styles, table/block/row limits, data-binding keys and authorized logo asset IDs. Reject raw HTML/JS, unsafe links, external image URLs, arbitrary expressions and cross-class assets. Do not render untrusted rich text directly. Use the existing private file service; keep asset references stable for immutable versions.
- One draft and one active published version per classroom/type; use revision guards and atomic publication. Retain prior versions, assets and submitted PDFs. Drafts never determine real exports. Resolve published version server-side; default layout when none exists.
- Monthly DTR binds intern/class/instructor/company metadata (when available), month/year, attendance date, time in/out, rendered hours, total, optional status/correction. Weekly binds metadata, week start/end, date, daily title, activities, hours and total. Tables repeat only authorized canonical records. Static logos, titles and signature labels are layout content; missing source values stay blank or explicitly unavailable.
- Monthly export uses campus-local YYYY-MM, effective approved corrections and canonical server-rendered minutes; incomplete rows never count. Retain existing all-record export if implemented. Weekly generation uses Monday–Sunday eligible daily report IDs/versions; store exact format version and private PDF snapshot. Changing a format must not alter already-submitted weekly files or the other type.
- Use one Worker-compatible server renderer for preview and final PDF. Test real Worker runtime, typography, font embedding, wrapping, page breaks, repeating headers/rows, long activities, authorized logos and bounded resource use. Do not introduce a full Word clone, unverified editor library or headless-browser dependency. Rate-limit costly generation, authorize streams/downloads and use private R2 for persisted bytes.
E.4 Proposed API extensions
Reuse existing routes and conventions; reconcile actual route spelling and schema names before coding. All paths below are relative to /api/v1.
Method and route (relative to /api/v1)	Access and contract
PATCH /instructor/classrooms/{classroomId}/interns/{membershipId}/weekend-attendance	Owner; {enabled: boolean}
PATCH /instructor/classrooms/{classroomId}/location-policy	Owner; {enabled: boolean}; active slots required when enabled
GET, POST /instructor/classrooms/{classroomId}/location-slots	Owner; list/create {label, radiusM}
PATCH, DELETE /instructor/classrooms/{classroomId}/location-slots/{slotId}	Owner; edit label/radius or deactivate; guard last active slot
GET /intern/classrooms/{classroomId}/locations	Active member; own policy, slots and pins
POST /intern/classrooms/{classroomId}/locations/{slotId}	Active member; create once {companyName, latitude, longitude}
DELETE /instructor/classrooms/{classroomId}/interns/{membershipId}/locations/{slotId}	Owner; revoke/reset pin, preserve history
POST /qdtr/time-in, /qdtr/time-out and existing Intern DTR actions	Extend with location: {latitude, longitude, accuracyM, capturedAt} only when required; preserve identity/session verification
GET /instructor/classrooms/{classroomId}/document-formats	Owner; list two format types
GET, PUT /instructor/classrooms/{classroomId}/document-formats/{type}	Owner; read/save structured draft with revision guard
POST /instructor/classrooms/{classroomId}/document-formats/{type}/preview, /publish (same prefix)	Owner; render draft or publish immutable version
POST /intern/weekly-reports/generate	Existing workflow; published weekly format
GET /intern/progress/export.pdf?month=YYYY-MM	Existing export; published Monthly DTR format, authorized local-month records


Verified/authenticated DTOs expose weekendEnabled, locationRequired, registeredSlotCount, eligibleAction, and blockedReason as applicable. Use stable domain errors such as WEEKEND_DISABLED, LOCATION_SETUP_REQUIRED, LOCATION_REQUIRED, LOCATION_ACCURACY_LOW, OUTSIDE_ALLOWED_LOCATION, PIN_ALREADY_LOCKED, POLICY_CHANGED, INVALID_FORMAT_FIELD, and FORMAT_VERSION_CONFLICT. Do not expose another member's exact coordinates through public lookup.
E.5 QA, audit and release acceptance
- Weekend: enabled/disabled on both days, weekdays unchanged, campus midnight, duplicate and replay protection, current policy changes during an open DTR, historical correction and reports.
- Location: 1/2/3 km and conservative exact boundary, multi-slot isolation, permission denied, timeout, missing/stale/invalid coordinates, poor accuracy, policy OFF, locked pin mutation rejection, instructor-only reset, deactivation race, cross-class isolation, and identical verified QDTR/portal rules. Check mobile HTTPS permission flow and fallback on map failure.
- Documents: independent classroom/type formats, draft isolation, version conflicts, unsafe JSON/asset rejection, preview/final parity, pagination and missing values, local-month and Monday–Sunday totals, accepted corrections, valid weekend rows, immutable submitted weekly PDFs, private download authorization.
- Audit weekend toggles, slot lifecycle, pin lock/reset, template publication, attendance outcomes and instructor-approved exceptions with actor/time/entity and minimal metadata. Keep sensitive location data out of logs. Agree retention with school.
- Test real Worker/D1/R2 runtime and staging, migration of existing records with flags OFF, backups/recovery, CSP and map attribution, PDF runtime and mobile geolocation. Preserve schema/data on code rollback. Run actual relevant lint/type-check/tests/build; record observed results, migration files, routes, reused code and unresolved assumptions. Documentation alone is not a passed test.
E.6 References and open decisions
- OpenFreeMap: https://openfreemap.org/quick_start/
- Browser Geolocation: https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/getCurrentPosition
- Verify dependency versions, Worker compatibility, radius/accuracy policy and exception/retention details before release. No new package or endpoint is asserted to exist in the repository solely because it is described here.