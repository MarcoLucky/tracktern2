# TrackTern — Test-Driven Development Plan v2.0

Red → Green → Refactor • full-system verification matrix

**03 December 2026 | Implementation specification | Full system**

**Source and precedence:** TrackTern_Architecture_v2.0.pdf, infrastructure supplement S01–S10 (03 Dec 2026), followed by retained v1.9 AC-01–AC-10, core v1.8 R1–R11 and Admin A1.0. Companion: TrackTern_Cloudflare_Deployment_v1.md. Complete v1.9 companion specifications are carried forward; v2.0 changes infrastructure and release behavior, not academic scope. Repository, actual Cloudflare plan and live data were not supplied.

Owner reports Pairs 16 and 17 completed. Pairs 01–15 are treated as prior sequence, not independently verified. Reuse existing code; confirm completion of 13-R1, 13-R2, 17-T and optional 08-R1. Apply targeted report revisions before Pair 18; verify infrastructure deltas in existing pairs without rebuilding completed features. Pairs 18–24 and ADM-01–13 are remaining/planned unless repository evidence proves otherwise.

TDD means Test-Driven Development. This is a test specification, not executed tests. Before modifying an existing completed pair, reproduce a failing regression test for changed behavior. Write a failing test (Red), implement minimal passing behavior (Green), refactor without changing behavior, rerun relevant tests and capture output. Use actual repository test tooling; proposed Vitest/Workers pool and Playwright only if compatible. Unit: pure rules; integration: Worker Route Handlers + D1/R2; end-to-end: real browser role flows; migration: populated and fresh staging.

## 01 / Test fixtures and evidence

Seed Intern A and B in class A, Intern C in class B; owner I-A and I-B; optional assigned VIEW_ONLY and EDIT; Admin ordinary, manager, suspended account. Seed eligible closed DTR, open DTR, accepted weekend, noneligible flagged DTR, accepted correction, same date in another membership, private R2 assets, published weekly and monthly formats, prior submitted PDF. Freeze server clock at campus date boundaries; use isolated D1/R2, test email adapter and mock controlled provider faults; never use production student data.

Each test records ID, pair, fixture, Given/When/Then, actual result, status, commit and evidence. Assert HTTP status/error code and database/R2 side effects, not merely displayed success. Reject without writes or misleading audit. Run lint, type-check, focused tests, full regression, Worker build and staging smoke; exact commands determined from package scripts. No actual repository was provided.

## 02 / Pair coverage (all modules)

### T-01 | Worker foundation

Given: authorized fixture and isolated D1/R2 bindings; no domain migration.. When: exercise GET /health (verify actual route); server binding smoke.. Then: Worker build, binding smoke, route access.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Public, intern, instructor route shells; loading/error/404. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-02 | Schema and shared primitives

Given: authorized fixture and isolated Base identity, classroom, attendance, workflow, file and audit tables.. When: exercise DAL typed query; no feature endpoint.. Then: Fresh D1 migration, FK and unique constraints; keyboard controls.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Design tokens, inputs, cards, tables, modal, status, sidebar. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-03 | API and security foundation

Given: authorized fixture and isolated auth_sessions, audit_logs; durable challenge/rate state as required.. When: exercise /api/v1 envelope; auth/role/ownership/CSRF/rate guards.. Then: 401/403/404, invalid DTO, CSRF, no secrets.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Shared API client, route guards, field error handling. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-04 | Registration and intern ID

Given: authorized fixture and isolated users, intern_profiles, instructor_profiles. When: exercise POST /auth/register/intern; /auth/register/instructor. Then: Concurrent ID/email collisions, leading zeros, no ADMIN signup.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Role choice; register, verify prompt. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-05 | Login and Google OAuth

Given: authorized fixture and isolated users, oauth_accounts, auth_sessions. When: exercise POST /auth/login, /auth/logout; GET /auth/me; OAuth initiation/callback existing routes. Then: Invalid credentials, OAuth state/nonce, revoked cookie, wrong role.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Email/password login, Google callback, role redirect, logout. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-06 | Email OTP and recovery

