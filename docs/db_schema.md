# TernSkool — Database Schema v2.0

D1 / SQLite and Drizzle • complete logical data dictionary

**03 December 2026 | Implementation specification | Full system**

**Source and precedence:** TernSkool_Architecture_v2.0.pdf, infrastructure supplement S01–S10 (03 Dec 2026), followed by retained v1.9 AC-01–AC-10, core v1.8 R1–R11 and Admin A1.0. Companion: TernSkool_Cloudflare_Deployment_v1.md. Complete v1.9 companion specifications are carried forward; v2.0 changes infrastructure and release behavior, not academic scope. Repository, actual Cloudflare plan and live data were not supplied.

Owner reports Pairs 16 and 17 completed. Pairs 01–15 are treated as prior sequence, not independently verified. Reuse existing code; confirm completion of 13-R1, 13-R2, 17-T and optional 08-R1. Apply targeted report revisions before Pair 18; verify infrastructure deltas in existing pairs without rebuilding completed features. Pairs 18–24 and ADM-01–13 are remaining/planned unless repository evidence proves otherwise.

This is a logical schema and migration contract, not a ready-to-run migration. Confirm actual Drizzle names, existing CHECK constraints and data before applying. PK/FK = primary/foreign key. IDs TEXT UUID/ULID; timestamps UTC ISO TEXT; local date YYYY-MM-DD; minutes INTEGER; flags INTEGER 0/1; nullable only where business state permits. Reuse existing fields; additions below are proposed where not explicitly present in baseline.

## 01 / Entity dictionary

### users

id PK; first_name; last_name; email; normalized_email; password_hash nullable; role; email_verified_at; status; created_at; updated_at.

Integrity / access: UNIQUE normalized_email; role INTERN/INSTRUCTOR, add ADMIN only at gated Admin migration. No public ADMIN signup; index role,status.

### intern_profiles

user_id PK/FK users; intern_code TEXT; contact_number; company_name; company_location; course; profile_file_id FK file_assets nullable.

Integrity / access: UNIQUE code, exactly five digits 00001–99999; immutable; own profile.

### instructor_profiles

user_id PK/FK users; contact_number; profile_file_id FK nullable.

Integrity / access: One profile per instructor, no approval gate.

### oauth_accounts

id PK; user_id FK; provider; provider_account_id; provider_email; linked_at.

Integrity / access: UNIQUE(provider,provider_account_id); verified identity linking.

### auth_sessions

id PK; user_id FK; jti_hash; issued_at; last_seen_at; expires_at; revoked_at; user_agent_hash; proposed portal/audience, mfa_verified_at, step_up_at.

Integrity / access: Separate USER/ADMIN sessions, revocation and expiry checked each protected call; no raw token.

### email_challenges

id PK; user_id FK nullable; email; purpose; code_hmac; expires_at; attempts; max_attempts; consumed_at; created_at.

Integrity / access: Single-use, expiry, attempt cap; never raw OTP. Reuse durable challenge pattern for DTR and admin MFA, with distinct purposes.

### classrooms

id PK; instructor_user_id FK; name; image_file_id FK; target_minutes; semester; academic_year; invite_code; status; created_at; location_required default 0; location_policy_version default 0.

Integrity / access: UNIQUE invite_code; positive target_minutes; index instructor_user_id,status; owner-only settings; archive preserves history.

### classroom_memberships

id PK; classroom_id FK; intern_user_id FK; status; joined_at; ended_at; weekend_attendance_enabled default 0; policy_version default 0.

Integrity / access: UNIQUE(classroom_id,intern_user_id); partial unique active membership per intern; index intern_user_id,status.

### attendance_records

id PK; membership_id FK; attendance_date; time_in_at UTC; time_out_at nullable; duration_minutes nullable; status; source; created_at. Preserve originals or correction snapshots; proposed version guard if not existing.

Integrity / access: UNIQUE(membership_id,attendance_date); accepted closed minutes only; index time_out_at and membership/date; conditional transition; no Admin writes.

### dtr_correction_requests

id PK; attendance_id FK; requested_time_in/out; reason; status; instructor_feedback; reviewed_by FK; reviewed_at; original_time_in_snapshot; original_time_out_snapshot.

Integrity / access: Index attendance_id,status; at most one pending request; accepted correction changes effective times atomically, not original evidence.

### announcements

id PK; classroom_id FK; title; body; status; published_at; archived_at.

Integrity / access: Index classroom,status,published_at; only active scoped audience.

### requirements

id PK; classroom_id FK; title; instructions; deadline_at; template_file_id FK nullable; status; created_by FK.

Integrity / access: Index classroom_id,deadline_at,status; classroom-owned template.

### requirement_submissions

id PK; requirement_id FK; membership_id FK; comment; status; submitted_at; reviewed_by FK; feedback; reviewed_at; version_no.

Integrity / access: UNIQUE(requirement_id,membership_id,version_no); enforce one current version, same-class membership; review history immutable.

### requirement_submission_assets (proposed if not existing)

submission_id FK; file_asset_id FK; composite PK.

Integrity / access: Private scoped evidence, retain referenced files.

### evaluations

id PK; membership_id FK; grade_value; grade_scale; remarks; evaluation_text; evaluated_by FK; evaluated_at.

Integrity / access: UNIQUE membership_id; accepted-hour eligibility checked server side; audit updates.

### file_assets

id PK; owner_user_id FK; storage_key UNIQUE; original_name; mime_type; size_bytes; checksum; category; scan_status; created_at.

Integrity / access: R2 private bytes, authorized reference graph; positive size, validated category; no direct public object access or deletion of referenced version.

### audit_logs

id PK; actor_user_id FK nullable; action; entity_type; entity_id; metadata validated JSON; ip_hash; created_at; request_id (proposed if absent).

Integrity / access: Append-only, redacted; index entity/date, actor/date; no raw OTP/token/GPS secrets.

### email_delivery_logs

id PK; user_id FK nullable; provider_message_id; template_key; status; sent_at; failure_code.

Integrity / access: No OTP payload; delivery trace without secrets.

### notifications

id PK; user_id FK; type; title; body; target_url; read_at; created_at.

Integrity / access: Index user/read/date; no daily submission events; weekly review notifications only.

### outbox (reuse or proposed)

id PK; event_key UNIQUE; event_type; recipient/context; safe payload JSON; state; attempts; next_attempt_at; processed_at; last_error.

Integrity / access: Commit with domain transition; claim/retry idempotently, redact failures; no sensitive file bytes.

### classroom_location_slots

id PK; classroom_id FK; label; radius_m INTEGER; active; created_at; archived_at.

Integrity / access: CHECK radius_m 10..3000; index classroom_id,active; cannot enable empty policy.

### membership_location_pins

id PK; membership_id FK; slot_id FK; company_name; map_address nullable; latitude; longitude; locked_at; revoked_at; revoked_by FK.

Integrity / access: CHECK lat -90..90, lon -180..180; partial UNIQUE(membership_id,slot_id) WHERE revoked_at IS NULL; same classroom, immutable; owner reset only.

### attendance_location_checks

id PK; attendance_id FK; action TIME_IN/TIME_OUT; matched_pin_id FK; recorded_latitude; recorded_longitude; distance_m; accuracy_m; radius_m; policy_version; checked_at.

Integrity / access: UNIQUE(attendance_id,action); snapshot survives reset. Live browser coordinates are retained only when classroom location checks are enabled and remain unverified proximity evidence.

### document_formats

id PK; classroom_id FK; type MONTHLY_DTR/WEEKLY_ACCOMPLISHMENT; published_version_id nullable FK; created_at.

Integrity / access: UNIQUE(classroom_id,type); pointer must belong to same format.

### document_format_versions

id PK; format_id FK; version_no; state DRAFT/PUBLISHED/SUPERSEDED; layout_json; created_by FK; created_at; published_at.