Given: authorized fixture and isolated email_challenges, users, auth_sessions, email_delivery_logs, outbox. When: exercise POST /auth/email/verify/request, /confirm; /auth/password/forgot, /verify-otp, /reset. Then: OTP expiry/replay/attempt cap, reset revokes sessions.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Verify email; resend countdown; forgot, OTP, new password. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-07 | Classroom and enrollment

Given: authorized fixture and isolated classrooms, classroom_memberships. When: exercise GET/POST /instructor/classrooms; GET /intern/classrooms; POST /classroom-memberships/join. Then: Code collision, archived class, one active membership.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Instructor create/list class; intern code join; class landing. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-08 | Classroom settings and roster

Given: authorized fixture and isolated classrooms, classroom_memberships, audit_logs. When: exercise GET /classrooms/{classroomId}/intern-view; PATCH /instructor/classrooms/{classroomId}; GET .../interns; POST .../invite-code/rotate. Then: Owner-only writes; scoped roster; invalid target hours.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Class overview, Interns, Settings, rotate code, archived/read-only state. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-08-R1 | Co-instructor compatibility (conditional)

Given: authorized fixture and isolated Proposed classroom_instructor_assignments, classroom_instructor_invitations. When: exercise Proposed POST/GET /instructor/classrooms/{classroomId}/co-instructors; PATCH/DELETE .../{assignmentId}; POST /co-instructor-invitations/accept. Then: VIEW_ONLY cannot approve; EDIT only assigned review actions; owner settings only; revoke immediate.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Settings invite by email, View only/Edit, revoke; invite acceptance. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-09 | Class announcements

Given: authorized fixture and isolated announcements, notifications, outbox. When: exercise POST /instructor/classrooms/{classroomId}/announcements; GET /intern/announcements; existing edit/archive routes. Then: Cross-class denial; archive not displayed; dedupe notices.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Instructor create/edit/publish/archive; intern feed. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-10 | Private file storage

Given: authorized fixture and isolated file_assets, R2, relationship tables. When: exercise POST /files/upload-intents, /files/complete; GET /files/{fileId}/download; DELETE /files/{fileId}. Then: Bad MIME/size, expired URL, foreign file, referenced object retention.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Reusable uploader, progress, retry, authorized download. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-11 | Account settings

Given: authorized fixture and isolated users, profiles, file_assets, email_challenges, auth_sessions. When: exercise PATCH /account/profile; POST /account/email-change/request, /confirm; /account/password/change. Then: Immutable role/code; current/new verification; other sessions revoked and current session rotated but retained after password change. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Profile/avatar, password, email change, logout. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-12 | Requirements and submissions

Given: authorized fixture and isolated requirements, requirement_submissions, attachment links, file_assets. When: exercise POST /instructor/classrooms/{classroomId}/requirements; GET /intern/requirements; POST /requirements/{requirementId}/submissions; GET /instructor/requirements/{requirementId}/submissions; POST /submissions/{submissionId}/review. Then: Deadline rules, versioning, review scope and file denial.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Instructor requirements/editor/submission queue; intern template download, upload and submit. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-13 | Attendance and DTR

Given: authorized fixture and isolated attendance_records, memberships, audit_logs. When: exercise GET /intern/attendance; existing authenticated time-in/out/undo routes; GET /instructor/classrooms/{classroomId}/attendance. Then: Unique day, server time, duplicate/replay, closed minutes and undo guards.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Intern DTR clock/status/history; time-in/out, eligible undo. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-13-R1 | Weekend policy

Given: authorized fixture and isolated classroom_memberships.weekend_attendance_enabled, policy_version; audit. When: exercise PATCH /instructor/classrooms/{classroomId}/interns/{membershipId}/weekend-attendance. Then: Both weekend days only when enabled; weekday unchanged; no history rewrite.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Roster switch, intern eligibility, weekend calendar. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-13-R2 | Geofence and locked company pins

Given: authorized fixture and isolated classrooms location policy; classroom_location_slots, membership_location_pins, attendance_location_checks. When: exercise PATCH /instructor/classrooms/{classroomId}/location-policy; GET/POST .../location-slots; PATCH/DELETE .../location-slots/{slotId}; GET /intern/classrooms/{classroomId}/locations; POST .../locations/{slotId}; DELETE /instructor/classrooms/{classroomId}/interns/{membershipId}/locations/{slotId}. Then: Radius/accuracy boundary, reset history, race, QDTR parity, location off no request.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Classroom Locations, intern map/setup, DTR permission/error. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-14 | Public landing and QDTR

Given: authorized fixture and isolated attendance_records, durable verification challenges, audit_logs. When: exercise GET /qdtr/context; POST /qdtr/verify, /time-in, /time-out. Then: No ID-only attendance, replay, weekend/geofence parity.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Landing clock/weather, ID, second factor, confirm time action. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-15 | DTR corrections

Given: authorized fixture and isolated dtr_correction_requests, attendance_records, audit_logs. When: exercise POST /attendance/{attendanceId}/correction-requests; GET /instructor/classrooms/{classroomId}/corrections; POST /corrections/{requestId}/approve, /reject. Then: Original unchanged pending; atomic approval; duplicate/cross-class denial.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Intern request and history; instructor original/request comparison and approve/reject. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-16 | Daily private accomplishment records (revision)

Given: authorized fixture and isolated daily_accomplishment_reports, daily_report_versions, daily_report_version_assets, attendance_records. When: exercise GET /intern/accomplishments/calendar; GET /intern/accomplishments/{reportId}; POST /intern/accomplishments; PATCH /intern/accomplishments/{reportId}; retire daily submit/review. Then: Save persists; no instructor notification/access; one report per DTR; stale/locked denied.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Calendar/date editor, Save, edit, private attachments; no submission/review. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-17-T | Document format builder

Given: authorized fixture and isolated document_formats, document_format_versions, document_format_assets, file_assets. When: exercise GET /instructor/classrooms/{classroomId}/document-formats; GET/PUT .../{type}; POST .../{type}/preview, /publish. Then: Draft not used; published immutable; reject unsafe fields/HTML; Worker PDF.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Class settings two independent format cards; blank editor, preview, publish. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-17 | Weekly PDF submission (revision)

Given: authorized fixture and isolated weekly_accomplishment_reports, weekly_report_versions, weekly_report_items, daily_report_versions, file_assets, Drive active/history connections, generation jobs/outbox and auto-submit attempts. When: exercise synchronous POST /intern/weekly-reports/generate, Prefer: respond-async, owner-only GET /intern/weekly-reports/jobs/{jobId}, explicit submit, instructor classroom weekly-report dashboard filters/aggregates, review, weekly deadline/preference routes and authorized file download. Then: Missing/stale/open week blocked; exact PDF immutable; manual submission requires active Drive; disconnected auto-submit is skipped/notified without disabling the preference; account switching preserves old-file access and uses the new account for future uploads; duplicate delivery and expired leases safe; revision creates a new version; week summaries, search/status/page filters and reviewer/file reads are class-scoped. Assert exact response and persisted state; verify denied requests have no unauthorized side effects.

Browser: Week picker, missing-day inline editor, readiness, Generate, bounded async status polling/resume, exact preview, separate Submit, disconnected-Drive connect prompt and manual retry after OAuth, versioned history; instructor weekly queue/review/deadline; Intern auto-submit preference. Verify loading, no-data, error, stale recovery, keyboard and responsive behavior; server confirmation for mutations.

### T-18 | Progress and monthly DTR PDF

Given: authorized fixture and isolated attendance_records, corrections, memberships, document formats, file_assets if stored. When: exercise GET /intern/progress; GET /intern/progress/export.pdf?month=YYYY-MM. Then: Accepted closed minutes, month boundaries, independent monthly format.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Intern progress and month selector; instructor roster hours. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-19 | Dashboards