Integrity / access: UNIQUE(format_id,version_no); one draft and one current published per format; immutable published layout; structured allow-list.

### document_format_assets

version_id FK; file_asset_id FK; composite PK.

Integrity / access: Classroom-scoped private logo; published references retained.

### classroom_instructor_assignments (conditional, proposed)

id PK; classroom_id FK; instructor_user_id FK; capability VIEW_ONLY/EDIT; status; created_by FK; created_at; revoked_at.

Integrity / access: UNIQUE active classroom,instructor; only owner can manage, no owner transfer; optional 08-R1 repository verification.

### classroom_instructor_invitations (conditional, proposed)

id PK; classroom_id FK; normalized_email; token_hash; capability; invited_by FK; expires_at; consumed_at; revoked_at.

Integrity / access: One active invite per class/email; verified existing instructor acceptance; atomic one-use.

## 02 / Accomplishment model (v1.9 normative)

AC-01 — Daily entry is a private saved record, never a submission. One per own eligible closed DTR; title, activities and optional authorized attachments. Date, membership and hours derived by server. Explicit Save, no autosave.

AC-02 — Calendar shows No DTR, Open/ineligible DTR, DTR only, Saved, Included (submitted weekly snapshot). No daily approval, revision, feedback or submit buttons. Included is derived from weekly history, not a daily review state.

AC-03 — Week is Monday–Sunday in APP_TIMEZONE (default Asia/Manila). All eligible closed DTR dates in selected membership/week need saved entries. Include accepted weekend records; exclude no-DTR days. An unresolved open/flagged DTR blocks final submission until resolved. Empty week cannot generate.

AC-04 — Weekly composer lists required days and lets Intern enter missing daily reports in place using the same Save endpoint; entries persist immediately on calendar. Generate/preview one complete PDF using saved versions, accepted minutes and published weekly format (or default). No manual upload of replacement weekly PDF.

AC-05 — Generation is not submission. Server creates a private PDF and immutable generation snapshot; preview/download the exact file; explicit Submit to Instructor confirms selected week. Recheck ownership, eligibility and source revision at submit. Stale draft requires regeneration; submitted bytes never change.

AC-06 — One logical weekly record per membership/week. States DRAFT → SUBMITTED → APPROVED or REVISION_NEEDED; revision generates a new immutable version then resubmits. No duplicate pending/approved submission. Instructor reviews only submitted PDF and metadata; review feedback belongs to weekly submission version.

AC-07 — Proposed policy: lock editing of days while latest weekly submission is pending or approved; after revision request unlock eligible source days. A saved but unsubmitted generated preview does not lock daily entries. Later accepted DTR corrections never rewrite submitted PDF; surface discrepancy and route to instructor; approved-report reopening is not in scope.

AC-08 — Private attachment files may be listed by filename in PDF; images may be embedded only by supported template/renderer. Do not silently expose raw daily attachment URLs or include other private content. Weekly PDF alone is the academic submission; no access to standalone saved entries by instructor/admin.

AC-09 — Legacy daily review statuses and timestamps retained for audit; map existing valid entries to Saved/Included in new UI without creating artificial weekly submissions. Preserve historical PDF bytes, reviews and attachment references. Disable legacy daily submit/review APIs; return 410 DAILY_SUBMISSION_RETIRED after client rollout.

AC-10 — Use stable ID and version guards for all writes; idempotent generation/submit/review and outbox events. R2 generation occurs before D1 finalize; do not publish a DB reference to failed upload. On stale source/failed DB commit, queue orphan cleanup. No success until canonical server commit.

### daily_accomplishment_reports (extend existing)

id PK; attendance_id FK UNIQUE; membership_id FK; current_version_id FK nullable during migration; created_at; updated_at; legacy status/submitted_at/reviewed_by/feedback/reviewed_at/version_no retained read-only where present.

Integrity / access: One root per eligible own DTR; current version must belong to root. Calendar derives Saved/Included/lock from current version and weekly state. No current daily review state.

### daily_report_versions (proposed)