Given: authorized fixture and isolated Scoped aggregates of membership, attendance, weekly submissions, requirements, announcements. When: exercise GET /intern/dashboard; GET /instructor/dashboard. Then: No daily pending review; current timed-in canonical, page size 5.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Intern progress/recent DTR/weekly report status; instructor KPI/currently timed-in/pending weekly reviews. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-20 | Grades and evaluation

Given: authorized fixture and isolated evaluations, attendance_records, memberships, audit. When: exercise GET /instructor/classrooms/{classroomId}/evaluations; POST .../interns/{internUserId}/evaluation; PATCH /evaluations/{evaluationId}. Then: Below target blocked server-side; exact threshold works; owner only.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Instructor eligible roster, evaluation form; intern released grade/remarks. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-21 | Notifications and Cron

Given: authorized fixture and isolated notifications, outbox, email_delivery_logs. When: exercise Existing notification list/read routes; internal Cron/outbox dispatch (not public). Then: Dedupe and retry; no daily submit/review emails; provider failure safe.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Notification UI, read state, reminders; weekly-only review events. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-22 | Audit and archive

Given: authorized fixture and isolated audit_logs, lifecycle timestamps, retained files and versions. When: exercise Existing scoped archive/history endpoints; no generic admin academic mutation.. Then: Audit actor/reason; no hard delete evidence; archive preserves snapshots.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: History timelines, archive confirmation and historical read. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-23 | Security and QA

Given: authorized fixture and isolated Fresh and populated migration test DB; private R2 fixture.. When: exercise Exercise all API contracts and negative paths.. Then: All TDD gates incl report migration, auth and permissions.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: E2E, mobile/tablet, error/accessibility tests. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-24 | Deployment and handover

Given: authorized fixture and isolated D1 backups/migrations, R2 preservation, staging/prod bindings.. When: exercise Worker health/smoke; no new domain endpoint.. Then: Build, deploy, migration reconciliation, rollback/forward fix.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Production smoke, docs, failure states. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-ADM-01 | Identity/MFA

Given: authorized fixture and isolated users, admin_profiles, admin_invitations, auth_sessions, admin_mfa_credentials. When: exercise POST /admin/auth/login, /mfa/verify, /invitations/accept; GET /admin/auth/me; POST /admin/auth/logout. Then: Wrong audience, no public signup, MFA replay, revoke.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Admin login, MFA enrollment/verify, recovery, logout. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-ADM-02 | Admin shell/dashboard

Given: authorized fixture and isolated Read projections: users/classrooms/attendance/tickets/security. When: exercise GET /admin/dashboard. Then: Aggregates reconcile, unknown not zero, no private report content.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: KPI cards, incidents, navigation, trend filters. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-ADM-03 | User management

Given: authorized fixture and isolated users, auth_sessions, audit_logs. When: exercise GET /admin/users, /{id}; POST /admin/users/{id}/suspend, /restore, /revoke-sessions. Then: Reason + recent MFA; preserve academic rows, deny admin target.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Filter/list, safe detail, suspend/restore/revoke confirmation. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-ADM-04 | Classroom monitoring

Given: authorized fixture and isolated classrooms, memberships, accepted attendance projection. When: exercise GET /admin/classrooms, /{id}. Then: Read-only; no private roster/pin/report details beyond scope.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Class list/detail, owners, roster count, read-only metrics. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-ADM-05 | Support tickets

Given: authorized fixture and isolated support_tickets, support_ticket_messages, support_ticket_attachments, support_ticket_history, file_assets, outbox. When: exercise GET/POST /support/tickets; GET .../{id}; POST .../{id}/messages, /reopen; GET /admin/tickets, /{id}; PATCH .../{id}; POST .../{id}/messages, /transitions; existing files APIs. Then: Owner/visibility, state/version, upload scope, no academic mutation.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: User Help & Support list/create/detail/reopen; Admin queue, assignment, replies/internal notes, transitions. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-ADM-06 | Attendance monitoring

Given: authorized fixture and isolated attendance_records, correction/evidence safe projections. When: exercise GET /admin/attendance. Then: Canonical effective minutes; no coordinates or update routes.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Read-only date/class/status list, summaries, diagnostic detail. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-ADM-07 | Security monitoring