id PK; daily_report_id FK; version_no INTEGER; title; activities; created_by FK; created_at; legacy_verification_state nullable.

Integrity / access: UNIQUE(daily_report_id,version_no); immutable after Save; validate nonblank title/activities; pointer conditional on expectedVersion. Server scopes date and membership through parent attendance.

### daily_report_version_assets (proposed)

daily_version_id FK; file_asset_id FK; composite PK.

Integrity / access: Only validated owned attachments; never delete versions or references needed by weekly snapshot.

### weekly_accomplishment_reports (extend existing)

id PK; membership_id FK; week_start; week_end; current_version_id FK nullable; latest_submitted_version_id FK nullable; status DRAFT/SUBMITTED/APPROVED/REVISION_NEEDED; version INTEGER; created_at; updated_at; old generated_file_id and review fields retained for reconciliation.

Integrity / access: UNIQUE(membership_id,week_start); Monday to Sunday exactly six days later; service validates timezone. Pointers must belong to root. Index membership/week and status/week.

### weekly_report_versions (proposed)

id PK; weekly_report_id FK; version_no; generation_state READY/LEGACY_UNVERIFIED; generated_file_id FK; format_version_id nullable FK; renderer_version; source_fingerprint; snapshot_identity_json; pdf_checksum; generated_at; submitted_at nullable; review_status nullable (SUBMITTED/APPROVED/REVISION_NEEDED); reviewed_by FK nullable; reviewed_at; feedback; idempotency_key.

Integrity / access: UNIQUE(root,version_no), UNIQUE(root,idempotency_key); content/file immutable after generation; review state transitions only on latest submitted version; submitted_at set once; format NULL means baseline renderer. Index review_status,submitted_at. Historical unknown versions never fabricated.

### weekly_report_items (versioned replacement / migration)

weekly_version_id FK; daily_report_id FK; daily_version_id FK (nullable only for LEGACY_UNVERIFIED); attendance_id FK; attendance_date; effective_minutes; snapshot_title; snapshot_activities; attachment_manifest_json; composite PK(weekly_version_id,daily_report_id).

Integrity / access: Same membership/week; one row per eligible DTR; snapshot effective minutes >=0; immutable after generation; exact source/version used to render. Preserve old weekly_report_items until reconciled.

### Relationship diagram (logical)

users → intern_profiles → classroom_memberships → attendance_records → daily_accomplishment_reports → daily_report_versions → daily_report_version_assets → file_assets/R2. classroom_memberships → weekly_accomplishment_reports → weekly_report_versions → weekly_report_items → daily_report_versions. weekly_report_versions → document_format_versions and generated_file_id → file_assets/R2. Instructor access resolves classroom ownership/delegation through membership; Admin monitoring never follows daily content edges.

## 03 / Admin and support schema

### admin_profiles

user_id PK/FK users; manager_capability INTEGER; created_at; updated_at.

Integrity / access: ADMIN only; manager-only provision/disable; last active manager protected.

### admin_invitations

id PK; normalized_email; token_hash; invited_by FK; expires_at; consumed_at; revoked_at; created_at.

Integrity / access: One active invitation per email; atomic consume, no silent conversion of ordinary user.

### admin_mfa_credentials

id PK; user_id FK; credential_type; protected_secret or public_key; created_at; last_used_at; revoked_at.

Integrity / access: Never expose protected material; credential-type check; Worker-tested encryption/verification; admin only.

### admin_recovery_codes (proposed if not existing)

id PK; admin_user_id FK; code_hash; created_at; consumed_at.

Integrity / access: Single use, atomic consume; no raw codes.

### support_tickets

id PK; reference UNIQUE; creator_user_id FK; category; title; status; priority; assignee_admin_id FK nullable; context_ref validated nullable; version; created_at; updated_at; resolved_at; closed_at.

Integrity / access: Allowed statuses OPEN/IN_PROGRESS/WAITING_FOR_USER/RESOLVED/CLOSED/REOPENED; priority LOW/NORMAL/HIGH/URGENT; index creator/date, status/priority/date, assignee/status.

### support_ticket_messages

id PK; ticket_id FK; author_user_id FK; body; visibility PUBLIC/INTERNAL; created_at.

Integrity / access: Initial description public; only admin creates internal notes; user reads own public only.

### support_ticket_attachments

id PK; message_id FK; file_asset_id FK.

Integrity / access: Visibility inherited from message; private R2; UNIQUE(message_id,file_asset_id).

### support_ticket_history

id PK; ticket_id FK; actor_user_id FK; action; previous/new status or assignment; reason; created_at; request_id.

Integrity / access: Append-only; atomic with versioned ticket transition.

### security_events

id PK; event_type; severity; actor/context references nullable; safe_evidence_json; occurred_at.

Integrity / access: Reuse existing event table; append-only; no secrets or exact live coordinates; index type,date.

### security_event_reviews

id PK; event_id FK; admin_user_id FK; review_status NEW/INVESTIGATING/RESOLVED; findings; ticket_id FK nullable; created_at.

Integrity / access: Append review records; original event untouched; index event/date.

### system_announcements

id PK; author_user_id FK; title; body; audience; status; publish_start; publish_end; created_at; updated_at; archived_at.

Integrity / access: Audience allow-list, valid window, draft/published/archived; only active matching audience.

### health metrics (optional persistence)

Use actual Worker/provider telemetry or bounded safe samples, source, observed_at, state, metric/value.

Integrity / access: No invented health; stale = UNKNOWN; no academic mutations.

## 04 / Migration, transactional integrity and API reference

1. Inventory current tables/columns, CHECKs, FKs, status counts, version history and R2 object checksums. Back up and test fresh/populated staging. 2. Add version tables and nullable pointers; preserve legacy columns, copy only verifiable historical values, preserve all PDF bytes. 3. Backfill daily current records from valid legacy data without creating submissions; create legacy weekly versions from stored files; mark incomplete source history LEGACY_UNVERIFIED. 4. Reconcile row counts, membership links, version pointers, hashes and foreign keys. 5. Deploy compatible reads/writes behind flag; switch calendar/weekly queue, retire old daily APIs after rollout. 6. Before Admin, review users role CHECK migration and all dependent FKs; test existing users unchanged, separate sessions and manager recovery. No destructive reset.

SQLite/D1 constraints are necessary but not sufficient. Conditional state/pointer changes, audit/outbox inserts and related writes must be in a tested D1 atomic batch, with guarded dependent statements that do not run on zero-row updates. R2 upload is outside D1 transaction; only publish metadata after verification; clean orphan objects by safe reference check. Reconcile actual names and test SQL in Worker runtime. Do not use SELECT FOR UPDATE or client-owned hours.

| Report API (/api/v1) | Data contract |
| --- | --- |
| GET /intern/accomplishments/calendar?month=YYYY-MM | Intern own; cells date, attendanceId, eligibility, minutes, reportId, version, saved/included, lock reason. |
| GET /intern/accomplishments/{reportId} (proposed) | Intern own; content, attachments, version, read-only reason. |
| POST /intern/accomplishments | Intern own; attendanceId, title, activities, attachmentIds, idempotency key. 201 saved; unique attendance. |
| PATCH /intern/accomplishments/{reportId} | Intern own; title, activities, attachmentIds, expectedVersion; 200 saved; 409 lock/stale. |
| GET /intern/weekly-reports (proposed) | Own history filtered by membership/week; state, version, feedback, submittedAt, authorized fileId. |
| GET /intern/weekly-reports/readiness?weekStart=YYYY-MM-DD (proposed) | Own membership; required/saved/missing/open days, minutes, template version, canGenerate and canSubmit. |
| POST /intern/weekly-reports/generate | weekStart, membershipId if historical selection allowed; idempotency key; server computes source versions and template. Return weeklyReportId, versionId, fileId, readiness fingerprint. |
| POST /intern/weekly-reports/{weeklyReportId}/submit | versionId, expectedVersion, idempotency key; 200 submitted; atomically lock version and enqueue notification. |
| GET /instructor/classrooms/{classroomId}/weekly-reports | Owner or authorized reviewer; return recent/current/next Monday–Sunday week summaries, selected-week submitted rows, active Intern and status counts, search by name/Intern ID, status filter, and pagination. Include only authorized weekly PDF metadata; no daily accomplishment content. |
| GET /instructor/classrooms/{classroomId}/weekly-reports/{weeklyReportId} (proposed) | Authorized reviewer; selected submitted version, PDF metadata, feedback/history, no draft daily content. |
| POST /weekly-reports/{weeklyReportId}/review | Owner/authorized EDIT reviewer; versionId, decision APPROVED or REVISION_NEEDED, feedback, expectedVersion. Required feedback for revision. |
| GET /files/{fileId}/download | Authorized exact weekly file version; draft owner only; submitted PDF own intern or scoped reviewer; no Admin bypass. |
| POST /intern/accomplishments/{reportId}/submit; legacy instructor daily review routes | Retire after rollout; 410 DAILY_SUBMISSION_RETIRED; no writes. Legacy instructor daily list replaced with weekly queue. |