Given: authorized fixture and isolated security_events, security_event_reviews, support_tickets. When: exercise GET /admin/security-events, /{id}; POST .../{id}/reviews. Then: Append original evidence, review history, no auto suspension.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Event queue, safe evidence, findings and link ticket. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-ADM-08 | Audit logs

Given: authorized fixture and isolated audit_logs, file_assets if export stored. When: exercise GET /admin/audit-logs, /export. Then: Redaction, step-up, export cap, audit export.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Filter, redacted detail, bounded export with reason. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-ADM-09 | System announcements

Given: authorized fixture and isolated system_announcements, notifications/outbox. When: exercise GET/POST /admin/announcements; PATCH .../{id}; POST .../{id}/publish, /archive; GET /system-announcements. Then: Audience/window, no unpublished exposure, dedupe.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Draft editor, audience/schedule, publish/archive; user banner. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-ADM-10 | System health

Given: authorized fixture and isolated Telemetry adapters; optional persisted safe health samples. When: exercise GET /admin/system-health, /metrics. Then: Stale/unavailable UNKNOWN; no provider secrets or write on refresh.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Service status, last checked, failure summaries, runbook. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-ADM-11 | Operational reports

Given: authorized fixture and isolated Read-only projections; file_assets if stored; audit_logs. When: exercise GET /admin/reports, /export. Then: Bounded export, step-up, no bulk private academic data.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Date/period aggregate preview, export. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-ADM-12 | Settings and admin management