## 05 / v2.0 scaling schema — required index review

Candidate indexes from architecture S03. Actual names and query plans govern migration; avoid redundant indexes covered by PK/UNIQUE or equality-prefix indexes. Keep all earlier uniqueness and foreign-key rules. Use EXPLAIN QUERY PLAN on representative staging data; compare p95, rows read/written and write overhead before/after. No automatic index creation at Worker startup.

| Table | Candidate index columns | Access pattern |
| --- | --- | --- |
| users | UNIQUE(normalized_email); (role,status) | Login and admin filters |
| classrooms | (instructor_user_id,status) | Owned classrooms |
| classroom_memberships | (classroom_id,status); (intern_user_id,status) | Roster and membership scope |
| attendance_records | UNIQUE(membership_id,attendance_date); (attendance_date,status) | Daily uniqueness; date monitoring joined through membership |
| dtr_correction_requests | (attendance_id,status) | Pending review |
| requirements | (classroom_id,status,deadline_at) | Deadline list; compare existing order |
| daily_accomplishment_reports | UNIQUE(attendance_id) | Calendar join |
| daily_report_versions | UNIQUE(daily_report_id,version_no) | Exact source versions |
| weekly_accomplishment_reports | UNIQUE(membership_id,week_start); (status,week_start) | Readiness, review queue |
| weekly_report_versions | (review_status,submitted_at) | Submitted review filters |
| notifications | (user_id,read_at,created_at) | Unread ordered list |
| outbox | (state,next_attempt_at) | Bounded due-event scan |
| support_tickets | (creator_user_id,created_at); (status,priority,updated_at); (assignee_admin_id,status) | Own tickets, admin queue; reconcile assignee name |
| audit_logs | (actor_user_id,created_at); (entity_type,entity_id,created_at) | Scoped audit history |

Use explicit columns and scoped predicates, parameter binding, bounded indexed joins, keyset cursors with unique tie-breaker, and bounded batch writes. Provisional list sizes 50/default and 100/max. Run heavy index migrations off attendance peaks; measure lock/latency impact; never remove uniqueness to gain speed.

## 06 / Canonical storage, replica and cache contracts

| Data path | Consistency / storage |
| --- | --- |
| D1 primary | All writes, auth/session revocation, permissions, attendance/QDTR/pins, daily saves, readiness, submit/review, file access, accepted minutes and grade eligibility. Canonical audit/outbox atomic with guarded state changes. |
| D1 managed read replica (conditional) | No new writable table or independent DB; asynchronous replication. Explicit projection DAL after primary auth. Sessions API first-unconstrained only for stale-tolerant aggregates, first-primary starts current primary read but subsequent reads are sequential, not globally latest. Use primary for immediate confirmations or trusted server-managed bookmarks for sequential reads. No global Drizzle binding swap; bounded fallback. |
| Redis (conditional) | No relational entity. Per-environment Redis store, server-generated key ternskool:<env>:v2:<projection>:<scope>:<revision>, JSON redacted aggregate + asOf, TTL 15–30s+jitter; no PII, JWT, OTP, raw GPS, PDF/daily text or cached permission. Invalidate/bump revision after commit; outbox retries. Bypass circuit and budget on outage. |
| CDN | Hashed public assets immutable; retain earlier versions during rollout; optional public landing TTL 60–300s. Protected HTML/API/files and QDTR no-store. No shared cache of authorization results. |
| R2 | Private per-environment bytes; immutable unique PDF keys; verify checksum before D1 pointer finalize, reauthorize every download. Cleanup only confirmed unreferenced objects after safe retention. |

## 07 / Async PDF data model (Pair 17)

The async 202 path is implemented alongside the synchronous 200 compatibility path. No generation job can submit or review a report.

### report_generation_jobs

id TEXT PK; membership_id FK; week_start; scoped idempotency_key; source_fingerprint; request_snapshot_json containing the expected version and source fingerprint; state QUEUED/RUNNING/READY/FAILED/STALE; attempts; lease_token; lease_expires_at; next_attempt_at; weekly_report_id and weekly_version_id nullable; failure_code nullable; created_at; updated_at.

Integrity / access: UNIQUE (membership_id, week_start, idempotency_key); index (state,next_attempt_at); same membership/week for source and result; READY requires a verified result version/file; lease claim and finalization conditional; attempts nonnegative; never store raw private text in job payloads. The Intern job GET is ownership-scoped and exposes result IDs only in READY state.

### weekly_report_generation_outbox

One row per job with UNIQUE(job_id), state PENDING/PROCESSING/DELIVERED/FAILED, attempts, next_attempt_at, lease_token/lease_expires_at and timestamps. The job and outbox event are inserted in one D1 batch. The Cron worker claims both event and job with conditional leases, retries transient failures at most three times, and marks stale sources without submission. Job failure is the terminal/DLQ state; no raw report content is copied to the outbox.

### weekly_auto_submit_attempts

One row per membership/week, scoped idempotency key, state PENDING/PROCESSING/SUBMITTED/SKIPPED, attempts, nullable next_attempt_at (legacy compatibility), lease expiry, safe reason and timestamps. The scheduled Worker reads only active memberships with the opt-in enabled, retries bounded failures, and sends one Intern notification for skipped incomplete/stale reports. It calls the normal guarded submit service only after generating or selecting the current READY version; PDF generation alone never submits.

Atomicity: the job and generation outbox event are committed together. The consumer claims a lease, renders from sources that still match the queued fingerprint, writes a unique private R2 object, verifies its checksum, then finalizes the immutable version and job with conditional D1 writes. Changed source → STALE; failed upload/commit → no ready reference and orphan cleanup. Duplicate delivery and expired leases cannot overwrite a submitted file. Submit remains a separate primary transaction.

## 08 / Expand-contract migration and recovery
- Inventory actual Drizzle schema, indexes, constraints, migration history and R2 references; prove fresh and populated staging; retain backups and recovery bookmark before production change.
- Apply additive tables/nullable or defaulted columns/indexes first; keep old and new code, sessions and queued payloads compatible. Backfill in bounded idempotent chunks and reconcile counts, FKs, pointers, accepted minutes and PDF checksums before switching reads.
- Keep old assets and columns until old Worker versions, clients and jobs are retired and rollback window closes. Contract/destructive migrations are separate approved releases. Feature flags default OFF; never disable security.
- Use distinct local/staging/prod D1 and R2 bindings, queue/DLQ and Redis stores; no staging credentials able to mutate prod. Roll back Worker only if compatible; otherwise forward-fix. Time Travel restore into separate recovery DB with reconciliation of newer writes, not routine rollback.
- Future partitioning only after measured primary saturation and reviewed tenant directory/auth/migration design; no dual writes or cross-store attendance transaction in v1.