Given: authorized fixture and isolated admin_profiles, admin_invitations, admin_mfa_credentials, auth_sessions. When: exercise GET/PATCH /admin/settings/profile; POST /admin/settings/mfa/*; GET /admin/administrators; POST .../invitations, /{id}/disable. Then: Last manager protected; invite one-use; manager + step-up.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Own profile/MFA/recovery; manager list/invite/disable. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

### T-ADM-13 | Admin QA and release

Given: authorized fixture and isolated Migration/rollback fixtures, audit and support/R2. When: exercise All /admin and /support APIs; no academic write routes.. Then: Core regression, manager recovery, feature gate and release smoke.. Assert exact server response and persisted state; verify denied wrong-role or cross-scope requests have no unauthorized side effects.

Browser: Cross-role browser tests, release/handover. Verify loading, no-data, error, correct actions, keyboard and responsive behavior; server confirmation for mutations.

## 03 / Detailed report regression scenarios

| ID / Given | When | Then |
| --- | --- | --- |
| AC-T01 — Closed own DTR without report | Open date, Save title/activities | 201; one root and version; Saved calendar, no notification, instructor queue unchanged |
| AC-T02 — No DTR/open/flagged/foreign DTR | POST daily entry using invalid ID | 403/404 or 422; no row/file binding |
| AC-T03 — Same eligible attendance; concurrent creates | Send two requests | One root; idempotent retry or conflict; no duplicates |
| AC-T04 — Existing saved report v1 | Edit using expectedVersion then stale v1 | v2 persists; stale 409, old v1 intact |
| AC-T05 — Private saved daily report | Instructor/Admin read or download attachment | Denied; no body/filename leakage |
| AC-T06 — Week with required closed dates and one missing | Load readiness then generate | Missing list; generate blocked; no PDF or submission |
| AC-T07 — Open or unresolved flagged DTR | Try submit selected week | Blocked; show correction/help path |
| AC-T08 — Week with accepted Saturday/Sunday and absent days | Readiness and generation | Include accepted weekend; no-DTR dates excluded; local date ordering |
| AC-T09 — Empty week | Generate | 422 no eligible days; no fake PDF |
| AC-T10 — Missing report in weekly composer | Save inline, leave/reopen calendar | Same saved report persists; readiness updates; no instructor action |
| AC-T11 — All required reports saved; published format | Generate then preview/download | One private PDF with every date/title/activity, correct total, format ID, snapshot and matching checksum; no submission |
| AC-T12 — PDF renderer error or R2 upload failure | Generate | No ready version/submit; safe retry; orphan cleanup if needed |
| AC-T13 — Ready draft PDF, source edit or accepted correction before submit | Submit old version | 409 stale; regenerate using new source; old draft does not lock entry |
| AC-T14 — Ready unchanged draft | Submit and retry same key | One submitted version, one audit/outbox, exact PDF checksum matches preview; instructor queue now visible |
| AC-T15 — Two concurrent submit requests | Submit same logical week | Only one succeeds or same idempotent response; no duplicate pending version |
| AC-T16 — Submitted pending weekly version | Edit daily source | 409 locked; read-only calendar; historical PDF unchanged |
| AC-T17 — Authorized instructor and wrong-class reviewer | Review exact submitted version | Authorized success; foreign/VIEW_ONLY/Admin denied; no draft daily content |
| AC-T18 — Pending version with revision request | Submit missing feedback then valid feedback | Required feedback validation; revision unlocks eligible days; one notice |
| AC-T19 — Revision needed | Edit, generate, resubmit | New immutable version; old PDF/checksum/feedback preserved; same root |
| AC-T20 — Approved weekly report | Try resubmit/edit and change template | Denied edits/submits; historical PDF unchanged; default/independent monthly unaffected |
| AC-T21 — Legacy daily submissions and weekly PDFs | Run staged migration | No new weekly submissions invented; counts/checksums match; unknown history marked; old review routes no writes |
| AC-T22 — New UI with old daily submit call | Call retired route after rollout | 410 DAILY_SUBMISSION_RETIRED; no side effects |
| AC-T23 — PDF with long activity, multipage rows, Unicode names and optional files | Render in Worker | Readable wrapping/page breaks; correct full content; no unauthorized attachment URL |
| AC-T24 — Source changed during generation or submit | Race conditional writes | No false submitted state, audit or notice; orphan cleanup and retry |
| AC-T25 — R2 file with revoked permission | Try direct/private download after revoke | 403/404; no public object URL; no Admin bypass |
| AC-T26 — Post-submission correction | Approve legitimate correction through Instructor | Progress updates canonical minutes; prior weekly PDF remains exact; discrepancy surfaced |
| AC-T27 — Duplicate async generation delivery / expired lease | Queue once, deliver twice, expire and reclaim a lease | One READY version and checksum; outbox/job state guarded; no submission from consumer |
| AC-T28 — Async stale source, R2 failure, and old client | Change source during render, fail R2, then use synchronous 200 client | STALE/FAILED safe recovery; orphan cleanup; legacy 200 remains usable; no false ready file |
| AC-T29 — Auto-submit weekday, disabled preference, incomplete week | Exercise all Monday–Sunday deadlines and retry Cron; toggle preference | Default off; selected due date correct in Asia/Manila; complete week submits once; incomplete/stale week is skipped and Intern notified once |

## 04 / Cross-module security and release scenarios

| Test | Given / when | Expected result |
| --- | --- | --- |
| SEC-01 | Public register/OAuth role ADMIN | Reject; no user privilege escalation |
| SEC-02 | Ordinary cookie on admin route; admin cookie on academic mutation | Deny both; separate audiences, role and status recheck |
| SEC-03 | Expired/replayed OTP, DTR or MFA challenge | Reject; durable one-use; attempt caps |
| SEC-04 | QDTR ID only, weekend denied, location outside range, poor accuracy | No attendance; shared authenticated/kiosk service; no fabricated GPS |
| SEC-05 | Concurrent time-in/out/undo and correction approval | Canonical state only; original evidence preserved; no false audit |
| SEC-06 | Cross-class attachment or template ID | No private R2 access; publish/read guard |
| SEC-07 | Support internal note and attachment requested by user | Denied; own public thread only |
| SEC-08 | Admin ticket/attendance routes attempt timestamp or report update | Denied; verify all academic tables unchanged |
| SEC-09 | Account suspend or revoke without recent MFA/reason | Denied; valid operation revokes sessions, academic history retained |
| SEC-10 | Manager invitation reuse or last-manager disable | Reject; recovery path verified |
| SEC-11 | Security review and audit export | Original events immutable; bounded redaction; audited access |
| SEC-12 | Telemetry unavailable, email/PDF/R2 outage | UNKNOWN or actionable failure; no fabricated success; retry outbox |
| SEC-13 | Template draft / malformed layout / cross-class logo | No draft publication or arbitrary code; old versions intact |
| SEC-14 | Mobile 360px, tablet, desktop, keyboard and screen reader | Two KPI cards per row where relevant; filter popup save/cancel/clear, focus, labels, no overflow |
| SEC-15 | Populated migration and role CHECK rebuild | FK integrity and ordinary account counts intact; no destructive restore |
| SEC-16 | Archive class/account or revoke co-instructor | Preserve old evidence; deny new writes and downloads where revoked |
| SEC-17 | Target-hours just below/equal/above | Evaluation only at/above; canonical minutes, server guard |
| SEC-18 | Wrong CSRF/origin, invalid payload, rate burst, SQL injection | Safe 4xx/429, no state change or secret in logs |
| SEC-19 | Support resolve/close/reopen stale transition | Version check, public explanation, idempotent history/outbox |
| SEC-20 | System announcements future/out-of-audience/archive | Hidden until active, no wrong audience notice |
| SEC-21 | Staging → production release with flag OFF | Existing intern/instructor smoke passes; Admin gate only after all security tests |

## 05 / Release checklist

Red/Green/Refactor evidence for each changed issue; real D1/Worker integration; exact PDF checksum and file authorization; responsive/browser acceptance; migration reconciliation and backups; no unreviewed critical/high security regressions; school policy decisions resolved; Admin feature gate after core release. Document skipped tests with reason and owner. All scenarios are planned, not passed.

## 06 / v2.0 scaling and resilience test matrix

All cases below are NOT RUN. Use synthetic staging fixtures, same adapter/runtime and representative indexes, PDF sizes and traffic patterns. Record workload, plan, SHA, Worker version, commands, p50/p95/p99, status/error distribution, rows read/written, queue delay, cache rate, correctness counts and redacted evidence. Redis/replica/queue tests required when enabled, otherwise explicitly record disabled and test fallback path.

| Test ID / pair | Given / when | Expected / evidence |
| --- | --- | --- |
| SCALE-01 / 01,03 | Concurrent requests hit different Worker instances; revoke session during test | No sticky process state; primary revocation immediate; no secret in logs/client. |
| SCALE-02 / 02,18,19 | Representative large roster/DTR/weekly/support data; EXPLAIN QUERY PLAN before and after migration | Index used for intended predicate; bounded rows and latency; no redundant indexes, uniqueness or FK regression. |
| SCALE-03 / 13,14 | 500 arrivals in 5 min then 5,000/5 min, include 3 illustrative requests/action, OTP and dashboard reads; burst 2x expected | Measure p95 reads <500ms, writes <1s excluding user wait, 5xx <0.5% provisional; no duplicate/lost confirmed DTR or bypass. |
| SCALE-04 / 17 | Generate and submit from 10% enrolled at deadline, long multipage reports/templates | Measure p95 PDF <30s at tested size (provisional), queue delay/CPU/memory/R2; exact checksum and immutable submitted file. |
| SCALE-05 / 21,22 | One-hour mixed read/write soak | No accumulating outbox/stale leases, memory exhaustion or corrupt snapshots; bounded refresh. |
| SCALE-06 / 02,19 | Optional replica intentionally stale; revoke membership, mutate attendance, refresh confirmation | Primary checks deny revoked access; current confirmation accurate; only approved aggregate stale/as-of; no replica write or unbounded fallback. |
| SCALE-07 / 19,ADM-02 | Optional Redis hit/miss/timeout/poisoned or wrong-scope key; concurrent invalidation | Authorize on primary; no PII/private data; scoped key + TTL/jitter; bounded fallback/circuit; attendance unaffected. |
| SCALE-08 / 03,10,14 | CDN request with cookie/Set-Cookie, private PDF, QDTR lookup and public immutable JS | Private no-store and no shared cache; public hash asset cacheable; old asset retained; no cross-user response. |
| SCALE-09 / 17 | 202 generation, duplicate event, expired lease, stale fingerprint, R2/D1 failure | One guarded ready result; STALE or FAILED safe; no false reference; orphan reconcile; no consumer submission; 200 legacy supported. |
| SCALE-10 / 21,22 | Queue publication or ack lost, duplicate delivery, provider failure, DLQ | Durable outbox survives; bounded retries and event dedupe; no duplicate canonical transitions; delivery caveat documented. |
| SCALE-11 / 13,16,17 | D1 overload/timeout after commit or before commit; retry same key | 429/503 as appropriate, Retry-After; canonical lookup before retry; input retained; no fake success or duplicate. |
| SCALE-12 / 10,17 | R2 outage or PDF failure | Daily saves still work; private preview failure retry; no Submit without READY verified file. |
| SCALE-13 / ADM-10 | Telemetry stale/missing; health endpoint polled | UNKNOWN source/time; bounded readiness read, no persistent write or sensitive detail. |
| SCALE-14 / 03,06,14 | Burst login/OTP/QDTR/upload/export/generate | WAF and durable per-account caps; invalid/replay denied; no edge-only authorization bypass. |
| SCALE-15 / 19,ADM-11 | Large list filters, repeated refresh/export | Bounded page 50/default 100/max proposed; stable cursor, scoped projections, no unbounded polling or bulk private export. |

## 07 / CI/CD and migration compatibility tests

| Test ID | Given / when | Expected / release evidence |
| --- | --- | --- |
| REL-01 | PR from feature branch fails lint, typecheck, tests, build or security gate | Cannot merge/release; no prod credentials in PR jobs. |
| REL-02 | Staging Worker points at wrong binding or env | Fail closed; staging never touches prod D1/R2/Redis/queues; independent OAuth/email. |
| REL-03 | Merge reviewed SHA, stage migrations and E2E | Exact tested artifact/SHA recorded; approval required before production; competing auto-deploy off. |
| REL-04 | Fresh and populated D1 expand migration with old/new code and jobs | FK/uniqueness/count/checksum reconciliation; old/new DTOs and payloads interoperate; bounded backfill; no destructive contract in same release. |
| REL-05 | Cross-version browser HTML, hashed assets, Server Actions and routes during canary | Existing sessions valid; no broken assets, incompatible routes or draft loss; if skew not proven, no percentage rollout; deploy compatible code flags OFF. |
| REL-06 | Flag OFF then approved cohort ON | New feature absent by default; current role/security enforced; no bypass from manipulated client flag. |
| REL-07 | Two prod release attempts or canceled workflow | Serialize; do not interrupt migration/promotion; approve exact SHA and record previous version/backup. |
| REL-08 | Canary unhealthy 5xx/p95 or security/data issue | Stop immediately for security/lost or duplicate write/wrong PDF; investigate sustained budget failure 10min/two windows or queue age >5min; disable feature and compatible rollback/forward-fix. |
| REL-09 | Rollback old Worker against expanded schema and pending job payloads | Current attendance, session and PDF data preserved; compatibility tested. If incompatible, forward-fix; no routine database restore. |
| REL-10 | Simulate disaster recovery in separate database | Restore bookmark, compare counts/checksums, reconcile post-bookmark writes and R2 refs; record school-approved RPO/RTO and actual results; no production restore rehearsal. |
| REL-11 | First production bootstrap and domain cutover | No previous version; staging approval and smoke first; verify expected domain/bindings and no unintended preview access; monitor baseline. |
| REL-12 | Enable Admin after core release | All existing intern/instructor flows pass; separate MFA/audience; no academic writes or cached privilege; gate off on failure. |

Provisional objectives are not observed capacity. Confirm real quotas/costs and school recovery objectives before launch. Required v1 test gates must pass with actual evidence. Optional growth features require their own measured need, compatibility tests and disable/bypass plan. See TrackTern_Cloudflare_Deployment_v1.md for release commands. No code, database or live infrastructure was tested or changed by this document.
