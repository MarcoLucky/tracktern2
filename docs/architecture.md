TERNSKOOL / v2.0 

SYSTEM ARCHITECTURE 

###### **TERNSKOOL / PRODUCT & ENGINEERING** 

### **System architecture v2.0** 

###### **Scalability, reliability and safe production releases** 

03 December 2026 | Normative infrastructure supplement to v1.9 

Complete retained baseline: v1.9 (including the v1.8 core blueprint and Admin A1.0). This supplement takes precedence for infrastructure, performance and deployment only. All AC-01–AC-11 accomplishment rules and Admin boundaries remain in force. Original pages and feature IDs are preserved.

|**Decision**|**Implementation direction**|
|---|---|
|Application|Existing Next.js App Router modular monolith on Cloudflare Workers. Keep the adapter already<br>validated; do not switch frameworks at release.|
|Traffic|Cloudflare-managed edge routing, horizontal Worker scaling, WAF and CDN. Dedicated origin<br>load balancer only if independent origin pools are added.|
|Database|D1 canonical primary writes; targeted indexes; optional managed read replicas through<br>Sessions API. No multi-primary attendance.|
|Cache|CDN for immutable static assets; optional Upstash Redis cache-aside for low-risk derived<br>aggregates, with bypass on outage.|
|Async|Durable D1 outbox; queue consumers for heavy PDF work and notifications once needed;<br>bounded retries and dead-letter queue.|
|Delivery|Isolated environments; GitHub Actions checks and staging deployment; approved production<br>promotions, compatible migrations, version rollback.|



###### **Reading guide** 

S01 topology and load balancing • S02 data consistency • S03 indexing • S04 caching and CDN • S05 queues and report generation • S06 security and failure isolation • S07 capacity and observability • S08 release architecture • S09 implementation tasks and gates • S10 references. The v1.9 blueprint follows in full. 

Companion file: TernSkool_Cloudflare_Deployment_v1.md. Infrastructure choices are proposed; account plan, exact bindings, adapter, workload and repository are unverified. No services have been provisioned or tested. 

03 DEC 2026 • Infrastructure supplement 

S01 

TERNSKOOL / v2.0 

SYSTEM ARCHITECTURE 

###### **V2.0 / SCALABILITY & RELEASE ENGINEERING / S01** 

##### **Cloudflare-native topology** 

|**Layer**|**Request path / responsibility**|
|---|---|
|Clients|Intern, Instructor, Admin, public QDTR; HTTPS only.|
|Edge|Cloudflare DNS / TLS → WAF / route-specific rate limits → static asset CDN or Worker route.|
|Compute|Stateless Next.js Worker instances across Cloudflare network; API routes invoke auth, service<br>and DAL. No process-local sessions or sticky server requirement.|
|Canonical store|D1 primary for writes and security-sensitive reads. Managed replicas serve explicitly permitted<br>read workloads.|
|Fast paths|Public asset CDN; optional Redis for bounded safe aggregate reads; caches never establish<br>authorization.|
|Files and work|Private R2 stores attachments and immutable PDF versions. D1 outbox → Cloudflare Queues →<br>bounded consumer Worker → R2/D1/Resend. Cron reconciles unsent and stale jobs.|
|Operations|Workers Logs/metrics, D1 query analytics, queue depth, synthetic probes, Admin health screen<br>with redacted state.|



###### **Load balancing and application replicas** 

Workers provide distributed execution and scale automatically; Cloudflare chooses an execution location. Do not create multiple independently writable Workers or databases simply to imitate traditional server replicas. Keep request state in D1 or signed cookies with server-side revocation. Smart Placement can be tested for database-heavy routes; it is a latency optimization, not a database failover mechanism. 

Future option: if independent external origin pools or a genuinely separate backend are introduced, use Cloudflare Load Balancing with HTTPS health monitors, weighted steering and failover to a healthy pool. Protect origins from direct access; test failover and ensure both pools share a compatible canonical store. A healthy HTTP endpoint does not prove a healthy database. Never route academic writes to staging or an unsynchronized copy. No dedicated load balancer purchase is required for the Workers-only v1. 

###### **Deployment separation** 

Local/PR, staging and production are separate resource sets. Production traffic never goes to staging. A canary is a new version of the production Worker against the same compatible production database; it is not a second data store. 

03 DEC 2026 • Infrastructure supplement 

S02 

TERNSKOOL / v2.0 

SYSTEM ARCHITECTURE 

###### **V2.0 / SCALABILITY & RELEASE ENGINEERING / S02** 

##### **D1 replication and correctness** 

D1 is the system of record. Read replication is asynchronous and increases read capacity, not write throughput. A single D1 database processes queries serially; slow scans and burst writes can queue. Enable managed read replication only after testing freshness and comparing latency/primary load. 

|**Access class**|**Routing and consistency**|
|---|---|
|Attendance, QDTR, pin policy|Use direct primary binding for current eligibility, challenges and all mutations;<br>guarded atomic transition and audit. No stale replicas or Redis.|
|Authentication / authorization|Primary for user state, session revocation, class membership, co-instructor rights,<br>Admin MFA/capability and file access. Never trust cached permissions.|
|Reports and evaluation|Primary for daily Save, readiness, submit, review, accepted minutes and source<br>fingerprint. Weekly immutable bytes remain unchanged.|
|Read-only aggregates|After primary authorization, use D1 Sessions API with first-unconstrained only for<br>explicitly stale-tolerant summaries (e.g. aggregate Admin trends). Show as-of<br>timestamp.|
|Read-your-writes|Direct primary for confirmation or carry a server-managed trusted session bookmark<br>across sequential reads; withSession("first-primary") starts with a fresh primary<br>query but subsequent replica queries are sequentially consistent, not necessarily<br>globally latest.|



###### **Implementation contract** 

DAL exposes primary methods separately from replica-safe projection methods. Do not replace the default Drizzle binding globally with a replica session. Use a tested session-compatible adapter or D1 prepared statements for selected reads; use parameter binding, scoped predicates, pagination and minimal DTOs. Replica problems fall back to primary only within a controlled budget; otherwise return a stale-labeled noncritical view or a retryable error. No custom promotion of a replica to write primary. 

###### **Future write scaling** 

If indexed, bounded workloads still saturate the primary, measure per-classroom write distribution first. Consider institution-based D1 partitions only with explicit tenant authorization, globally unique IDs, directory routing, migration/backfill/verification and cross-shard reporting design. Alternatively evaluate a transactional managed database and compatibility migration. Do not shard individual attendance transactions across stores or introduce dual writes in v1. 

03 DEC 2026 • Infrastructure supplement 

S03 

TERNSKOOL / v2.0 

SYSTEM ARCHITECTURE 

###### **V2.0 / SCALABILITY & RELEASE ENGINEERING / S03** 

##### **Indexes and query efficiency** 

Apply only indexes justified by actual Drizzle schema and query plans. Existing unique indexes may already cover these predicates; avoid duplicates. Candidate names below use v1.9 logical schema, not runnable migrations. 

|**Table / candidate index columns**|**Access pattern**|
|---|---|
|users (normalized_email UNIQUE); (role,status)|Login lookup and Admin user filters.|
|classrooms (instructor_user_id,status);<br>classroom_memberships (classroom_id,status),<br>(intern_user_id,status)|Owned classrooms, active roster and membership<br>scope.|
|attendance_records UNIQUE(membership_id,attendance_date);<br>(attendance_date,status)|Daily uniqueness and classroom/date monitoring via<br>indexed membership joins.|
|dtr_correction_requests (attendance_id,status); requirements<br>(classroom_id,status,deadline_at)|Pending correction and deadline list.|
|daily_accomplishment_reports UNIQUE(attendance_id);<br>daily_report_versions UNIQUE(daily_report_id,version_no)|Calendar join and exact report version.|
|weekly_accomplishment_reports<br>UNIQUE(membership_id,week_start); (status,week_start);<br>weekly_report_versions (review_status,submitted_at)|Weekly readiness and Instructor review list with<br>membership join.|
|notifications (user_id,read_at,created_at); outbox<br>(state,next_attempt_at)|Unread list and bounded due-event scanning.|
|support_tickets (creator_user_id,created_at),<br>(status,priority,updated_at), (assignee, status); audit_logs<br>(actor_user_id,created_at), (entity_type,entity_id,created_at)|Admin queue, own support list and scoped audit<br>history. Reconcile assignee column name.|



###### **Query and migration rules** 

Use EXPLAIN QUERY PLAN with representative staging data; compare rows read/written and p95 latency before and after. Use equality prefixes then range/order columns, indexed joins, keyset pagination on large lists and limit page size (proposed 50, max 100). Avoid N+1, SELECT *, per-row count queries and unbounded dashboard polling. Batch bounded writes; schedule heavy index builds outside attendance peaks, test locking/latency and stop on regression. Preserve UNIQUE constraints; add indexes through reviewed migrations, not at Worker startup. 

03 DEC 2026 • Infrastructure supplement 

S04 

TERNSKOOL / v2.0 

SYSTEM ARCHITECTURE 

###### **V2.0 / SCALABILITY & RELEASE ENGINEERING / S04** 

##### **Redis, CDN and cache safety** 

Cache is disposable acceleration. Start with immutable asset CDN and query optimization; introduce managed Redis (Upstash REST SDK for Workers) behind CACHE_ENABLED after measuring repeated aggregate queries. Use TLS, separate environment stores and server-only secrets. No raw GPS, OTP, JWT, academic PDF, daily text or personal profile payloads in Redis. 

|**Cache surface**|**Policy / proposed TTL**|
|---|---|
|Hashed JS/CSS, public<br>fonts/images|Public CDN, content-hashed names, immutable max-age=31536000. Keep old<br>version assets during rollout. Nonhashed assets use short TTL and revalidation.|
|Anonymous public landing content|Allow-listed GET only, no session or Set-Cookie; 60–300s TTL if demonstrably public.<br>Do not cache public QDTR lookup or challenges.|
|Admin aggregate counts|Optional Redis cache-aside, 15–30s TTL + jitter; authenticate and check capability<br>on primary before serving. Use non-identifying summaries; show as-of.|
|Classroom dashboard summary|Initially primary; optionally cache redacted derived counts after current<br>membership authorization, scoped by classroom and projection version; 15–30s.<br>Never use for decisions.|
|Protected HTML, API, uploads,<br>PDFs|Cache-Control: private, no-store; bypass shared CDN, Next.js full-route/data cache<br>and service worker cache. Re-authorize R2 downloads each request.|



###### **Cache-aside flow** 

Authorize → build server-derived key (ternskool:prod:v2:projection:scope:revision) → GET with short timeout → on miss, bounded indexed query → SET with TTL/jitter → return as-of. After canonical commit, invalidate affected keys or bump projection namespace/version; outbox retry invalidation. Race-safe immutable version keys where strict freshness is needed; otherwise TTL bounds staleness. Prevent stampede using bounded coalescing or advisory short lease; never treat Redis locks as canonical transaction locks. 

Redis failure: open a cache circuit, bypass for low-volume reads, throttle expensive dashboard refresh, return retryable error or clearly labeled safe stale projection under overload. Attendance and report submit do not depend on Redis. Cloudflare Cache API contents are local to a data center; do not rely on cache.delete for global invalidation. Verify public/private isolation, wrong-class access, revocation, cookies and cache poisoning in staging. 

03 DEC 2026 • Infrastructure supplement 

S05 

TERNSKOOL / v2.0 

SYSTEM ARCHITECTURE 

###### **V2.0 / SCALABILITY & RELEASE ENGINEERING / S05** 

##### **Queues and report workloads** 

Keep DTR clock-in/out synchronous and authoritative: confirm only after D1 commit. Queue only noncritical work (notification delivery, PDF rendering, cleanup, bounded aggregate refresh). Existing v1.9 synchronous PDF generation may remain in v1 if realistic stress tests pass. Adopt asynchronous generation before high PDF volume; do not change submission semantics. 

###### **Asynchronous generation contract (optional extension to Pair 17)** 

POST /intern/weekly-reports/generate validates owner, readiness, source versions and idempotency. It writes a generation job with an immutable snapshot reference and outbox event in a guarded D1 operation; returns 202 {jobId,state}. GET /intern/weekly-reports/jobs/{jobId} returns own state QUEUED/RUNNING/READY/FAILED/STALE and exact file/version IDs only when ready. Preserve synchronous 200 contract for existing clients until version-aware rollout. The composer shows progress, retry/help, preview when READY and Submit only after final server validation. 

Consumer claims job via conditional state/lease; renders immutable source and template; uploads to a unique private R2 object; verifies checksum; conditionally finalizes D1 snapshot and file reference. If source changed, mark STALE and require regeneration. If commit fails, clean orphan object via reconciler. No submit from queue; explicit intern action rechecks current eligibility and fingerprint. Never overwrite submitted PDF. Job records store references, not sensitive content in queue payload. 

|**Proposed extension**|**Integrity**|
|---|---|
|report_generation_jobs|id, membership_id, week_start, scoped idempotency_key, source_fingerprint,<br>request_snapshot_json, state, attempts, lease_token/expiry, next_attempt_at,<br>weekly_report_id, weekly_version_id, failure_code, timestamps.|
|weekly_report_generation_outbox|One unique event per job; state, attempts, retry time and lease token/expiry.<br>Job and outbox row are committed atomically; Cron claims and retries bounded work.|
|Queues|Separate PDF and email workloads with per-environment queues, bounded<br>concurrency, retry backoff and DLQ. At-least-once delivery: deduplicate by durable<br>event/job ID. No ordering assumption.|



Reconcile stuck leases, duplicate delivery and queue publish/ack failures. External email may be duplicated if provider accepts but acknowledgment is lost; use provider idempotency where supported and durable delivery logs. Admin sees job counts, errors and support context, not report contents or academic mutation controls. 

03 DEC 2026 • Infrastructure supplement 

S06 

TERNSKOOL / v2.0 

SYSTEM ARCHITECTURE 

###### **V2.0 / SCALABILITY & RELEASE ENGINEERING / S06** 

##### **Security and failure isolation** 

|**Failure / attack**|**Required response**|
|---|---|
|Traffic flood|Cloudflare WAF/DDoS controls; route limits for login, OTP, public QDTR, upload,<br>generate and exports; durable per-account counters for security-critical caps. Edge<br>limits alone are not global authoritative controls.|
|D1 overload or outage|Bounded retries with jitter for safe reads; idempotent mutation retry only; 503/429<br>with Retry-After where appropriate. Show unconfirmed state and lookup before retry.<br>Never fake attendance success or timestamps.|
|R2 or PDF unavailable|Keep daily saves; report preview fails with clear retry state. No dangling file<br>reference, no submission without READY verified file.|
|Email / queue unavailable|Keep successful canonical writes; durable outbox retry and DLQ investigation.<br>Verification required for gated auth flows; do not bypass OTP.|
|Redis unavailable|Bypass/cache circuit and bounded query budget; no authorization bypass.|
|Cross-version requests|Compatible DTOs, assets, cookies, schema and flags. On stale draft or conflict, retain<br>unsaved user input and provide refresh/retry.|
|Admin / support|Separate session audience/MFA; minimum redacted monitoring; no academic writes,<br>no access to saved daily entries, no unrestricted SQL/storage.|



###### **Operational guardrails** 

Use Worker-side validated DTOs, scoped SQL and rate limits. Protect preview/staging with access controls; test roles, cookie isolation, CORS/CSRF and production-only domain routing. Private R2 buckets have no public r2.dev or public custom domain. Limit payload size, PDF rows/pages, attachments and concurrent jobs. Do not log personal report content, tokens, secrets or raw coordinates; scrub request and error metadata. Use approved retention and audit sensitive reads. 

A deployment incident is not permission to edit attendance or invent missing reports. Users receive a support route and Instructor correction path when a real attendance request cannot be confirmed. 

03 DEC 2026 • Infrastructure supplement 

S07 

TERNSKOOL / v2.0 

SYSTEM ARCHITECTURE 

###### **V2.0 / SCALABILITY & RELEASE ENGINEERING / S07** 

##### **Capacity and observability** 

No measured traffic or account limits supplied. These are planning scenarios and provisional objectives, not promised capacity. Test against a staging dataset representative of actual enrollment and PDF size; never load-test production with real student accounts. 

|**Scenario**|**Proposed test and evidence**|
|---|---|
|Pilot: 500 interns|500 clock-in operations over 5 minutes = 1.7 writes/s before OTP/audit overhead.<br>Include concurrent dashboard reads and retries.|
|Growth: 5,000 interns|5,000 arrivals over 5 minutes = 16.7 actions/s; assume 3 HTTP requests/action for<br>illustrative 50 RPS before dashboards. Run burst at 2x expected peak.|
|Report deadline|Simultaneous weekly generation and submission from 10% of enrolled users; vary<br>pages and attachments. Measure queue delay, CPU, memory, D1 and R2.|
|Steady state / soak|Run typical read/write mix for one hour; verify no accumulating outbox jobs, stale<br>locks, memory exhaustion or corrupted snapshots.|
|Proposed service goals|p95 API reads <500 ms and attendance writes <1 s excluding OTP/GPS user wait;<br>5xx <0.5%; no duplicate or lost confirmed writes. PDF generation p95 <30 s at<br>tested size; adjust after measurements.|



###### **Metrics and alerts** 

Capture route, version ID, request ID, status, latency, CPU, D1 query time/rows read, cache hit and timeout, R2 errors, queue backlog/oldest age/DLQ, email delivery failure, DTR conflicts and PDF generation failures. No user PII in metric labels. Check actual plan quotas, storage growth, request volume, queue retention and cost alerts; measure at staging and review weekly. 

Proposed escalation: investigate if p95 or error budget fails for 10 minutes or two consecutive windows, queue oldest age >5 minutes, or D1 overload rises. Immediately halt release for any security breach, lost/duplicated attendance, wrong PDF or cross-scope leak. Add indexes/pagination before cache; then replication and queues for measured bottlenecks. Evaluate partitioning only if primary saturation remains. 

###### **Health checks and recovery** 

Expose minimal liveness /api/health/live and bounded readiness /api/health/ready (proposed); check expected environment and D1 read with no secrets or write on each probe. Restricted diagnostics include release ID and dependency freshness. Admin shows UNKNOWN on stale telemetry. Define provisional RPO/RTO with school; rehearse restore into separate recovery DB and reconcile post-bookmark writes and R2 references. 

03 DEC 2026 • Infrastructure supplement 

S08 

TERNSKOOL / v2.0 

SYSTEM ARCHITECTURE 

###### **V2.0 / SCALABILITY & RELEASE ENGINEERING / S08** 

##### **Release architecture and CI/CD** 

|**Environment**|**Isolation rule**|
|---|---|
|Local / pull request|Local D1/R2 or isolated disposable resources; synthetic accounts and data; no prod<br>secrets. CI validates only.|
|Staging|Dedicated Worker, D1, private R2, optional Redis, queues, OAuth callback, email<br>sandbox, flags and secrets. Deploy reviewed main commit after tests; restrict access.|
|Production|Dedicated bindings and secrets, custom domain, stable current version. Protected<br>GitHub environment, explicit release approval, exact staging-tested commit and<br>compatibility evidence.|



###### **Safe release sequence** 

Feature branch → PR review, lint/typecheck/unit/integration/build/security → merge main → staging migrations and deployment → staging E2E + compatibility tests → approve exact release SHA → backup/bookmark and compatible production expand migrations → upload candidate Worker version → smoke and canary if adapter supports skew protection → promote in guarded steps → monitor → contract migration only after old versions/clients/jobs retired. 

Production feature flags default OFF for new behavior; allow-list a pilot cohort by server-validated identity. Flags are not permissions and must never weaken attendance verification. Never deploy from a feature branch directly to production. Disable competing automatic Cloudflare production builds. Serialize production release workflows; do not cancel an active migration or promotion. 

###### **Version skew, rollback and migrations** 

Worker percentage routing is per request, not a sticky user session. Old and new Next.js HTML/assets, route contracts, Server Actions and schema must interoperate. Retain immutable old assets and test cross-version clients. If adapter cannot prove skew support, prefer compatible 100% code deploy with flags off and cohort-based enablement; do not claim zero downtime. First release has no prior version; bootstrap only after staging gate. 

Expand/contract: add nullable/defaulted fields/tables/indexes, deploy code compatible with both schemas, backfill in chunks and verify, switch reads, remove legacy only in later release after rollback window. D1 Time Travel is disaster recovery, not routine app rollback; restoring can erase new attendance and submissions. Roll back the Worker version only if compatible with current DB, bindings, secrets and queued payloads; otherwise forward-fix. Stop feature flag first, preserve new writes. Full runbook and example workflow are in companion MD. 

03 DEC 2026 • Infrastructure supplement 

S09 

TERNSKOOL / v2.0 

SYSTEM ARCHITECTURE 

###### **V2.0 / SCALABILITY & RELEASE ENGINEERING / S09** 

##### **Implementation backlog and gates** 

Preserve the 80 v1.9 issue definitions (82 with conditional co-instructor pair). Add the infrastructure checklist to existing issues rather than reopening completed features; schedule only needed deltas. Admin still follows core release. Async PDF is a conditional extension of Pair 17, not an automatic redesign. 

|**Issue pair / phase**|**Summary, tasks and completion criteria**|
|---|---|
|BE/FE-01, 03 (verify)|Stateless Worker, adapter compatibility, private cache bypass, request IDs and<br>limits. Done: multi-instance requests and revoked sessions behave consistently; no<br>secrets in client bundle. Depends: existing foundation.|
|BE/FE-02, 18, 19 (extend)|Review query indexes and pagination; profile dashboard and progress paths. Done:<br>representative query plans and p95 metrics, no incorrect hours. Depends: D1 and<br>existing attendance.|
|BE/FE-16, 17, 17-T (verify /<br>conditional)|Preserve private daily saves and weekly-only PDF submit; add queue job state only if<br>needed. Done: duplicate jobs, stale source, R2 failure, cross-version UI and old PDF<br>bytes tested. Depends: v1.9 AC rules.|
|BE/FE-21, 22 (extend)|Outbox, retries, audit, bounded cleanup and optional queue/DLQ. Done: retry/replay<br>produces no duplicate canonical transitions. Depends: notification and file services.|
|BE/FE-23 (extend)|Stress, soak, failure injection, cache isolation, replica freshness, asset skew and<br>migration compatibility tests. Done: documented gates with real staging evidence.<br>Depends: all core flows.|
|BE/FE-24 (extend, required)|Environment isolation, branch rules, CI/CD, backups, flags, approval, canary/rollback<br>drill and telemetry. Done: staging-to-prod release rehearsed, no production data<br>touched in rehearsal. Depends: Pair 23.|
|BE/FE-ADM-02, 10, 11, 13<br>(extend)|Redacted aggregate health, release telemetry and Admin security/regression; no<br>new academic powers. Done: permission and health freshness tests. Depends: core<br>release and respective Admin pairs.|



###### **Release gates** 

Required v1: managed edge/CDN, indexed D1, environment isolation, no-store private routes, idempotent writes, tested outbox, CI/CD approval, monitoring and recovery. Growth gates: read replication, Redis, async PDF queues and Smart Placement only after measured need, with rollback/bypass. Dedicated load balancer or sharding only when topology or write volume justifies them. No deployment or load test has been performed by this document. 

03 DEC 2026 • Infrastructure supplement 

S10 

TERNSKOOL / v2.0 

SYSTEM ARCHITECTURE 

###### **V2.0 / SCALABILITY & RELEASE ENGINEERING / S10** 

##### **References and precedence** 

Project references: TernSkool_Architecture_v1.9.pdf (142 pages), v1.9 Schema, PRD, TDD and Complete Task Distribution. This revision adds infrastructure and release contracts without modifying product scope. Retained reference pages follow; conflicting older infrastructure instructions are superseded by S01–S09. Companion runbook gives implementation templates and commands. 

Workers runtime / limits — https://developers.cloudflare.com/workers/reference/how-workers-works/ Load balancing — https://developers.cloudflare.com/load-balancing/ D1 read replication — https://developers.cloudflare.com/d1/best-practices/read-replication/ 

D1 limits and indexes — https://developers.cloudflare.com/d1/platform/limits/ 

D1 indexes — https://developers.cloudflare.com/d1/best-practices/use-indexes/ 

Cache locality — https://developers.cloudflare.com/workers/reference/how-the-cache-works/ Redis REST integration — https://upstash.com/docs/redis/quickstarts/cloudflareworkers 

Queue delivery — https://developers.cloudflare.com/queues/reference/delivery-guarantees/ Environments — https://developers.cloudflare.com/workers/wrangler/environments/ 

GitHub Actions — https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/ Gradual deployments / skew — https://developers.cloudflare.com/workers/versions-and-deployments/gradual-deployments/ Static asset skew — https://developers.cloudflare.com/workers/versions-and-deployments/version-skew/ 

Rollback — https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/ D1 Time Travel — https://developers.cloudflare.com/d1/reference/time-travel/ 

OpenNext skew — https://opennext.js.org/cloudflare/howtos/skew 

Provider documentation reviewed 03 Dec 2026. Verify actual plan availability, adapter and CLI versions before enabling each capability. Proposed thresholds, Redis vendor, and release strategy are engineering defaults, not school-approved SLA or measured capacity. 

03 DEC 2026 • Infrastructure supplement 

S11 

TERNSKOOL   /   v1.9 

SYSTEM ARCHITECTURE 

###### **TERNSKOOL / PRODUCT & ENGINEERING** 

#### **System architecture** 

###### **Integrated Intern, Instructor & Admin blueprint • normative revision** 

Version 1.9 • 03 December 2026 • Implementation specification 

Source baseline: TernSkool System Architecture Design v1.8 (28 Nov 2026 revision R1–R11 and original sections 1–17/appendices); Admin System Architecture A1.0 (28 Nov 2026, sections 1–10). Owner update dated 03 Dec 2026 overrides daily submission/review. Repository and live database were not provided. 

Owner reports Pairs 16 and 17 completed. Pairs 01–15 are treated as prior sequence, not independently verified. Reuse existing code; confirm completion of 13-R1, 13-R2, 17-T and optional 08-R1. Apply only report revisions before Pair 18. Pairs 18–24 and ADM-01–13 are remaining/planned unless repository evidence proves otherwise. 

Reading order: this v1.9 supplement governs conflicts, then v1.8 R1–R11 and baseline, then Admin A1.0. Original pages and numbering remain intact as historical reference; do not implement retired daily submission rules. The companion PRD, TDD, Schema and Task Distribution use the same AC contracts. 

###### **01 / Updated decisions** 

###### **AC-01** 

Daily entry is a private saved record, never a submission. One per own eligible closed DTR; title, activities and optional authorized attachments. Date, membership and hours derived by server. Explicit Save, no autosave. 

###### **AC-02** 

Calendar shows No DTR, Open/ineligible DTR, DTR only, Saved, Included (submitted weekly snapshot). No daily approval, revision, feedback or submit buttons. Included is derived from weekly history, not a daily review state. 

###### **AC-03** 

Week is Monday–Sunday in APP_TIMEZONE (default Asia/Manila). All eligible closed DTR dates in selected membership/week need saved entries. Include accepted weekend records; exclude no-DTR days. An unresolved open/flagged DTR blocks final submission until resolved. Empty week cannot generate. 

###### **AC-04** 

Weekly composer lists required days and lets Intern enter missing daily reports in place using the same Save endpoint; entries persist immediately on calendar. Generate/preview one complete PDF using saved versions, accepted minutes and the published Weekly Accomplishment format; Monthly DTR publication is independent and is required only for Monthly DTR downloads. No manual upload of replacement weekly PDF.

###### **AC-05** 

Generation is not submission. Server creates a private PDF and immutable generation snapshot; preview/download the exact file; explicit Submit to Instructor confirms selected week. Recheck ownership, eligibility and source revision at submit. Stale draft requires regeneration; submitted bytes never change. 

03 DEC 2026  •  Engineering specification 

1 

TERNSKOOL   /   v1.9 

SYSTEM ARCHITECTURE 

###### **AC-06** 

One logical weekly record per membership/week. States DRAFT → SUBMITTED → APPROVED or REVISION_NEEDED; revision generates a new immutable version then resubmits. No duplicate pending/approved submission. Instructor reviews only submitted PDF and metadata; review feedback belongs to weekly submission version. 

###### **AC-07** 

Proposed policy: lock editing of days while latest weekly submission is pending or approved; after revision request unlock eligible source days. A saved but unsubmitted generated preview does not lock daily entries. Later accepted DTR corrections never rewrite submitted PDF; surface discrepancy and route to instructor; approved-report reopening is not in scope. 

###### **AC-08** 

Private attachment files may be listed by filename in PDF; images may be embedded only by supported template/renderer. Do not silently expose raw daily attachment URLs or include other private content. Weekly PDF alone is the academic submission; no access to standalone saved entries by instructor/admin. 

###### **AC-09** 

Legacy daily review statuses and timestamps retained for audit; map existing valid entries to Saved/Included in new UI without creating artificial weekly submissions. Preserve historical PDF bytes, reviews and attachment references. Disable legacy daily submit/review APIs; return 410 DAILY_SUBMISSION_RETIRED after client rollout. 

###### **AC-10** 

Use stable ID and version guards for all writes; idempotent generation/submit/review and outbox events. R2 generation occurs before D1 finalize; do not publish a DB reference to failed upload. On stale source/failed DB commit, queue orphan cleanup. No success until canonical server commit. 

###### **AC-11**

Instructor selects one report deadline weekday, Monday through Sunday. Monday–Saturday deadlines fall on the first selected weekday after the Mon–Sun report week; a Sunday deadline is that report week’s Sunday. The deadline is 11:59 PM Asia/Manila. Intern auto-submit is opt-in and off by default; submit only a complete, current report, otherwise skip and notify the Intern once. Manual submission remains available.

###### **02 / Architecture and trust boundaries** 

Shared standards: Next.js App Router/TypeScript; Worker server-only services and DAL; typed API client; Drizzle/SQLite D1; R2 private files; Resend/outbox; server authoritative dates, roles, status and minutes. API prefix /api/v1, existing response envelope, request ID, 400/401/403/404/409/422/429/5xx as appropriate; no-store private data; bounded filters. All proposed names must be reconciled with current repository. 

Admin remains a separate operational portal in the same Next.js/Workers application, D1 and private R2. ADMIN cannot create, edit, delete, approve, reject or undo attendance, reports, corrections, grades, locations or classroom settings. Support tickets, session/account lifecycle, security review and announcements are operational only. Read minimum redacted metadata, no daily content or weekly PDF by default. Separate cookie/audience, mandatory MFA, step-up, manager capability, no public signup. First admin controlled provisioning; admin manager invitation only. 

|**Layer**|**Responsibility**|
|---|---|
|Browser|Public QDTR; Intern calendar/composer; Instructor weekly PDF review; separate Admin shell. UI<br>never decides ownership, hours or eligibility.|
|Route handlers|Parse DTO, session audience, role, capability, scope, CSRF and rate limits; dispatch typed service.|
|Services|AttendancePolicy, DailyAccomplishments, WeeklyReports, ReportRendering, FileAuthorization,<br>SupportTickets, AdminMonitoring. Reuse current modules and avoid duplicate DAL.|
|D1 / R2|D1 canonical rows, versions, immutable snapshots and outbox; R2 stores verified immutable PDF<br>bytes and private evidence.|
|External|Resend via outbox; Cron retry/cleanup; Google OAuth; browser geolocation and OpenFreeMap<br>display-only; actual health telemetry.|



03 DEC 2026  •  Engineering specification 

2 

TERNSKOOL   /   v1.9 

SYSTEM ARCHITECTURE 

###### **Weekly submission sequence** 

Intern → select week → readiness service → save each missing daily entry → generate immutable snapshot → render PDF in Worker → put private R2 object → D1 finalize draft version → preview/download exact object → submit version with source guard → D1 state + audit + outbox → Instructor queue → approve or request revision. Revision returns to same week and produces new version; old bytes stay immutable. 

Weekly PDFs embed verified PNG/JPEG daily attachments as private image previews in the matching day row. The renderer enforces a 10 MiB aggregate inline-image limit; unsupported image formats fail generation with a safe error instead of being omitted.

###### **Authorization** 

Intern owns daily entries and drafts; Instructor owner or assigned VIEW_ONLY reviewer reads submitted weekly files; EDIT reviewer may review only when delegated. Owner-only classroom settings and delegation. Admin sees aggregate operational metadata only; no daily entry access, academic file access or academic writes. Optional co-instructor assignment is conditional on repository verification. 

###### **03 / API changes** 

|**Method + relative path (/api/v1)**|**Contract**|
|---|---|
|GET<br>/intern/accomplishments/calendar?month=YYYY-MM|Intern own; cells date, attendanceId, eligibility, minutes, reportId,<br>version, saved/included, lock reason.|
|GET /intern/accomplishments/{reportId} (proposed)|Intern own; content, attachments, version, read-only reason.|
|POST /intern/accomplishments|Intern own; attendanceId, title, activities, attachmentIds,<br>idempotency key. 201 saved; unique attendance.|
|PATCH /intern/accomplishments/{reportId}|Intern own; title, activities, attachmentIds, expectedVersion; 200<br>saved; 409 lock/stale.|
|GET /intern/weekly-reports (proposed)|Own history filtered by membership/week; state, version,<br>feedback, submittedAt, authorized fileId.|
|GET /intern/weekly-reports/readiness?weekStart=YYY<br>Y-MM-DD (proposed)|Own membership; required/saved/missing/open days, minutes,<br>template version, canGenerate and canSubmit.|
|POST /intern/weekly-reports/generate|weekStart, membershipId if historical selection allowed;<br>idempotency key; server computes source versions and template.<br>Return weeklyReportId, versionId, fileId, readiness fingerprint.|
|POST<br>/intern/weekly-reports/{weeklyReportId}/submit|versionId, expectedVersion, idempotency key; 200 submitted;<br>atomically lock version and enqueue notification.|
|GET<br>/instructor/classrooms/{classroomId}/weekly-reports|Owner or authorized reviewer; optional month=YYYY-MM returns the<br>Monday–Sunday weeks overlapping that month. weekStart selects the<br>week; search/status/page filters submissions, PDF metadata, scoped<br>Intern profile image IDs and the first/last dates in the saved PDF snapshot.<br>Pending counts apply only to the current Manila report week.|
|GET /instructor/classrooms/{classroomId}/weekly-rep<br>orts/{weeklyReportId} (proposed)|Authorized reviewer; selected submitted version, PDF metadata,<br>feedback/history, no draft daily content.|
|POST /weekly-reports/{weeklyReportId}/review|Owner/authorized EDIT reviewer; versionId, decision APPROVED or<br>REVISION_NEEDED, feedback, expectedVersion. Required<br>feedback for revision.|
|GET /files/{fileId}/download|Authorized exact weekly file version; draft owner only; submitted<br>PDF own intern or scoped reviewer; no Admin bypass.|
|POST /intern/accomplishments/{reportId}/submit;<br>legacy instructor daily review routes|Retire after rollout; 410 DAILY_SUBMISSION_RETIRED; no writes.<br>Legacy instructor daily list replaced with weekly queue.|



03 DEC 2026  •  Engineering specification 

3 

TERNSKOOL   /   v1.9 

SYSTEM ARCHITECTURE 

###### **04 / Persistence and migration** 

Keep daily root unique by attendance_id; version each Save and bind attachments to version. Weekly root unique by membership_id + week_start; introduce weekly_report_versions and bind items to immutable weekly version. Store exact daily version ID, date, canonical minutes, snapshot text and identity/template data used by renderer, file checksum and submission/review metadata. No submitted PDF regeneration. See Schema for dictionary and staged migration. 

Deploy additive columns/tables; inventory legacy daily reports and weekly PDFs, backfill exact versions only where reconstructable; retain legacy source records and mark unknown snapshots LEGACY_UNVERIFIED, never invent missing content. Feature-gate new reads/writes, reconcile counts/checksums and preserve history; retire old API only after client release. Rollback code only if compatible; forward-fix data without overwriting new attendance. 

###### **05 / Implementation order** 

Owner reports Pairs 16 and 17 completed. Pairs 01–15 are treated as prior sequence, not independently verified. Reuse existing code; confirm completion of 13-R1, 13-R2, 17-T and optional 08-R1. Apply only report revisions before Pair 18. Pairs 18–24 and ADM-01–13 are remaining/planned unless repository evidence proves otherwise. 

Retain 54 core issue definitions (24 original pairs plus 13-R1, 13-R2, 17-T). Revise existing BE/FE-16 and BE/FE-17 in place; do not create duplicate tasks. Admin adds 26 issues (13 pairs); total 80, or 82 if optional 08-R1 is counted. Admin begins after core release. 

|**Pair**|**Action**||
|---|---|---|
|01|Prior sequence, verify|— Worker foundation|
|02|Prior sequence, verify|— Schema and shared primitives|
|03|Prior sequence, verify|— API and security foundation|
|04|Prior sequence, verify|— Registration and intern ID|
|05|Prior sequence, verify|— Login and Google OAuth|
|06|Prior sequence, verify|— Email OTP and recovery|
|07|Prior sequence, verify|— Classroom and enrollment|
|08|Prior sequence, verify|— Classroom settings and roster|
|08-R1|Conditional, verify —|Co-instructor compatibility (conditional)|
|09|Prior sequence, verify|— Class announcements|
|10|Prior sequence, verify|— Private file storage|
|11|Prior sequence, verify|— Account settings|
|12|Prior sequence, verify|— Requirements and submissions|
|13|Prior sequence, verify|— Attendance and DTR|
|13-R1|Verify prerequisite —|Weekend policy|
|13-R2|Verify prerequisite —|Geofence and locked company pins|
|14|Prior sequence, verify|— Public landing and QDTR|
|15|Prior sequence, verify|— DTR corrections|



03 DEC 2026  •  Engineering specification 

4 

TERNSKOOL   /   v1.9 

SYSTEM ARCHITECTURE 

|**Pair**|**Action**|
|---|---|
|16|Reported complete; targeted revision — Daily private accomplishment records (revision)|
|17-T|Verify prerequisite — Document format builder|
|17|Reported complete; targeted revision — Weekly PDF submission (revision)|
|18|Planned — Progress and monthly DTR PDF|
|19|Planned — Dashboards|
|20|Planned — Grades and evaluation|
|21|Planned — Notifications and Cron|
|22|Planned — Audit and archive|
|23|Planned — Security and QA|
|24|Planned — Deployment and handover|
|ADM-01|Planned — Identity/MFA|
|ADM-02|Planned — Admin shell/dashboard|
|ADM-03|Planned — User management|
|ADM-04|Planned — Classroom monitoring|
|ADM-05|Planned — Support tickets|
|ADM-06|Planned — Attendance monitoring|
|ADM-07|Planned — Security monitoring|
|ADM-08|Planned — Audit logs|
|ADM-09|Planned — System announcements|
|ADM-10|Planned — System health|
|ADM-11|Planned — Operational reports|
|ADM-12|Planned — Settings and admin management|
|ADM-13|Planned — Admin QA and release|



###### **06 / Carry-forward and release gates** 

Retain v1.8 weekend and locked pin policy, accepted corrections, independent document formats and all original security controls. Dashboard and notifications use weekly review counts only. Reports progress uses accepted closed minutes. No daily review emails, instructor daily queues or Admin academic controls. Run TDD regression against actual D1/Worker and private R2; confirm school policy on retention, attachment embedding, approved-report exceptions, admin MFA and session timings. 

03 DEC 2026  •  Engineering specification 

5 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **TERNSKOOL** 

## **SYSTEM ARCHITECTURE DESIGN** 

OJT Monitoring System | Daily Time Record | Accomplishment & Task Submission 

|**DOCUMENT**|**VALUE**|
|---|---|
|Project name|TernSkool|
|System type|OJT monitoring and classroom management|
|User types|Intern and Instructor|
|Frontend and backend|Next.js App Router (TypeScript recommended)|
|Database|Cloudflare D1|
|Email service|Resend|
|Authentication|JWT-based session token in a protected cookie|
|Architecture version|1.8 - Additive revision: weekend attendance,<br>locked company geofences, and classroom<br>document formats. See revision R1-R11.<br>Original v1.7 baseline follows, with stable<br>page and issue numbering.|
|Prepared|15 November 2026|



**REVISION ISSUED 28 NOVEMBER 2026  |  READ R1-R11 FIRST** 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 1 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  ARCHITECTURE REVISION 1.8** 

28 NOV 2026 

###### **Revision 1.8 | Implementation contract** 

28 November 2026 / Additive feature revision to the 15 November 2026 architecture (v1.7). 

Pair 13 is reported complete by the project owner. Do not reopen or recreate the original 48 issues. Keep the baseline page and issue numbers stable; this revision section is normative and overrides conflicting baseline wording. The original blueprint follows this section with affected pages marked for cross-reference. 

###### **5. Revised issue index and execution order** 

|**Sequenc**<br>**e**|**Issue pair / action**|**Deliverable**|
|---|---|---|
|1|BE-13-R1 / FE-13-R1 (new)|Weekend attendance permission; extension of roster and<br>shared attendance service.|
|2|BE-13-R2 / FE-13-R2 (new)|Classroom location slots, locked intern pins, geofence checks.|
|3|BE-14 / FE-14 (extend existing)|Public QDTR consumes revised attendance policies.|
|4|BE-15 / FE-15; BE-16 / FE-16 (extend existing)|Corrections and daily reports respect valid weekend<br>attendance.|
|5|BE-17-T / FE-17-T (new, before Pair 17)|Generic document format builder for two independent<br>document types.|
|6|BE-17 / FE-17 (extend existing)|Weekly report generation and submission require only the published Weekly Accomplishment format.|
|7|BE-18 / FE-18 (extend existing)|Intern-only Monthly DTR download using the independently published DTR format.|
|8|BE-22 / FE-22; BE-23 / FE-23; BE-24 / FE-24<br>(extend existing)|Audit, regression tests, migration, release.|



Pair 08 classroom settings/roster is reused by the R1/R2 and template issues; do not duplicate those screens or add a separate application. Keep Pairs 01-24 in their original order, with revision work inserted at the points above. Six new issues make 54 planned issue definitions in total; update existing later issue descriptions rather than duplicating them. 

###### **Decisions to confirm before implementation** 

- Weekend permission is per classroom membership, off by default; Saturday and Sunday are both enabled by one switch. 

- Instructor creates named location slots (not shared coordinates); each intern registers their own company pin per slot. Each slot has a 1-3 km radius (default 1 km). Any one active locked pin may satisfy the attendance check. 

- Both DTR and weekly formats are classroom-specific, with one published version per type. Default PDF layouts remain available if no custom format is published. 

Normative revision • original baseline page numbers retained 

R1 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  ARCHITECTURE REVISION 1.8** 

28 NOV 2026 

###### **2. Revised business rules** 

Replace D-06; add D-16 through D-20. All other original decisions remain unless explicitly amended. 

|**Decision**|**Revised implementation rule**|
|---|---|
|D-06 | Weekend attendance|Mon-Fri unchanged. Saturday/Sunday use membership.weekend_attendance_enabled, checked<br>on Worker for both actions using campus timezone. Do not retrospectively invalidate accepted<br>records.|
|D-16 | Location policy|Classroom location enforcement defaults OFF. Instructor defines one or more named slots, each<br>radius 10-3,000 m. When ON, at least one active locked pin is required and each attendance<br>action must be in range of an eligible pin.|
|D-17 | Permanent pin|Intern may create a pin once per active slot; no update/delete API for interns. Instructor resets a<br>specific pin via Interns tab, revoking it and allowing a replacement. Slot removal deactivates it,<br>preserving references.|
|D-18 | Location proof|Request fresh device position only for pin setup or attendance with location required. Server<br>validates coordinates/accuracy and computes Haversine distance. OpenFreeMap is display-only.<br>Browser location can be spoofed; no assertion of tamper-proof GPS.|
|D-19 | Document formats|Two separate classroom templates: MONTHLY_DTR and WEEKLY_ACCOMPLISHMENT. Draft,<br>preview, publish, replace; published versions are immutable and separate from requirement-file<br>templates.|
|D-20 | Export binding|Resolve the independently published template and data server-side. Only the Intern may download<br>Monthly DTR for the selected calendar month and accepted DTR values. Weekly PDF uses the<br>selected Mon-Sun week and eligible daily-report versions. Preserve submitted weekly PDFs.|



###### **Edge behavior and privacy** 

- When policy is disabled, no coordinates are requested. Location checks apply to public QDTR and authenticated DTR equally; QDTR cannot bypass rules. 

- If permission is denied, coordinates are unavailable, or accuracy is poor, fail closed with retry/help. Proposed accuracy threshold: 100 m; require distance + accuracy <= radius. Use fresh readings and a short-lived, one-use challenge where applicable. 

- Disabling weekend or changing location policy while a DTR is open may prevent clock-out; show correction/help route to instructor. Preserve original timestamps; an instructor-approved exception must be explicitly audited, never fabricate coordinates. 

- Scope amendment: event-based location verification is in scope; continuous tracking, background tracking and biometric attendance remain out of scope. 

Normative revision • original baseline page numbers retained 

R2 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  ARCHITECTURE REVISION 1.8** 

28 NOV 2026 

###### **3–4. Architecture and permissions** 

Extend the existing Next.js modular monolith on Cloudflare Workers. No additional backend server or database. 

###### **Logical architecture | additions** 

|**Presentation / browser**|**Worker / server services**|**Persistence / integration**|
|---|---|---|
|Instructor: Interns tab, Classroom<br>Settings, two format editors|Existing classroom/attendance services +<br>policy evaluation, pin lock/reset, template<br>publication|D1: membership policy, location slots<br>and pins, attendance evidence, template<br>versions|
|Intern: My Class location setup; DTR /<br>QDTR geolocation; report<br>preview/download|Shared attendance service -><br>membership, weekend and geofence<br>validation -> conditional D1 write|D1 canonical DTR, audit and report<br>records|
|MapLibre GL JS + OpenFreeMap tiles;<br>browser Geolocation API|Authorized template render service -><br>allow-listed data binding -><br>Worker-compatible PDF adapter|Private R2 logos and generated PDFs;<br>public map tiles separate from<br>TernSkool data|



Request flow: authenticated or verified challenge-bound request -> Route Handler validates DTO and scope -> policy service loads membership and classroom rules -> geofence check if enabled -> D1 conditional write with current policy revision -> safe response. Template flow: authorized editor -> validated structured layout -> D1 draft/publish -> export service resolves data -> render PDF -> authorized stream or R2. 

###### **Permission matrix | additions** 

|**Action**|**Intern**|**Owning Instructor**|
|---|---|---|
|Toggle weekend permission / configure slots|Read own effective policy|Manage own active class|
|Register company pin|Create once per own active slot|Read class member pin; reset only|
|Read attendance evidence|Own status / reason|Owned classroom only|
|Create/edit/publish formats|No|Own classroom and type only|
|Preview or download report|Own records, published format|Own classroom preview/review<br>only|



###### **Repository additions (adapt to actual code)** 

- features/attendance: policy state and geolocation; features/classrooms: location settings + locked pin map; features/document-formats: editor, preview and publish. 

- server/services: attendancePolicy, locationRegistration, documentFormats, reportRendering; reuse existing auth, DAL, D1/Drizzle and PDF/R2 adapters. 

- OpenFreeMap tile/style requests may run directly in the browser; no secrets or intern identifiers sent to the map provider. Restrict CSP to required origins and preserve map attribution. 

Normative revision • original baseline page numbers retained 

R3 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  ARCHITECTURE REVISION 1.8** 

28 NOV 2026 

###### **5. Pair 13 revision | Weekend attendance** 

New issues for completed Pair 13. Preserve existing attendance history, verification and duration logic. 

###### **BE-13-R1 - Membership weekend attendance policy** 

Scope: D1 migration, roster mutation and shared attendance rule. 

Summary: Replace the global weekend rejection with an instructor-controlled membership permission. 

Tasks 

- Add weekend_attendance_enabled (default 0) to classroom_memberships; expose it in owned roster and own attendance eligibility DTOs. 

- Add authorized PATCH for one membership; validate boolean, active membership and classroom ownership. Audit previous/new values and actor. 

- Replace hard-coded Saturday/Sunday rule in shared attendance service with server timezone + membership permission. Recheck on time-in and time-out; preserve one-record/day, second factor, and server minutes. 

- Update policy/allowed-action responses and regression tests; never modify historical records when a switch changes. 

Done when 

- Existing weekday and duplicate/replay tests still pass; both weekend days succeed only for enabled members. 

- Disabled members and wrong-class or intern mutation requests fail; toggle audit and persistent value verified. 

- Depends on: BE-08, BE-13, BE-03 

###### **FE-13-R1 - Weekend attendance controls** 

Scope: Instructor Interns tab and intern DTR state. 

Summary: Extend existing UI rather than build new pages. 

Tasks 

- Add Weekend Attendance switch to each Intern row/action drawer; show Enabled/Disabled, pending, save error and accessible text. Confirm disabling if an open weekend DTR exists. 

- Refresh row after successful mutation; display server policy and reason on Intern DTR. Remove unconditional weekend button disabling. 

- Show Saturday/Sunday in history and downstream calendars when valid; keep existing filters, corrections and hour display. 

Done when 

- Instructor can enable or disable one intern without affecting others; reload preserves state. 

- Intern sees the correct weekend action and reason; no direct mutation control or client-side bypass. 

- Depends on: FE-08, FE-13, BE-13-R1 

Normative revision • original baseline page numbers retained 

R4 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  ARCHITECTURE REVISION 1.8** 

28 NOV 2026 

###### **5. Pair 13 revision | Location attendance** 

New issues; implement after R1. Use OpenFreeMap for visual pin placement, browser geolocation for live position. 

###### **BE-13-R2 - Location slots, locked pins and geofence** 

Scope: Classroom policy, membership pins, evidence and attendance integration. 

Summary: Allow instructor-configured slots and enforce per-intern geofences on the existing attendance service. 

Tasks 

- Add classroom location_required and policy revision; create named location slots with radius in meters (10-3,000), active state and audit. Reject enablement without active slots.

- Create immutable membership pin per active slot; validate finite lat/lon, name and ownership; enforce one active pin per membership/slot, with atomic create/reset. Instructor reset revokes; no intern edit/delete. 

- On each time-in/out load current policy and active pins; validate fresh coordinate DTO and accuracy, compute distance on Worker, accept if any eligible pin meets threshold. Record matched pin, distance and policy snapshot; preserve original DTR fields. 

- Return stable errors for setup required, permission/position missing, poor accuracy, outside radius, and changed policy. Guard writes against concurrent slot/reset/policy changes. 

Done when 

- 2 active slots permit 2 independently locked pins, a 3rd is rejected; resets allow replacement without altering history. 

- Inside/outside/boundary, disabled policy, permission failure, cross-class, concurrent pin creation/reset and QDTR parity tests pass. 

Depends on: BE-13-R1, BE-08 

###### **FE-13-R2 - Classroom and intern location workflows** 

Scope: Instructor Classroom Settings and Interns tab; Intern My Class settings and DTR. 

Summary: Make setup clear and permanent, and explain attendance blocks. 

Tasks 

- Add Locations toggle, Add Location, name/radius fields, save/deactivate controls and slot count in classroom settings. 

- Show each intern’s configured slots, map pin and radius, and instructor-only Remove/Reset Location confirmation. 

- Intern selects company pin with map click or Use Current Location, reviews name/radius and confirms permanent save. Render saved pins read-only; show remaining slots and contact-instructor hint. 

- Request fresh position on DTR action only if required; show permission, retry, out-of-range and setup states; reuse the API client. 

Done when 

- Map and radius display work on desktop/mobile; saved pins cannot be moved after reload; authorized reset restores setup. 

- DTR actions reflect server acceptance; map tile failure never bypasses enforcement. 

Depends on: FE-13-R1, FE-08, BE-13-R2 

Normative revision • original baseline page numbers retained 

R5 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  ARCHITECTURE REVISION 1.8** 

28 NOV 2026 

###### **5. New report format builder | Before Pair 17** 

Create one shared structured editor and two independent classroom document types, not a full Microsoft Word clone. 

###### **BE-17-T - Generic document formats and render foundation** 

Scope: Versioned classroom formats, allowed fields, logos, preview and PDF rendering. 

Summary: Persist structured, reusable layouts for Monthly DTR and Weekly Accomplishment Report. 

Tasks 

- Create document_formats and document_format_versions; support one draft and one active published version per classroom/type. Publish atomically; preserve older versions and referenced logo assets. 

- Validate layout JSON: text, headings, images (private logo asset IDs), tables, bound scalar fields and repeating rows; enforce page size, margin, style, block/row limits and type-specific field allow-list. Reject raw HTML/JS, remote image URLs and arbitrary expressions. 

- Add authorized create/read/save/preview/publish APIs; use R2 uploader with classroom-scoped logos; preview with sample data or explicitly scoped real records. 

- Prove renderer runs in Worker runtime with fonts, wrapping, tables, images and page breaks; reuse PDF adapter and store/stream authorized output. 

Done when 

- Drafts are not used in exports; separate types publish independently and older versions remain retrievable for snapshots. 

- Unknown fields, cross-class access, unsafe content and oversized layouts are rejected; preview and final PDF use same renderer. 

Depends on: BE-08, BE-10, BE-13-R2, BE-01 

###### **FE-17-T - Instructor generic format document editor** 

Scope: Classroom Settings > Document Formats; two format cards open type-specific dedicated editor pages with a blank printable page and structured ribbon.

Summary: Provide a focused Word-like editing flow for the instructor. 

Tasks 

- Add Create/Edit Monthly DTR Format and Create/Edit Weekly Accomplishment Format with draft/published indicators. 

- Open a blank printable page with a compact icon-led toolbar for text, headings, approved report fields, repeating tables, image/logo upload and undo. Show added content in place as it will appear in the document, including labeled field placeholders, table headers/sample values and private logo previews. Allow uploaded logos/images to be dragged or keyboard-moved and resized; persist page coordinates and dimensions and use those same values in the PDF renderer, validating that positioned images remain within page margins. Put per-block font/alignment and type-specific settings plus move/remove actions in a right-side three-dot menu that expands in the page flow; only one block menu may be open at a time. Use an accessible delete icon for removing table columns. Keep paper size and margins under Page setup. Support preview. Do not expand into unrelated Word-processing features.

- Display the correct type-specific fields and repeating table rows; label placeholders; save draft, preview sample, publish with confirmation, and warn on unsaved changes. 

Done when 

- Instructor creates both layouts independently, saves/reopens drafts and publishes; preview displays logo, title, placeholders and repeating rows. 

- Editor is keyboard usable; no intern editor controls or cross-class assets; exported layout follows preview. 

- Depends on: FE-08, FE-10, BE-17-T 

Normative revision • original baseline page numbers retained 

R6 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  ARCHITECTURE REVISION 1.8** 

28 NOV 2026 

###### **5–6. Existing issue extensions | Exports** 

These are additions to existing issue bodies, not replacements. Keep their original scope, tests and dependencies. 

###### **BE-17 / FE-17 - Weekly accomplishment reports (extend)** 

Scope: Existing weekly aggregation, preview, download, submission and review. 

Summary: Apply the published WEEKLY_ACCOMPLISHMENT format to the existing weekly snapshot. 

Tasks 

- BE-17: resolve active published version, bind only eligible daily report content for selected Mon-Sun week, and snapshot exact template version + daily report IDs/versions. Use baseline layout if no custom format; store final PDF in private R2. 

- FE-17: show chosen week, format name/version, preview/download and existing submit action. A regenerated unsubmitted draft may use latest format; submitted reports keep their original file. 

Done when 

- Published weekly layout appears in preview/download; daily report rules and review remain unchanged, including enabled weekend reports. 

- Changing the weekly template does not alter previously submitted reports or Monthly DTR exports. 

Depends on: Original dependencies + BE-17-T / FE-17-T respectively 

###### **BE-18 / FE-18 - Intern Monthly DTR export (extend)**

Scope: Existing progress aggregation and the Intern's DTR download.

Summary: Add an Intern-only month-specific PDF endpoint without changing canonical progress totals.

Tasks 

- BE-18: add month=YYYY-MM to the Intern attendance export; load only the active membership's records in that campus-local month and use effective accepted correction values and server-rendered minutes. Require and render the published MONTHLY_DTR format; do not fall back to a default layout. Instructors publish the format but cannot download an Intern's PDF.

- FE-18: add month selector and Download Monthly DTR PDF to the Intern's DTR and shared Attendance Logs views, not Progress or Instructor attendance. Show a setup dialog when the published format is missing plus loading/error/no-record states. Do not add Intern format editing.

Done when 

- Month boundaries and totals reconcile with accepted closed attendance; enabled weekend records are included. 

- Published Monthly DTR layout controls the downloaded PDF; weekly formats do not affect it, and Instructor or another Intern cannot export it.

Depends on: Original dependencies + BE-17-T / FE-17-T respectively 

###### **Document data binding | minimum fields** 

|**Monthly DTR**|**Weekly Accomplishment**|
|---|---|
|Intern name/ID, instructor, class, company, month/year, date,|Intern name/ID, instructor, class, company, week start/end,|
|time in/out, rendered hours, total hours, status, correction|date, daily title, activities/accomplishments, hours, total hours,|
|(optional), signature labels|signature labels|
|Repeat: DTR rows (date/time in/time out/hours).|Repeat: eligible daily report rows (date/title/activities/hours).|



Logo, headings, static text, and blank signature lines are editor content, not fabricated intern data. If a selected field is unavailable, render a blank or clear label; no invented values. 

Normative revision • original baseline page numbers retained 

R7 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  ARCHITECTURE REVISION 1.8** 

28 NOV 2026 

###### **7. D1 data model and migration** 

Extend the existing Drizzle/SQLite schema. Names below are proposed contracts; reconcile actual repository naming before migration. 

|**Entity / change**|**Fields and constraints**|
|---|---|
|classroom_memberships (extend)|weekend_attendance_enabled INTEGER NOT NULL DEFAULT 0 CHECK IN (0,1);<br>policy revision INTEGER NOT NULL DEFAULT 0.|
|classrooms (extend)|location_required INTEGER NOT NULL DEFAULT 0 CHECK IN (0,1);<br>location_policy_version INTEGER NOT NULL DEFAULT 0.|
|classroom_location_slots (new)|id TEXT PK, classroom_id FK, label TEXT, radius_m INTEGER CHECK 10..3000,<br>active INTEGER, created_at, archived_at. Index classroom_id + active.|
|membership_location_pins (new)|id TEXT PK, membership_id FK, slot_id FK, company_name TEXT, latitude REAL<br>CHECK -90..90, longitude REAL CHECK -180..180, locked_at, revoked_at nullable,<br>revoked_by FK. Partial UNIQUE(membership_id, slot_id) WHERE revoked_at IS<br>NULL. Enforce same-class ownership in service/constraints.|
|attendance_location_checks (new)|id PK, attendance_id FK, action TIME_IN/TIME_OUT, matched_pin_id FK,<br>recorded_latitude, recorded_longitude, distance_m, accuracy_m, radius_m, policy_version, checked_at UTC.<br>UNIQUE(attendance_id, action). Keep historical match, live browser coordinates, and radius after reset when location checks are enabled.|
|document_formats (new)|id TEXT PK, classroom_id FK, type CHECK MONTHLY_DTR or<br>WEEKLY_ACCOMPLISHMENT, published_version_id nullable,<br>UNIQUE(classroom_id,type), created_at.|
|document_format_versions (new)|id TEXT PK, format_id FK, version_no INTEGER, state<br>DRAFT/PUBLISHED/SUPERSEDED, layout_json TEXT, created_by FK, created_at,<br>published_at; UNIQUE(format_id,version_no); one draft via partial unique index.|
|document_format_assets (new)|version_id FK, file_asset_id FK; composite PK. Immutable published asset references;<br>private R2 logos.|
|weekly_accomplishment_reports<br>(extend)|format_version_id nullable FK (NULL = baseline renderer); preserve generated_file_id<br>and weekly_report_items. Optional monthly export metadata only if persisted in R2.|



###### **Migration / integrity** 

Use additive reviewed Drizzle migrations; default old members to weekday-only and old classrooms to location OFF. Back up D1, test populated and fresh databases, then deploy migrations before app changes. Use conditional writes / D1 batch with a policy version guard; audit in same atomic operation. Do not delete referenced pins, formats or files. Check that a batch cannot write attendance evidence without a successful attendance transition. 

Normative revision • original baseline page numbers retained 

R8 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  ARCHITECTURE REVISION 1.8** 

28 NOV 2026 

###### **8. API catalog | Additions and changes** 

All paths below are relative to /api/v1. Apply existing envelopes, authorization, validation and rate limits. 

|**Method / path**|**Purpose / scope**|
|---|---|
|PATCH /instructor/classrooms/{classroomId}/interns/{members<br>hipId}/weekend-attendance|Owner; {enabled: boolean}; returns effective setting.|
|PATCH /instructor/classrooms/{classroomId}/location-policy|Owner; {enabled: boolean}; require active slots if ON.|
|GET, POST /instructor/classrooms/{classroomId}/location-slots|Owner; list/create {label,radiusM}.|
|PATCH, DELETE<br>/instructor/classrooms/{classroomId}/location-slots/{slotId}|Owner; update label/radius or soft deactivate; guard last active<br>slot while enabled.|
|GET /intern/classrooms/{classroomId}/locations|Member; active slots, own locked pins, effective policy.|
|POST /intern/classrooms/{classroomId}/locations/{slotId}|Member; create once {companyName,latitude,longitude};<br>return locked pin.|
|DELETE /instructor/classrooms/{classroomId}/interns/{members<br>hipId}/locations/{slotId}|Owner; reset/revoke pin, preserve history.|
|POST /qdtr/time-in, /qdtr/time-out; existing Intern DTR actions|Extend existing payload with location<br>{latitude,longitude,accuracyM,capturedAt} only when required;<br>validate challenge/session and policy.|
|GET /instructor/classrooms/{classroomId}/document-formats;<br>GET, PUT<br>/instructor/classrooms/{classroomId}/document-formats/{type}|Owner; list two types, load/save structured draft (revision<br>guard).|
|POST /instructor/classrooms/{classroomId}/document-formats/{t<br>ype}/preview; /publish (same prefix)|Owner; validate and render draft preview or publish; return<br>version metadata.|
|POST /intern/weekly-reports/generate|Existing; apply weekly format on server, return authorized<br>generated file.|
|GET /intern/progress/export.pdf?month=YYYY-MM|Existing; apply monthly format to selected month. No<br>caller-supplied template or intern ID.|



###### **DTO and errors** 

Expose weekendEnabled, locationRequired, registeredSlotCount, eligibleAction and blockedReason in authenticated/verified responses only. Stable errors: WEEKEND_DISABLED, LOCATION_SETUP_REQUIRED, LOCATION_REQUIRED, LOCATION_ACCURACY_LOW, OUTSIDE_ALLOWED_LOCATION, PIN_ALREADY_LOCKED, POLICY_CHANGED, INVALID_FORMAT_FIELD, FORMAT_VERSION_CONFLICT. Never expose another member’s exact pin or coordinates through public lookup. 

Normative revision • original baseline page numbers retained 

R9 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  ARCHITECTURE REVISION 1.8** 

28 NOV 2026 

###### **6, 9–13. Workflows and integration rules** 

The following procedures supersede any conflicting weekday-only, fixed PDF or integration wording in the baseline. 

###### **Attendance: instructor and intern** 

- Instructor > classroom > Interns > Weekend Attendance: choose member, enable/disable, save, audited. 

- Instructor > Classroom Settings > Locations: add slots, select radius per slot and enable policy. Two slots create two setup opportunities per intern, not two identical coordinates. 

- Intern > My Class > Locations: choose slot, enter company name, place pin or use current position, review radius, confirm permanent save. The saved marker is read-only; instructor reset allows a replacement. 

- Time In/Out: verified member, server local date, weekend eligibility, required fresh position, distance validation, existing DTR transition and audit. Return safe reason if blocked; no continuous polling. 

- Corrections (BE-15/FE-15): use original attendance date and accepted policy snapshot rather than current toggle to evaluate existing valid weekend DTR. Never rewrite original location evidence; record approved time changes separately. Daily report calendar (BE-16/FE-16) allows all valid closed DTR dates, including weekends. 

###### **Document format flow: instructor to intern** 

- Instructor opens Classroom Settings > Document Formats > Create Monthly DTR Format (or Create Weekly Accomplishment Format). A blank page opens. 

- Add static school logo/title/signature labels; insert allowed dynamic fields for intern name, dates, times, hours or activities and repeating table rows. Choose layout and page settings. 

- Save draft, preview with sample data, publish. Server freezes the version. Repeat independently for the other document type. 

- Intern chooses month or week and downloads/ previews. Worker resolves the applicable published template and merges actual canonical records; generates PDF through the same renderer as preview. Weekly submission remains a separate action and retains its exact generated file. 

###### **Integration and security notes** 

MapLibre GL JS with OpenFreeMap is for map presentation; Geolocation API supplies position with user consent on HTTPS. Keep attribution visible, handle unavailable tiles and request position only when required. Do not use map tile availability as authorization. Browser coordinates and freshness metadata are not strong proof of physical presence; risk remains even after server distance checks. Retain live coordinates only in attendance location evidence when location checks are enabled; document retention period for locked pins/evidence, and authorize any instructor access.

Editor implementation: use existing React components or a vetted structured rich-text editor; do not commit to a library until compatibility and pagination tests pass. Render PDF server-side using the existing Worker-compatible adapter; no unproven headless browser dependency. Sanitize text, validate file IDs, bound PDF resource use, and keep assets private. 

Normative revision • original baseline page numbers retained 

R10 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  ARCHITECTURE REVISION 1.8** 

28 NOV 2026 

###### **14–17. Delivery, QA and release gates** 

Extend later existing issues; all original definitions of done remain. Tests below are requirements, not executed results. 

|**Issue**|**Additional implementation and acceptance**|
|---|---|
|BE-14 / FE-14|Reuse R1/R2 policy responses and shared service. Prompt for location only after verification<br>when required; public QDTR on a remote kiosk cannot bypass geofence. Weather stays<br>independent and non-blocking.|
|BE-15 / FE-15|Existing valid weekend DTR correction allowed, preserves original time/pin evidence and audit.<br>If policy blocks clock-out, route to documented instructor support/approved exception workflow;<br>no automatic hours.|
|BE-16 / FE-16|Completed weekend DTR appears selectable in calendar and weekly aggregation; incomplete<br>dates stay ineligible.|
|BE-22 / FE-22|Audit weekend permission, slot lifecycle, pin lock/reset, template publication and denied<br>attendance reasons without storing precise live coordinates in logs. Show authorized<br>status/history.|
|BE-23 / FE-23|Regression: weekdays, enabled/disabled weekend, campus midnight, duplicate/concurrency,<br>1/2/3 km, exact boundary, low accuracy, missing permission, disabled policy, multi-slot, reset<br>race, cross-class, mobile setup, template version isolation, long table pagination, logo<br>authorization, month/week totals and historical snapshots.|
|BE-24 / FE-24|Backup D1/R2, test migrations against production-like data, verify actual Worker PDF<br>generation and geolocation over HTTPS in staging; test CSP/map attribution and mobile<br>permissions. Roll out toggles OFF by default; verify legacy data and exports; monitor failures;<br>preserve schema/data on rollback.|



###### **Appendix updates and precedence map** 

Baseline pages 4, 6, 8-11: scope, rules, architecture and permissions -> R2-R3. Pages 12-14, 29-30, 38-49: backlog -> R1, R4-R7, R11. Pages 58, 61-62, 64-66, 69-72, 74-76, 79, 83-85, 88, 92, 96-97, 101: workflows, schema, API, standards, QA and dependencies -> R2, R8-R11. Appendix C retains D1 conditional-write rules with weekend permission/geofence added. Appendix D retains identity, authorization and second-factor requirements; no changes to registration. 

###### **Technical references (additional)** 

OpenFreeMap Quick Start: https://openfreemap.org/quick_start/ | Attribution and service details: https://openfreemap.org/ 

MDN Geolocation getCurrentPosition: 

https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/getCurrentPosition 

Implementation assumptions require project-owner review: per-slot radius and any-one-pin rule, 100 m accuracy threshold, default PDF fallback and an instructor-managed exception for stranded open records. Repository not inspected; actual route names, dependencies, schema and runtime support must be verified before coding. 

Normative revision • original baseline page numbers retained 

R11 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

**V1.7 BASELINE  |  V1.8 AMENDMENT: R1 (takes precedence)** 

###### Architecture position 

TernSkool is designed as a modular monolith: one Next.js application with clearly separated UI, API, service, data-access, and integration layers. This keeps local development and deployment straightforward while preserving a structure that can grow. 

###### **Document guide** 

|**SECTION**|**WHAT IT DEFINES**|
|---|---|
|1. Executive summary and scope|System goals, user types, core capabilities, boundaries.|
|2. Decisions and assumptions|Rules that remove ambiguity and prevent conflicting<br>implementations.|
|3. Architecture overview|Logical components, request lifecycle, integration<br>boundaries.|
|4. Roles and access control|Who can view or perform each action.|
|5. Sequential development backlog|24 feature pairs / 48 backend and frontend issues in<br>build order, with Summary, Tasks, Done when, and<br>Depends on.|
|6. End-to-end business workflows|Registration, QDTR, corrections, daily/weekly reports,<br>and evaluation rules.|
|7. Database design|Cloudflare D1 entities, relations, keys, constraints, and<br>indexes.|
|8. API catalog|REST endpoints, methods, purpose, and access scope.|
|9-10. Frontend and backend standards|Next.js conventions, Worker Route Handler/service<br>rules, naming, validation, and data access.|
|11-13. Security, integrations, and deployment|JWT, OAuth, OTP, files, privacy, background jobs,<br>backups, and monitoring.|
|14-17. Delivery, QA, risks, and references|Sequential pair completion, testing, acceptance, launch<br>risks, and technical references.|



_How to use this document: treat Sections 2-17 and Appendices A-D as the implementation contract. Section 5 contains the sequential GitHub-ready development backlog: 24 feature pairs and 48 issues, ordered BE-01, FE-01 through BE-24, FE-24. Each issue uses the Summary, Tasks, Done when, and Depends on format. Related pages are grouped into business workflows rather than separate Shared/Public, Intern, or Instructor page modules. Build backend contracts before their matching frontend integrations. Use Appendix A for issue dependencies and Appendix D for registration/security rules._ 

###### **1. Executive summary** 

TernSkool is a web-based On-the-Job Training (OJT) Monitoring System. It connects interns with instructors through class enrollment, daily attendance, daily accomplishment reporting, requirement submissions, progress tracking, announcements, and evaluation. 

The system is designed around Cloudflare D1 as the relational source of truth. A DTR entry establishes the date and actual time window worked. Daily accomplishment reports reference that DTR entry. Weekly reports consolidate daily reports for a defined week. Instructor review and approved DTR corrections are recorded with an audit trail. Next.js pages and API Route Handlers run in a Cloudflare Worker; private files are stored in Cloudflare R2. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 2 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

**V1.7 BASELINE  |  V1.8 AMENDMENT: R3 (takes precedence)** 

###### **1.1 Primary outcomes** 

- Provide an easy and verifiable time-in/time-out process through the Quick Daily Time Record (QDTR) page. 

- Give interns a clear view of rendered hours, outstanding tasks, daily reports, class announcements, and evaluation status. 

- Give instructors one place to manage classrooms, interns, attendance, correction requests, requirements, announcements, grades, and evaluations. 

- Preserve reliable evidence: timestamps, uploaded-file metadata, submission status, instructor feedback, and change history. 

- Keep account and attendance actions protected by server-side authorization, validation, rate limits, and audit logging. 

###### **1.2 Technology baseline** 

|**AREA**|**BASELINE**|**RESPONSIBILITY**|
|---|---|---|
|Web application|Next.js App Router + TypeScript|Pages, layouts, server-rendered<br>views, client interactions, API Route<br>Handlers.|
|Database|Cloudflare D1 (SQLite-compatible<br>serverless SQL)|Relational source of truth for users,<br>profiles, classes, attendance,<br>reports, submissions, evaluations,<br>sessions, notifications, and audit<br>data.|
|Database access|Drizzle ORM + drizzle-orm/d1 +<br>Drizzle Kit|Typed SQLite-dialect data access, D1<br>binding integration,<br>generated/reviewed SQL migrations.|
|Authentication|JWT signed/verified server-side|Secure session token carried only in<br>HttpOnly cookie; database session<br>row enables revocation.|
|Google sign-in|Google OAuth Authorization Code<br>flow (Workers-compatible<br>integration)|OAuth authorization and callback<br>handling; role restrictions remain<br>application-owned. Verify the<br>selected Next.js-on-Workers adapter<br>before finalizing the helper library.|
|Email|Resend|OTP delivery, password reset, email<br>change confirmation, transactional<br>notices.|
|File storage|Cloudflare R2 private bucket|Requirement templates, intern<br>submissions, accomplishment<br>attachments, generated PDFs;<br>Worker authorizes all object access.|
|Weather|External weather provider through<br>a server adapter|QDTR background context; cached<br>and non-blocking.|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 3 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **V1.7 BASELINE  |  V1.8 AMENDMENT: R2-R3 (takes precedence)** 

|**AREA**|**BASELINE**|**RESPONSIBILITY**|
|---|---|---|
|PDF generation|Server-side PDF library|Intern progress exports and weekly<br>accomplishment report files.|
|Scheduling|Cloudflare Workers Cron Triggers|Scheduled reminders, email retries,<br>expired OTP/session cleanup, and<br>maintenance jobs; schedules run in<br>UTC.|



###### Scope note 

Next.js is both the frontend and backend framework. TernSkool does not need a separate Express/Nest API server for the initial release. Keep the backend layers separate inside the Next.js repository. 

###### **2. Scope, requirements, and architecture decisions** 

###### **2.1 In-scope capabilities** 

- Public landing page and shared navigation. 

- Public QDTR check-in/check-out interface with date, time, weather context, and intern verification. 

- Email/password authentication, Google sign-in, registration, forgot-password OTP, and protected account changes. 

- Intern dashboard, My Class, DTR history and correction requests, daily and weekly accomplishment reports, requirements, progress PDF, and settings. 

- Instructor dashboard, classroom creation/management, intern roster, DTR, correction review, requirements, grade/evaluation, announcements, classroom settings, and instructor settings. 

- Empty, loading, error, disabled, and success states across all data-driven pages. 

###### **2.2 Out of scope for the first release** 

- A third Admin user type or public administrator registration. 

- Payroll, salary, stipend, biometric attendance hardware, GPS tracking, facial recognition, or continuous location tracking. 

- Native mobile apps; the initial product is a responsive web application. 

- Multiple institutional tenants with institution-level administration. Add tenant isolation only if multiple schools/organizations must share one deployment. 

- Offline attendance capture. A kiosk must have a reliable network and server clock to create a valid record. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 4 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **2.3 Decisions and assumptions to lock before coding** 

|**ID**|**DECISION**|**IMPLEMENTATION RULE /**<br>**REASON**|
|---|---|---|
|D-01|Intern ID format|Generate a unique fixed-width 5-<br>character numeric string from<br>00001-99999. Store as TEXT, never<br>INTEGER, to preserve leading<br>zeroes. Generate on the Worker and<br>enforce UNIQUE + CHECK<br>constraints in D1; retry on an insert<br>collision.|
|D-02|Who can register as Instructor|Both Intern and Instructor<br>registration are public. The<br>registrant explicitly selects INTERN<br>or INSTRUCTOR during account<br>creation. The Worker validates the<br>allow-listed role, persists it once,<br>and creates the account<br>immediately (subject only to the<br>same email-verification rule applied<br>to both roles). No Instructor invite<br>or manual approval is required.<br>After creation, users cannot change<br>their role through profile fields or<br>API payloads.|
|D-03|Class enrollment|An intern can have historical<br>memberships, but only one active<br>OJT classroom is active for<br>attendance at a time in v1. This<br>removes ambiguity for public QDTR<br>and classroom ownership. A later<br>release can support multiple<br>parallel placements with a class<br>selector.|
|D-04|QDTR verification|Intern ID alone is not sufficient<br>authentication. After ID lookup,<br>require a second factor such as a<br>personal DTR PIN or short-lived<br>signed QR token. Rate-limit and<br>avoid returning personal details<br>from lookup.|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 5 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

**V1.7 BASELINE  |  V1.8 AMENDMENT: R2 (takes precedence)** 

|**ID**|**DECISION**|**IMPLEMENTATION RULE /**<br>**REASON**|
|---|---|---|
|D-05|Attendance calendar|Store timestamps in UTC;<br>calculate/display date and weekday<br>using the configured campus<br>timezone, default Asia/Manila.<br>Server time is authoritative;<br>browser time is display-only.|
|D-06|Weekends|Time-in and time-out are rejected<br>by the server on Saturday and<br>Sunday in the campus timezone.<br>Disabling buttons in the UI is<br>supplementary, not the security<br>control.|
|D-07|Daily DTR cardinality|V1 allows one attendance record<br>per intern per local work date.<br>Time-out closes the record. Multiple<br>shifts in a day require a separate<br>future requirement.|
|D-08|Rendered hours|Compute from accepted<br>time-in/time-out values on the<br>server. Never accept a client-<br>submitted rendered-hours value. Do<br>not count incomplete entries.|
|D-09|Corrections|A correction request does not<br>overwrite original DTR data.<br>Instructor approval updates the<br>effective DTR values and preserves<br>original/requested values plus<br>reviewer audit metadata.|
|D-10|Daily accomplishment report|One daily report is linked to one<br>closed DTR entry. Calendar cells<br>without a completed DTR are not<br>selectable for report creation.|
|D-11|Weekly report|Generate a single PDF summary for<br>the selected Monday-Sunday week<br>from that intern’s daily reports in<br>the selected classroom. The PDF is a<br>generated snapshot; source daily<br>reports remain individually stored.|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 6 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

|**ID**|**DECISION**|**IMPLEMENTATION RULE /**<br>**REASON**|
|---|---|---|
|D-12|Evaluation gate|Evaluation and final grade<br>submission are blocked server-side<br>until accepted rendered hours meet<br>or exceed the classroom target<br>hours.|
|D-13|File storage|Store file bytes in a private<br>Cloudflare R2 bucket, not D1. Store<br>metadata, ownership, object key,<br>size, MIME type, checksum,<br>category, and scan status in D1.|
|D-14|Email changes|Require a verification challenge to<br>the current email and confirmation<br>to the new address. Do not replace<br>the stored email until the new<br>address is verified.|
|D-15|Timezone|Use one configurable campus<br>timezone. Default is Asia/Manila<br>until the school confirms its official<br>timezone.|



###### Confirm these choices with the project owner 

The main product rules are one active classroom per intern, public Intern and Instructor self-registration with immediate account creation and no invitation/manual approval gate, and a second verification step for public QDTR. This blueprint uses these confirmed rules so implementation can proceed without conflicting ownership or access behavior. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 7 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

**V1.7 BASELINE  |  V1.8 AMENDMENT: R3 (takes precedence)** 

###### **3. System architecture overview** 

###### TERNSKOOL | CLOUDFLARE WORKERS + D1 ARCHITECTURE 

Next.js App Router served by a Cloudflare Worker; D1 is the relational source of truth. 



<!-- Start of picture text -->
WORKER MODULES<br>NEXT.JS APPLICATION ON WORKER<br>CLIENTS<br>Authentication + session checks<br>App Router pages, layouts, Server Components<br>Application services / business rules<br>Intern browser Client Components for interactive UI<br>Data Access Layer (DAL)<br>Instructor browser Route Handlers: /api/v1/*<br>Drizzle ORM + SQLite dialect<br>Public QDTR kiosk Worker runtime + request-scoped bindings R2 file access authorization<br>Responsive web UI Auth, authorization, validation and DTOs Resend / Google / Weather adapters<br>HTTPS only No database/provider secrets in browser<br>CLOUDFLARE SERVICES<br>CLOUDFLARE D1 R2: private files and generated PDFs<br>Resend: OTP and transactional email<br>Users, five-digit Intern IDs, sessions Google OAuth + weather provider<br>Classrooms, memberships, attendance Cron Triggers: reminders / cleanup<br>DTR corrections, daily/weekly reports Workers Rate Limiting: abuse controls<br>Requirements, submissions, evaluations<br>Audit logs, notifications, email outbox<br>Security boundary: browser never receives D1, R2, Resend, OAuth or JWT signing secrets. All ownership and business-rule checks run in the Worker.<br><!-- End of picture text -->

_Figure 1. Cloudflare logical architecture. Next.js is served by a Cloudflare Worker. The Worker uses D1 through a binding for relational data and R2 through a binding for private files. External providers are accessed only through server-side Worker adapters._ 

###### **3.1 Architecture style** 

Use a modular monolith deployed to Cloudflare Workers. The Next.js application, API Route Handlers, authentication, application services, and Data Access Layer run in one Worker deployment. Modules communicate through explicit service functions and shared D1/Drizzle utilities. This keeps development simple while avoiding an unnecessary microservice split. 

###### **3.2 Runtime layers** 

|**LAYER**|**RESPONSIBILITY**|**MUST NOT DO**|
|---|---|---|
|Presentation|Layouts, pages, server components,<br>client components, forms, tables,<br>calendars, accessible UI states.|Connect to D1 or R2 directly from<br>the browser, contain secrets, or<br>decide permissions by hiding a<br>button only.|
|API / transport|Route Handlers under /api/v1; parse<br>request; authenticate; validate; call<br>service; map response/status.|Contain large business workflows or<br>raw SQL scattered across route files.|
|Application services|Implement workflows: register user,<br>join classroom, clock in/out, submit<br>report, approve correction, evaluate<br>intern.|Depend on browser state or trust<br>user-supplied role, owner ID, date,<br>or hours.|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 8 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **V1.7 BASELINE  |  V1.8 AMENDMENT: R3 (takes precedence)** 

|**LAYER**|**RESPONSIBILITY**|**MUST NOT DO**|
|---|---|---|
|Authorization + DAL|Resolve session, check role and<br>resource ownership, select<br>minimum required fields, centralize<br>secure reads.|Return entire database rows or<br>accept arbitrary caller-selected<br>owner IDs.|
|Persistence|Drizzle repositories, D1<br>constraints/indexes, reviewed SQL<br>migrations, and D1 batch() for<br>atomic multi-statement operations.|Store uploaded binary files or rely<br>on UI checks for consistency.|
|Integration adapters|Resend, Google OAuth, object<br>storage, weather API, scheduler,<br>PDF generation.|Expose provider keys or call<br>external services directly from<br>Client Components.|



###### **3.3 Request lifecycle** 

**1.** Browser loads a Next.js route. Server Components fetch initial page data through the server-side DAL/service layer; they do not call the application’s own HTTP API over localhost just to read its database. 

**2.** Interactive Client Components call a typed `/api/v1/*` Route Handler for actions such as time-in/out, join class, upload metadata completion, or submit report. 

**3.** Route Handler parses path, query, body, and headers; validates input; resolves the session; and checks role plus resource ownership. 

4. The application service applies domain rules and uses one D1 batch() operation when a business action changes multiple related records. 

5. The persistence layer performs D1 reads/writes through the Worker DB binding. SQLite-compatible unique, check, and foreign-key constraints provide a final integrity boundary. 

**6.** The API returns a predictable JSON DTO and HTTP status. The frontend renders success/error state and refreshes only affected data. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 9 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

**V1.7 BASELINE  |  V1.8 AMENDMENT: R3 (takes precedence)** 

###### **3.4 Recommended repository structure** 

src/ app/ (public)/                 # landing, QDTR, login, register, forgot password (intern)/                 # intern dashboard and intern pages (instructor)/              # instructor dashboard and classroom pages api/v1/                    # versioned Route Handlers components/ ui/                        # buttons, inputs, dialogs, tables, empty states shared/                    # navbar, profile menu, file picker, status badges intern/                    # intern-specific UI components instructor/                # instructor-specific UI components features/ auth/                      # auth schemas, hooks, UI, client API wrappers qdtr/                      # QDTR UI and client API wrappers classrooms/                # classroom UI and client API wrappers attendance/                # DTR/calendar/correction UI accomplishments/           # daily/weekly report UI requirements/              # requirement and submission UI evaluations/               # grade and evaluation UI server/ auth/                      # JWT, OAuth callbacks, password helpers dal/                       # authorized, minimal data access services/                  # business workflows grouped by module repositories/              # Drizzle query functions; add only when useful integrations/              # Resend, weather, storage, PDF, scheduler validation/                # server-side schemas security/                  # rate limits, CSRF/origin checks, audit helpers lib/ db.ts                      # request-scoped D1 / Drizzle entry env.ts                     # environment validation api/                       # response/error helpers drizzle/ schema.ts migrations/                # reviewed SQLite-compatible SQL migrations seed.ts emails/                      # Resend / React Email templates types/                       # shared DTO and enums (no server secrets) 

Naming recommendation: folders and route segments use lowercase kebab-case; React components use PascalCase `.tsx`; noncomponent TypeScript modules use camelCase. Use TypeScript throughout to keep request, response, and database types aligned. 

###### **4. Roles, permissions, and ownership** 

TernSkool has exactly two application user roles: INTERN and INSTRUCTOR. Public visitors can view public pages and the QDTR entry screen but are not a registered role. Role checks must run on the server for every protected operation. 

|**CAPABILITY**|**PUBLIC**|**INTERN**|**INSTRUCTOR**|
|---|---|---|---|
|Landing page|Read|Read|Read|
|Register as intern|Allowed|N/A|N/A|
||Allowed: select||Allowed: select|
|Instructor onboarding|INSTRUCTOR at<br>registration|No|INSTRUCTOR at<br>registration|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 10 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **V1.7 BASELINE  |  V1.8 AMENDMENT: R3 (takes precedence)** 

|**CAPABILITY**|**PUBLIC**|**INTERN**|**INSTRUCTOR**|
|---|---|---|---|
|Login / Google sign-in|Allowed|Allowed|Allowed|
|Public QDTR submit|Second-factor verified|N/A|N/A|
|View own DTR / progress|No|Own records only|No|
|Join classroom|No|Yes, with valid code|No|
|View class roster|No|Only limited class<br>information|Own classroom only|
|Create / manage classroom|No|No|Own classroom only|
|Create announcement /<br>requirement|No|No|Own classroom only|
|Submit daily / weekly<br>report|No|Own records only|No|
|Review requirement<br>submissions|No|No|Own classroom only|
|Approve DTR correction|No|No|Own classroom only|
|Grade / evaluate|No|No|Own classroom; hour gate<br>required|
|Edit own profile|No|Yes|Yes|
|Change own<br>email/password|No|OTP / reauthentication|OTP / reauthentication|



###### **4.1 Resource ownership rules** 

- An intern may read and mutate only their own profile, attendance, accomplishment reports, submissions, and settings. 

- An instructor may access a classroom only when `classrooms.instructor_user_id` equals the authenticated user ID. 

- An instructor’s classroom member, report, attendance, submission, or evaluation access must be scoped through that owned classroom. 

- A classroom code is not an authorization token. The caller must be authenticated as an intern and the classroom must be active/joinable. 

- Never trust a `userId`, `internId`, `instructorId`, `classroomId`, `renderedHours`, or role supplied by the browser for an authenticated operation. The only exception is the explicitly validated INTERN/INSTRUCTOR choice in the public registration request; after account creation, role is immutable and must be loaded from the authenticated account record. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 11 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

**V1.7 BASELINE  |  V1.8 AMENDMENT: R1 (takes precedence)** 

###### **5. Sequential development backlog** 

Use this section as the source for creating GitHub issues. TernSkool is organized by complete feature workflows rather than a separate Shared/Public, Intern, or Instructor page module. Each feature pair contains one backend issue (BE-xx) followed immediately by its matching frontend integration issue (FE-xx). Backend contracts and data rules are implemented first; the frontend connects to those real contracts. The 24 pairs below produce 48 sequential issues. 

###### **5.1 Build order and issue use** 

Follow BE-01, FE-01, BE-02, FE-02, and continue in that exact order through BE-24 and FE-24. Classroom creation and membership are deliberately scheduled immediately after registration/authentication so attendance has a real classroom boundary. The public QDTR kiosk follows the attendance engine because it must reuse the same membership, verification, and time-in/time-out rules. Do not start the matching frontend issue until the backend contract, response DTO, authorization, and test evidence are agreed. A feature pair is complete only when both issues pass their Done When checks. 

###### **Copy one issue at a time** 

- Use the displayed BE/FE ID and title as the proposed GitHub issue title. The IDs are backlog identifiers, not existing GitHub issue numbers. 

- Copy Scope, Standards, Summary, Tasks, Done when, and Depends on into the issue body. Convert task and completion bullets into Markdown checkboxes when creating the issue. 

- Apply backend, frontend, cloudflare, database, security, or testing labels as appropriate. Preserve the issue ID in branches/PR references after real GitHub issue numbers are assigned. 

- Keep a backend/frontend pair together. The backend issue owns D1 schema, Worker routes, validation, authorization, and service behavior; the frontend issue owns the visible workflow and API integration. 

- Do not create a separate issue for every individual page. Group screens that are one business workflow, such as classroom creation/joining, attendance, corrections, daily/weekly reporting, and dashboards. 

###### **5.2 Definition of done for every issue** 

- Inspect the existing repository and preserve working code/contracts; identify actual files and dependencies before creating new ones. 

- Backend issues follow Sections 7, 8, 10, 11 and Appendix C as applicable: D1/Drizzle schema, Worker Route Handlers, server validation, role/ownership checks, safe DTOs, D1-compatible constraints, and focused tests. 

- Frontend issues follow Section 9: Next.js App Router conventions, Server Components by default, Client Components only for interaction, shared API client, accessible responsive states, and no server secrets in the browser. 

- Use the smallest complete implementation. Avoid unnecessary services, repositories, wrappers, dependencies, duplicate components, generic frameworks, and speculative features. 

- Test meaningful success and failure paths: invalid input, wrong role, cross-user/class access, expired/revoked credentials, file access, D1 conflicts, and concurrency-sensitive state changes where applicable. 

- Run actual relevant type-check, lint, test, and production build commands. Never report a check as passed unless it was run and observed. 

- Handoff must list actual files, D1 migrations, Worker routes, API examples, commands/results, reused code, unresolved assumptions, and evidence for every Done When item. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 12 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

**V1.7 BASELINE  |  V1.8 AMENDMENT: R1, R4-R5 (takes precedence)** 

###### **5.3 Master issue index / feature pairs 01-24** 

|**PAIR**|**BACKEND ISSUE**|**FRONTEND ISSUE**|**FEATURE DELIVERABLE**|
|---|---|---|---|
|01|BE-01: Runnable<br>Cloudflare Worker<br>foundation|FE-01: Next.js application<br>shell and route groups|Runnable application and<br>Cloudflare Worker<br>foundation|
|02|BE-02: D1 schema, Drizzle<br>configuration, and data-<br>access foundation|FE-02: TernSkool design<br>system and reusable UI<br>primitives|D1 schema foundation<br>and shared interface<br>primitives|
|03|BE-03: Worker API<br>conventions, validation,<br>and security middleware|FE-03: Shared API client,<br>form handling, and<br>protected navigation rules|Shared API contracts and<br>security foundation|
|04|BE-04: Intern/Instructor<br>registration and Intern ID<br>generation|FE-04: Public registration<br>experience for both<br>account types|Public account<br>registration and five-digit<br>Intern ID|
|05|BE-05: Authentication,<br>session lifecycle, and<br>Google OAuth|FE-05: Login, Google sign-<br>in, and role-aware session<br>experience|Login, JWT sessions, and<br>Google OAuth|
|06|BE-06: Resend email<br>delivery, OTP challenges,<br>and recovery endpoints|FE-06: Email verification<br>and OTP recovery screens|Email verification, Resend<br>OTP, and password<br>recovery|
|07|BE-07: Classroom lifecycle<br>and membership APIs|FE-07: Instructor<br>classroom list/create and<br>Intern class joining|Classroom creation,<br>invitation codes, and<br>Intern enrollment|
|08|BE-08: Owned classroom<br>detail, roster, and settings<br>APIs|FE-08: Classroom<br>overview, roster, and<br>settings experience|Classroom information,<br>Intern roster, and<br>classroom settings|
|09|BE-09: Announcement<br>creation, editing,<br>archiving, and member<br>visibility|FE-09: Instructor<br>announcement composer<br>and Intern announcement<br>feed|Classroom<br>announcements|
|10|BE-10: Private R2 upload,<br>completion, download,<br>and deletion services|FE-10: Shared file upload<br>and download controls|Private R2 file storage and<br>reusable uploads|
|11|BE-11: Profile, email-<br>change, and password-<br>change APIs|FE-11: Intern and<br>Instructor settings<br>experience|Shared profiles and<br>account settings|
|12|BE-12: Requirement<br>publishing and<br>submission workflow|FE-12: Requirement cards,<br>template downloads, and<br>submission interface|Classroom requirements,<br>templates, and Intern<br>submissions|
|13|BE-13: Single attendance<br>service and weekday-only<br>time-in/time-out APIs|FE-13: Intern attendance<br>page and Instructor DTR<br>view|Attendance engine and<br>DTR history|
|14|BE-14: Public weather<br>adapter and QDTR<br>bootstrap data|FE-14: Public landing page<br>and QDTR kiosk<br>integration|Public landing page and<br>QDTR kiosk integration|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 13 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

**V1.7 BASELINE  |  V1.8 AMENDMENT: R1, R6-R7 (takes precedence)** 

|**PAIR**<br>15|**BACKEND ISSUE**<br>BE-15: Correction request<br>state machine and<br>Instructor decision APIs|**FRONTEND ISSUE**<br>FE-15: Intern correction<br>request and Instructor<br>correction queue|**FEATURE DELIVERABLE**<br>DTR correction request<br>and Instructor review|
|---|---|---|---|
|16|BE-16: Daily report<br>calendar, submission,<br>revision, and attachment<br>APIs|FE-16: Accomplishment<br>calendar and daily report<br>editor|Daily accomplishment<br>reports|
|17|BE-17: Weekly report<br>aggregation, PDF<br>generation, and review<br>state|FE-17: Weekly report<br>preview, submit, and<br>Instructor review|Weekly accomplishment<br>report generation and<br>submission|
|18|BE-18: Canonical progress<br>calculation and DTR<br>export|FE-18: Intern Progress,<br>Instructor roster hour<br>metrics, and DTR PDF<br>download|Rendered-hour progress<br>and DTR PDF export|
|19|BE-19: Role-specific<br>dashboard aggregates and<br>pagination|FE-19: Intern and<br>Instructor dashboard<br>experiences|Intern and Instructor<br>dashboards|
|20|BE-20: Evaluation<br>eligibility, grade<br>persistence, and release<br>rules|FE-20: Instructor<br>evaluation form and<br>Intern grade/remarks<br>view|Grades and evaluation|
|21|BE-21: Notification<br>outbox, Resend delivery,<br>and Cron Triggers|FE-21: Notification<br>feedback in existing<br>dashboards and<br>workflows|Resend notifications,<br>reminders, and scheduled<br>jobs|
|22|BE-22: Central audit<br>coverage and retention-<br>safe record lifecycle|FE-22: History, status<br>timelines, and safe<br>archive behavior|Audit trail, archiving, and<br>record lifecycle|
|23|BE-23: Worker, D1, R2,<br>OAuth, OTP, and business-<br>rule test suite|FE-23: End-to-end,<br>accessibility, responsive,<br>and error-state<br>verification|Cross-module security,<br>integration tests, and<br>quality assurance|
||BE-24: Cloudflare|FE-24: Production<br>i|Staging, production|
|24|staging/production release<br>and recovery operations|frontend verification and<br>project handover|deployment, monitoring,<br>and handover|



###### **5.4 Detailed sequential implementation issues** 

Each pair is ordered backend first, then frontend. The detailed issue scopes below consolidate related pages into one workflow so the backlog does not repeat a frontend/backend specification for every individual screen. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 14 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **Pair 01 - Runnable application and Cloudflare Worker foundation** 

_Related architecture: 3, 9, 10, 13, Appendix C_ 

###### **001 BE-01 - Runnable Cloudflare Worker foundation** 

**Scope:** Next.js-on-Workers runtime, Worker bindings, local/staging/production configuration, and health endpoints. Standards: Backend/Worker standards: Sections 10 and 11; D1 standards: Section 7 and Appendix C; API contract: Section 8. 

###### **_Summary_** 

Establish a reproducible TernSkool runtime before feature work begins. The Worker must run the Next.js application and server-side Route Handlers with correctly isolated Cloudflare bindings and a verifiable health contract. 

###### **_Tasks_** 

- Inspect the repository, lockfile, package scripts, Next.js App Router setup, Worker adapter, Wrangler configuration, and existing deployment code. Reuse working setup and document any incompatibility before changing it. 

- Prove the selected Next.js-on-Workers adapter with the actual App Router, Route Handlers, secure cookies, D1 binding, R2 binding, OAuth callback, upload flow, and PDF-generation requirements. Prefer the current Cloudflare-recommended path; evaluate OpenNext only if a required capability fails the proof-of-concept. 

- Configure Wrangler environments and typed bindings for D1 (`DB`), R2 (`FILES`), and server-side secrets. Keep local, preview/staging, and production resource IDs separate; provide placeholder-only `.dev.vars.example` values. 

- Add minimal `/api/v1/health/live` and protected/readiness `/api/v1/health/ready` handlers, environment validation, and scripts for local development, preview, tests, and deployment. 

- Add a clean-install CI baseline for type checking, linting, tests, and the selected production build/deploy dry run. 

###### **_Done when_** 

- A clean checkout installs and starts locally using documented commands; the Worker serves the Next.js app and the health endpoint returns the documented response. 

- The proof-of-concept confirms the required App Router, cookies, D1, R2, OAuth, uploads, and PDF behavior or records the exact adapter limitation and approved alternative. 

- Local/preview/production bindings are isolated and no real credentials or production identifiers are committed. 

**Depends on:** None 

###### **002 FE-01 - Next.js application shell and route groups** 

**Scope:** Root App Router setup, public/Intern/Instructor route groups, shared layouts, and route-level fallback states. Standards: Frontend standards: Section 9; API contract and security: Sections 8, 10, and 11. Reuse the matching backend issue. 

###### **_Summary_** 

Create the smallest usable application shell for the three access contexts: public, Intern, and Instructor. This is the shared route foundation, not a separate UI task for every page. 

###### **_Tasks_** 

- Create or reconcile the Next.js App Router structure and root layout using the repository’s existing conventions. 

- Establish `(public)`, `(intern)`, and `(instructor)` route groups without changing their public URL paths; keep authenticated layouts separate from public navigation. 

- Add the base page container, public header/footer shell, protected-layout placeholders, and shared page-title area. Do not implement individual dashboard or classroom screens in this issue. 

- Add root loading, error, not-found, and route fallback handling; unknown paths must not expose protected data. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 15 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

- Confirm the shell works at mobile and desktop widths and that navigation landmarks and focus order are usable by keyboard. 

###### **_Done when_** 

- The public shell and both protected route groups render in the local Worker runtime without duplicate layout markup. 

- Loading, error, not-found, and unauthorized route behavior are intentional rather than blank pages. 

- The shell passes the project’s lint/type-check/build baseline and has no secret-bearing client imports. 

**Depends on:** BE-01 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 16 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **Pair 02 - D1 schema foundation and shared interface primitives** 

_Related architecture: 7, 9, 10, Appendix C_ 

###### **003 BE-02 - D1 schema, Drizzle configuration, and data-access foundation** 

**Scope:** SQLite-compatible Drizzle schema, reviewed migrations, base entities, constraints, indexes, and D1 access. Standards: Backend/Worker standards: Sections 10 and 11; D1 standards: Section 7 and Appendix C; API contract: Section 8. 

###### **_Summary_** 

Create the relational foundation that later features can extend. D1 is the source of truth; schema and queries must use SQLite/D1-compatible behavior rather than PostgreSQL-specific assumptions. 

###### **_Tasks_** 

- Configure Drizzle ORM with `drizzle-orm/d1`, Drizzle Kit, typed D1 binding access, and version-controlled SQL migration output. 

- Create the base identity and security tables: users, intern_profiles, instructor_profiles, oauth_accounts, auth_sessions, email_challenges, and audit_logs. Use TEXT UUID/ULID keys and store five-digit Intern IDs as TEXT. 

- Create the base classroom and workflow tables needed by later issues: classrooms, classroom_memberships, attendance_records, dtr_correction_requests, requirements, requirement_submissions, announcements, daily_accomplishment_reports, weekly_accomplishment_reports, weekly_report_items, evaluations, notifications, and file_assets. Add domain columns when their issue is implemented rather than inventing unused fields. 

- Add D1-supported primary/foreign keys, UNIQUE and CHECK constraints, appropriate indexes, and foreign-key enforcement. Store UTC timestamps as ISO TEXT, local business dates as `YYYY-MM-DD`, and hours as integer minutes. 

- Add a minimal typed DAL/query entry point and safe development seed data. Avoid a repository abstraction unless it provides real reuse. 

###### **_Done when_** 

- A fresh local D1 database is built entirely from committed migrations and Drizzle schema output is reproducible. 

- Constraints reject duplicate normalized emails, duplicate Intern IDs, invalid role/status values, duplicate class membership, and duplicate daily attendance where specified. 

- Tests run against the actual D1/Workers-compatible environment; no PostgreSQL pool, `DATABASE_URL`, rowlock assumption, or Postgres-only SQL remains. 

**Depends on:** BE-01 

###### **004 FE-02 - TernSkool design system and reusable UI primitives** 

**Scope:** Global tokens, shared accessible form controls, cards, tables, dialogs, status labels, and feedback states. Standards: Frontend standards: Section 9; API contract and security: Sections 8, 10, and 11. Reuse the matching backend issue. 

###### **_Summary_** 

Establish a small set of consistent interface primitives that can be reused by the public site, Intern portal, and Instructor portal. Avoid building a large component framework or creating components before there is a concrete reuse need. 

###### **_Tasks_** 

- Set up Inter typography and the TernSkool color tokens: blue `#2563eb`, hover blue `#1d4ed8`, blue tint `#eff6ff`, slate text/borders, white/slate surfaces, and semantic status colors. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 17 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

- Create only the required shared primitives: Button, Input, PasswordInput, FormField, Textarea, Card, StatusBadge, Dialog/ConfirmDialog, Toast/Alert, Table, Pagination, Skeleton, EmptyState, and ErrorState. 

- Use tabular lining numbers for timestamps, attendance values, and dashboard metrics; keep body text, metadata, and headings aligned to the design reference. 

- Make controls keyboard accessible with labels, visible focus, disabled/loading states, and text labels in addition to status colors. 

- Document simple usage examples and reuse existing dependencies where they already meet requirements. 

###### **_Done when_** 

- The same tokens and primitives are reused across at least the initial public/auth shell and can be imported by feature work without duplicating markup. 

- Forms, dialogs, badges, tables, and empty/error states work with keyboard navigation and responsive layouts. 

- No unnecessary UI dependency or speculative component layer is introduced. 

###### **Depends on:** FE-01, BE-02 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 18 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **Pair 03 - Shared API contracts and security foundation** 

_Related architecture: 3, 8, 10, 11, Appendix C, Appendix D_ 

###### **005 BE-03 - Worker API conventions, validation, and security middleware** 

**Scope:** `/api/v1` Route Handler conventions, request validation, response envelopes, request IDs, security headers, CSRF/origin checks, rate limits, and authorization helpers. 

Standards: Backend/Worker standards: Sections 10 and 11; D1 standards: Section 7 and Appendix C; API contract: Section 8. 

###### **_Summary_** 

Set consistent server-side rules before feature endpoints are added. Route Handlers remain thin transport adapters; authentication, validation, role checks, ownership, and safe errors must be enforced on the Worker. 

###### **_Tasks_** 

- Define a consistent JSON success envelope and error envelope with stable error code, safe message, field errors where applicable, and request ID. 

- Create small reusable helpers for parsing JSON/query/path input, schema validation, typed HTTP errors, and redacted structured logging. Use the existing validation dependency if suitable. 

- Implement same-origin policy, trusted Origin/Referer validation, CSRF protection for cookie-authenticated mutations, security headers, and strict CORS behavior. 

- Add server-side session resolution and role/ownership helper contracts. The authenticated user, role, and ownership scope must come from the session and D1—not browser-supplied IDs. 

- Apply rate limiting to registration, login, OTP, public QDTR identity lookup, and other sensitive actions. Keep one-time challenge state authoritative in D1. 

- Ensure errors and logs never expose stack traces, SQL statements, passwords, raw OTPs, JWT signing keys, OAuth secrets, or private file keys. 

###### **_Done when_** 

- A sample Route Handler returns the standard success/error envelope and maps malformed input, authorization failures, conflicts, rate limits, and server errors correctly. 

- Direct API tests reject missing/invalid authentication, incorrect roles, cross-user resource access, invalid Origin/CSRF, and abusive request rates. 

- Security headers and redacted logs are verified in the Worker response; no protected binding or secret appears in client bundles. 

**Depends on:** BE-01, BE-02 

###### **006 FE-03 - Shared API client, form handling, and protected navigation rules** 

**Scope:** Same-origin API client, normalized response handling, typed DTO conventions, form errors, and role-aware route behavior. 

Standards: Frontend standards: Section 9; API contract and security: Sections 8, 10, and 11. Reuse the matching backend issue. 

###### **_Summary_** 

Connect the frontend to the common Worker API contract once so individual feature screens do not implement their own fetch, cookie, error, and redirect behavior. 

###### **_Tasks_** 

- Implement one same-origin API client that includes credentials, handles request IDs, normalizes API errors, and supports abortable requests where needed. 

- Create small shared form helpers for field-level errors, form-level errors, pending submission, and duplicateclick prevention. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 19 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

- Define shared DTO types for identity, pagination, error responses, status values, and file metadata. Do not import server-only types or secrets into Client Components. 

- Implement route-level loading and access fallback behavior for public, Intern, and Instructor route groups. Client guards are for navigation only; the Worker remains authoritative. 

- Clear role-specific cached data on logout/account change if a query cache is used; do not cache one user’s private data for another. 

###### **_Done when_** 

- Feature screens can use the same API client and display consistent validation, unauthorized, conflict, rate-limit, server-error, and retry states. 

- No browser JWT is stored in localStorage/sessionStorage and no direct D1/R2 access exists in browser code. 

- Protected routes show no private content while authentication is unresolved or denied. 

**Depends on:** FE-01, FE-02, BE-03 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 20 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **Pair 04 - Public account registration and five-digit Intern ID** 

_Related architecture: 2, 4, 7, 8, 10, 11, Appendix D_ 

###### **007 BE-04 - Intern/Instructor registration and Intern ID generation** 

**Scope:** Public Intern and Instructor registration endpoints, normalized email uniqueness, role persistence, account/profile creation, and five-digit Intern ID allocation. 

Standards: Backend/Worker standards: Sections 10 and 11; D1 standards: Section 7 and Appendix C; API contract: Section 8. 

###### **_Summary_** 

Allow both supported account types to register publicly and create their account immediately. Intern accounts receive an automatically generated five-digit identifier; Instructor accounts do not receive an Intern ID and do not require invitation or manual approval. 

###### **_Tasks_** 

- Implement separate or clearly discriminated registration endpoints for INTERN and INSTRUCTOR using the agreed `/api/v1/auth/register/*` contract. 

- Validate first name, last name, email, password, confirmation, and the allowed role. Normalize email before uniqueness checks and hash passwords using a Workers-compatible reviewed algorithm. 

- Create the user and matching role profile in a D1 batch. Instructor registration creates an active Instructor account immediately; do not add invite-code or approval gates. 

- Generate an Intern ID only for Intern accounts using a cryptographically secure random source; store it as a five-character numeric TEXT value from `00001` to `99999`. 

- Enforce unique normalized email and unique Intern ID in D1. Retry collisions a bounded number of times and return a safe retryable error if allocation is exhausted. 

- Prohibit client-supplied IDs, role/status escalation, and later role changes in profile/settings requests. 

###### **_Done when_** 

- Both Intern and Instructor can register publicly and their selected account type is created immediately without invitation or manual approval. 

- Every Intern has exactly one unique five-digit ID including leading zeroes; Instructor accounts have no Intern ID. 

- Duplicate emails, invalid role values, weak passwords, forged IDs, and mass-assignment attempts are rejected, including under concurrent registration. 

**Depends on:** BE-02, BE-03 

###### **008 FE-04 - Public registration experience for both account types** 

**Scope:** `/register` account type selection and Intern/Instructor registration form. 

Standards: Frontend standards: Section 9; API contract and security: Sections 8, 10, and 11. Reuse the matching backend issue. 

###### **_Summary_** 

Provide one clear public registration experience that lets the registrant choose Intern or Instructor. The UI must reflect immediate creation for both choices and must not show an Instructor invitation or approval step. 

###### **_Tasks_** 

- Build the registration form with First Name, Last Name, Email, Password, Confirm Password, and Account Type (Intern / Instructor). 

- Submit only the fields allowed by the API contract; never submit an Intern ID, account status, permissions, or privileged flags. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 21 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

- Show field errors and safe server responses, prevent duplicate submits, and preserve non-sensitive values after recoverable validation errors. 

- After Intern registration, show the returned five-digit Intern ID clearly and explain that it is the account identifier; never allow editing it. 

- After Instructor registration, show the immediate account-created/verification next step. Do not ask for an invite code or manual approval. 

###### **_Done when_** 

- Both role choices submit successfully to the matching API and the correct post-registration state is shown. 

- Intern ID is displayed only when returned by the server and remains read-only; Instructor registration does not display an Intern ID. 

- No invite/approval screen, role-switching control after signup, or client-generated privilege is present. 

**Depends on:** FE-02, FE-03, BE-04 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 22 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **Pair 05 - Login, JWT sessions, and Google OAuth** 

_Related architecture: 4, 8, 10, 11, Appendix D_ 

###### **009 BE-05 - Authentication, session lifecycle, and Google OAuth** 

**Scope:** Email/password login, JWT issuance/verification, D1 session records, logout/revocation, Google OAuth callback, identity linking, and role-aware access. 

Standards: Backend/Worker standards: Sections 10 and 11; D1 standards: Section 7 and Appendix C; API contract: Section 8. 

###### **_Summary_** 

Implement the session lifecycle for the two registered roles. JWT is a signed session credential carried in a protected cookie, while D1 session state enables revocation and account/role checks. 

###### **_Tasks_** 

- Implement email/password login with normalized email lookup, password verification, generic failure messages, and rate limits. 

- Issue a short-lived signed JWT using a reviewed Workers-compatible JOSE library and set it only in a Secure, HttpOnly, SameSite cookie in production. 

- Persist a session record with token identifier hash, user, issued/expiry/last-seen/revoked timestamps; verify the matching non-revoked D1 record on protected requests. 

- Implement logout, session rotation after authentication/sensitive events, expiry checks, and revocation. Do not accept browser-supplied role or status. 

- Implement Google OAuth Authorization Code flow with state/nonce validation, safe callback allow-list, verified email handling, and secure identity linking. 

- For first-time Google registration, collect the selected Intern/Instructor role before account creation; returning Google users must use the role already stored in D1. 

###### **_Done when_** 

- Both roles can log in, refresh a session, log out, and have expired/revoked sessions rejected by the Worker. 

- Google OAuth success, denial, state mismatch, expired code, unverified email, and account-link conflict are handled safely. 

- An Intern cannot access Instructor operations and an Instructor cannot access another Instructor’s classroom data by changing the URL or payload. 

**Depends on:** BE-04 

###### **010 FE-05 - Login, Google sign-in, and role-aware session experience** 

**Scope:** `/login`, Google OAuth initiation/callback screens, post-login routing, logout, and protected account layouts. Standards: Frontend standards: Section 9; API contract and security: Sections 8, 10, and 11. Reuse the matching backend issue. 

###### **_Summary_** 

Connect the login screens to the real session API and route users according to their server-stored account type. Public role hints are UI defaults only and never grant access. 

###### **_Tasks_** 

- Build the email/password login form and Google sign-in action using the shared API client or OAuth redirect contract. 

- Handle OAuth callback success, cancellation, expired/mismatched state, and account-role selection for first-time Google registration. 

- Load the current-user DTO after login/refresh and route Interns to the Intern portal and Instructors to the Instructor portal. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 23 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

- Display the authenticated name and Intern ID where applicable in the shared protected layout; do not trust client cache as the authority for either value. 

- Implement logout that calls the revoke endpoint, clears private client state, and returns to the public route. 

###### **_Done when_** 

- Email/password and Google sign-in complete through real Worker endpoints; no fake login or hardcoded role is used. 

- Refresh preserves a valid session; logout and revoked/expired sessions prevent protected access. 

- Direct navigation to the other role’s route is blocked by server authorization and the UI shows a clear recovery path. 

**Depends on:** FE-04, BE-05 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 24 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **Pair 06 - Email verification, Resend OTP, and password recovery** 

_Related architecture: 8, 10, 11, 12, Appendix D_ 

###### **011 BE-06 - Resend email delivery, OTP challenges, and recovery endpoints** 

**Scope:** Email verification, forgot-password OTP, OTP verification, password reset, email-change challenge support, and D1 outbox/challenge state. 

Standards: Backend/Worker standards: Sections 10 and 11; D1 standards: Section 7 and Appendix C; API contract: Section 8. 

###### **_Summary_** 

Provide secure email verification and account recovery for Interns and Instructors. OTP delivery must not expose account existence or falsely report success when Resend delivery fails. 

###### **_Tasks_** 

- Integrate Resend server-side using Worker secrets and a small email adapter; record delivery attempts/outbox status in D1 where retry is needed. 

- Implement purpose-bound OTP challenges for registration verification, password reset, and email change. Store only a keyed hash/HMAC of each code, with expiry, attempt count, resend cooldown, and one-time consumption. 

- Implement generic forgot-password request responses so callers cannot discover whether an email exists. 

- Validate challenge purpose, expiry, attempt count, rate limits, and account ownership before changing credentials or verification state. 

- On successful password reset, revoke existing sessions according to the account-security policy; never return OTP values in API responses or logs. 

- Test Resend outage/retry behavior and ensure a failed email send is not represented as a delivered code. 

###### **_Done when_** 

- Valid OTP completes only its intended purpose once; incorrect, expired, reused, over-attempt, and wrongpurpose codes fail. 

- Registration verification and password reset work for both account types; forgot-password responses do not reveal account existence. 

- Resend delivery failures are safely reported/retried and OTP/password/session secrets never appear in responses or logs. 

**Depends on:** BE-03, BE-04, BE-05 

###### **012 FE-06 - Email verification and OTP recovery screens** 

**Scope:** Email-verification step, forgot-password form, OTP entry/resend, and reset-password screens. 

Standards: Frontend standards: Section 9; API contract and security: Sections 8, 10, and 11. Reuse the matching backend issue. 

###### **_Summary_** 

Create a simple guided recovery flow with separate request-code, verify-code, and new-password steps. The same screens serve Intern and Instructor accounts. 

###### **_Tasks_** 

- Build forgot-password email entry and show the same safe confirmation regardless of whether the email is registered. 

- Build OTP entry with expiry guidance, resend cooldown, attempt feedback, and generic invalid/expired messages. 

- Build reset-password and confirm-password fields with client-side usability checks while retaining server validation. 

- Build registration email-verification feedback and a resend action subject to the API cooldown. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 25 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

- Return users to login after successful verification/reset and show a clear recovery path after delivery or network errors. 

###### **_Done when_** 

- A user can request a code, verify it, set a new password, and log in using the new password. 

- Expired, incorrect, reused, and rate-limited OTP states are displayed without exposing account existence. 

- The UI never displays or stores a server-generated OTP or secret. 

**Depends on:** FE-03, FE-04, FE-05, BE-06 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 26 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **Pair 07 - Classroom creation, invitation codes, and Intern enrollment** 

_Related architecture: 4, 6, 7, 8, 10, 11_ 

###### **013 BE-07 - Classroom lifecycle and membership APIs** 

**Scope:** Instructor create/list operations, unique classroom invitation codes, Intern join-by-code, membership constraints, and active membership policy. 

Standards: Backend/Worker standards: Sections 10 and 11; D1 standards: Section 7 and Appendix C; API contract: Section 8. 

###### **_Summary_** 

Create the classroom boundary that connects one Instructor to enrolled Interns. All classroom data access must be scoped to the authenticated Instructor owner or the authenticated Intern membership. 

###### **_Tasks_** 

- Implement classroom create/list endpoints with name, required target hours (stored as integer minutes), semester, academic year, and optional description. Do not accept a client-supplied image key; classroom image upload is connected after the private R2 service in Pair 10. 

- Generate a unique classroom invitation code server-side and enforce uniqueness in D1; never trust a clientselected code. 

- Implement Intern join-by-code after authentication. Validate code, classroom active/joinable state, and the agreed one-active-classroom rule. 

- Enforce unique `(classroom_id, intern_user_id)` membership and prevent duplicate/current conflicting enrollment; retain historical membership records. 

- Derive instructor_user_id and intern_user_id from the session. Never accept owner or member IDs as trusted ownership inputs. 

- Add owner-scope and membership tests for invalid, expired/archived, repeated, and cross-instructor codes. 

###### **_Done when_** 

- An Instructor can create and list only their own classrooms and receives a unique invitation code. 

- An authenticated Intern can join a valid class once; invalid, archived, duplicate, and policy-conflicting joins are rejected. 

- Cross-Instructor and cross-Intern access attempts fail even when a valid-looking record ID is supplied. 

- **Depends on:** BE-02, BE-03, BE-04 

###### **014 FE-07 - Instructor classroom list/create and Intern class joining** 

**Scope:** Instructor classroom listing/create form and Intern My Class join-code experience. 

Standards: Frontend standards: Section 9; API contract and security: Sections 8, 10, and 11. Reuse the matching backend issue. 

###### **_Summary_** 

Connect classroom creation and enrollment into one clear workflow. The Instructor creates and shares a code; the Intern enters the code and sees their joined classroom. 

###### **_Tasks_** 

- Build the Instructor classrooms list and create dialog/form for classroom name, required target hours, semester, and academic year. 

- Display the generated invitation code with copy action after successful classroom creation. 

- Build the Intern join-class form for entering a classroom code and show useful invalid/already-joined/closedclass feedback. 

- Display joined classroom cards and a meaningful empty state when the Intern has not joined a classroom. 

- Use the real classroom APIs and refresh membership data after a successful join. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 27 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **_Done when_** 

- Instructor can create a classroom and copy its server-generated code; the list refreshes from D1-backed APIs. 

- Intern can join a valid classroom and sees the joined class card after refresh. 

- No-class, invalid-code, duplicate-membership, and archived-class states are clear and actionable. 

- **Depends on:** FE-03, FE-04, BE-07 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 28 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

**V1.7 BASELINE  |  V1.8 AMENDMENT: R4-R6 (takes precedence)** 

###### **Pair 08 - Classroom information, Intern roster, and classroom settings** 

_Related architecture: 4, 6, 7, 8, 9, 10, 11_ 

###### **015 BE-08 - Owned classroom detail, roster, and settings APIs** 

**Scope:** Classroom information for Interns, Instructor-owned roster queries, settings updates, invitation-code rotation, and classroom archive behavior. 

Standards: Backend/Worker standards: Sections 10 and 11; D1 standards: Section 7 and Appendix C; API contract: Section 8. 

###### **_Summary_** 

Provide the shared classroom view and its operational settings. The same classroom record is reused across Instructor management and Intern class details; do not create duplicate classroom entities or role-specific copies. 

###### **_Tasks_** 

- Implement classroom detail reads scoped either through the Intern’s active membership or the Instructor’s ownership; return the classroom name, any existing approved image reference as read-only metadata, target, term, academic year, description, and safe Instructor name/email. 

- Implement Instructor roster queries with Intern name, five-digit Intern ID, course/profile details needed by the class, and membership status. Add rendered hours, remaining hours, and progress in BE-18 using the canonical progress calculation; do not create a second hours calculator here. 

- Implement settings updates for name, target hours, semester, academic year, description, and visibility using an explicit field allow-list. Defer classroom image upload and replacement to Pair 10 through the private R2 service. 

- Implement invitation-code rotation and classroom archive with confirmation-compatible API contracts and audit metadata; preserve DTR, submissions, and evaluation history. 

- Reject arbitrary owner changes, invalid target values, and updates to archived classrooms; define target-hour change behavior when evaluations already exist. 

- Bound/paginate roster results and avoid N+1 queries. 

###### **_Done when_** 

- Interns can read only classrooms they belong to; Instructors can read/update only classrooms they own. 

- Roster totals reconcile with attendance source records; pagination and ordering are bounded. 

- Settings changes, invitation-code rotation, and archive operations are authorized and audited; historical records remain accessible as read-only history. 

**Depends on:** BE-07 

###### **016 FE-08 - Classroom overview, roster, and settings experience** 

**Scope:** Intern classroom information and Instructor manage-classroom overview, Intern roster, and settings sections. 

Standards: Frontend standards: Section 9; API contract and security: Sections 8, 10, and 11. Reuse the matching backend issue. 

###### **_Summary_** 

Deliver the shared classroom context without treating every tab as a separate project. Interns see the classroom/adviser details; Instructors manage the roster and classroom information from one classroom workspace. 

###### **_Tasks_** 

- Build the Intern classroom detail view with classroom information, adviser/instructor name and email, academic term, and target hours. Show an approved existing image or a neutral placeholder; connect image upload after Pair 10. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 29 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **V1.7 BASELINE  |  V1.8 AMENDMENT: R4-R6 (takes precedence)** 

- Build the Instructor manage-classroom workspace with the Intern Name, Intern ID, Submit Grade, and Actions columns. Leave rendered hours, remaining hours, and progress values for FE-18 to connect to the canonical progress response. 

- Build classroom settings sections for name, target hours, semester, academic year, description, visibility, invitation-code rotation, and archive. Add classroom image upload/replacement after the shared R2 uploader is delivered in Pair 10. 

- Show confirmation before changing target hours, rotating the code, or archiving a class; explain any impact on existing evaluations/history. 

- Provide empty, loading, unauthorized, archived/read-only, and error states; render progress values from the server response. 

###### **_Done when_** 

- Intern sees only their joined class details and the correct Instructor identity fields. 

- Instructor sees only their own roster and can update supported classroom settings through the API. 

- Roster pagination, confirmation actions, archive read-only state, and mobile table/card behavior work. 

**Depends on:** FE-07, BE-08 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 30 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **Pair 09 - Classroom announcements** 

_Related architecture: 6, 7, 8, 10, 11, 12_ 

###### **017 BE-09 - Announcement creation, editing, archiving, and member visibility** 

**Scope:** Instructor-owned classroom announcement endpoints and active-member reads. 

Standards: Backend/Worker standards: Sections 10 and 11; D1 standards: Section 7 and Appendix C; API contract: Section 8. 

###### **_Summary_** 

Allow the owning Instructor to publish announcements to current classroom members. Archived announcements remain available for audit/history but disappear from the Intern’s active announcement feed. 

###### **_Tasks_** 

- Implement create/list/update/archive endpoints for announcements under an owned classroom. 

- Validate title and body length, escape plain text or sanitize the approved safe-markdown format, and generate author/time from the authenticated session and Worker clock. 

- Return only active announcements to active Intern classroom members; do not expose announcements from another class or archived classroom. 

- Write audit events for create/edit/archive and create notification/outbox records only if notification delivery is enabled. 

- Paginate long announcement lists and keep archive as a soft state change rather than destructive deletion. 

###### **_Done when_** 

- Only the classroom owner can create/edit/archive announcements. 

- Active announcements appear only to current enrolled Interns; archived announcements are hidden from Intern views but retained for history. 

- Untrusted markup is harmless and cross-class access tests fail. 

**Depends on:** BE-07, BE-08 

###### **018 FE-09 - Instructor announcement composer and Intern announcement feed** 

**Scope:** Announcement dialog, classroom announcement cards, and dashboard/classroom announcement display. 

Standards: Frontend standards: Section 9; API contract and security: Sections 8, 10, and 11. Reuse the matching backend issue. 

###### **_Summary_** 

Connect Instructor announcement management and Intern viewing as one classroom communication workflow. Reuse the same announcement card and status treatment across the classroom page and Intern dashboard. 

###### **_Tasks_** 

- Build an Instructor create/edit dialog with Title and Announcement body, validation, preview, and confirmation before archive. 

- Display classroom announcement cards with title, preview, author, and posted date. 

- Render active announcements to Intern classroom and dashboard views using the class membership response. 

- Provide empty, loading, error, archived, and retry states; do not show an archive control to Interns. 

###### **_Done when_** 

- Instructor can create, edit, and archive announcements in an owned classroom using real APIs. 

- Intern sees only active announcements from their active classroom. 

- Empty and failure states are understandable and no unsafe HTML is rendered. 

- **Depends on:** FE-08, BE-09 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 31 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **Pair 10 - Private R2 file storage and reusable uploads** 

_Related architecture: 7, 8, 10, 11, 12, Appendix C_ 

###### **019 BE-10 - Private R2 upload, completion, download, and deletion services** 

**Scope:** R2 binding, D1 file metadata, upload intents, completion checks, authorized reads, and object cleanup. 

Standards: Backend/Worker standards: Sections 10 and 11; D1 standards: Section 7 and Appendix C; API contract: Section 8. 

###### **_Summary_** 

Build one secure file service for profile images, classroom images, requirement templates, Intern submissions, daily report attachments, and generated PDFs. File bytes belong in private R2; D1 stores validated metadata and ownership. 

###### **_Tasks_** 

- Configure private R2 bucket bindings for local, staging, and production; no public bucket or public object URL is permitted for private evidence. 

- Implement upload-intent and completion endpoints with owner, purpose, parent-resource, expected MIME/size, random object key, and expiry metadata. 

- Validate file size, extension, MIME, object metadata, and file signature where practical. Do not trust user filenames or client-provided content type. 

- Store `file_assets` metadata in D1 and bind every file to the correct owner and parent record after verifying upload completion. 

- Implement authorized download/preview and deletion operations; use short-lived signed access or Worker streaming after ownership checks. 

- Handle abandoned intents and unreferenced objects safely; delete an object only after the corresponding database reference is no longer needed. 

###### **_Done when_** 

- Allowed files can be uploaded, confirmed, and downloaded by authorized users; unauthorized or cross-class requests fail. 

- Oversized, unsupported, expired, spoofed, or incomplete uploads are rejected and leave no trusted file reference. 

- R2 objects remain private and D1 metadata accurately records owner, purpose, size, MIME, and object key. 

- **Depends on:** BE-01, BE-02, BE-03 

###### **020 FE-10 - Shared file upload and download controls** 

**Scope:** Reusable file picker/uploader and private file link behavior for profile, classroom, requirement, and report screens. 

Standards: Frontend standards: Section 9; API contract and security: Sections 8, 10, and 11. Reuse the matching backend issue. 

###### **_Summary_** 

Provide one lightweight upload experience that can be reused by the feature workflows. The component handles progress and errors; the Worker remains responsible for file validation and access. 

###### **_Tasks_** 

- Build a reusable upload control with allowed file hints, size limit display, progress, cancellation/retry where supported, and completion feedback. 

- Support multiple attachments where the feature requires them and display the uploaded file name, type, and status. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 32 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

- Use authenticated Worker download endpoints or short-lived authorized links; never render private R2 object keys as public URLs. 

- Preserve the parent form state when an upload fails and allow the user to retry or remove an unattached upload. 

- Reuse the same control for profile images, classroom images, requirement templates/submissions, and accomplishment attachments. 

###### **_Done when_** 

- A valid file uploads through the actual intent/complete flow and the saved parent record references its D1 file asset. 

- Invalid file type/size and unauthorized downloads show clear errors; progress and retry states work. 

- No page contains a separate duplicated upload implementation. 

**Depends on:** FE-02, FE-03, BE-10 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 33 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **Pair 11 - Shared profiles and account settings** 

_Related architecture: 4, 7, 8, 10, 11, 12, Appendix D_ 

###### **021 BE-11 - Profile, email-change, and password-change APIs** 

**Scope:** Authenticated profile reads/updates, Intern/Instructor role-specific fields, OTP email change, and session-safe password change. 

Standards: Backend/Worker standards: Sections 10 and 11; D1 standards: Section 7 and Appendix C; API contract: Section 8. 

###### **_Summary_** 

Provide one authenticated profile system that returns only safe identity data and updates only role-appropriate fields. The server determines account identity from the session and prevents role or Intern ID changes. 

###### **_Tasks_** 

- Implement a safe `/api/v1/auth/me` or equivalent profile DTO and shared profile update endpoint with an explicit allow-list. 

- Support Intern fields: first/last name, contact number, company name, company location, course, and profile image reference; support Instructor fields: first/last name, contact number, and profile image reference. 

- Return the Intern ID as read-only data and reject any attempted change to Intern ID, role, ownership, email verification, or account status through generic profile updates. 

- Implement email-change request/confirm using the purpose-bound OTP flow from BE-06; update the login email only after successful verification and uniqueness checks. 

- Implement password change with current-password or approved re-authentication, strength rules, session revocation policy, and audit event. 

- Keep profile image handling on the private R2 service from BE-10. 

###### **_Done when_** 

- Intern and Instructor can read/update only their own allowed fields; sensitive or role-defining fields cannot be mass-assigned. 

- Pending email changes do not alter the login identity until the OTP is verified; normalized email uniqueness is enforced. 

- Password change requires re-authentication, follows session-revocation rules, and never exposes secrets. 

- **Depends on:** BE-04, BE-05, BE-06, BE-10 

###### **022 FE-11 - Intern and Instructor settings experience** 

**Scope:** Role-specific profile/settings forms, account identity display, email verification, and password change. 

Standards: Frontend standards: Section 9; API contract and security: Sections 8, 10, and 11. Reuse the matching backend issue. 

###### **_Summary_** 

Connect the two account settings experiences to the shared account API while showing only fields relevant to each role. Reuse form and upload controls instead of making separate account frameworks. 

###### **_Tasks_** 

- Build the Intern settings view with profile image, full name, immutable Intern ID, email/verification state, contact number, company name/location, and course. 

- Build the Instructor settings view with profile image, full name, email/verification state, and contact number. 

- Add email-change and password-change dialogs/forms using the OTP and re-authentication APIs. 

- Show missing optional contact/photo values as editable placeholders and explain pending email verification. 

- Refresh the shared profile DTO and role navbar identity after a successful update. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 34 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **_Done when_** 

- Both roles see only their allowed profile fields and changes persist after refresh. 

- Intern ID is visible and immutable; email changes remain pending until OTP verification; password errors are actionable. 

- Profile image uploads use the shared private R2 flow. 

**Depends on:** FE-05, FE-06, FE-10, BE-11 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 35 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **Pair 12 - Classroom requirements, templates, and Intern submissions** 

_Related architecture: 6, 7, 8, 10, 11, 12, Appendix C_ 

###### **023 BE-12 - Requirement publishing and submission workflow** 

**Scope:** Instructor requirement creation, template metadata, Intern file submission/comment, review states, and private R2 ownership. 

Standards: Backend/Worker standards: Sections 10 and 11; D1 standards: Section 7 and Appendix C; API contract: Section 8. 

###### **_Summary_** 

Implement the classroom requirement lifecycle from Instructor posting to Intern submission and review. Requirements and submissions are scoped through the classroom and membership, with file access protected by the shared R2 service. 

###### **_Tasks_** 

- Implement Instructor create/list/update/archive requirement endpoints with title, deadline, instructions, and optional template file reference. 

- Validate deadline/timezone, file references, classroom ownership, and supported requirement status transitions. 

- Implement Intern requirement list/detail and submission endpoints with private attachment references and comments; derive the submitting Intern and membership from the session. 

- Record submission date/time, version, status, and Instructor feedback; preserve prior submissions when resubmission/revision is supported. 

- Implement Instructor submission list/detail queries with Intern, date, submission time, files, comment, and status for owned classrooms. 

- Enforce deadline and file rules on the Worker; private template/submission downloads require membership or classroom ownership. 

###### **_Done when_** 

- Instructor can publish a requirement only in an owned classroom and enrolled Interns see only their assigned classroom requirements. 

- Intern can download an authorized template, submit permitted files/comments, and view status/feedback. 

- Instructor can review files/submissions only for owned classes; deadline, file validation, version history, and access tests pass. 

**Depends on:** BE-10, BE-07, BE-08 

###### **024 FE-12 - Requirement cards, template downloads, and submission interface** 

**Scope:** Instructor create-requirement form and submissions table; Intern requirement cards, template download, file upload, and comment form. 

Standards: Frontend standards: Section 9; API contract and security: Sections 8, 10, and 11. Reuse the matching backend issue. 

###### **_Summary_** 

Build the requirement workflow once across its two roles. Instructors publish the task and inspect submissions; Interns read instructions and submit evidence from their own classroom. 

###### **_Tasks_** 

- Build the Instructor create-requirement dialog with Requirement Title, Deadline, Instructions, and Template File upload. 

- Build the Instructor submission table with Intern, Date, Time Submitted, Files, and status/feedback actions. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 36 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

- Build Intern requirement cards with title, deadline, instructions, template download, file submission, comment field, and submission status. 

- Use the shared private file uploader and display upload, submitted, revision-needed, late, and error states. 

- Show meaningful empty states when no requirements or submissions are available. 

###### **_Done when_** 

- Instructor can publish requirements and view real submissions from enrolled Interns. 

- Intern can download a template, submit files/comment, and view current status and feedback. 

- The UI never exposes unauthorized file URLs and cross-class data is not displayed. 

- **Depends on:** FE-10, FE-07, FE-08, BE-12 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 37 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

**V1.7 BASELINE  |  V1.8 AMENDMENT: R4-R5 (takes precedence)** 

###### **Pair 13 - Attendance engine and DTR history** 

_Related architecture: 2, 4, 6, 7, 8, 10, 11, 12, Appendix C, Appendix D_ 

###### **025 BE-13 - Single attendance service and weekday-only time-in/time-out APIs** 

**Scope:** Authoritative QDTR and Intern DTR actions, Instructor DTR list, timezone rules, membership, second factor, and rendered-minute calculation. 

Standards: Backend/Worker standards: Sections 10 and 11; D1 standards: Section 7 and Appendix C; API contract: Section 8. 

###### **_Summary_** 

Implement one authoritative attendance workflow shared by public QDTR and the Intern portal. The Worker clock, campus timezone, active classroom membership, approved second factor, and D1 conditional writes determine valid attendance; the browser never calculates authoritative hours. 

###### **_Tasks_** 

- Implement one shared attendance service and the QDTR time-in/time-out endpoints; Intern DTR actions must call the same service rather than duplicating time rules. 

- Require a valid active classroom membership and the approved second-factor challenge. Intern ID alone is never sufficient to create or modify attendance. 

- Use Worker server time and the configured campus timezone to determine the local attendance date and weekday; reject Saturday and Sunday server-side. 

- Enforce one attendance record per membership per local date, valid open/closed state transitions, no duplicate time-in/out, and valid time ordering using D1 constraints/conditional updates or batch(). 

- Store UTC timestamps and the local date/timezone context. Calculate rendered duration in integer minutes; exclude open/incomplete DTR entries from totals. 

- Implement Intern attendance history and Instructor owned-class DTR list with bounded pagination/filtering and safe DTOs. 

###### **_Done when_** 

- Valid time-in creates one open DTR and valid time-out closes it using server timestamps; duplicate, invalid, weekend, and wrong-membership actions are rejected by direct API calls. 

- The approved second factor is one-time and rate-limited; an Intern ID alone cannot authorize attendance. 

- Rendered minutes match the source timestamps and campus timezone policy; open records are excluded and Instructor queries are classroom-owner scoped. 

**Depends on:** BE-03, BE-04, BE-05, BE-07 

###### **026 FE-13 - Intern attendance page and Instructor DTR view** 

###### **Scope: Intern Daily Time Record card/history and Instructor classroom DTR table.** 

Standards: Frontend standards: Section 9; API contract and security: Sections 8, 10, and 11. Reuse the matching backend issue. 

###### **_Summary_** 

Connect the authenticated Intern and Instructor attendance views to the shared Worker attendance contract. Public QDTR kiosk entry is implemented in Pair 14 after the attendance and challenge contracts are available. 

###### **_Tasks_** 

- Expose Intern Time In/Time Out only when the Worker returns the permitted action; use server-provided attendance state. 

- Build the Intern DTR card with current date/time and Time In/Time Out controls using server-provided state. 

- Build Intern attendance history columns: Date, Exact Time In, Exact Time Out, Rendered Hours, Status, and Correction. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 38 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **V1.7 BASELINE  |  V1.8 AMENDMENT: R4-R5 (takes precedence)** 

- Build the Instructor DTR table with Intern, Date, Time In, Time Out, and Hours, including bounded pagination/filtering. 

- Show no-class empty state, no-record state, open-record/pending state, weekend-disabled state, and action success/error feedback. 

- Never calculate rendered hours in the browser or treat a disabled button as the security boundary. 

###### **_Done when_** 

- Intern DTR actions call the shared real attendance API and reflect authoritative Worker state; public QDTR integration is completed in Pair 14. 

- Saturday/Sunday actions are disabled in the UI and rejected by direct API requests. 

- Intern and Instructor attendance tables show only authorized records with correct fields, pagination, and empty/error states. 

###### **Depends on: FE-03, FE-07, BE-13** 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 39 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

**V1.7 BASELINE  |  V1.8 AMENDMENT: R5, R11 (takes precedence)** 

###### **Pair 14 - Public landing page and QDTR kiosk integration** 

_Related architecture: 2, 3, 8, 9, 11, Appendix C, Appendix D_ 

###### **027 BE-14 - Public weather adapter and QDTR bootstrap data** 

###### **Scope: Server-side weather integration/caching and safe public QDTR bootstrap data. Reuse the identityverification challenge contract from BE-13.** 

Standards: Backend/Worker standards: Sections 10 and 11; D1 standards: Section 7 and Appendix C; API contract: Section 8. 

###### **_Summary_** 

Provide safe public data needed by the landing page and QDTR entry screen. Weather provider credentials stay on the Worker, and an Intern ID alone must never authorize an attendance mutation. 

###### **_Tasks_** 

- Implement a small server-side weather adapter for the QDTR background/summary using a provider selected by the project owner; cache only non-sensitive weather data and provide a safe fallback. 

- Keep weather API keys and provider configuration in Worker secrets; do not expose provider credentials or call the private provider directly from Client Components. 

- Reuse the QDTR identity and second-factor challenge contract delivered by BE-13. Do not create a second or competing challenge implementation; keep lookup responses generic and rate-limited. 

- Do not create or update attendance records in this issue; BE-13 owns all authoritative time-in/time-out actions and enforces active classroom membership and the approved second factor. 

- Keep public landing content static/cacheable unless a CMS is explicitly approved; avoid querying private users, classrooms, or reports. 

###### **_Done when_** 

- Weather data is available when the provider responds and a useful fallback is returned during outage/rate-limit conditions. 

- No provider secret or private classroom/account data is exposed through public endpoints. 

- The QDTR kiosk reuses BE-13 verification and attendance contracts; no duplicate challenge or attendance implementation is introduced. 

**Depends on: BE-01, BE-03, BE-04, BE-13** 

###### **028 FE-14 - Public landing page and QDTR kiosk integration** 

**Scope: Public `/` landing page and `/qdtr` kiosk entry card, connected to the attendance contract from BE-13.** 

Standards: Frontend standards: Section 9; API contract and security: Sections 8, 10, and 11. Reuse the matching backend issue. 

###### **_Summary_** 

Build the public entry experience for TernSkool. The landing page explains the system and provides clear entry points; QDTR presents the date/time and Intern verification interface without duplicating attendance logic. 

###### **_Tasks_** 

- Build the landing page content hierarchy: hero, concise system introduction, key features, how-it-works steps, and footer information. 

- Add clear entry links for Intern login, Instructor login, registration, and QDTR. A role hint may preselect a form choice but never grants permission. 

- Build the QDTR card with current date/time, weather background/summary, five-digit Intern ID input, and the approved second-factor step. Connect verification and time-in/time-out actions to the existing BE-13 attendance contract; do not duplicate attendance rules in the page. 

- Show weather loading/error/fallback states without disabling the attendance flow when weather is unavailable. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 40 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **V1.7 BASELINE  |  V1.8 AMENDMENT: R5, R11 (takes precedence)** 

- Apply responsive layout, semantic metadata, optimized brand assets, keyboard navigation, and accessible input labels. 

###### **_Done when_** 

- The landing page is responsive and all calls to action reach real routes; it contains no broken or placeholder links. 

- QDTR entry verifies the Intern through BE-13 and performs permitted attendance actions through the same authoritative service used by the Intern DTR page. 

- Weather failure does not block the QDTR interface and no provider secret appears in browser assets. 

**Depends on: FE-01, FE-02, FE-03, FE-13, BE-13, BE-14** 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 41 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

**V1.7 BASELINE  |  V1.8 AMENDMENT: R10-R11 (takes precedence)** 

###### **Pair 15 - DTR correction request and Instructor review** 

_Related architecture: 4, 6, 7, 8, 10, 11, Appendix D_ 

###### **029 BE-15 - Correction request state machine and Instructor decision APIs** 

**Scope:** Intern correction request create/list, Instructor correction queue, approval/rejection, effective attendance update, and audit history. 

Standards: Backend/Worker standards: Sections 10 and 11; D1 standards: Section 7 and Appendix C; API contract: Section 8. 

###### **_Summary_** 

Allow an Intern to request a correction to a completed attendance record without changing the original entry. The owning Instructor reviews the request; only an approved transition changes the effective attendance values. 

###### **_Tasks_** 

- Implement correction-request creation for an Intern-owned completed DTR with requested time-in, requested time-out, and reason; enforce the configured correction window. 

- Keep original attendance values unchanged while a request is pending; store requested values and status in a separate correction record. 

- Implement Instructor queue/detail reads scoped through an owned classroom and include original values, requested values, Intern identity, date, reason, and current status. 

- Implement approve/reject actions with conditional state transitions; on approval revalidate weekday/time ordering and update effective DTR values plus reviewer feedback. 

- Record actor, decision, timestamp, feedback, and original/effective values in audit history. Preserve rejected request history. 

- Ensure progress, DTR exports, dashboards, and reports use the accepted effective values only. 

###### **_Done when_** 

- Only the owning Intern can request a correction for an eligible completed DTR; duplicate/invalid/pending conflicts are rejected. 

- Only the classroom owner can approve/reject; approved updates are atomic/conditional and rejected requests do not alter original attendance. 

- Original/effective values and reviewer feedback remain auditable; totals read accepted effective values. 

**Depends on:** BE-13 

###### **030 FE-15 - Intern correction request and Instructor correction queue** 

**Scope:** Intern DTR Request table/form and Instructor classroom DTR Corrections table/review dialog. 

Standards: Frontend standards: Section 9; API contract and security: Sections 8, 10, and 11. Reuse the matching backend issue. 

###### **_Summary_** 

Deliver the correction workflow across both roles without adding a separate attendance system. Interns submit requests and track feedback; Instructors review requests in the owned classroom. 

###### **_Tasks_** 

- Build the Intern correction form for requested time-in, requested time-out, and reason, plus history columns Date, Requested Time In, Requested Time Out, Reason, Status, and Instructor Feedback. 

- Build the Instructor DTR Corrections table with Intern, Date, original/requested Time In/Out, Hours, Reason, and status. 

- Add review details and approve/reject actions with required feedback/confirmation where needed. 

- Display pending, approved, rejected, invalid, and no-request states; prevent repeated clicks while a decision is processing. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 42 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **V1.7 BASELINE  |  V1.8 AMENDMENT: R10-R11 (takes precedence)** 

- Refresh affected DTR rows and rendered-hour totals after an approved correction. 

###### **_Done when_** 

- Intern can submit an eligible request and view the preserved request status/feedback. 

- Instructor can review only requests for owned classrooms and see the original and requested values before deciding. 

- Approval updates the effective display; rejection leaves original DTR values unchanged. 

**Depends on:** FE-13, BE-15 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 43 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

**V1.7 BASELINE  |  V1.8 AMENDMENT: R10-R11 (takes precedence)** 

###### **Pair 16 - Daily accomplishment reports** 

_Related architecture: 6, 7, 8, 10, 11, Appendix C_ 

###### **031 BE-16 - Daily report calendar, submission, revision, and attachment APIs** 

**Scope:** DTR-derived calendar states, one daily report per completed DTR, R2 attachments, submission versions, and Instructor review. 

Standards: Backend/Worker standards: Sections 10 and 11; D1 standards: Section 7 and Appendix C; API contract: Section 8. 

###### **_Summary_** 

Connect daily work descriptions to actual completed DTR entries. The server determines eligible calendar dates and binds each report to the Intern’s own attendance record; revision requests preserve previously submitted versions. 

###### **_Tasks_** 

- Implement the calendar endpoint with statuses No DTR, DTR only, Submitted, Approved, and Revision needed derived from the Intern’s own attendance/report rows. 

- Allow report creation only for a closed, eligible DTR and enforce one report per attendance record using a D1 unique constraint. 

- Bind the report to attendance ID, membership, and canonical local date on the server; never accept a different Intern ID or DTR owner from the client. 

- Implement title, task description/activities, private R2 attachments, explicit submit action, submitted timestamp, and immutable version/history metadata. 

- Implement Instructor review/approve/request-revision operations scoped through the owned classroom; revision feedback and resubmission must preserve prior versions. 

- Do not implement autosave unless it is explicitly approved; keep draft and submit semantics separate. 

###### **_Done when_** 

- Calendar status exactly reflects eligible DTR and report records; dates without completed DTR cannot be submitted. 

- A report can be created only once per eligible DTR and is always linked to the authenticated Intern’s own membership. 

- Submit/revision/approval transitions and attachment authorization pass positive and negative tests; prior submitted versions remain available. 

**Depends on:** BE-10, BE-07, BE-13 

###### **032 FE-16 - Accomplishment calendar and daily report editor** 

**Scope:** Intern Accomplishment Reports calendar, legend, daily report modal/card, attachment submission, and review status. 

Standards: Frontend standards: Section 9; API contract and security: Sections 8, 10, and 11. Reuse the matching backend issue. 

###### **_Summary_** 

Provide a calendar-driven report experience. An Intern can open only a date with a completed DTR, and the date/DTR is selected automatically so the report cannot be linked to the wrong workday. 

###### **_Tasks_** 

- Build the calendar legend for No DTR, DTR only, Submitted, Approved, and Revision needed. 

- Make only dates with completed eligible DTR selectable; clicking a valid date opens the report modal/card. 

- Provide Task Title, automatically selected DTR Entry/date, Task Description & Activities, attachments, and explicit submit/confirmation controls. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 44 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **V1.7 BASELINE  |  V1.8 AMENDMENT: R10-R11 (takes precedence)** 

- Show daily report status, instructor feedback, and revision/resubmission actions while preserving previous submitted versions in the UI. 

- Show no-class, no-DTR, loading, no-report, submitted, approved, revision-needed, upload-error, and general error states. 

###### **_Done when_** 

- Calendar states match the Worker response and no-DTR/weekend/invalid dates cannot open a submission form. 

- The form displays the clicked date and corresponding DTR automatically and submits through the real report API. 

- Intern can view status/feedback and resubmit after revision without losing previous submission history. 

**Depends on:** FE-10, FE-07, FE-13, BE-16 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 45 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

**V1.7 BASELINE  |  V1.8 AMENDMENT: R6-R7 (takes precedence)** 

###### **Pair 17 - Weekly accomplishment report generation and submission** 

_Related architecture: 6, 7, 8, 10, 11, 12, Appendix C_ 

###### **033 BE-17 - Weekly report aggregation, PDF generation, and review state** 

**Scope:** Monday-Sunday report selection, daily report snapshots, worker-compatible PDF generation, R2 storage, and Instructor review. 

Standards: Backend/Worker standards: Sections 10 and 11; D1 standards: Section 7 and Appendix C; API contract: Section 8. 

###### **_Summary_** 

Consolidate the Intern’s daily accomplishment reports for a selected week into one PDF submission. The generated weekly report is a snapshot of the included daily report IDs and versions; later edits must not silently change the submitted document. 

###### **_Tasks_** 

- Implement week selection using the configured campus timezone and Monday-Sunday boundaries. 

- Validate that all required daily reports for the selected week are eligible for weekly submission; return clear missing-report information when not ready. 

- Generate one PDF using a Worker-compatible implementation proven by the runtime compatibility test; include week range, classroom/Intern identity, and the included daily report content. 

- Store the generated PDF in private R2 and create a weekly report record plus weekly_report_items snapshot of each daily report ID/version. 

- Enforce the agreed unique submission rule for membership/week; store submission timestamp/status separately from daily report statuses. 

- Implement Instructor review/feedback for a weekly report in an owned classroom without rewriting the source daily reports. 

###### **_Done when_** 

- The Worker generates and stores one correct PDF for an eligible Monday-Sunday week; missing daily reports block generation with a useful response. 

- The weekly record snapshots exact daily report IDs and versions and is not changed by later daily edits. 

- Instructor review is classroom-owner scoped and weekly status/feedback remains separate from daily report status. 

**Depends on:** BE-10, BE-16 

###### **034 FE-17 - Weekly report preview, submit, and Instructor review** 

**Scope:** Intern weekly report selector/summary/preview/submission and Instructor classroom weekly report review. Standards: Frontend standards: Section 9; API contract and security: Sections 8, 10, and 11. Reuse the matching backend issue. 

###### **_Summary_** 

Allow Interns to consolidate the week’s daily reports into one PDF and submit it to the classroom Instructor. Instructors can inspect the submitted file and record review feedback. 

###### **_Tasks_** 

- Add Submit Accomplishment Report Week with Monday-Sunday week selector, included daily report summary, missing-day explanation, and preview action. 

- Show the generated PDF result with authorized preview/download and a separate submit-to-Instructor action. 

- Display weekly report submission status and Instructor feedback independently from the daily calendar statuses. 

- Build the Instructor view for weekly submissions, file access, approve/request-revision feedback, and history. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 46 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **V1.7 BASELINE  |  V1.8 AMENDMENT: R6-R7 (takes precedence)** 

- Show generation failure, missing reports, duplicate week submission, pending review, revision, approved, and empty states. 

###### **_Done when_** 

- Intern can generate a PDF only when the selected week meets server rules and submit the generated file to the correct classroom. 

- Instructor can review only weekly reports from owned classrooms and add feedback. 

- The preview/download uses authorized private file access and weekly status is not confused with daily status. 

**Depends on:** FE-10, FE-16, BE-17 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 47 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

**V1.7 BASELINE  |  V1.8 AMENDMENT: R6-R7 (takes precedence)** 

###### **Pair 18 - Rendered-hour progress and DTR PDF export** 

_Related architecture: 6, 7, 8, 9, 10, 11, Appendix C_ 

###### **035 BE-18 - Canonical progress calculation and DTR export** 

**Scope:** Accepted attendance aggregation, target/remaining calculations, progress DTO for Intern pages and Instructor classroom rosters, and downloadable PDF containing DTR rows. 

Standards: Backend/Worker standards: Sections 10 and 11; D1 standards: Section 7 and Appendix C; API contract: Section 8. 

###### **_Summary_** 

Provide one server-side calculation for rendered minutes, remaining target, and progress percentage. The same calculation must feed Intern dashboards, Instructor rosters, evaluation eligibility, and the downloadable DTR PDF. 

###### **_Tasks_** 

- Implement a shared query/service that calculates accepted rendered minutes from closed attendance records and approved correction values only. 

- Calculate remaining minutes and progress percent against the classroom’s current target; define safe display behavior for zero/missing target values. 

- Exclude open DTR records, rejected corrections, duplicate rows, and records outside the Intern’s authorized membership scope. 

- Implement an authenticated DTR PDF export containing a table of all authorized records with Date, Exact Time In, Exact Time Out, Rendered Hours, Status, and Correction. 

- Generate the export using a Worker-compatible PDF method; return a private R2 file or authorized streamed response and avoid unbounded synchronous exports. 

- Extend the classroom roster DTO from BE-08 with rendered hours, remaining hours, and progress percentage from this same service; also reuse it for evaluation eligibility to prevent conflicting calculations. 

###### **_Done when_** 

- Progress totals and percentages match accepted source attendance and correction records for the selected classroom. 

- The PDF includes all authorized DTR rows and its total equals the server-rendered minutes. 

- Intern cannot export another Intern’s records and Instructor cannot export records outside owned classrooms. 

**Depends on:** BE-13, BE-15, BE-08 

###### **036 FE-18 - Intern Progress, Instructor roster hour metrics, and DTR PDF download** 

**Scope:** Intern progress summary, Instructor classroom roster hour/progress columns, DTR history, target/remaining display, and PDF download action. 

Standards: Frontend standards: Section 9; API contract and security: Sections 8, 10, and 11. Reuse the matching backend issue. 

###### **_Summary_** 

Connect the canonical progress calculation to the Intern Progress page and the Instructor classroom roster. Both roles must see the same server-calculated hours and target progress; Interns can also download their authorized DTR record as a PDF. 

###### **_Tasks_** 

- Build the Intern Progress summary with target hours, rendered hours, remaining hours, and progress bar using the server response. 

- Extend the Instructor classroom roster from FE-08 with Rendered Hours, Remaining, and Progress % columns using the canonical BE-18 roster response; keep Submit Grade and Actions columns unchanged. 

- Display the list of DTR records with the same columns and accepted correction status as the attendance history. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 48 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **V1.7 BASELINE  |  V1.8 AMENDMENT: R6-R7 (takes precedence)** 

- Add a Download DTR PDF action that requests the authorized export and handles generation/download errors. 

- Show no-class and no-record empty states; explain that open attendance is not included in completed rendered hours. 

- Refresh progress when an approved correction or completed time-out changes the underlying attendance data. 

###### **_Done when_** 

- Intern Progress and Instructor roster metrics use the same Worker calculation and update after valid attendance/correction events. 

- The downloaded PDF contains the authorized DTR table and its total matches the Progress page. 

- The page handles no-class, no-record, loading, API failure, and download failure states. 

**Depends on:** FE-13, FE-15, FE-08, BE-18 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 49 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **Pair 19 - Intern and Instructor dashboards** 

_Related architecture: 6, 7, 8, 9, 10, 11_ 

###### **037 BE-19 - Role-specific dashboard aggregates and pagination** 

**Scope:** Intern dashboard summary and Instructor KPI/currently-timed-in/managed-classroom queries. 

Standards: Backend/Worker standards: Sections 10 and 11; D1 standards: Section 7 and Appendix C; API contract: Section 8. 

###### **_Summary_** 

Create aggregate endpoints over already implemented source modules. Dashboard cards must not become a second source of truth; every value is calculated from the same D1 records and services used by the feature pages. 

###### **_Tasks_** 

- Implement Intern dashboard data: rendered-hours progress, announcements, recent DTR records, recent accomplishment reports, and due-soon requirements/tasks. 

- Implement Instructor dashboard KPIs: active classrooms, enrolled Interns, and any additional statistics explicitly supported by source data. 

- Implement Currently Timed In query scoped to the Instructor’s classrooms with five rows per page and stable ordering. 

- Implement Managed Classrooms data with Classroom Name, Invitation Code, Target Hours, Academic Term, Interns Enrolled, and permitted actions. 

- Use bounded queries, indexes, and shared progress calculation; do not compute or persist new editable totals in dashboard code. 

- Return role-scoped DTOs and explicit empty values when the account has no classroom/data. 

###### **_Done when_** 

- Intern dashboard values reconcile with attendance, announcements, daily/weekly reports, and requirements tables. 

- Instructor KPIs and class rows include only classrooms owned by the authenticated Instructor. 

- Currently Timed In returns exactly the requested maximum of five rows per page with correct next/previous metadata. 

**Depends on:** BE-08, BE-09, BE-12, BE-13, BE-16, BE-18 

###### **038 FE-19 - Intern and Instructor dashboard experiences** 

**Scope:** Both role dashboards and their summary cards, recent activity, due-soon section, pagination, and classroom tables. 

Standards: Frontend standards: Section 9; API contract and security: Sections 8, 10, and 11. Reuse the matching backend issue. 

###### **_Summary_** 

Build the two dashboards as role-specific summaries of the existing workflows. Do not create duplicate business logic or turn each card into a separate module. 

###### **_Tasks_** 

- Build the Intern dashboard with rendered-hours progress bar, announcements, Recent DTR Records, Recent Accomplishment Reports, and Due Soon Task. 

- Build the Instructor KPI cards for Active Classrooms and Enrolled Interns, plus the Currently Timed In table with five rows per page. 

- Build the Managed Classrooms table with Classroom Name, Invitation Code, Target Hours, Academic Term, Interns Enrolled, and Actions. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 50 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

- Connect each card/table to the dashboard API and link actions to the relevant classroom, DTR, report, or requirement workflow. 

- Provide clear empty states for Interns without a class/data and Instructors without classrooms; add loading/error/retry states. 

###### **_Done when_** 

- Both dashboards display values from real API responses and no hardcoded statistics. 

- Instructor Currently Timed In pagination is limited to five rows and classroom actions navigate to owned class routes. 

- Intern empty states and due-soon/recent-data states are accurate and usable on mobile and desktop. 

- **Depends on:** FE-08, FE-09, FE-12, FE-13, FE-16, FE-18, BE-19 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 51 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **Pair 20 - Grades and evaluation** 

_Related architecture: 4, 6, 7, 8, 9, 10, 11_ 

###### **039 BE-20 - Evaluation eligibility, grade persistence, and release rules** 

**Scope:** Required-hours gate, instructor evaluation create/update, grades/remarks, Intern read access, and audit trail. Standards: Backend/Worker standards: Sections 10 and 11; D1 standards: Section 7 and Appendix C; API contract: Section 8. 

###### **_Summary_** 

Allow an Instructor to evaluate an Intern only after the Intern has completed the classroom’s required rendered hours. The eligibility check must run again on the Worker at submission time, regardless of frontend button state. 

###### **_Tasks_** 

- Confirm the grading scale, evaluation fields, and whether one or more evaluation records are permitted before implementing the schema/API. 

- Implement Instructor roster/evaluation reads scoped to an owned classroom, including canonical rendered hours and required target minutes. 

- Implement evaluation create/update/release with grade, remarks, evaluation content, instructor identity, timestamps, and audit metadata. 

- Recalculate accepted rendered minutes immediately before saving; reject the operation if required hours are not complete. 

- Implement Intern read access to their own released grade/remarks only; do not expose drafts or another Intern’s evaluation. 

- Use conditional state transitions and preserve history for edits/release changes. 

###### **_Done when_** 

- The Worker rejects evaluations below the required target even when called directly; eligibility is rechecked at save time. 

- Instructor can evaluate only Interns in an owned classroom and Intern can see only their own released evaluation. 

- Grade range, required fields, remarks, release state, and audit history pass positive and negative tests. 

- **Depends on:** BE-18, BE-08 

###### **040 FE-20 - Instructor evaluation form and Intern grade/remarks view** 

**Scope:** Instructor Grades & Evaluation table/form and Intern classroom Grades section. 

Standards: Frontend standards: Section 9; API contract and security: Sections 8, 10, and 11. Reuse the matching backend issue. 

###### **_Summary_** 

Connect the evaluation workflow for both roles. Instructors see eligibility and submit evaluation; Interns see released grade and remarks without access to draft or other Intern data. 

###### **_Tasks_** 

- Build the Instructor Grades & Evaluation table with Intern, Grade, Remarks, Evaluation, and action controls. 

- Show rendered/required hours and remaining hours before evaluation; disable the action when the server indicates the Intern is not eligible. 

- Build the evaluation dialog/form with the approved grading scale, remarks, and evaluation fields. 

- Build the Intern Grades section showing released grade, remarks, and evaluation information only. 

- Display below-target, pending, released, empty, error, and read-only states. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 52 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **_Done when_** 

- Instructor can submit an evaluation only when the Worker confirms eligibility; direct API bypasses still fail. 

- Intern sees only their own released grade/remarks in the correct classroom. 

- The UI communicates remaining hours and evaluation status without relying on client-side totals. 

- **Depends on:** FE-18, FE-08, BE-20 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 53 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **Pair 21 - Resend notifications, reminders, and scheduled jobs** 

_Related architecture: 8, 10, 11, 12, 13, Appendix C_ 

###### **041 BE-21 - Notification outbox, Resend delivery, and Cron Triggers** 

**Scope:** Transactional email outbox, retry-safe notification dispatch, due reminders, retention cleanup, and scheduled Worker tasks. 

Standards: Backend/Worker standards: Sections 10 and 11; D1 standards: Section 7 and Appendix C; API contract: Section 8. 

###### **_Summary_** 

Deliver required email notifications and scheduled follow-ups without blocking core workflows. D1 outbox records provide idempotency and retry state; Cloudflare Cron Triggers run scheduled jobs. 

###### **_Tasks_** 

- Implement or complete a D1 email/notification outbox with event key, recipient, template, payload allow-list, status, attempts, next retry, and timestamps. 

- Dispatch supported events through Resend after the source mutation commits; do not make a successful classroom/report action depend on synchronous email delivery. 

- Configure Cron Triggers for due-soon reminders, pending workflow reminders, outbox retries, and safe expired temporary-record cleanup as approved by the project owner. 

- Make jobs idempotent and safe to retry; prevent duplicate email for the same business event and use bounded backoff. 

- Keep UTC schedules and convert to campus timezone only when deriving user-visible dates/deadlines. 

- Log delivery result/request ID without logging OTPs, secrets, private report content, or full file links. 

###### **_Done when_** 

- Supported email events enqueue once and are delivered/retried through Resend without duplicate side effects. 

- Cron jobs can run repeatedly without duplicate reminders or destructive state changes. 

- Provider outage/failure is observable and does not falsely mark email as delivered. 

**Depends on:** BE-06, BE-09, BE-12, BE-16, BE-17 

###### **042 FE-21 - Notification feedback in existing dashboards and workflows** 

**Scope:** User-facing announcement, due-soon, submission, and notification-delivery feedback in existing pages; no separate notification centre unless explicitly approved. 

Standards: Frontend standards: Section 9; API contract and security: Sections 8, 10, and 11. Reuse the matching backend issue. 

###### **_Summary_** 

Show relevant communication and reminder states within the dashboards and workflows already in scope. Avoid adding a new notification subsystem or separate page when existing cards and status areas are sufficient. 

###### **_Tasks_** 

- Display due-soon requirements and active class announcements in the existing Intern dashboard/classroom views using server data. 

- Show success/failure feedback for user-triggered actions such as report submission, correction request, requirement submission, and profile/security changes. 

- If an in-app notification indicator is enabled by product decision, reuse the shared status/list primitives and load it from the notification API; do not add an unrequested standalone notification centre. 

- Handle stale notifications and failed delivery messaging without exposing recipient addresses or provider errors. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 54 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **_Done when_** 

- Due-soon and announcement information appears in the existing dashboard/classroom surfaces and matches Worker data. 

- User-triggered actions give clear confirmation independent of background email delivery. 

- No extra notification page or duplicated notification state is introduced without approval. 

- **Depends on:** FE-09, FE-12, FE-16, FE-17, FE-19, BE-21 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 55 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

**V1.7 BASELINE  |  V1.8 AMENDMENT: R11 (takes precedence)** 

###### **Pair 22 - Audit trail, archiving, and record lifecycle** 

_Related architecture: 6, 7, 8, 10, 11, 12, 13, Appendix D_ 

###### **043 BE-22 - Central audit coverage and retention-safe record lifecycle** 

**Scope:** Audit event coverage, append-only history, archive rules, retention/cleanup policies, and restore/reconciliation support. 

Standards: Backend/Worker standards: Sections 10 and 11; D1 standards: Section 7 and Appendix C; API contract: Section 8. 

###### **_Summary_** 

Make sensitive decisions traceable across registration/security, classroom ownership, attendance corrections, submissions, evaluations, and file access. Preserve evidence required by OJT review rather than destructively deleting history. 

###### **_Tasks_** 

- Define a compact audit event shape with actor, action, resource type/ID, timestamp, request ID, reason/metadata allow-list, and before/after summary where appropriate. 

- Ensure registration/account security changes, classroom changes, invite rotation/archive, announcement edits, DTR corrections, report review, requirement review, evaluation, and sensitive file actions emit audit events. 

- Use soft archive or immutable history for classrooms, announcements, submissions, and evaluation records where historical evidence is required. 

- Define retention and deletion behavior for inactive accounts, OTP/session records, uploaded OJT evidence, generated reports, and audit records; require project-owner confirmation before destructive policies are enabled. 

- Implement safe expiry/cleanup jobs and reconciliation checks for D1 file metadata against R2 objects. 

- Document D1 backup/export and R2 versioning/backup requirements so a database restore does not orphan OJT files. 

###### **_Done when_** 

- Sensitive actions have traceable actor/time/resource history and no credentials, OTPs, or private content are stored in audit metadata. 

- Historical DTR, corrections, daily/weekly reports, submissions, and released evaluations remain available according to the retention policy. 

- Cleanup and recovery procedures are tested in non-production and do not delete referenced files or evidence. 

- **Depends on:** BE-03, BE-07, BE-09, BE-12, BE-13, BE-15, BE-16, BE-17, BE-20, BE-21 

###### **044 FE-22 - History, status timelines, and safe archive behavior** 

**Scope:** Relevant history/status displays in classroom, attendance, report, requirement, and evaluation workflows. 

Standards: Frontend standards: Section 9; API contract and security: Sections 8, 10, and 11. Reuse the matching backend issue. 

###### **_Summary_** 

Expose only the history that each role is allowed to see. The UI should make status changes and review feedback understandable without creating a global Admin audit console, since TernSkool has no Admin role. 

###### **_Tasks_** 

- Show correction history and feedback alongside Intern DTR requests and Instructor correction review. 

- Show daily/weekly report versions, revision feedback, and requirement submission history where applicable. 

- Show classroom archive/read-only state and preserve access to historical OJT information for authorized members. 

- Use clear status timelines/badges and confirmation dialogs for archive or irreversible user actions. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 56 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **V1.7 BASELINE  |  V1.8 AMENDMENT: R11 (takes precedence)** 

- Do not create an Admin-only audit page or expose internal audit metadata to Interns/Instructors. 

###### **_Done when_** 

- Users see the appropriate status/history for their own records and owned classrooms without private audit internals. 

- Archived classroom and prior submission states are clearly read-only where required. 

- No Admin role or global audit dashboard is introduced. 

- **Depends on:** FE-08, FE-09, FE-12, FE-15, FE-16, FE-17, FE-20, BE-22 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 57 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

**V1.7 BASELINE  |  V1.8 AMENDMENT: R11 (takes precedence)** 

###### **Pair 23 - Cross-module security, integration tests, and quality assurance** 

_Related architecture: 7, 8, 9, 10, 11, 13, 15, 16_ 

###### **045 BE-23 - Worker, D1, R2, OAuth, OTP, and business-rule test suite** 

**Scope:** Focused unit/integration/API tests for schema, role boundaries, ownership, concurrency, attendance, reports, files, and security controls. 

Standards: Backend/Worker standards: Sections 10 and 11; D1 standards: Section 7 and Appendix C; API contract: Section 8. 

###### **_Summary_** 

Verify backend behavior at the boundaries that matter: data integrity, role and ownership, one-time challenges, attendance state transitions, file authorization, and business eligibility. Tests must exercise the actual D1/Workercompatible runtime. 

###### **_Tasks_** 

- Add migration/schema tests for unique email, five-digit Intern ID, role values, classroom membership, one attendance per local date, one report per DTR, and foreign-key integrity. 

- Add API tests for registration, login/logout/revocation, Google callback, OTP expiry/replay, role immutability, class ownership, Intern membership, and cross-user IDOR attempts. 

- Test attendance concurrency and invalid transitions, weekend rejection in campus timezone, rendered-minute calculations, and approved/rejected correction behavior. 

- Test requirement file access, R2 private downloads, attachment ownership, daily/weekly report versioning, PDF snapshots, and evaluation target-hour enforcement. 

- Run tests with Resend/weather adapters mocked at the network boundary while testing retry/idempotency state in D1; do not mock away the business rules. 

- Review logs, error messages, CSRF/origin handling, rate limits, request validation, security headers, and secret leakage. 

###### **_Done when_** 

- All focused backend and D1 integration tests pass in the supported Workers/D1 test environment. 

- Negative tests prove role, ownership, invalid input, OTP replay, file access, weekend, duplicate attendance, and evaluation bypass attempts fail. 

- Any test that could not run is reported with the exact blocker and remaining command; failures are not hidden by weakened assertions. 

**Depends on:** BE-01 through BE-22 

###### **046 FE-23 - End-to-end, accessibility, responsive, and error-state verification** 

**Scope:** Browser testing of the Intern and Instructor journeys, shared state behavior, keyboard accessibility, and supported viewport sizes. 

Standards: Frontend standards: Section 9; API contract and security: Sections 8, 10, and 11. Reuse the matching backend issue. 

###### **_Summary_** 

Verify that the visible workflows correctly connect to backend contracts and remain usable in real user journeys. Do not mark a static or mock-only screen as complete. 

###### **_Tasks_** 

- Add browser journeys for both registrations, login/Google login, classroom creation/join, attendance/QDTR, correction, requirements, daily/weekly reports, progress PDF, and evaluation. 

- Test empty states: Intern with no classroom, classroom with no Interns, no DTR, no announcements, no requirements, no reports, and no evaluation. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 58 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **V1.7 BASELINE  |  V1.8 AMENDMENT: R11 (takes precedence)** 

- Test API/network failure, expired session, unauthorized access, invalid form data, duplicate submit, file upload failure, and retry behavior. 

- Check keyboard operation, focus order, labels, contrast, text status alongside color, and screen-reader announcements for errors/success. 

- Verify 360 px mobile, tablet, and desktop; ensure data tables have usable overflow or mobile card behavior. 

- Run lint, type checks, unit tests, and production build; review bundle/dependency size and remove unused or duplicated UI code. 

###### **_Done when_** 

- Critical Intern and Instructor browser journeys pass using real Worker endpoints and safe development accounts. 

- Empty/loading/error/disabled/success states behave intentionally and no protected data appears before authorization. 

- Responsive/accessibility checks and frontend quality commands pass or are reported with exact blockers. 

- **Depends on:** FE-01 through FE-22, BE-23 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 59 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **Pair 24 - Staging, production deployment, monitoring, and handover** 

_Related architecture: 3, 7, 8, 9, 10, 11, 12, 13, 15, 16, Appendix C_ 

###### **047 BE-24 - Cloudflare staging/production release and recovery operations** 

**Scope:** Separate environments, D1 migrations, R2 buckets, Resend sender, Google OAuth callbacks, Cron, secrets, monitoring, backups, and release/rollback runbooks. 

Standards: Backend/Worker standards: Sections 10 and 11; D1 standards: Section 7 and Appendix C; API contract: Section 8. 

###### **_Summary_** 

Prepare a controlled Cloudflare release that keeps local, staging, and production resources isolated. Production deployment is complete only after migrations, integrations, attendance, file access, monitoring, and recovery have been verified. 

###### **_Tasks_** 

- Provision separate staging and production Workers, D1 databases, R2 buckets, bindings, custom domains, Resend sender settings, OAuth redirect URLs, and Cron schedules. 

- Configure production secrets through Cloudflare secret management and restrict deploy/API-token permissions to the required accounts/resources. 

- Review and apply versioned D1 migrations using the documented remote migration process; confirm backup/Time Travel/export and R2 retention/versioning before high-risk changes. 

- Deploy the selected Next.js-on-Workers adapter build and verify `/health/live`, readiness, auth, Google OAuth, Resend OTP, D1 reads/writes, private R2 upload/download, QDTR, Cron jobs, and PDF generation. 

- Configure error monitoring, request ID tracing, Worker logs/alerts, email delivery failure alerts, database usage review, and operational ownership. 

- Document safe rollback/forward-fix rules, D1 restore/export drill, R2 recovery, incident contacts, and production support procedures. 

###### **_Done when_** 

- Local, staging, and production resources are isolated and no local/preview deploy can write to production D1/R2. 

- Production smoke tests pass for authentication, database, email, file storage, attendance, reporting, scheduled jobs, and PDF export. 

- Backup/restore or export recovery and operational runbooks are tested and accepted by the project owner. 

**Depends on:** BE-23 

###### **048 FE-24 - Production frontend verification and project handover** 

**Scope:** Production build/configuration checks, public metadata, protected-route smoke tests, responsive verification, and user/developer handover. 

Standards: Frontend standards: Section 9; API contract and security: Sections 8, 10, and 11. Reuse the matching backend issue. 

###### **_Summary_** 

Confirm the released Next.js application presents the completed system correctly and provide practical documentation for users and maintainers. 

###### **_Tasks_** 

- Verify production URLs, route groups, redirects, page metadata, optimized assets, cookie behavior, and noindex rules for private pages. 

- Run post-deployment browser smoke tests for public landing, registration, login, QDTR, Intern dashboard/classroom, Instructor dashboard/classroom, attendance, reports, and evaluation. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 60 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **V1.7 BASELINE  |  V1.8 AMENDMENT: R10 (takes precedence)** 

- Confirm client bundles contain no D1 credentials, R2 keys, Resend API keys, OAuth secrets, or JWT signing secrets. 

- Prepare concise Intern and Instructor user guides and developer handover notes covering local setup, environment variable names, migrations, test commands, deployment commands, and known limitations. 

- Record final acceptance evidence and unresolved decisions; do not claim unsupported features or unverified checks are complete. 

###### **_Done when_** 

- Production routes render and protected navigation/session behavior passes post-deployment smoke tests. 

- The client bundle contains no secret or private server configuration; public/private SEO metadata is correct. 

- User and developer handover documents are delivered and the project owner signs off final acceptance. 

**Depends on:** FE-23, BE-24 

###### **6. End-to-end business workflows** 

###### **6.1 Intern account creation and five-digit ID allocation** 

**1.** Intern submits First Name, Last Name, Email, Password, and Confirm Password. 

**2.** Server validates and normalizes values; reject duplicate email using a case-insensitive unique rule. 

**3.** Server generates an ID candidate as a five-character string from 00001 through 99999 using a cryptographically secure random source. 

4. Use D1 batch() to create the user and intern profile with the ID. The D1 unique constraint is the final collision check. 

**5.** If the ID conflicts, retry a bounded number of times; if exhausted, return a retryable service error and alert operations. 

**6.** Send verification/welcome email through Resend. Do not return password hash or OTP to browser. 

**7.** After email verification and login, navbar displays the same immutable Intern ID. 

Intern ID implementation / Use TEXT, not INTEGER, for the five-digit intern code so leading zeroes such as `04271` remain visible. Enforce UNIQUE plus a CHECK for exactly five digits in D1. Generate candidates serverside and retry only after a uniqueness conflict; a read-before-write check alone is not sufficient. 

###### **6.2 Time-in / time-out workflow** 

|**STEP**|**CLIENT**|**SERVER / DATABASE**|
|---|---|---|
|1. Identify|Enter five-digit Intern ID.|Validate format, rate-limit lookup,<br>do not expose profile details.|
|2. Verify|Enter DTR PIN or scan a short-lived<br>signed QR.|Verify second factor, active class<br>membership, and allowed weekday;<br>issue one-use challenge.|
|3. Time In|Press Time In.|Use server time in campus<br>timezone; transaction inserts one<br>open attendance row; unique<br>constraint prevents duplicate date<br>row.|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 61 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

**V1.7 BASELINE  |  V1.8 AMENDMENT: R10 (takes precedence)** 

|**STEP**|**CLIENT**|**SERVER / DATABASE**|
|---|---|---|
|4. Workday|See time-in confirmation.|Store UTC timestamp and local date<br>snapshot/timezone context; audit<br>success.|
|5. Time Out|Press Time Out.|Lock open attendance row, validate<br>current workday and time order, set<br>`time_out_at`, compute duration;<br>commit atomically.|
|6. Refresh|See completed DTR and rendered<br>hours.|Dashboard/progress reads the<br>canonical record; no client-<br>computed duration is trusted.|



###### **6.3 Correction workflow** 

**1.** Intern selects an existing completed DTR row and submits requested time-in/time-out plus a reason. 

**2.** System creates a pending correction request and notifies the instructor; the original attendance record remains unchanged. 

**3.** Instructor opens the owned classroom’s DTR Corrections list and compares original values with requested values. 

4. On approval, use a conditional state transition, validate request and weekday, update effective DTR times, record reviewer feedback, and save an audit entry through D1 batch(). 

**5.** On rejection, the service retains the original DTR and stores rejection feedback. 

**6.** Progress totals and PDFs read the effective accepted values; correction history remains available. 

###### **6.4 Daily and weekly accomplishment reporting** 

**1.** Calendar is built from the intern’s own attendance records and daily report states. 

**2.** A day is selectable only when a completed DTR exists and its report is not already approved/locked. 

**3.** Intern creates the daily report with title, activities, and attachments; server binds the report to the DTR and date. 

**4.** Intern submits the report; status becomes Submitted. Instructor can approve or request revision. 

**5.** At week end, intern selects a Monday-Sunday week; server gathers the daily reports, generates one PDF summary, and creates a weekly report snapshot. 

**6.** Weekly report submission is tied to the class and instructor; reviewer status/feedback is stored separately from each daily report. 

###### **6.5 Evaluation eligibility workflow** 

**1.** Instructor opens the intern roster or evaluation page. 

**2.** Server computes accepted completed DTR hours from the classroom membership. 

**3.** If total is below target, UI displays remaining hours and disables evaluation. 

**4.** On submission, server repeats the hour calculation/gate and rejects if target is not reached. 

**5.** If eligible, server stores grade, remarks, evaluation content, instructor identity, timestamp, and audit event. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 62 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **7. Database architecture** 

Cloudflare D1 is the authoritative relational persistence layer. Use TEXT primary keys (UUID/ULID strings) for internal records and human-readable fixed-width codes only for public-facing identifiers such as the five-digit Intern ID and classroom invitation code. 

###### **7.1 Database conventions** 

- Table names are plural snake_case; columns are snake_case; primary keys are TEXT UUID/ULID strings generated in the Worker. 

- Use created_at, updated_at, optional deleted_at/archived_at, and explicit actor IDs for sensitive mutations. 

- Store event timestamps as ISO 8601 UTC TEXT. Store attendance_date and week boundaries as YYYY-MM-DD TEXT representing the local business date in the configured campus timezone. 

- Add D1-supported foreign keys, unique constraints, CHECK constraints, and indexes for joins, filters, and ordering. Keep schema SQL compatible with SQLite/D1. 

- Use D1 batch() for supported multi-statement atomic workflows and conditional SQL updates for state transitions. Do not design around PostgreSQL row locks or long-lived interactive transactions. 

- Avoid storing derived rendered-hour totals as an independently editable field. If a cached summary is introduced later, it must be rebuildable from attendance records. 

- Never store raw passwords, raw OTP values, Google access tokens in frontend DTOs, or file bytes in relational tables. 

###### **7.2 Core entities and key fields** 

|**TABLE**|**KEY FIELDS**|**PURPOSE / RELATIONSHIPS**|
|---|---|---|
|users|id TEXT PK; first_name; last_name;<br>email; normalized_email TEXT<br>UNIQUE; password_hash nullable<br>for OAuth-only; role TEXT + CHECK;<br>email_verified_at; status; created_at;<br>updated_at|Shared identity. Role is INTERN or<br>INSTRUCTOR. Persist a trimmed<br>lowercase normalized_email and<br>enforce uniqueness in D1.|
|intern_profiles|user_id PK/FK; intern_code TEXT<br>CHECK (5 digits) UNIQUE;<br>contact_number; company_name;<br>company_location; course;<br>profile_file_id FK nullable|Intern-only attributes and<br>immutable five-digit identifier.|
|instructor_profiles|user_id PK/FK; contact_number;<br>profile_file_id FK nullable|Instructor-only profile fields. No<br>approval_status is needed because<br>Instructor self-registration is public<br>and immediate.|
|oauth_accounts|id TEXT (UUID string) PK; user_id<br>FK; provider; provider_account_id;<br>provider_email; linked_at|Maps Google identity to a TernSkool<br>user; unique provider +<br>provider_account_id.|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 63 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

**V1.7 BASELINE  |  V1.8 AMENDMENT: R8 (takes precedence)** 

|**TABLE**|**KEY FIELDS**|**PURPOSE / RELATIONSHIPS**|
|---|---|---|
|auth_sessions|id TEXT (UUID string) PK; user_id<br>FK; jti_hash; issued_at; last_seen_at;<br>expires_at; revoked_at;<br>user_agent_hash|Session revocation and absolute expiry.<br>last_seen_at records session issue/refresh,<br>not every authenticated request.|
|email_challenges|id TEXT (UUID string) PK; user_id<br>nullable; email; purpose;<br>code_hmac; expires_at; attempts;<br>max_attempts; consumed_at;<br>created_at|OTP verification for registration,<br>password reset, email change, and<br>sensitive changes.|
|classrooms|id TEXT PK; instructor_user_id TEXT<br>FK; name; image_file_id TEXT FK;<br>target_minutes INTEGER; semester;<br>academic_year; invite_code TEXT<br>UNIQUE; status TEXT; created_at<br>TEXT UTC|A managed OJT classroom owned by<br>one Instructor.|
|classroom_memberships|id TEXT (UUID string) PK;<br>classroom_id FK; intern_user_id FK;<br>status; joined_at; ended_at|Enrollment relationship; unique<br>classroom + intern; only one active<br>attendance membership per intern<br>in v1.|
|attendance_records|id TEXT PK; membership_id TEXT<br>FK; attendance_date TEXT YYYY-<br>MM-DD; time_in_at TEXT UTC;<br>time_out_at TEXT nullable;<br>duration_minutes INTEGER<br>nullable; status TEXT; source TEXT;<br>created_at TEXT UTC|Canonical daily DTR record; unique<br>membership + attendance_date; no<br>incomplete duration.|
|dtr_correction_requests|id TEXT (UUID string) PK;<br>attendance_id FK;<br>requested_time_in;<br>requested_time_out; reason; status;<br>instructor_feedback; reviewed_by<br>FK; reviewed_at;<br>original_time_in_snapshot;<br>original_time_out_snapshot|Correction history. Preserve original<br>and requested values.|
|announcements|id TEXT (UUID string) PK;<br>classroom_id FK; title; body; status;<br>published_at; archived_at|Instructor announcements scoped<br>to a classroom.|
|requirements|id TEXT (UUID string) PK;<br>classroom_id FK; title; instructions;<br>deadline_at; template_file_id FK<br>nullable; status; created_by FK|Task/requirement posts for<br>classroom members.|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 64 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

**V1.7 BASELINE  |  V1.8 AMENDMENT: R8 (takes precedence)** 

|**TABLE**|**KEY FIELDS**|**PURPOSE / RELATIONSHIPS**|
|---|---|---|
|requirement_submissions|id TEXT (UUID string) PK;<br>requirement_id FK; membership_id<br>FK; comment; status; submitted_at;<br>reviewed_by FK; feedback;<br>reviewed_at; version_no|Intern submission and review<br>history; use a version strategy for<br>resubmissions.|
|daily_accomplishment_reports|id TEXT (UUID string) PK;<br>attendance_id FK UNIQUE;<br>membership_id FK; title; activities;<br>status; submitted_at; reviewed_by<br>FK; feedback; reviewed_at;<br>version_no|One daily report per completed<br>attendance entry.|
|weekly_accomplishment_reports|id TEXT (UUID string) PK;<br>membership_id FK; week_start<br>TEXT (YYYY-MM-DD); week_end<br>TEXT (YYYY-MM-DD);<br>generated_file_id FK; status;<br>submitted_at; reviewed_by FK;<br>feedback; generated_at|One weekly report per membership<br>and week start.|
|weekly_report_items|weekly_report_id FK;<br>daily_report_id FK;<br>daily_version_no; PRIMARY<br>KEY(weekly_report_id,daily_report_<br>id)|Snapshot of daily reports included<br>in the generated weekly PDF.|
|evaluations|id TEXT (UUID string) PK;<br>membership_id FK UNIQUE;<br>grade_value; grade_scale; remarks;<br>evaluation_text; evaluated_by FK;<br>evaluated_at|Instructor evaluation; one<br>final/current evaluation per<br>membership unless rubric requires<br>multiple.|
|file_assets|id TEXT (UUID string) PK;<br>owner_user_id FK; storage_key<br>UNIQUE; original_name;<br>mime_type; size_bytes; checksum;<br>category; scan_status; created_at|Metadata for private<br>uploaded/generated files; bytes live<br>in object storage.|
|audit_logs|id TEXT PK; actor_user_id TEXT<br>nullable; action; entity_type;<br>entity_id TEXT; metadata TEXT<br>(validated JSON); ip_hash;<br>created_at TEXT UTC|Security and business audit trail;<br>never put passwords, raw JWT, OTP,<br>or file secrets here.|
|email_delivery_logs|id TEXT (UUID string) PK; user_id<br>nullable; provider_message_id;<br>template_key; status; sent_at;<br>failure_code|Operational email delivery tracking<br>without OTP contents.|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 65 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **V1.7 BASELINE  |  V1.8 AMENDMENT: R8 (takes precedence)** 

|**TABLE**|**KEY FIELDS**|**PURPOSE / RELATIONSHIPS**|
|---|---|---|
||id TEXT (UUID string) PK; user_id|In-app notices for announcements,|
|notifications|FK; type; title; body; target_url;|due dates, feedback, and correction|
||read_at; created_at|outcomes.|



###### **7.3 Relationships at a glance** 

users 1---1 intern_profiles users 1---1 instructor_profiles users 1---many auth_sessions / oauth_accounts / notifications users (Instructor) 1---many classrooms classrooms 1---many classroom_memberships users (Intern) 1---many classroom_memberships (historical) classroom_memberships 1---many attendance_records attendance_records 1---0..many dtr_correction_requests attendance_records 1---0..1 daily_accomplishment_reports daily_accomplishment_reports many---many weekly_accomplishment_reports (via weekly_report_items) classrooms 1---many requirements / announcements requirements 1---many requirement_submissions classroom_memberships 1---many requirement_submissions classroom_memberships 1---0..1 evaluations file_assets 1---many logical references from profile, class, requirement, reports 

###### **7.4 Critical indexes and constraints** 

|**ENTITY**|**CONSTRAINT / INDEX**|**WHY IT MATTERS**|
|---|---|---|
|users|UNIQUE(normalized_email); index<br>role + status|Prevents duplicate accounts; speeds<br>role/status filters.|
|intern_profiles|UNIQUE(intern_code); CHECK<br>length = 5 and contains digits only|Guarantees exactly five numeric<br>characters.|
|classrooms|UNIQUE(invite_code); index<br>instructor_user_id + status|Collision-safe code and instructor<br>dashboard queries.|
|classroom_memberships|UNIQUE(classroom_id,<br>intern_user_id); index<br>intern_user_id + status|Prevents duplicate enrollment and<br>supports current membership<br>lookup.|
|attendance_records|UNIQUE(membership_id,<br>attendance_date); index<br>membership_id + attendance_date;<br>index time_out_at for currently<br>timed in|Prevents duplicate daily DTR and<br>supports history/currently timed-in<br>queries.|
|dtr_correction_requests|Index attendance_id + status; at<br>most one pending correction per<br>attendance if policy requires|Avoids simultaneous competing<br>correction requests.|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 66 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

|**ENTITY**|**CONSTRAINT / INDEX**|**WHY IT MATTERS**|
|---|---|---|
|daily_accomplishment_reports|UNIQUE(attendance_id); index<br>membership_id + status +<br>submitted_at|One report tied to one DTR and fast<br>calendar reads.|
|weekly_accomplishment_reports|UNIQUE(membership_id,<br>week_start); CHECK week_end >=<br>week_start|Avoids duplicate weekly summary<br>for the same OJT week.|
|requirements|Index classroom_id + deadline_at +<br>status|Efficient due-soon and classroom<br>requirement lists.|
|requirement_submissions|Index requirement_id +<br>submitted_at; unique current<br>version per<br>membership/requirement as<br>appropriate|Efficient instructor review and<br>submission versioning.|
|file_assets|UNIQUE(storage_key); index<br>owner_user_id + category|Prevents key reuse and scopes file<br>ownership.|
|auth_sessions|Index user_id + expires_at; index<br>revoked_at|Supports session revoke and<br>cleanup.|
|email_challenges|Index email + purpose + expires_at|Supports challenge verification and<br>cleanup.|



Integrity rule / Use D1-supported UNIQUE, CHECK, NOT NULL, and FOREIGN KEY constraints wherever possible. For related writes, use D1 batch() where its transaction semantics fit. A UI condition or a prior “does this row exist?” query cannot safely prevent concurrent duplicates. 

###### **8. API architecture and endpoint catalog** 

Use JSON REST endpoints under `/api/v1`. Route Handlers are transport adapters: authenticate, validate, call a service, and map the result. Keep URL parameters and JSON field names camelCase. Use ISO 8601 timestamps with timezone in API responses. 

###### **8.1 Standard API response** 

Success { "data": { "id": "uuid", "status": "submitted" }, "meta": { "requestId": "req_..." } } Error { "error": { "code": "VALIDATION_ERROR", "message": "Please review the highlighted fields.", 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 67 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

"fieldErrors": { "email": ["Enter a valid email address."] } }, "meta": { "requestId": "req_..." } } 

Use stable error codes, not raw database/provider messages. Do not include stack traces, SQL, secrets, OTP values, or other users’ information in responses. 

###### **8.2 Authentication and account endpoints** 

|**METHOD + PATH**|**ACCESS**|**PURPOSE**|
|---|---|---|
|POST /api/v1/auth/register/intern|Public, rate-limited|Create intern user/profile and<br>allocate five-digit ID.|
|POST<br>/api/v1/auth/register/instructor|Public|Create an Instructor account<br>immediately after validation; no<br>invite or approval gate.|
|POST /api/v1/auth/login|Public, rate-limited|Verify email/password and create<br>session.|
|POST /api/v1/auth/logout|Authenticated|Revoke current session and clear<br>cookie.|
|GET /api/v1/auth/me|Authenticated|Return safe current-user DTO and<br>role.|
|POST<br>/api/v1/auth/email/verify/request|Authenticated or registration<br>challenge|Send verification OTP.|
|POST<br>/api/v1/auth/email/verify/confirm|Challenge-bound|Consume OTP and verify email.|
|POST /api/v1/auth/password/forgot|Public, rate-limited|Request reset OTP; generic<br>response.|
|POST /api/v1/auth/password/verify-<br>otp|Public, challenge-bound|Verify one-time challenge.|
|POST /api/v1/auth/password/reset|Reset-token/challenge-bound|Set new password and revoke<br>sessions.|
|POST /api/v1/account/email-<br>change/request|Authenticated, reauthenticated|Begin email change challenge.|
|POST /api/v1/account/email-<br>change/confirm|Authenticated, challenge-bound|Confirm new email and apply<br>change.|
|POST<br>/api/v1/account/password/change|Authenticated, reauthenticated|Change password and revoke other<br>sessions.|
|PATCH /api/v1/account/profile|Authenticated, owner only|Update allow-listed profile fields;|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 68 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **V1.7 BASELINE  |  V1.8 AMENDMENT: R9 (takes precedence)** 

|**METHOD + PATH**|**ACCESS**|**PURPOSE**|
|---|---|---|
|||role, user ID, Intern ID, and<br>verification state are immutable<br>through this endpoint.|
|**.3 QDTR and attendance en**<br>**METHOD + PATH**|**t dpoints**<br>**ACCESS**|**PURPOSE**|
|GET /api/v1/qdtr/context|Public, rate-limited|Return date/time display context<br>and cached weather summary.|
|POST /api/v1/qdtr/verify|Public, rate-limited|Verify Intern ID plus second factor;<br>issue one-use challenge.|
|POST /api/v1/qdtr/time-in|Challenge-bound|Create open attendance record.|
|POST /api/v1/qdtr/time-out|Challenge-bound|Close attendance record and<br>calculate duration.|
|GET /api/v1/intern/attendance|Intern|Own attendance history and<br>pagination.|
|POST<br>/api/v1/attendance/{attendanceId}/c<br>orrection-requests|Owning Intern|Submit a correction request.|
|GET<br>/api/v1/instructor/classrooms/{classr<br>oomId}/attendance|Owning Instructor|Read attendance for owned<br>classroom.|
|GET<br>/api/v1/instructor/classrooms/{classr<br>oomId}/corrections|Owning Instructor|Read correction queue.|
|POST<br>/api/v1/corrections/{requestId}/appr<br>ove|Owning Instructor|Approve correction and update<br>effective DTR transactionally.|
|POST<br>/api/v1/corrections/{requestId}/rejec<br>t|Owning Instructor|Reject correction and store<br>feedback.|



###### **8.3 QDTR and attendance endpoints** 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 69 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

**V1.7 BASELINE  |  V1.8 AMENDMENT: R9 (takes precedence)** 

###### **8.4 Classroom, requirement, and announcement endpoints** 

|**METHOD + PATH**|**ACCESS**|**PURPOSE**|
|---|---|---|
|GET /api/v1/intern/classrooms|Intern|List own current/historical<br>classroom memberships.|
|POST /api/v1/classroom-<br>memberships/join|Intern|Join with classroom invitation code.|
|GET<br>/api/v1/classrooms/{classroomId}/int<br>ern-view|Enrolled Intern|Read class information, own class<br>data, and permitted tabs.|
|GET /api/v1/instructor/classrooms|Instructor|List own classrooms.|
|POST /api/v1/instructor/classrooms|Instructor|Create classroom and generate<br>invite code.|
|PATCH<br>/api/v1/instructor/classrooms/{classr<br>oomId}|Owning Instructor|Update class metadata/settings.|
|POST<br>/api/v1/instructor/classrooms/{classr<br>oomId}/invite-code/rotate|Owning Instructor|Regenerate invite code.|
|GET<br>/api/v1/instructor/classrooms/{classr<br>oomId}/interns|Owning Instructor|Read class roster and progress.|
|POST<br>/api/v1/instructor/classrooms/{classr<br>oomId}/requirements|Owning Instructor|Create requirement.|
|GET /api/v1/intern/requirements|Enrolled Intern|List current classroom<br>requirements.|
|POST<br>/api/v1/requirements/{requirementI<br>d}/submissions|Enrolled Intern|Submit requirement files and<br>comment.|
|GET<br>/api/v1/instructor/requirements/{re<br>quirementId}/submissions|Owning Instructor|Review submissions.|
|POST<br>/api/v1/submissions/{submissionId}/<br>review|Owning Instructor|Accept or request revision with<br>feedback.|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 70 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **V1.7 BASELINE  |  V1.8 AMENDMENT: R9 (takes precedence)** 

|**METHOD + PATH**|**ACCESS**|**PURPOSE**|
|---|---|---|
|POST<br>/api/v1/instructor/classrooms/{classr<br>oomId}/announcements|Owning Instructor|Create announcement.|
|GET /api/v1/intern/announcements|Enrolled Intern|Read active class announcements.|
|GET /api/v1/intern/dashboard|Intern|Return the authenticated Intern’s<br>rendered-hour summary, recent<br>DTR, reports, announcements, and<br>due-soon requirements.|
|GET /api/v1/instructor/dashboard|Instructor|Return KPI aggregates, currently<br>timed-in Interns, and managed<br>classrooms for the authenticated<br>Instructor only.|



###### **8.5 Accomplishment, progress, and evaluation endpoints** 

|**METHOD + PATH**|**ACCESS**|**PURPOSE**|
|---|---|---|
|GET<br>/api/v1/intern/accomplishments/cale<br>ndar?month=YYYY-MM|Intern|Return calendar cells and derived<br>legend status.|
|POST<br>/api/v1/intern/accomplishments|Intern|Create daily report tied to<br>completed DTR.|
|PATCH<br>/api/v1/intern/accomplishments/{re<br>portId}|Owning Intern|Edit allowed draft/revision report.|
|POST<br>/api/v1/intern/accomplishments/{re<br>portId}/submit|Owning Intern|Submit daily report.|
|GET<br>/api/v1/instructor/classrooms/{classr<br>oomId}/accomplishments|Owning Instructor|Review daily reports for class.|
|POST /api/v1/intern/weekly-<br>reports/generate|Intern|Generate weekly report PDF<br>snapshot.|
|POST /api/v1/intern/weekly-<br>reports/{weeklyReportId}/submit|Owning Intern|Submit weekly report.|
|POST<br>/api/v1/weekly-reports/{weeklyRepo<br>rtId}/review|Owning Instructor|Approve or request revision with<br>feedback.|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 71 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **V1.7 BASELINE  |  V1.8 AMENDMENT: R9 (takes precedence)** 

|**METHOD + PATH**|**ACCESS**|**PURPOSE**|
|---|---|---|
|GET /api/v1/intern/progress|Intern|Read totals and progress data.|
|GET<br>/api/v1/intern/progress/export.pdf|Intern|Generate/download PDF DTR report.|
|GET<br>/api/v1/instructor/classrooms/{classr<br>oomId}/evaluations|Owning Instructor|List grades/evaluations.|
|POST<br>/api/v1/instructor/classrooms/{classr<br>oomId}/interns/{internUserId}/<br>evaluation|Owning Instructor|Create evaluation; server rechecks<br>hours gate.|
|PATCH<br>/api/v1/evaluations/{evaluationId}|Owning Instructor|Update evaluation with audit trail.|



###### **8.6 File upload endpoints** 

|**METHOD + PATH**|**ACCESS**|**PURPOSE**|
|---|---|---|
|POST /api/v1/files/upload-intents|Authenticated|Authorize a specific upload and<br>return a short-lived signed upload<br>URL.|
|POST /api/v1/files/complete|Authenticated|Verify object metadata and create<br>file asset record.|
|GET /api/v1/files/{fileId}/download|Authorized owner/class member|Issue short-lived authorized<br>download or stream private file.|
|DELETE /api/v1/files/{fileId}|Authorized owner / policy|Mark file for deletion when not<br>referenced by submitted evidence.|



###### **8.7 Pagination, filtering, and caching** 

- Use `page` and `pageSize` for simple small lists; cap `pageSize` server-side. Instructor Currently Timed In uses 5 rows per page. Use cursor pagination for long attendance/report history if offset becomes slow. 

- Allow-list sort fields. Never interpolate arbitrary sort names or filters into SQL. 

- Private responses use `Cache-Control: no-store` unless a reviewed cache policy explicitly permits caching. 

- Return `meta.pagination` with page, pageSize, total, and totalPages where applicable. 

- Cache public weather data and static public content only; do not cache intern-specific or instructor-specific data in a shared cache. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 72 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **9. Frontend architecture and standards** 

###### **9.1 Framework and rendering** 

- Use Next.js App Router with TypeScript. Use Server Components by default for pages and layouts. 

- Use Client Components only when interaction requires event handlers, browser APIs, live clock updates, calendar controls, dialogs, file pickers, or local form state. 

- Keep database clients, JWT signing keys, Resend, OAuth secrets, and object-storage credentials in server-only modules. 

- Do not import server modules into Client Components. Share only DTO types and validation-safe types across the boundary. 

- Use route groups for `(public)`, `(intern)`, and `(instructor)` without changing URL paths. 

###### **9.2 File and component naming** 

|**ITEM**|**STANDARD**|**EXAMPLE**|
|---|---|---|
|React component files|PascalCase `.tsx`|`InternDashboard.tsx`,<br>`DtrHistoryTable.tsx`|
|Component names|Match the file name|`function InternDashboard()`|
|Non-component modules|camelCase `.ts`|`attendanceApi.ts`, `formatDate.ts`|
|Folders and route segments|lowercase kebab-case|`accomplishment-reports/`,<br>`classroom-settings/`|
|Types and interfaces|PascalCase|`InternProfileDto`,<br>`CreateReportInput`|
|Constants/enums|PascalCase enum;<br>UPPER_SNAKE_CASE constants|`AttendanceStatus`,<br>`MAX_UPLOAD_BYTES`|
|CSS / styling|Use existing project styling<br>convention; avoid duplicate styling<br>systems|One shared button style, not page-<br>specific copies.|
|Tests|Mirror feature/module name|`attendanceService.test.ts`,<br>`DtrPage.test.tsx`|



###### **9.3 Reusable UI standards** 

- Build shared UI primitives first: Button, Input, Select, Textarea, Dialog, Modal, Card, Table, Pagination, StatusBadge, FileUpload, Calendar, Skeleton, EmptyState, ErrorState, ConfirmDialog, Toast. 

- Use a single EmptyState component with title, explanation, optional icon, and one primary action. Empty states must explain what is missing and how to create the first record. 

- Use consistent status labels and visual colors for DTR, report, correction, and requirement statuses. Do not derive status from color alone; include text. 

- Tables require loading, empty, error, pagination, and mobile overflow behavior. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 73 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **V1.7 BASELINE  |  V1.8 AMENDMENT: R10 (takes precedence)** 

- Forms show field-level validation errors and disable duplicate submits while pending. Keep confirmation for irreversible or review actions. 

- All interactive controls must support keyboard focus, meaningful labels, and readable contrast. 

###### **9.4 Data-fetching standards** 

- Server Components call the service/DAL directly for initial page data. Client Components call typed API wrappers that target Route Handlers. 

- Do not make a client-side request to a public API merely to obtain data the server already has while rendering the same page. 

- Keep request/response DTOs separate from Drizzle schema/table types. 

- Display timestamps in the configured campus timezone. Treat API timestamps as ISO 8601 with timezone. 

- Use optimistic updates only for low-risk UI state. Attendance, report submission, correction approval, and grading require server confirmation. 

###### **9.5 Empty-state specification by page** 

|**PAGE**|**EMPTY STATE REQUIRED**|
|---|---|
|Intern Dashboard|Each widget has its own empty state: no class, no DTR,<br>no reports, no announcements, no due-soon tasks.|
|My Class|No membership: show classroom-code form and join<br>instructions; no data inside individual tabs gets its own<br>empty state.|
|DTR|No class: show join-class message; no attendance: show<br>no records; no correction requests: show no pending<br>requests.|
|Accomplishment Reports|No class: join class; no DTR: show no eligible dates; no<br>weekly reports: show create/generate guidance.|
|Requirements|No class: join class; no requirements: instructor has not<br>posted requirements; no template: omit download<br>action.|
|Progress|No class/no DTR: explain that records will appear after<br>attendance is recorded; disable PDF export.|
|Instructor Dashboard|No classrooms: create first classroom; no currently<br>timed-in: show none currently timed in; no pending<br>actions: show no pending reviews.|
|Instructor Classrooms|No classrooms: show create classroom action; empty<br>roster: show share invitation-code instructions.|
|Instructor Requirements|No submissions: show no submissions yet.|
|Instructor Corrections|No pending corrections: show no requests awaiting<br>review.|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 74 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

**V1.7 BASELINE  |  V1.8 AMENDMENT: R10 (takes precedence)** 

**PAGE EMPTY STATE REQUIRED** No eligible interns: display target-hours requirement Grades & Evaluation and each intern’s remaining hours. 

###### **10. Backend architecture and standards** 

###### **10.1 Route Handler rules** 

- Use Next.js App Router Route Handlers under `src/app/api/v1/**/route.ts`. 

- Route Handler responsibilities: parse request, authenticate, validate, call service, map response, attach request ID/security headers. 

- Use Zod (or one selected schema library) for body, query, and path validation. Validation must happen on the server even when the frontend also validates. 

- Keep handlers thin. Business rules belong in application services; database queries belong behind the DAL/repository boundary. 

- Return correct HTTP status codes: 200/201 success, 204 no content, 400 invalid request, 401 unauthenticated, 403 unauthorized, 404 not found, 409 business conflict, 422 semantic validation when useful, 429 rate limit, 500 unexpected. 

- Do not return raw ORM objects; map to explicit DTOs. 

###### **10.2 Service-layer rules** 

- One service function per meaningful business action, not one generic service for an entire page. 

- Service functions take typed, validated input and an explicit authenticated actor context. 

- Service functions own policy checks such as weekday eligibility, one-DTR-per-day, one-report-per-DTR, targethours gate, deadline, and status transitions. 

- Use D1 batch() for supported multi-row atomic workflows. Protect concurrency with UNIQUE/CHECK constraints and conditional updates such as WHERE status = 'PENDING'; do not assume SELECT FOR UPDATE or PostgreSQL row-lock semantics. 

- Services must be idempotent where clients may retry (upload completion, email retries, scheduled reminders, submission requests). 

- Throw typed domain errors; convert them to stable API error codes at the transport layer. 

###### **10.3 DAL and repository rules** 

- Use a centralized DAL to resolve session, role, and ownership for protected reads. 

- Mark sensitive server modules with `server-only` where supported so they cannot be accidentally imported into the client bundle. 

- Select only fields the caller needs. Use DTO mapping to prevent accidental exposure. 

- Scope queries in SQL/ORM itself (e.g. where instructorUserId = actor.id), not by fetching a broad result and filtering after. 

- Use D1 batch() where multiple statements must commit or roll back together for attendance, user creation, correction approval, report submission, and evaluation. 

- Keep reviewed SQL migrations in source control. Generate with Drizzle Kit or Wrangler, inspect the SQL, and apply with Wrangler D1 migrations; never reset or push schema changes directly to production. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 75 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

**V1.7 BASELINE  |  V1.8 AMENDMENT: R10 (takes precedence)** 

###### **10.4 Backend naming and file standards** 

|**ITEM**|**STANDARD**|**EXAMPLE**|
|---|---|---|
|Route files|`route.ts` in resource folder|`app/api/v1/attendance/<br>[attendanceId]/correction-requests/<br>route.ts`|
|Service modules|camelCase by domain|`attendanceService.ts`,<br>`classroomService.ts`|
|Functions|verb + subject|`createInternAccount()`,<br>`approveDtrCorrection()`|
|Database tables|plural snake_case|`attendance_records`,<br>`weekly_report_items`|
|Database columns|snake_case|`attendance_date`, `target_minutes`|
|Foreign keys|referenced singular concept + `_id`|`classroom_id`, `intern_user_id`|
|API paths|plural kebab-case resource paths|`/api/v1/weekly-reports`|
|JSON fields|camelCase|`timeInAt`, `renderedHours`,<br>`internCode`|
|Enums|UPPER_SNAKE_CASE values|`NEEDS_REVISION`,<br>`CORRECTION_PENDING`|



###### **10.5 Validation matrix** 

|**WORKFLOW**|**SERVER VALIDATION**|
|---|---|
|Intern registration|Name lengths, normalized valid email, password policy,<br>confirm password match, role fixed to INTERN, email<br>uniqueness, intern ID generation.|
|Instructor onboarding|Allow-listed INSTRUCTOR role selected at public signup,<br>valid name/email/password, normalized email<br>uniqueness, email-verification policy, immutable role;<br>no invitation or approval check.|
|QDTR|Five numeric ID characters, second-factor challenge,<br>challenge not expired/used, active membership,<br>campus weekday, allowed action state.|
|Join classroom|Authenticated INTERN, valid non-expired code,<br>classroom active, no duplicate membership, one active<br>membership v1.|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 76 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

|**WORKFLOW**|**SERVER VALIDATION**|
|---|---|
|Daily report|Report belongs to caller, DTR closed, report date<br>derived from DTR, title/activities valid, one per DTR, file<br>authorization.|
|Weekly report|Week belongs to membership, local week boundaries,<br>daily report ownership, report snapshot integrity, no<br>duplicate week.|
|Requirement submission|Requirement belongs to caller’s active class, deadline<br>policy, file ownership/scan/size/MIME, valid status<br>transition.|
|Correction approval|Instructor owns the class, request is still PENDING,<br>requested times are valid, and the D1 update uses a<br>conditional state transition; no PostgreSQL row lock<br>semantics.|
|Evaluation|Instructor owns class, intern is enrolled, accepted hours<br>>= target, grade scale valid.|
|Account changes|Authenticated owner, recent reauthentication/OTP,<br>email uniqueness, challenge unexpired and unused.|



###### **11. Security and privacy architecture** 

###### **11.1 JWT session design** 

###### Required implementation pattern 

JWT is a signed session credential, not a replacement for authorization. Store it only in a server-set cookie with HttpOnly, Secure (production), SameSite=Lax or Strict, Path=/, and an explicit expiry. Never store JWTs in localStorage or sessionStorage. 

- Use a reviewed JWT library (e.g. `jose`) or an established auth library; do not write cryptography manually. 

- JWT claims should be minimal: `sub` user ID, `sid` session ID, `jti`, `iss`, `aud`, `iat`, `exp`, and optionally role for fast routing. The database remains authoritative for current role/status. 

- Recommended token lifetime: short rolling lifetime (for example 15-30 minutes) with an absolute session lifetime configured by the application. Align cookie expiry and database session expiry. 

- Keep an `auth_sessions` row with hashed token identifier/verifier, user ID, issued/last-seen/expiry/revocation fields. Check that session is active for protected operations. 

- Rotate session after login, password reset, email change, privilege change, and other sensitive reauthentication events. 

- Logout revokes the database session and expires the cookie; deleting only the browser cookie is insufficient to invalidate a copied token. 

- All production traffic uses HTTPS. Use HSTS once the production domain is stable. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 77 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **11.2 Password and OTP rules** 

|**CONTROL**|**STANDARD**|
|---|---|
|Password storage|Argon2id or a maintained password-hashing library<br>with safe parameters; never plaintext or reversible<br>encryption.|
|Password policy|Require a reasonable minimum length and block<br>common/compromised passwords. Do not rely on<br>obscure composition rules alone.|
|OTP size and expiry|Use 8 digits where usability permits; expire in 10<br>minutes; one-time use.|
|OTP storage|Store HMAC/hash using a server-only pepper/key;<br>never log or store raw OTP.|
|OTP limits|Maximum 5 attempts per challenge, resend cooldown<br>(e.g. 60 seconds), and hourly/IP/account rate limits.<br>Tune with real abuse testing.|
|Reset response|Generic “If an account exists, we sent instructions”<br>response to avoid account enumeration.|
|After reset|Consume challenge, update password, revoke existing<br>sessions, and notify account owner via email.|



###### **11.3 Google OAuth rules** 

- Use the official Google OAuth flow through an established integration. Validate state/nonce and callback URL. 

- Only accept provider email as verified when Google reports it verified. 

- Google OAuth must follow the same public role-selection rule as password registration for a new account. It must not allow an existing account to switch between INTERN and INSTRUCTOR. 

- Do not automatically merge separate accounts solely because email strings match; require an authenticated account-link flow. 

- Request only the scopes needed for sign-in. Do not request access to Gmail, Drive, or unrelated Google data. 

###### **11.4 File security** 

- Allow-list extensions and MIME types per upload category; verify actual file signature where possible. 

- Set maximum file size and maximum number of files; configure values with the school before launch. 

- Upload to private storage using short-lived signed URLs and unpredictable object keys. 

- Check object owner, storage key prefix, size, MIME, and checksum on completion; do not trust filename or client MIME alone. 

- Scan files for malware when the selected storage/platform supports it; quarantine unscanned or failed files. 

- Serve downloads only after authorization and with a short-lived signed URL or server stream; set safe contentdisposition and content-type. 

- Do not use user-provided file names as storage paths. Store sanitized display names separately. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 78 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **V1.7 BASELINE  |  V1.8 AMENDMENT: R10 (takes precedence)** 

###### **11.5 Web application controls** 

- Protect against CSRF for cookie-authenticated mutations using SameSite cookie settings plus Origin/Referer checks or a CSRF token strategy. 

- Escape user content by default; sanitize allowed rich text. 

- Use parameterized queries/ORM; never concatenate user input into SQL. 

- Rate-limit login, OTP, public QDTR, classroom-code checks, file upload intent, and expensive PDF generation. 

- Use security headers including Content-Security-Policy, X-Content-Type-Options, Referrer-Policy, and frameancestors policy. 

- Log security-relevant outcomes but mask emails/IDs where practical and never log passwords, OTP values, JWTs, signed file URLs, or secrets. 

- Return 404 for resources that do not belong to a user when revealing existence would create an IDOR leak. 

###### **11.6 Audit and privacy** 

- Audit account changes, classroom ownership/settings, invite-code rotation, attendance creation/time-out, DTR correction decisions, requirement reviews, report submission/review, and evaluations. 

- Audit records identify actor, action, entity, timestamp, request ID, and minimal metadata. 

- Define retention and deletion policy for user profiles, attendance evidence, uploaded reports, and audit logs with the school before production. 

- Do not delete required OJT evidence when a classroom is archived. Use retention-aware soft archive and controlled export/deletion workflows. 

###### **12. Integrations and supporting services** 

###### **12.1 Resend email service** 

- Initialize Resend once in a server-only integration module; API key is an environment secret. 

- Centralize email templates: registration verification, OTP/password reset, email change confirmation, welcome, requirement due soon, announcement, correction outcome, report feedback, and evaluation notification. 

- Email delivery failure must not silently lose a critical state change. Store an email delivery log and retry transient provider failures through an idempotent outbox/scheduled process. 

- Verify sending domain before production; define a stable From address and Reply-To. 

- Never include raw OTPs in logs, analytics, or error payloads. 

###### **12.2 Weather provider** 

- Weather is presentation-only context on QDTR and is not used to accept, reject, or prove attendance. 

- Read location from a configured campus setting; do not require user geolocation. 

- Call weather API from server adapter, cache for 10-30 minutes, and return a minimal DTO. 

- If provider is unavailable or rate-limited, show a neutral fallback background. Attendance continues normally. 

###### **12.3 Object storage** 

- Use a private Cloudflare R2 bucket for file bytes. R2 is private by default; do not enable public bucket access for student submissions or OJT evidence. 

- Use separate prefixes/categories for profile images, classroom images, templates, submissions, daily report attachments, weekly PDFs, and progress exports. 

- Keep object keys opaque; do not expose bucket internals in public DTOs. 

- Set lifecycle policies for temporary exports and abandoned upload intents. Retain submitted evidence according to school policy. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 79 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **12.4 Scheduled jobs and reminders** 

|**JOB**|**SCHEDULE / TRIGGER**|**BEHAVIOR**|
|---|---|---|
|Due-soon reminders|Daily at campus morning time|Find requirements whose deadline<br>falls within configured reminder<br>window; create notification/email<br>once per user/requirement/window.|
|Pending correction reminders|Daily or configured cadence|Notify instructor of pending<br>requests; avoid sending repeat<br>emails for already-notified records.|
|Report feedback notification|On instructor review|Notify intern when daily/weekly<br>report is approved or needs<br>revision.|
|OTP cleanup|Hourly|Delete or mark expired challenges<br>after retention window; do not log<br>OTP values.|
|Session cleanup|Daily|Mark expired sessions and remove<br>old revoked rows according to<br>retention policy.|
|Email retry|Every few minutes|Retry transient failed email delivery<br>using idempotency key; cap<br>attempts and surface terminal<br>failures.|
|Abandoned file cleanup|Daily|Remove unreferenced, expired<br>upload objects after grace period.|



_Use Cloudflare Cron Triggers and a Worker scheduled() handler for reminders, email retries, expiry cleanup, and maintenance. Cron schedules execute in UTC; jobs must be idempotent and must not depend on a browser being open._ 

###### **13. Deployment and environment architecture** 

###### **13.1 Environment progression** 

|**ENVIRONMENT**|**PURPOSE**|**RULES**|
|---|---|---|
|Local development|Developer machine with Wrangler<br>local D1 state and local R2<br>simulation.|Use `.dev.vars` / local-only secrets<br>and local bindings; use local D1 and<br>R2 emulation. Never point local<br>development at production D1/R2 or<br>copy production data into<br>unprotected local files.|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 80 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

|**ENVIRONMENT**|**PURPOSE**|**RULES**|
|---|---|---|
|Staging|Separate staging D1 database, R2<br>bucket, Worker environment, email<br>sender, OAuth callback, and JWT<br>secrets.|Run reviewed migrations and<br>feature smoke tests before<br>promoting to production.|
|Production|Cloudflare Workers + production D1<br>+ private R2.|HTTPS only, least-privilege secrets,<br>D1 recovery/export plan, R2<br>lifecycle/versioning decision,<br>alerting, verified Resend sender,<br>and reviewed migration process.|



###### **13.2 Environment variables** 

# App NODE_ENV= NEXT_PUBLIC_APP_URL= APP_TIMEZONE=Asia/Manila 

# Cloudflare D1 (database is a Worker binding, not a connection URL) D1_DATABASE_NAME=ternskool-dev   # project metadata; D1 is attached as a Worker binding named DB # No DATABASE_URL or PostgreSQL connection pool is used by the Worker 

# Auth / JWT AUTH_SECRET= JWT_ISSUER= JWT_AUDIENCE= GOOGLE_CLIENT_ID= GOOGLE_CLIENT_SECRET= GOOGLE_CALLBACK_URL= # Resend RESEND_API_KEY= EMAIL_FROM= # Cloudflare R2 binding (configured in Worker project config; not exposed to browser) R2_BUCKET_NAME=ternskool-files-dev # R2 binding name, e.g. FILES; actual binding is injected by the Worker runtime # Use separate dev / staging / production buckets # No R2 access key is needed for in-Worker R2 binding operations # Use scoped S3 credentials only for a separate signed-URL integration, if adopted # Weather / Worker Cron Triggers WEATHER_API_BASE_URL= WEATHER_API_KEY=            # only if selected provider needs a key CRON_JOB_SECRET=              # only for any external webhook-triggered job; Cron Triggers use Worker scheduling # Optional caching / monitoring # Do not add Redis by default; use D1 for durable app records and optional Worker/KV caching only for non-sensitive data ERROR_TRACKING_DSN= 

Only variables prefixed with `NEXT_PUBLIC_` may be included in the browser bundle, and only when the value is intentionally public. Never prefix secrets with `NEXT_PUBLIC_`. 

###### **13.3 Release and database migration flow** 

**1.** Merge reviewed code to the release branch. 

**2.** CI runs lint, type-check, unit tests, integration tests, and production build. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 81 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **V1.7 BASELINE  |  V1.8 AMENDMENT: R11 (takes precedence)** 

3. Confirm a current D1 Time Travel recovery point or export before risky migrations; confirm R2 evidenceretention/versioning policy as well. 

4. Apply reviewed SQL migrations to the target D1 database with `wrangler d1 migrations apply <database-name> -- remote`; never use a local reset or development database against production. 

5. Deploy the Next.js-on-Workers application using the selected adapter CLI (vinext `cf deploy` when applicable); verify health, auth, D1, Resend, private R2 upload/download, QDTR, Cron Triggers, and PDF export. 

**6.** Monitor errors and query performance. Roll back application code when safe; apply forward database fixes when a migration cannot be reversed without data loss. 

###### **13.4 Backup and recovery** 

- Use D1 Time Travel and/or regular SQL exports according to the selected Cloudflare plan; test point-in-time restore/export recovery in a non-production environment. 

- Define recovery point objective (RPO) and recovery time objective (RTO) with the school; document owner and escalation path. 

- Back up object storage or enable versioning/lifecycle protection for submitted OJT evidence. Database backup without corresponding file backup is incomplete. 

- Keep migration files and deployment configuration in version control. 

- Run a restore drill before the system is used for an official OJT term. 

###### **14. Sequential issue order and completion gate** 

The detailed implementation backlog is in Section 5. Complete each backend issue before its matching frontend issue, then proceed to the next pair. The order is BE-01 -> FE-01 -> BE-02 -> FE-02 and continues through BE-24 -> FE-24. There are no separate page-by-page module phases; each pair delivers one coherent business workflow across the Worker/D1 contract and the user interface. 

###### **Pair completion rule** 

- Backend issue completion requires the D1 migration/schema changes (when needed), Worker endpoints/services, server-side validation, role and ownership checks, safe response DTOs, and focused tests to pass. 

- Frontend issue completion requires integration with the matching real backend contract, accessible responsive UI, loading/empty/error/success states, and relevant browser tests. 

- A pair is complete only after the integration flow works end-to-end and both issue Done When lists are verified. 

- A later pair may be started only when its Depends on items are complete or an explicit interface contract has been agreed and recorded. Do not silently mock a missing dependency. 

- The final pair includes production deployment, smoke tests, recovery/monitoring verification, user guides, developer runbooks, and project handover. 

###### **15. Testing and acceptance checklist** 

###### **15.1 Critical business-rule tests** 

|**AREA**|**MUST-PASS TESTS**|
|---|---|
||Always exactly 5 numeric characters; uniqueness|
|Intern ID|under concurrent account creation; leading zero|
||retained; immutable to user.|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 82 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

**V1.7 BASELINE  |  V1.8 AMENDMENT: R11 (takes precedence)** 

|**AREA**|**MUST-PASS TESTS**|
|---|---|
|Role security|Intern cannot access instructor API; Instructor cannot<br>access another instructor’s classroom; public caller<br>cannot access private data.|
|QDTR|Valid weekday time-in succeeds; weekend rejected; ID-<br>only is insufficient; duplicate time-in rejected; time-out<br>without open entry rejected; challenge replay rejected.|
|Time calculation|Server time is authoritative; incomplete rows excluded;<br>accepted corrections change effective duration;<br>timezone display consistent.|
|Class membership|Invalid code rejected; duplicate join rejected; archived<br>class cannot be joined; intern sees only enrolled class<br>records.|
|Daily reports|No DTR date cannot be selected; report linked to correct<br>DTR; one report per DTR; revision/resubmission<br>preserves history.|
|Weekly reports|Monday-Sunday boundaries correct; PDF contains<br>expected source records; duplicate weekly report<br>prevented; snapshot versions retained.|
|Requirements/files|Unauthorized download denied; bad MIME/oversize<br>rejected; expired URLs fail; submission status and<br>feedback visible to correct parties.|
|Corrections|Pending request preserves original; only owner<br>instructor can review; duplicate review rejected;<br>approval is atomic.|
|Evaluation|Target-hours gate checked server-side; exact target<br>qualifies; below target rejected; only class owner can<br>evaluate.|
|OTP/session|OTP expires and is single-use; attempts limited; reset<br>revokes sessions; logout invalidates session; no token in<br>localStorage.|
|Email/notifications|Provider failures are logged and retried safely;<br>duplicate scheduler execution does not duplicate<br>notices.|



###### **15.2 Test layers** 

>  Unit tests: pure business rules, date/time helpers, validators, ID generator, progress calculation, report grouping, status transitions. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 83 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **V1.7 BASELINE  |  V1.8 AMENDMENT: R11 (takes precedence)** 

- Integration tests: Worker + D1 batch/constraint behavior, D1 migrations, file metadata/R2 authorization, Resend adapter mocks, Google OAuth callback handling. 

- API tests: status codes, schema validation, authorization, role boundaries, rate-limit responses, stable DTOs. 

- End-to-end tests: real browser flows for intern registration, instructor setup, classroom join, QDTR, report upload, correction, and evaluation. 

- Manual UAT: intern workflow and instructor workflow with representative school staff. 

###### **15.3 Definition of done for every issue** 

- Frontend page and backend service/API both complete; no mock-only behavior in the accepted feature. 

- Loading, empty, error, disabled, success, and unauthorized states are implemented as applicable. 

- Server validation and permission tests cover all mutations and reads. 

- Database migration and indexes are committed; test data/seed changes are controlled. 

- Audit events exist for sensitive changes. 

- Responsive and keyboard interaction checks are complete. 

- Module README or inline developer note explains the key flow, endpoints, and data ownership. 

###### **16. Risks, unresolved decisions, and launch checklist** 

###### **16.1 Risks to manage** 

|**RISK**|**IMPACT**|**MITIGATION**|
|---|---|---|
|ID-only QDTR misuse|Someone may record attendance for<br>another intern.|Require second factor/QR challenge,<br>rate limits, one-use action token,<br>and audit trail.|
|Ambiguous class membership|Attendance may be assigned to the<br>wrong classroom.|Enforce one active membership for<br>attendance in v1; require explicit<br>future design for multi-class<br>support.|
|Incorrect time calculation|Progress and evaluation become<br>unreliable.|Server-authoritative time, timezone<br>rules, one calculation service, UTC<br>storage, automated edge-case tests.|
|Uncontrolled file uploads|Malware, oversized objects,<br>unauthorized access.|Private storage, allow-list, size<br>limits, ownership checks,<br>scanning/quarantine, expiring<br>signed URLs.|
|Email delivery delay/failure|OTP and feedback notices may not<br>arrive.|Generic retry/outbox process,<br>delivery log, provider monitoring,<br>support fallback.|
|Target-hours changes after<br>evaluation|Historical outcome may become<br>confusing.|Define policy before launch; audit<br>target changes and preserve<br>evaluation snapshot/basis.|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 84 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **V1.7 BASELINE  |  V1.8 AMENDMENT: R11 (takes precedence)** 

|**RISK**|**IMPACT**|**MITIGATION**|
|---|---|---|
|Data loss across DB and file storage|Submissions/PDFs may become<br>detached.|Back up both, store immutable<br>object keys/checksums, periodic<br>orphan reconciliation and restore<br>tests.|
|Privacy leakage through broad<br>queries|Intern data can be exposed across<br>classes.|DAL ownership scoping, DTO allow-<br>list, 404 policy, automated IDOR<br>tests.|



###### **16.2 Decisions that need stakeholder confirmation** 

- Instructor registration is public and creates the selected Instructor account immediately; no invitation or manual approval is required. Role changes after account creation are prohibited. 

- Whether one active classroom per intern is acceptable for v1. 

- Campus timezone and official rules for attendance rounding, grace periods, correction windows, and missed time-out. 

- Whether rendered hours count immediately after time-out or only after instructor verification. This blueprint counts complete entries automatically and preserves correction review history. 

- Whether target-hour changes apply to already evaluated interns and how that is shown. 

- Grading scale and exact evaluation rubric. 

- File types and maximum file sizes; whether PDF is required for weekly report only or other deliverables. 

- Retention period and policy for attendance records, uploaded files, audit logs, and inactive accounts. 

###### **16.3 Production launch checklist** 

- Domain and HTTPS configured; HSTS enabled after validation. 

- Production database provisioned, encrypted/backed up, and restore-tested. 

- Migration history reviewed and applied. 

- JWT signing secret and all API keys stored in protected environment configuration. 

- Google OAuth production callback configured and tested. 

- Resend sender domain verified; OTP and notification templates tested. 

- Private object storage access policy tested; no public bucket exposure. 

- QDTR second factor, weekend restriction, rate limits, and challenge replay protections tested. 

- Instructor onboarding and first classroom creation procedure documented. 

- Monitoring, error alerts, email delivery alerts, and support contact are configured. 

- Intern/instructor quick-start guides and data-retention notice are ready. 

###### **17. Technical references** 

The architecture recommendations below follow the official framework/provider documentation and security guidance current at the time this document was prepared (12 November 2026). Confirm exact package versions during implementation; lock dependencies and review release notes before upgrading. 

|**REFERENCE**|**URL**|**USED FOR**|
|---|---|---|
|Next.js App Router|https://nextjs.org/docs/app|App Router structure, layouts,<br>Server Components, and routing.|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 85 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

|**REFERENCE**<br>Next.js Authentication Guide|**URL**<br>https://nextjs.org/docs/app/guides/<br>authentication|**USED FOR**<br>Authentication, session<br>management, cookies,<br>authorization, DAL, and DTO<br>guidance.|
|---|---|---|
|Next.js Route Handlers|https://nextjs.org/docs/app/getting-<br>started/route-handlers|Route Handler conventions and<br>supported HTTP methods.|
|Next.js Data Security|https://nextjs.org/docs/app/guides/<br>data-security|Server Actions security,<br>authorization, DAL isolation, and<br>safe server/client boundaries.|
|Next.js Server and Client<br>Components|https://nextjs.org/docs/app/getting-<br>started/server-and-client-<br>components|Choosing Server Components and<br>Client Components.|
|Auth.js Google Provider|https://authjs.dev/getting-started/<br>providers/google|Google OAuth provider<br>configuration and callback<br>conventions.|
|Resend - Next.js|https://resend.com/nextjs|Resend integration with Next.js App<br>Router and server-side email<br>sending.|
|OWASP Session Management Cheat<br>Sheet|https://cheatsheetseries.owasp.org/<br>cheatsheets/<br>Session_Management_Cheat_Sheet.h<br>tml|Cookie protections, secure session<br>lifecycle, session revocation, and<br>token storage guidance.|
|OWASP Multifactor Authentication<br>Cheat Sheet|https://cheatsheetseries.owasp.org/<br>cheatsheets/<br>Multifactor_Authentication_Cheat_S<br>heet.html|OTP expiry, single-use handling,<br>attempt limits, and secure OTP<br>storage.|
|Cloudflare D1 constraints|https://developers.cloudflare.com/<br>d1/sql-api/sql-statements/|SQLite-compatible constraints, SQL<br>statements, and supported D1 SQL<br>features.|
|Drizzle ORM - Cloudflare D1|https://orm.drizzle.team/docs/<br>sqlite/connect-cloudflare-d1|Drizzle ORM D1 driver, SQLite<br>dialect, and Worker binding usage.|
|Cloudflare D1 migrations|https://developers.cloudflare.com/<br>d1/reference/migrations/|Reviewed SQL migration generation<br>and Wrangler migration<br>deployment.|
|Cloudflare Workers - Next.js / vinext|https://developers.cloudflare.com/<br>workers/framework-guides/web-<br>apps/nextjs/|Current recommended Next.js<br>deployment path on Workers.|
|Cloudflare Workers - OpenNext<br>adapter|https://developers.cloudflare.com/<br>workers/framework-guides/web-|Alternative compatibility path; App<br>Router,Route Handlers,RSC,SSR|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 86 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

|**REFERENCE**|**URL**|**USED FOR**|
|---|---|---|
||apps/opennext/|and streaming feature matrix.|
|Cloudflare D1 overview|https://developers.cloudflare.com/<br>d1/|D1 SQL database overview, SQLite<br>semantics, Time Travel and plan<br>capabilities.|
|Cloudflare D1 Worker API|https://developers.cloudflare.com/<br>d1/worker-api/d1-database/|D1 binding, prepared statements,<br>batch() and transaction semantics.|
|Cloudflare D1 local development|https://developers.cloudflare.com/<br>d1/best-practices/local-<br>development/|Wrangler local D1 state and local<br>Worker testing.|
|Cloudflare D1 limits|https://developers.cloudflare.com/<br>d1/platform/limits/|Current database size, query, row-<br>size, and Time Travel plan limits to<br>recheck before launch.|
|Cloudflare R2 Workers API|https://developers.cloudflare.com/<br>r2/api/workers/workers-api-usage/|R2 binding, object operations, and<br>Worker-side authorization<br>requirements.|
|Cloudflare Workers Cron Triggers|https://developers.cloudflare.com/<br>workers/configuration/cron-<br>triggers/|Scheduled Worker jobs and UTC<br>schedule behavior.|
|Cloudflare Workers Rate Limiting|https://developers.cloudflare.com/<br>workers/runtime-apis/bindings/<br>rate-limit/|Rate-limit binding scope and<br>approximate/location-local<br>enforcement behavior.|



_Note: Use the Cloudflare-recommended vinext path for new Next.js-on-Workers work only after the feature compatibility proof-ofconcept in Appendix C. If a required feature is not compatible, evaluate the documented OpenNext adapter before committing to deployment._ 

###### **Appendix A. Feature-to-issue dependency map** 

|**FEATURE / WORKFLOW**|**DEPENDS ON**|**ISSUE PAIR**|
|---|---|---|
|Application runtime and shell|Cloudflare runtime/adapter proof|BE-01 / FE-01; BE-24 / FE-24|
|D1 schema and data access|Worker runtime and approved data<br>model|BE-02|
|Shared API and UI primitives|Worker foundation and D1 bindings|BE-03 / FE-02 / FE-03|
|Registration and Intern ID|D1 identity schema and API security|BE-04 / FE-04|
|Login, sessions, Google OAuth|Registered user identities|BE-05 / FE-05|
|Email verification and OTP<br>recovery|User identity, Resend configuration|BE-06 / FE-06|
|File uploads and private downloads|D1 metadata, R2 bucket bindings|BE-10 / FE-10|
|Account settings|Identity, OTP, private file service|BE-11 / FE-11|
|Landing page and QDTR entry|Public route shell, weather adapter|BE-14 / FE-14; attendance in BE-13 /<br>FE-13|
|Classroom creation and enrollment|Authentication, Instructor/Intern<br>roles|BE-07 / FE-07|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 87 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

**V1.7 BASELINE  |  V1.8 AMENDMENT: R1, R11 (takes precedence)** 

|**FEATURE / WORKFLOW**|**DEPENDS ON**|**ISSUE PAIR**|
|---|---|---|
|Classroom overview, roster, settings|Classroom membership and<br>attendance query|BE-08 / FE-08|
|Announcements|Classrooms and active membership|BE-09 / FE-09|
|Requirements and submissions|Classrooms and private file storage|BE-12 / FE-12|
|Attendance / QDTR / DTR|Membership and approved second<br>factor|BE-13 / FE-13|
|DTR corrections|Attendance and audit events|BE-15 / FE-15|
|Daily accomplishment reports|Completed DTR and private file<br>service|BE-16 / FE-16|
|Weekly accomplishment reports|Daily report versions and PDF/R2<br>support|BE-17 / FE-17|
|Progress and DTR PDF|Accepted attendance/correction<br>values|BE-18 / FE-18|
|Intern and Instructor dashboards|Classroom, attendance, reports,<br>requirements|BE-19 / FE-19|
|Grades and evaluation|Progress calculation and classroom<br>target|BE-20 / FE-20|
|Notifications and scheduled jobs|Resend outbox and domain events|BE-21 / FE-21|
|Audit and record lifecycle|All sensitive workflows|BE-22 / FE-22|
|Security and quality assurance|All preceding issues|BE-23 / FE-23|
|Staging, production, handover|All previous pairs and acceptance|BE-24 / FE-24|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 88 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **Appendix B. Suggested shared status enums** 

|**DOMAIN**|**SUGGESTED VALUES**|**NOTES**|
|---|---|---|
|User status|PENDING_VERIFICATION, ACTIVE,<br>SUSPENDED, DISABLED|Applies equally to Intern and<br>Instructor. No instructor<br>approval_status field is used.|
|Classroom status|ACTIVE, ARCHIVED|Archived classes are read-only for<br>historical evidence.|
|Membership status|ACTIVE, COMPLETED, LEFT|Only one active membership is the<br>attendance target in v1.|
|Attendance status|OPEN, COMPLETE, FLAGGED|A correction request is tracked<br>separately and does not erase<br>original attendance.|
|Correction status|PENDING, APPROVED, REJECTED|Review is one-time and audited.|
|Daily report status|DRAFT, SUBMITTED, APPROVED,<br>NEEDS_REVISION|Revision/resubmission version<br>retained.|
|Weekly report status|GENERATED, SUBMITTED,<br>APPROVED, NEEDS_REVISION|Generated PDF is a report snapshot.|
|Requirement status|OPEN, CLOSED, ARCHIVED|Late-submission rule is configured<br>explicitly.|
|Submission status|SUBMITTED, ACCEPTED,<br>NEEDS_REVISION|Keep each resubmission version.|
|Evaluation status|DRAFT, PUBLISHED|Published evaluation visible to<br>intern.|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 89 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **Appendix C. Cloudflare Workers + D1 implementation architecture** 

This appendix supersedes any earlier PostgreSQL, Prisma, generic S3, or non-Cloudflare hosting assumptions in this document. The chosen deployment platform is Cloudflare Workers; D1 is the relational database; R2 is the private file store. Next.js remains the application framework, and Resend remains the email provider. 

###### **C.1 Target runtime and component boundaries** 

Recommended v1: deploy the Next.js application to a Cloudflare Worker. The Worker serves the public landing page, Intern and Instructor portals, server-rendered routes, and versioned API Route Handlers under /api/v1. Keep one modular-monolith deployment initially; do not split the API into a separate Worker unless a later operational need justifies the added boundary. 

- Browser: renders the UI and calls same-origin API routes. It never receives D1/R2 bindings, Resend credentials, Google client secret, JWT signing secret, OTP pepper, or private file keys. 

- Next.js-on-Workers runtime: preferred new-project path is vinext, subject to an early compatibility proof-ofconcept. The existing Next.js App Router and page structure should remain the product-facing architecture. 

- Worker application layer: Route Handlers, authentication/session resolution, role and ownership checks, Zod validation, application services, DAL, logging, and integration adapters. 

- D1 binding `DB`: authoritative structured data. Access it only from the Worker environment; create a Drizzle instance from the request-scoped binding. 

- R2 binding `FILES`: file bytes for profile images, class images, templates, submissions, attachments, and generated PDFs. Keep the bucket private and authorize every object read/write in Worker code. 

- Resend: outbound email/OTP via server-side HTTPS calls. Google OAuth and the weather provider are also called server-side. 

- Cron Triggers: scheduled reminders, outbox retries, expiry cleanup, and maintenance. Cron schedules execute in UTC; convert job windows to the configured campus timezone (default Asia/Manila). 

###### **C.2 Cloudflare technology baseline** 

|**AREA**|**SELECTED TECHNOLOGY**|**RULE**|
|---|---|---|
|Frontend + application runtime|Next.js App Router + TypeScript on<br>Cloudflare Workers|Use vinext for a new Workers<br>deployment after compatibility checks.<br>Route Handlers remain the API<br>boundary.|
|Worker deployment|Cloudflare Workers|Use request-scoped environment<br>bindings; pin runtime compatibility date<br>and adapter/tool versions.|
|Relational database|Cloudflare D1|SQLite-compatible SQL, bound as `DB`;<br>no PostgreSQL server, connection pool,<br>DATABASE_URL, or Postgres-only SQL.|
|Database access|Drizzle ORM (`drizzle-orm/d1`) + Drizzle<br>Kit|SQLite dialect; schema in TypeScript;<br>generate and review SQL migrations<br>before applying.|
|File storage|Cloudflare R2|Private bucket bound as `FILES`; D1<br>stores file metadata and ownership only.|
|Email|Resend|Server-side API calls, D1 email<br>outbox/log records, idempotent retries.|
|Authentication|JWT signed with Web Crypto-compatible<br>JOSE tooling|HttpOnly cookie; D1 session record<br>supports revocation and expiry checks.|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 90 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

|**AREA**|**SELECTED TECHNOLOGY**|**RULE**|
|---|---|---|
|Scheduled tasks|Workers Cron Triggers|UTC schedules; jobs are idempotent and<br>safe to retry.|
|Abuse controls|Workers Rate Limiting binding + D1<br>challenge state|The built-in limiter is approximate and<br>location-scoped; enforce OTP attempts<br>and one-use state in D1 as well.|
|Optional cache|Workers Cache API or KV for non-<br>sensitive cache only|Never use cache as the source of truth<br>for sessions, OTPs, attendance,<br>submissions, or grades.|



###### **C.3 D1 schema and SQLite-compatible data types** 

D1 uses SQLite semantics. Keep the existing logical entities and relationships, but use SQLite-compatible types and constraints rather than PostgreSQL-specific column types. The detailed entity list in Section 7 remains the domain model; apply these physical storage mappings: 

|**DOMAIN VALUE**|**D1 STORAGE**|**RULE / EXAMPLE**|
|---|---|---|
|Internal IDs and foreign keys|TEXT|Generate UUID/ULID strings in the<br>Worker. Keep all PK/FK columns<br>consistently TEXT.|
|Five-digit Intern ID|TEXT NOT NULL UNIQUE|Example `04271`; add<br>CHECK(length(intern_code)=5 AND<br>intern_code NOT GLOB '*[^0-9]*'). Never<br>use INTEGER.|
|Role/status/purpose|TEXT + CHECK|Restrict accepted values at the database<br>boundary, for example INTERN /<br>INSTRUCTOR and PENDING / APPROVED<br>/ REJECTED.|
|Boolean flags|INTEGER|Store 0 or 1 with CHECK(column IN (0,1))<br>when useful.|
|Date / week boundaries|TEXT|Store canonical `YYYY-MM-DD` for<br>attendance_date, week_start, and<br>week_end.|
|Timestamps|TEXT|Store ISO 8601 UTC strings (for example<br>`2026-11-12T15:14:31.000Z`); convert to<br>Asia/Manila for display/business-day<br>rules.|
|Hours and durations|INTEGER|Store `target_minutes` and<br>`duration_minutes`, not floating-point<br>hours. Convert to hours for display.|
|JSON metadata|TEXT|Serialize validated JSON only for flexible<br>audit metadata; do not turn relational<br>fields into JSON blobs.|
|Email normalization|TEXT|Persist a normalized email value (trim +<br>lowercase) and enforce UNIQUE on it.|



- Use SQLite/D1-supported foreign keys, unique indexes, check constraints, NOT NULL constraints, and targeted composite indexes. Keep migrations explicit and review generated SQL before applying it. 

- Avoid PostgreSQL-only syntax and assumptions: UUID native type, TIMESTAMPTZ, JSONB, arrays, native enums, SERIAL, ILIKE, SELECT FOR UPDATE, and PostgreSQL row-level locking. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 91 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **V1.7 BASELINE  |  V1.8 AMENDMENT: R2, R5, R10 (takes precedence)** 

- Keep query results small. Add pagination to attendance, submissions, audit history, and notifications. Add indexes for classroom_id/status, membership_id/attendance_date, time_out_at, due dates, and normalized email. 

###### **C.4 D1 access, batch writes, and concurrency rules** 

A Worker obtains D1 from its environment binding, for example `env.DB`. A request-scoped helper can create the Drizzle handle with `drizzle(env.DB)`. Do not create a long-lived network database pool; D1 is a binding, not a connection string. 

// Illustrative server-only helper (adapt to the selected Next.js-on-Workers adapter) import { drizzle } from 'drizzle-orm/d1'; 

export function getDb(env: { DB: D1Database }) { return drizzle(env.DB); } 

- Use prepared/bound statements through Drizzle or the D1 binding; never concatenate untrusted input into SQL. 

- Use `env.DB.batch([...])` for multiple related statements that must commit as one unit. D1 documents that batch statements execute sequentially and transactionally; a failing statement aborts/rolls back the sequence. 

- For a single-row state transition, use a conditional UPDATE (`WHERE id = ? AND status = ?`) and check affectedrow metadata. Treat zero changed rows as a conflict or stale request. 

- Do not rely on PostgreSQL row locks or `SELECT FOR UPDATE`. Design the DTR, correction, and report state machines around unique constraints, conditional updates, idempotency keys, and D1 batch semantics. 

- Keep D1 mutations short. Do not attempt to hold a database transaction open while calling Resend, Google, weather APIs, or writing a large file to R2. Persist state first, then call the provider, and record/retry delivery separately. 

###### **C.5 Five-digit Intern ID and core atomic workflows** 

Intern account creation must allocate the five-digit ID in the Worker, never in the browser. Generate a zero-padded candidate in the range 00001-99999 using a cryptographically secure random source. Insert the user and intern profile in one D1 batch. If the unique intern_code constraint rejects a collision, retry with a new candidate a bounded number of times; do not expose database error details to the client. 

// Pseudocode only: the uniqueness constraint is the final collision guard 

for (let attempt = 0; attempt < MAX_ID_ATTEMPTS; attempt++) { const internCode = generateFiveDigitCode(); 

try { 

await env.DB.batch([ 

env.DB.prepare('INSERT INTO users (...) VALUES (...)').bind(...), 

env.DB.prepare('INSERT INTO intern_profiles (user_id, intern_code, ...) VALUES (?, ?, ...)') .bind(userId, internCode, ...), 

]); 

return internCode; 

} catch (error) { 

if (!isUniqueInternCodeConflict(error) || attempt === MAX_ID_ATTEMPTS - 1) throw error; } 

} 

Other critical operations should follow the same pattern: 

- Time-in: verify the DTR challenge, active membership, and local weekday; insert one attendance row under UNIQUE(membership_id, attendance_date). Reject weekends and duplicate/open records in the Worker service and D1 constraints. 

- Time-out: conditionally close only an OPEN record; calculate duration_minutes server-side; reject repeat timeout or invalid state; record an audit event in the same supported batch when applicable. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 92 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

- Correction approval: conditionally transition a PENDING request; preserve original/requested values; update the effective attendance values and add audit metadata as one D1 batch. 

- Daily report submission: require one closed DTR and unique attendance_id; persist submission/status and audit metadata together. Weekly report snapshots store included daily report IDs and versions. 

- Evaluation: recompute accepted duration_minutes from D1 records at submission time; compare with classroom target_minutes; reject when target not reached. Never trust a dashboard total from the browser. 

###### **C.6 R2 files, email, weather, and scheduled jobs** 

###### **R2 file storage** 

- Create separate R2 buckets for local/development, staging, and production. Bind the selected bucket to the Worker as `FILES` (or the configured binding name). 

- Keep the R2 bucket private. Store only object metadata in D1: owner_user_id, object_key, category, content_type, size_bytes, checksum, scan_status, and created_at. 

- Use unpredictable object keys and server-enforced prefixes by category. Never use a user-supplied filename as the object key. Store the original display name separately. 

- For v1, authorize the upload intent in the Worker and stream acceptable uploads to R2 with strict size/type limits. For larger files, evaluate short-lived presigned upload URLs and verify object ownership, size, checksum, and content type at completion. 

- For downloads, verify role, classroom membership, submission ownership, and file association before streaming the object or issuing a short-lived authorized URL. Do not expose evidence through a public `r2.dev` URL or public bucket domain. 

- Keep a cleanup/reconciliation job for abandoned upload intents and unreferenced objects. Coordinate D1 metadata deletion and R2 deletion with retryable states so a partial failure does not silently lose evidence. 

###### **Resend and outbox** 

- Call Resend from the Worker using a Workers-compatible server-side HTTPS integration. Keep the API key in Worker secrets, never in a `NEXT_PUBLIC_` variable. 

- Write an email-outbox record in D1 when a workflow requires an email. A Cron Trigger processes pending records, sends with idempotency protection, and updates status/attempt metadata. Do not send an OTP in logs or store the raw OTP in D1. 

###### **Weather and Cron Triggers** 

- Call the weather API from a Worker adapter. Cache only non-sensitive weather data (for example through Cache API or KV); weather must never be an attendance proof or gate. 

- Use Cron Triggers for due-soon reminders, pending review reminders, email retries, expired OTP/session cleanup, and orphan-file reconciliation. Cron schedules run in UTC; calculate local business dates in APP_TIMEZONE. 

- Make every scheduled task idempotent, bounded, observable, and safe to run more than once. Record last-run/result metadata and alert on repeated failure. 

###### **C.7 Worker authentication, secrets, and bindings** 

- Issue a signed JWT with a Web Crypto-compatible JOSE implementation. Use Secure, HttpOnly, SameSite=Lax or Strict cookies with explicit expiry; never store bearer tokens in localStorage/sessionStorage. 

- Persist a session record in D1 containing user_id, jti_hash, issued_at, expires_at, revoked_at, and minimal device metadata. Validate the session record on protected requests so logout, password reset, and account compromise can revoke sessions. 

- Use the Worker to complete Google OAuth Authorization Code flow and verify state/nonce. Link by provider subject, not email alone; prevent a Google sign-in from changing INTERN/INSTRUCTOR role. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 93 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

- Keep AUTH_SECRET, OTP_HMAC_SECRET, GOOGLE_CLIENT_SECRET, RESEND_API_KEY, and any webhook secret in Cloudflare Worker secrets. Public app URL, app timezone, and feature flags may be non-secret variables. 

- Use Workers Rate Limiting for coarse edge abuse control, but remember its counts are approximate and location-scoped. Enforce OTP expiry, one-use consumption, max attempts, and challenge/session state in D1. If a strict globally coordinated rate limit becomes necessary, evaluate Durable Objects as a separate feature. 

- Use separate D1 database IDs, R2 bucket names, OAuth callbacks, and secrets for local, staging, and production. Never allow preview deployments to write to production bindings. 

###### **C.8 Worker project configuration and migration workflow** 

A Cloudflare Worker project configuration should declare its compatibility date, D1 binding, R2 binding, and Cron Triggers. Example shape (replace identifiers and schedules with the actual environment-specific values): 

// Illustrative Wrangler JSONC shape for a dedicated Worker configuration { "name": "ternskool-app", "compatibility_date": "YYYY-MM-DD", "d1_databases": [{ "binding": "DB", "database_name": "ternskool-production", "database_id": "<production-d1-id>", "migrations_dir": "migrations" }], "r2_buckets": [{ "binding": "FILES", "bucket_name": "ternskool-files-production" }], "triggers": { "crons": ["0 1 * * *"] } } 

For a vinext project, use the project configuration and CLI generated by `vinext init`; do not blindly copy a Wrangleronly setup if the adapter manages configuration through `cloudflare.config.ts`. Keep the conceptual bindings and environment separation unchanged. 

1. Define D1 schema in the Drizzle SQLite schema module. Generate SQL migration files with Drizzle Kit or create reviewed SQL migrations with Wrangler. 

2. Run migrations against the local D1 emulator and run schema/data tests. Inspect generated SQL for unsupported SQLite/D1 statements. 

3. Apply the same ordered migrations to the staging D1 database using Wrangler. Run smoke tests for login, user creation, class creation, QDTR, uploads, submissions, weekly PDF generation, and email delivery. 

4. Back up/export or verify the recovery point for production D1 before a risky migration. Apply migrations as an explicit release step, then deploy the Worker. 

5. Run production smoke tests and monitor Worker errors, D1 query latency/failures, R2 access errors, Cron failures, and Resend delivery outcomes. 

Illustrative D1 setup and migration commands (run with the Cloudflare account and database name for the target environment): 

npx wrangler d1 create ternskool-dev npx drizzle-kit generate npx wrangler d1 migrations apply ternskool-dev --local npx wrangler d1 migrations apply ternskool-staging --remote npx wrangler d1 migrations apply ternskool-production --remote Illustrative Drizzle Kit generation configuration: 

import { defineConfig } from 'drizzle-kit'; export default defineConfig({ 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 94 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

schema: './src/db/schema.ts', out: './migrations', dialect: 'sqlite', }); 

###### **C.9 Next.js runtime adapter compatibility gate** 

Cloudflare’s current documentation recommends vinext as the default path for new Next.js applications on Workers. vinext preserves common project directories such as app/, pages/, next.config.*, and public/, but reimplements the Next.js API on Vite and feature compatibility must be tested. Treat this as a deployment adapter choice, not a replacement of the product requirements or the chosen application architecture. 

- Task 2 proof-of-concept: create a small branch with the proposed Next.js App Router structure and run `npx vinext check` before building the full portal. 

- Verify the exact features TernSkool needs: Server Components, dynamic App Router pages, Route Handlers, cookies/headers, Google OAuth callback, JWT signing/verification, Resend fetch calls, D1 binding access, R2 upload/download streaming, and PDF generation. 

- Test the actual intern/instructor protected layout, a D1 read/write route, a secure cookie round trip, and a small PDF streamed/stored in R2. 

- If any required feature is not compatible or stable enough, evaluate Cloudflare’s documented OpenNext adapter. Cloudflare documents App Router, Route Handlers, RSC, SSR, and streaming support in OpenNext; note its listed runtime limitations and pin the adapter version. 

- Once selected, pin the adapter and runtime versions. Do not mix vinext and OpenNext deployment instructions in one production pipeline. 

###### **C.10 Updated sequential implementation order** 

|**PAIR**<br>**FEATURE WORK**|**EXIT CRITERIA**||
|---|---|---|
|Pair 01|Runnable application and<br>Cloudflare Worker foundation|BE-01 completes the Worker/D1<br>contract and tests; FE-01 integrates<br>the visible workflow and passes its<br>Done When checks.|
|Pair 02|D1 schema foundation and shared<br>interface primitives|BE-02 completes the Worker/D1<br>contract and tests; FE-02 integrates<br>the visible workflow and passes its<br>Done When checks.|
|Pair 03|Shared API contracts and security<br>foundation|BE-03 completes the Worker/D1<br>contract and tests; FE-03 integrates<br>the visible workflow and passes its<br>Done When checks.|
|Pair 04|Public account registration and five-<br>digit Intern ID|BE-04 completes the Worker/D1<br>contract and tests; FE-04 integrates<br>the visible workflow and passes its<br>Done When checks.|
|Pair 05|Login, JWT sessions, and Google<br>OAuth|BE-05 completes the Worker/D1<br>contract and tests; FE-05 integrates<br>the visible workflow and passes its<br>Done When checks.|
|Pair 06|Email verification, Resend OTP, and<br>password recovery|BE-06 completes the Worker/D1<br>contract and tests; FE-06 integrates<br>the visible workflow and passes its<br>Done When checks.|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 95 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

**V1.7 BASELINE  |  V1.8 AMENDMENT: R1, R11 (takes precedence)** 

|**PAIR**<br>**FEATURE WORK**|**EXIT CRITERIA**||
|---|---|---|
|Pair 07|Classroom creation, invitation<br>codes, and Intern enrollment|BE-07 completes the Worker/D1<br>contract and tests; FE-07 integrates<br>the visible workflow and passes its<br>Done When checks.|
|Pair 08|Classroom information, Intern<br>roster, and classroom settings|BE-08 completes the Worker/D1<br>contract and tests; FE-08 integrates<br>the visible workflow and passes its<br>Done When checks.|
|Pair 09|Classroom announcements|BE-09 completes the Worker/D1<br>contract and tests; FE-09 integrates<br>the visible workflow and passes its<br>Done When checks.|
|Pair 10|Private R2 file storage and reusable<br>uploads|BE-10 completes the Worker/D1<br>contract and tests; FE-10 integrates<br>the visible workflow and passes its<br>Done When checks.|
|Pair 11|Shared profiles and account settings|BE-11 completes the Worker/D1<br>contract and tests; FE-11 integrates<br>the visible workflow and passes its<br>Done When checks.|
|Pair 12|Classroom requirements, templates,<br>and Intern submissions|BE-12 completes the Worker/D1<br>contract and tests; FE-12 integrates<br>the visible workflow and passes its<br>Done When checks.|
|Pair 13|Attendance engine and DTR history|BE-13 completes the Worker/D1<br>contract and tests; FE-13 integrates<br>the visible workflow and passes its<br>Done When checks.|
|Pair 14|Public landing page and QDTR kiosk<br>integration|BE-14 completes the Worker/D1<br>contract and tests; FE-14 integrates<br>the visible workflow and passes its<br>Done When checks.|
|Pair 15|DTR correction request and<br>Instructor review|BE-15 completes the Worker/D1<br>contract and tests; FE-15 integrates<br>the visible workflow and passes its<br>Done When checks.|
|Pair 16|Daily accomplishment reports|BE-16 completes the Worker/D1<br>contract and tests; FE-16 integrates<br>the visible workflow and passes its<br>Done When checks.|
|Pair 17|Weekly accomplishment report<br>generation and submission|BE-17 completes the Worker/D1<br>contract and tests; FE-17 integrates<br>the visible workflow and passes its<br>Done When checks.|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 96 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

**V1.7 BASELINE  |  V1.8 AMENDMENT: R1, R11 (takes precedence)** 

|**PAIR**<br>**FEATURE WORK**|**EXIT CRITERIA**||
|---|---|---|
|Pair 18|Rendered-hour progress and DTR<br>PDF export|BE-18 completes the Worker/D1<br>contract and tests; FE-18 integrates<br>the visible workflow and passes its<br>Done When checks.|
|Pair 19|Intern and Instructor dashboards|BE-19 completes the Worker/D1<br>contract and tests; FE-19 integrates<br>the visible workflow and passes its<br>Done When checks.|
|Pair 20|Grades and evaluation|BE-20 completes the Worker/D1<br>contract and tests; FE-20 integrates<br>the visible workflow and passes its<br>Done When checks.|
|Pair 21|Resend notifications, reminders,<br>and scheduled jobs|BE-21 completes the Worker/D1<br>contract and tests; FE-21 integrates<br>the visible workflow and passes its<br>Done When checks.|
|Pair 22|Audit trail, archiving, and record<br>lifecycle|BE-22 completes the Worker/D1<br>contract and tests; FE-22 integrates<br>the visible workflow and passes its<br>Done When checks.|
|Pair 23|Cross-module security, integration<br>tests, and quality assurance|BE-23 completes the Worker/D1<br>contract and tests; FE-23 integrates<br>the visible workflow and passes its<br>Done When checks.|
|Pair 24|Staging, production deployment,<br>monitoring, and handover|BE-24 completes the Worker/D1<br>contract and tests; FE-24 integrates<br>the visible workflow and passes its<br>Done When checks.|



###### **C.11 Operational limits and scale-up triggers** 

- Review the current Cloudflare plan limits before launch. D1 database size, query/subrequest limits, row/statement size, storage, and Time Travel retention vary by plan and can change. 

- Track database size and heavy read paths. Keep list views paginated and use precomputed summary tables only when measurements justify them; summaries must be rebuildable from attendance and submission source records. 

- If strict global coordination or high-contention serialization becomes necessary, evaluate Durable Objects for only that narrow responsibility. Do not introduce them pre-emptively for normal CRUD or attendance flows. 

- Back up/export D1 and protect R2 evidence independently. A D1 restore does not automatically guarantee matching R2 object recovery; test both and run orphan/missing-object reconciliation. 

- Document data retention, staff access, export, and deletion procedures for intern records and uploaded OJT evidence before production use. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 97 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **Appendix D. Registration Rules, Security Layers, and Public/Cross-Role Issue References** 

This appendix complements Sections 4, 5, 8, 10, 11, and 12 and the sequential feature backlog in Section 5. Where older wording conflicts with this appendix, the rules below take precedence. TernSkool has two publicly selectable account types: Intern and Instructor. Instructor accounts are created immediately after successful registration validation; there is no invitation, proof code, or manual approval gate. 

###### **D.1 Final registration and role model** 

- The public registration form contains an explicit Account Type selector with exactly two values: Intern and Instructor. 

- The server validates the submitted value against the fixed enum. The role is written during the account-creation operation and cannot be changed through profile update, settings, Google callback, or arbitrary API payloads. 

- Both roles are created immediately after the registration request passes server validation. If email verification is enabled, the same verification policy applies to both roles; email verification is not an Instructor approval process. 

- Intern registrations create the user and intern profile plus a unique five-digit Intern ID. Instructor registrations create the user and instructor profile, without an Intern ID. 

- An Instructor account may create classrooms and manage only classrooms whose instructor_user_id equals the authenticated Instructor user ID. It does not receive global administrator or access-to-all-classes privileges. 

- An Intern account may manage only their own profile, DTR, reports, submissions, and membership. The browser cannot turn an Intern into an Instructor after account creation. 

- For first-time Google sign-up, show the role selector before completing account creation. For returning Google users, use the role already stored in D1. Do not offer role switching during login. 

###### **D.2 Defense-in-depth security architecture** 

Security is enforced in multiple layers. Client-side checks improve usability only; the Worker and D1 constraints remain authoritative. D1 is not exposed to the browser. Cloudflare bindings are accessible only to server-side Worker code. 

|**SECURITY LAYER**|**REQUIRED CONTROLS**|**DONE WHEN / VERIFICATION**|
|---|---|---|
|Frontend / browser|Use TypeScript and schema validation for<br>form UX; repeat all validation on the<br>Worker. Never ship secrets, JWT signing<br>keys, Resend keys, Google client secrets, or<br>privileged D1/R2 operations to the browser.<br>Never place session tokens in<br>localStorage/sessionStorage. Render user<br>text as text; sanitize any intentionally<br>supported rich text; avoid unsafe HTML<br>injection. Use same-origin API calls and<br>never treat hidden buttons or client route<br>guards as authorization.|Browser bundle scan shows no secrets; XSS<br>payloads render harmlessly; direct API<br>tests still reject unauthorized actions;<br>protected pages show no private data when<br>logged out.|
|Backend / Worker API|Authenticate every protected Route<br>Handler. Load role and account status from<br>the session-backed D1 user record. Enforce<br>role and ownership at service/DAL<br>boundaries for every read and write.<br>Validate body, params, query, file<br>metadata, and state transitions on the<br>server. Use parameterized Drizzle<br>queries/prepared statements; prevent mass<br>assignment;return allow-listed DTOs only.|Automated tests prove Intern/Instructor<br>isolation, cross-user and cross-class IDOR<br>attempts fail, invalid state transitions fail,<br>CSRF/origin violations fail, input validation<br>works, and secrets/OTP/JWTs never appear<br>in logs.|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 98 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

|**SECURITY LAYER**|**REQUIRED CONTROLS**<br>|**DONE WHEN / VERIFICATION**|
|---|---|---|
||Add CSRF defenses for cookie-<br>authenticated mutations (SameSite cookies<br>plus Origin/Referer validation and a CSRF<br>token where required). Use strict same-<br>origin CORS, generic auth/reset responses,<br>rate limits, request IDs, security headers,<br>and structured redacted logs.||
|Authentication and sessions|Use a reviewed JWT/JOSE library and<br>strong secret from Worker secrets. Set a<br>Secure, HttpOnly, SameSite cookie in<br>production, use short-lived access sessions,<br>and verify a matching non-revoked<br>auth_sessions record on protected<br>requests. Rotate session identifiers after<br>login and sensitive account changes. Hash<br>passwords with Argon2id or a reviewed<br>Workers-compatible password-hashing<br>implementation. Store only an HMAC/hash<br>of OTPs, expire them, enforce one-time<br>consumption and attempt limits, and<br>invalidate sessions after password reset.|Login/logout, expiry, revocation, password<br>reset, email change, replay attempts, OTP<br>brute-force limits, and session rotation<br>pass automated tests.|
|D1 / database|Keep D1 bound only to the Worker as DB;<br>never connect from browser code.<br>Separate local, staging, and production<br>database IDs. Apply least-privilege<br>Cloudflare account/API-token access for<br>operators and CI. Enforce UNIQUE, CHECK,<br>NOT NULL, foreign keys, and indexes for<br>critical identity and workflow invariants.<br>Store Intern IDs as five-character TEXT. Use<br>conditional UPDATE statements and D1<br>batch() patterns instead of PostgreSQL row<br>locks. Keep migrations reviewed and<br>version-controlled; verify backups/exports<br>and restore drills. Use bound parameters<br>and never interpolate user input into SQL.|A fresh local D1 database builds from<br>migrations; database constraints reject<br>duplicate/invalid values; injection tests<br>pass; production bindings cannot be<br>selected by local/preview environments;<br>restore drill is documented and successful.|
|R2 / file access|Keep buckets private. Authorize upload<br>intent and download access in the Worker<br>before issuing a short-lived presigned URL<br>or streaming a file. Use random object<br>keys, server-enforced category prefixes,<br>size and MIME allow-lists, signature checks<br>where practical, checksums, metadata<br>ownership checks, and safe download<br>headers. Never use a public bucket or user-<br>provided filename as an object key.|Unauthorized users cannot read or replace<br>files; expired URLs fail; spoofed/oversized<br>files are rejected; D1 metadata and R2<br>object references reconcile.|
|Cloudflare account / deployment|Use separate Worker environments, D1<br>databases, R2 buckets, OAuth callbacks,<br>and secrets for local, staging, and<br>production. Store production secrets with<br>Wrangler/Cloudflare secret management,<br>not vars or source control. Restrict<br>Cloudflare dashboard access and API<br>tokens by purpose. Enable HTTPS, security<br>headers, appropriate WAF/bot controls,<br>observability, and alerts. Treat edge rate<br>limiting as coarse protection; D1<br>one-use/attempt state remains<br>authoritative for OTP and QDTR challenges.|No local/preview deployment points at<br>production resources; secrets are not in<br>Git; HTTPS and headers are verified;<br>deploy permissions and alerts are tested.|



TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 99 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **D.3 Mandatory security verification checklist** 

- SEC-01 - Security test: Public registration role selector 

   - **Done When:** Intern and Instructor can both register; invalid role values are rejected; Instructor account is created immediately without invite or approval. 

- SEC-02 - Security test: Role immutability 

   - **Done When:** After creation, changing role through profile, settings, Google login, or a crafted API payload is rejected; database role remains unchanged. 

- SEC-03 - Security test: Instructor ownership boundary 

   - **Done When:** Instructor A cannot list, read, update, evaluate, download, or delete Instructor B classroom data by guessing IDs. 

- SEC-04 - Security test: Intern access boundary 

   - **Done When:** Intern cannot call instructor endpoints or read another intern records, submissions, files, or profile data. 

- SEC-05 - Security test: Session security 

   - **Done When:** Cookies are HttpOnly/Secure/SameSite as appropriate; logout and reset revoke the D1 session; expired/revoked JWTs fail. 

- SEC-06 - Security test: CSRF and origin 

   - **Done When:** Cross-site mutation requests and invalid Origin/Referer requests are rejected; CORS is limited to approved origins. 

- SEC-07 - Security test: Injection and XSS 

   - **Done When:** SQL injection payloads do not alter queries; user-supplied text is escaped/sanitized and CSP is active. 

- SEC-08 - Security test: OTP and QDTR abuse 

   - **Done When:** OTP and QDTR challenges expire, are one-time, have attempt limits, are rate-limited, and do not disclose whether an account exists. 

- SEC-09 - Security test: Private files 

   - **Done When:** Cross-user and cross-class downloads fail; upload size/type/signature rules work; private R2 objects have no public URL. 

- SEC-10 - Security test: Data recovery and secrets 

   - **Done When:** Secrets are absent from Git/browser bundles/logs; D1 restore/export and R2 recovery procedures have been tested. 

###### **D.4 Public and cross-role capabilities in the sequential backlog** 

Public and cross-role capabilities are delivered as part of the relevant feature workflows. They are not a separate Shared/Public module or a page-by-page frontend workstream. Use these issue references to locate the shared foundation work within the complete sequential backlog. 

###### **_Tasks_** 

- BE-01 / FE-01 - Worker runtime and public/protected application shell. 

- BE-02 / FE-02 - D1 schema foundation and reusable design-system primitives. 

- BE-03 / FE-03 - Shared API response/error contract, browser API client, security headers, CSRF/origin checks, and common protected-route handling. 

- BE-04 / FE-04 - Public Intern and Instructor registration, immediate account creation, and five-digit Intern ID generation. 

- BE-05 / FE-05 - Email/password login, JWT cookie sessions, Google OAuth, and role-aware routing. 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 100 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL  /  SYSTEM ARCHITECTURE DESIGN** 

###### **V1.7 BASELINE  |  V1.8 AMENDMENT: R1, R2, R11 (takes precedence)** 

- BE-06 / FE-06 - Resend email verification, OTP, forgot-password, and reset-password workflow. 

- BE-10 / FE-10 - Private R2 storage and shared file upload/download controls. 

- BE-11 / FE-11 - Shared Intern/Instructor account profile and settings. 

- BE-14 / FE-14 - Public landing page, QDTR entry shell, and weather adapter; actual attendance writes are delivered in BE-13 / FE-13. 

- BE-13 / FE-13 - QDTR identity challenge, authoritative time-in/time-out rules, weekday enforcement, and the Intern/Instructor DTR interfaces. 

###### **_Done when_** 

- The referenced issues are implemented in the master BE/FE sequence in Section 5 and satisfy their individual Done When checks. 

- Both account types register immediately; Instructor registration has no invitation/manual approval gate; roles are immutable and Intern IDs are five digits. 

- Public pages expose no private data or provider secrets; QDTR requires the approved second factor and serverside attendance rules. 

- All shared API, security, form, upload, and empty/error-state behaviors are reused by later workflows rather than duplicated. 

###### **D.5 Registration and public-entry acceptance criteria** 

- BE-01/FE-01 through BE-14/FE-14, plus BE-13/FE-13, satisfy the applicable Done When checks, with evidence attached to their issues or pull requests. 

- Both account types can register publicly and immediately; no hidden invitation or manual approval gate remains in the UI, API, schema, or documentation. 

- The selected role is immutable after registration, and all protected operations enforce server-side role and ownership checks. 

- Security checklist SEC-01 through SEC-10 passes in local/staging tests before the release is approved. 

###### **D.6 Cloudflare implementation references** 

_<u>Workers Rate Limiting API</u> |_ _<u>R2 local development</u> |_ _<u>R2 Workers API</u> |_ _<u>R2 presigned URLs</u> |_ _<u>Workers best practices</u> |_ _<u>Worker environment variables</u> |_ _<u>D1 local development</u> |_ _<u>D1 migrations</u> |_ _<u>Next.js on Cloudflare / vinext</u>_ 

TERNSKOOL  |  Technical blueprint  |  15 November 2026  |  Page 101 

CORE v1.8 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL / ADMIN PORTAL** 

ARCHITECTURE A1.0 

# **TernSkool** 

#### **Admin Portal — System Architecture Design** 

###### **Standalone implementation blueprint · Version A1.0 · 28 November 2026** 

System monitoring | Technical support | Operational security 

|**Document**|**Value**|
|---|---|
|Project|TernSkool OJT Monitoring System|
|Scope|System Administrator (ADMIN) only; support entry points<br>for Interns and Instructors|
|Development start|After the core Intern and Instructor workflows are<br>completed and verified|
|Architecture baseline|TernSkool v1.8 and the separate Pair 08-R1 co-instructor<br>task, if implemented|
|Deployment model|Separate Admin portal within the existing Next.js /<br>Cloudflare Workers modular monolith|
|Data and integrations|D1, Drizzle ORM, private R2, Resend, existing audit and<br>authentication foundation|
|Backlog|13 Admin feature pairs; 26 backend/frontend issues with<br>stable IDs|
|Status|Proposed implementation specification; no code or<br>migrations applied|



###### **Non-negotiable boundary** 

Admin is an operational support role, not an academic authority. Admin must never create, change, delete, approve, reject, or undo attendance records; alter rendered hours, grades, reports, classroom settings, or other academic decisions. A technical issue affecting a DTR is investigated through support; correction decisions remain with the authorized Instructor. 

###### **Reading guide** 

Sections 1–8 define scope, decisions, architecture, permissions, workflows, data, API and UI. Section 9 contains the sequential implementation issues. Section 10 defines release and acceptance gates. The Admin backlog is independent of the original feature IDs; use it only when ready to extend the completed core application. 

Page 1 of 25 

Standalone implementation blueprint · 28 November 2026 ADMIN A1.0 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL / ADMIN PORTAL** 

ARCHITECTURE A1.0 

###### **1. Scope and decisions** 

###### **1.1 Purpose** 

Give authorized administrators a single place to understand system activity, investigate errors, manage support tickets, monitor security and maintain accounts without taking over Instructor responsibilities. Users receive a new Help & Support workflow in their existing portals. 

|**ID**|**Decision**|**Implementation rule**|
|---|---|---|
|A-01|Separate portal|`/admin/*`layout and`/api/v1/admin/*`<br>endpoints; separate navigation and<br>protected admin session. Reuse<br>verified Worker adapter and shared<br>infrastructure.|
|A-02|Role|Add`ADMIN`to server identity model<br>only at Admin integration. Public<br>registration and Google registration<br>continue to allow only INTERN and<br>INSTRUCTOR.|
|A-03|Provisioning|No public admin signup. First admin<br>via controlled provisioning;<br>subsequent admins via one-use,<br>expiring invitation by an authorized<br>admin manager.|
|A-04|Academic data|Read-only and minimum necessary.<br>Admin cannot perform academic<br>mutations through any route,<br>including indirect support actions.|
|A-05|Access scope|Single deployment with system-wide<br>operational scope. If institution-level<br>tenancy is later added, introduce<br>explicit tenant scopes before<br>enabling cross-tenant reads.|
|A-06|Admin sessions|Separate cookie, short lifetime, MFA,<br>reauthentication for sensitive<br>mutations, D1 revocation. No reuse<br>of ordinary user session as an admin<br>session.|
|A-07|Monitoring|Aggregates first, purpose-limited<br>detail, audit access, no continuous<br>location collection. Unknown service<br>status must be shown as unknown.|
|A-08|Support|Ticket conversation and resolution<br>are distinct from academic<br>approvals. Technical fixes cannot<br>silently edit student records.|
|A-09|Delegation|Ordinary admins may operate<br>support; a designated admin<br>manager can invite/disable other<br>admins. This is an admin capability,<br>not a fourth account role.|



###### **1.2 Out of scope** 

- Attendance or grade overrides, classroom administration, document template editing, pin resets, impersonation and unrestricted SQL or R2 browsing. 

- Public admin registration, automated disciplinary action, continuous GPS tracking, multi-tenant administration and a separate microservice stack in the initial release. 

- Billing, payroll, native apps, full infrastructure control panel or direct execution of arbitrary scripts from the portal. 

Page 2 of 25 

Standalone implementation blueprint · 28 November 2026 ADMIN A1.0 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL / ADMIN PORTAL** 

ARCHITECTURE A1.0 

###### **2. Architecture and integration boundaries** 



<!-- Start of picture text -->
Intern / Instructor portals                 Admin portal (/admin)<br>  | Help & Support                            | Separate login + MFA<br>  v                                           v<br>/api/v1/support/*                       /api/v1/admin/*<br>  |                                           |<br>  +--------- Next.js on Cloudflare Workers ---+<br>             | Session, role, capability, CSRF<br>             v<br>      Support service  |  Admin services  |  Monitoring DAL<br>             |                 |                  | read-only<br>             v                 v                  v<br>      D1 support tables   D1 admin tables     Core D1 records<br>      private R2 evidence  audit + outbox     (no admin writes)<br>             |                 |<br>             +------ Resend / Cron / telemetry adapters<br><!-- End of picture text -->

The existing application remains the source of truth for attendance, reports, evaluation and classroom membership. Admin routes use explicit projections rather than bypassing core ownership checks. Shared D1 binding means this is application-enforced isolation, not database-level read-only credentials; test all admin mutation paths and restrict repository methods. A separate Worker/subdomain is a future hardening option, not required for A1.0. 

|**Layer**|**Responsibility**|
|---|---|
|UI|Dedicated admin shell, role-specific login, accessible<br>tables and support screens.|
|API|Validate inputs, session, MFA, capability, origin, limits<br>and error envelope.|
|Services|Account lifecycle, ticket transitions, security reviews,<br>announcement publishing, admin management.|
|DAL|Scoped ticket reads, minimum monitoring DTOs, read-<br>only academic queries, constrained writes to operational<br>tables.|
|Integrations|Existing private R2, Resend outbox, Cron and verified<br>telemetry sources.|



###### **2.1 Suggested repository additions** 

```
src/app/(admin)/admin/{login,dashboard,users,classrooms,attendance,
  tickets,security,audit-logs,announcements,system-health,reports,settings}/
src/app/api/v1/admin/**/route.ts
src/app/api/v1/support/**/route.ts
src/features/admin/                 src/features/support-tickets/
src/components/admin/               src/server/services/admin/
src/server/services/supportTickets/ src/server/dal/admin/
drizzle/migrations/                 docs/admin/
```

Keep existing paths and naming conventions if they differ; this is a proposed layout, not a claim about the current repository. 

Page 3 of 25 

Standalone implementation blueprint · 28 November 2026 ADMIN A1.0 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL / ADMIN PORTAL** 

ARCHITECTURE A1.0 

###### **3. Roles, permissions and data access** 

|**Capability**|**Intern**|**Instructor / Co-**<br>**Instructor**|**Admin**|
|---|---|---|---|
|Create attendance / undo<br>own Time In|Own, eligible|No|No|
|Approve or reject DTR<br>correction|No|Authorized reviewer|No|
|Review reports/<br>submissions|Own submissions only|Authorized reviewer|No|
|Grades, evaluation,<br>classroom settings|Read own where allowed|Owner as applicable|No mutation|
|View classroom/attendance|Own scope|Assigned scope|Operational read-only|
|Submit support ticket /<br>reply|Own ticket|Own ticket|Reply/manage queues|
|View other users’ tickets|No|No|Authorized support scope|
|Suspend/restore ordinary<br>account|No|No|Authorized, reason<br>required|
|Revoke ordinary user<br>sessions|Own logout|Own logout|Authorized, reason<br>required|
|Review security event|No|Existing class scope only|Yes, separate review<br>record|
|View/export audit events|Existing own scope|Existing class scope|Redacted, audited|
|Publish system<br>announcement|No|No|Authorized|
|Invite/disable Admin|No|No|Admin manager only|



**Co-Instructor compatibility:** Preserve the existing owner and VIEW_ONLY/EDIT rules if Pair 08-R1 has been implemented. ADMIN is never equivalent to an Instructor with EDIT or ownership. Do not use a generic `role !== INTERN` check to grant access. 

###### **3.1 Sensitive data rules** 

- By default show aggregates, names/identifiers needed for lookup, coarse event metadata and technical error categories. Do not show precise live coordinates, credentials, raw OTPs, JWTs, private object keys, sensitive profile fields or report content in monitoring lists. 

- Detailed operational evidence may be viewed only for a recorded support/security purpose, with audit and redaction. Academic attachments are not automatically accessible through the Admin role; ticket attachments use distinct scope and explicit authorization. 

- Exports are bounded, redacted, private and audited; restrict large or individual-level exports to an approved purpose and permission. Never provide a bulk location history or unrestricted academic export. 

- Account suspension is an operational action, not an attendance punishment. Show impact on active sessions and attendance access, require reason and explicit confirmation, preserve existing records, and provide a support path. Never auto-suspend based solely on a GPS discrepancy. 

Page 4 of 25 

Standalone implementation blueprint · 28 November 2026 ADMIN A1.0 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL / ADMIN PORTAL** 

ARCHITECTURE A1.0 

###### **4. Operational workflows** 

###### **4.1 Admin sign-in and account lifecycle** 

1. Admin enters the dedicated login page. Worker validates credentials for an active, provisioned ADMIN only. 

2. Complete a verified second factor; issue an Admin-specific session only after MFA. Recommended authenticator TOTP or verified WebAuthn integration, with protected recovery codes. Prove Worker compatibility before choosing implementation. 

3. Each request rechecks current role, status, session, capability and MFA state. Sensitive actions require recent step-up authentication. 

4. Admin manager invitation is addressed to a verified email, one-use and time-limited. Never promote an existing Intern/Instructor silently. First admin provisioned through restricted deployment tooling, not a public endpoint. Do not disable the last active admin manager; use a tested recovery runbook. 

###### **4.2 Support ticket lifecycle** 

```
OPEN -> IN_PROGRESS -> WAITING_FOR_USER -> IN_PROGRESS
             |                                  |
             +------------> RESOLVED <----------+
                               |
                               v
                             CLOSED
RESOLVED / CLOSED -> REOPENED -> IN_PROGRESS (within policy)
```

- Intern or Instructor creates a ticket with title, category, description and optional private attachments. Generate server-side ticket reference; owner is derived from authenticated session. 

- Admin reviews, sets priority, assigns to an active admin, replies, requests additional information or adds an internal note. Users see public messages only, and only their own tickets. 

- Resolution requires a user-visible explanation. Reopening is permitted by the ticket owner or Admin under the configured window; Admin closes resolved tickets. Every transition records actor, old/new state and server time; protect against concurrent updates. 

- Categories: Account, Attendance, Location, Classroom, Report, Document, Upload, Bug, Feature Request, Other. Priorities: LOW, NORMAL, HIGH, URGENT (Admin sets). Notifications via existing outbox; do not include private evidence in email. 

- For incorrect attendance, give the user the existing correction path and route academic questions to the Instructor. Admin must not change timestamps, approve corrections, grant hours, reset pins or bypass geofence rules. 

###### **4.3 Security review and incident response** 

Security events come from actual server-side failures/telemetry. Admin may mark NEW, INVESTIGATING or RESOLVED in a separate review record, link a ticket, add findings and initiate an authorized account/ session action. Original evidence is append-only. A flag is a signal, not proof of fraud. For outages, publish an operational announcement and follow a recovery runbook outside the portal. 

Page 5 of 25 

Standalone implementation blueprint · 28 November 2026 ADMIN A1.0 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL / ADMIN PORTAL** 

ARCHITECTURE A1.0 

###### **5. Data design — proposed D1 extensions** 

Use existing TEXT IDs, UTC ISO timestamps, local dates in the configured campus timezone, INTEGER minutes and SQLite-compatible checks. Inspect real schema before migration; reuse existing user/session/ audit/file/outbox/security tables where suitable rather than creating duplicates. 

|**Entity**|**Key fields and relationships**|
|---|---|
|`users`(extend)|Add ADMIN to role allowlist; preserve existing IDs, roles,<br>profiles, auth and verification constraints. Account status<br>transitions must use existing state model.|
|`admin_profiles`|`user_id`PK/FK; manager capability, created/updated<br>timestamps; only authorized provisioning sets privilege.|
|`admin_invitations`|id, normalized email, token hash, inviter, expiry,<br>consumed/revoked timestamps; one active invitation<br>policy.|
|`auth_sessions`(extend/reuse)|Explicit portal/audience and MFA verification context,<br>expiry, revocation. Admin sessions distinct from user<br>sessions.|
|`admin_mfa_credentials`|user FK, credential type, protected secret or public key,<br>timestamps; recovery code hashes stored separately or<br>in existing secure structure.|
|`support_tickets`|id, unique reference, creator user FK, category, title,<br>status, priority, assignee admin FK nullable, optional<br>validated context reference, version, created/updated/<br>resolved/closed times.|
|`support_ticket_messages`|id, ticket FK, author user FK, body, visibility PUBLIC/<br>INTERNAL, created time. Original description may be first<br>public message.|
|`support_ticket_attachments`|id, message FK, file asset FK; inherits message visibility.|
|`support_ticket_history`|id, ticket FK, actor, action, previous/new status or<br>assignment, reason, timestamp, request ID.|
|`security_events`(reuse/extend)|id, event type, severity, actor/context refs when known,<br>safe evidence metadata, occurrence time. No raw<br>secrets or precise GPS by default.|
|`security_event_reviews`|id, event FK, admin FK, review status, findings, optional<br>ticket FK, timestamps; maintain review history.|
|`system_announcements`|id, author FK, title, body, audience, status, publish<br>window, timestamps; preserve archive history.|
|`audit_logs`,`file_assets`, outbox|Reuse with explicit admin/support action/category<br>scopes; never expose raw storage keys.|



###### **5.1 Constraints and indexes** 

- Enforce valid status/priority/audience enums, FKs and unique IDs/references; validate role-dependent associations in services and protect race conditions with conditional writes. Ticket list indexes by owner/date, status/priority/date and assignee/status; event and audit indexes by date/type/actor. Use query plans before adding indexes. 

- Use version checks and D1-compatible atomic batch operations for ticket transitions, session revocation plus account status and audit, and invitation consumption. A zero-row conditional write must not generate false success audit records. 

- Existing academic tables are not modified for monitoring. Keep file bytes in private R2. Retention periods and deletion/export approval remain school decisions; never erase evidence through an admin UI. 

Page 6 of 25 

Standalone implementation blueprint · 28 November 2026 ADMIN A1.0 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL / ADMIN PORTAL** 

ARCHITECTURE A1.0 

###### **6. API catalog — Admin routes** 

All paths below are proposed under `/api/v1/admin` . A = active authenticated Admin with required capability; M = admin manager; R = recent MFA step-up. Use existing response envelope, error codes and versioning. Return minimum DTOs, bounded filters and pagination. 

|**Method + relative path**<br>POST`/auth/login`,`/auth/mfa/verify`|**Access**<br>Provisioned account|**Purpose**<br>Dedicated credential and MFA flow|
|---|---|---|
|GET`/auth/me`; POST`/auth/logout`|A|Current identity / revoke session|
|POST`/auth/invitations/accept`|Valid invitation|Verify identity and enroll MFA|
|GET`/dashboard`|A|System KPI aggregates|
|GET`/users`,`/users/{id}`|A|Account list / safe detail|
|POST`/users/{id}/suspend`,`/restore`|A+R|Ordinary user status action, reason|
|POST`/users/{id}/revoke-sessions`|A+R|Revoke ordinary user sessions|
|GET`/classrooms`,`/classrooms/{id}`|A|Read-only summary and detail|
|GET`/attendance`|A|Scoped read-only list and totals|
|GET`/tickets`,`/tickets/{id}`|A|Queue and ticket details|
|PATCH`/tickets/{id}`|A|Priority / assignee with version|
|POST`/tickets/{id}/messages`|A|Public reply or internal note|
|POST`/tickets/{id}/transitions`|A|Valid status change and reason|
|GET`/security-events`,`/{id}`(under<br>same resource)|A|Redacted security evidence|
|POST`/security-events/{id}/reviews`|A|Append review/update state|
|GET`/audit-logs`|A|Filtered redacted history|
|GET`/audit-logs/export`|A+R|Bounded audited export|
|GET/POST`/announcements`; PATCH`/`<br>`announcements/{id}`|A|List, create, edit drafts|
|POST`/announcements/{id}/publish`,`/`<br>`archive`|A|Publish or archive|
|GET`/system-health`,`/system-health/`<br>`metrics`|A|Timestamped service status/metrics|
|GET`/reports`,`/reports/export`|A (export + R)|Aggregate reports and export|
|GET/PATCH`/settings/profile`; POST<br>`/settings/mfa/*`|A (sensitive + R)|Own account/security settings|
|GET`/administrators`; POST`/`<br>`administrators/invitations`|M+R|List/provision new Admin|
|POST`/administrators/{id}/disable`|M+R|Revoke admin access safely|



No admin endpoint may perform an academic mutation. An Admin attempting existing Intern/Instructor mutation routes must receive a denial; shared support endpoints are the explicit exception for ticket operations only. 

Page 7 of 25 

Standalone implementation blueprint · 28 November 2026 ADMIN A1.0 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL / ADMIN PORTAL** 

ARCHITECTURE A1.0 

###### **6.1 API catalog — Support and shared integration** 

|**Method + path**|**Access**|**Purpose**|
|---|---|---|
|GET`/api/v1/support/tickets`|Intern/Instructor|List own tickets|
|POST`/api/v1/support/tickets`|Intern/Instructor|Create ticket with initial message|
|GET`/api/v1/support/tickets/{id}`|Owner|View public conversation/status|
|POST`/api/v1/support/tickets/{id}/`<br>`messages`|Owner|Reply while permitted|
|POST`/api/v1/support/tickets/{id}/`<br>`reopen`|Owner|Reopen within approved policy|
|POST`/api/v1/files/upload-intents`<br>(existing)|Authorized actor|Extend category for ticket evidence|
|POST`/api/v1/files/complete`<br>(existing)|Authorized actor|Verify uploaded object and metadata|
|GET`/api/v1/files/{id}/download`<br>(existing)|Ticket participant|Authorize through ticket/message<br>visibility|
|GET`/api/v1/system-announcements`|Authenticated user|Active announcements for caller<br>audience|



###### **Contract conventions** 

- All list queries use bounded `page` , `pageSize` , allow-listed status/category/sort and optional date/search filters. Return `meta.pagination` in the existing convention. Reset to first page after applying filters. Private responses are `Cache-Control: no-store` . 

- Example ticket creation input: `title` , `category` , `description` , `attachmentIds` , optional validated `contextRef` . Derive creator, role, priority defaults, status and timestamps on server. Never accept caller-selected owner/privilege fields. 

- Example ticket transition input: `targetStatus` , `reason` , `expectedVersion` ; enforce state machine on Worker. For stale edits return conflict and current safe state; retry must not double-create messages or notifications. 

- Response uses existing success/error envelope. Distinguish unauthenticated, unauthorized, missing, validation, conflict, rate-limit and unexpected errors; hide resource existence when needed. Audit meaningful reads and sensitive mutations, including denied access where useful without logging secrets. 

- Support upload limits should start with the existing validated file policy; restrict screenshots to JPEG/ PNG/WebP initially, with proposed maximum five files and 10 MB each, subject to school approval and current repository limits. Scan/quarantine according to existing storage policy. Never accept arbitrary external evidence URLs or object keys. 

###### **Status and metrics semantics** 

- Currently timed-in: canonical open, eligible attendance state, excluding expired/flagged records according to the existing attendance service. Do not infer presence from a session or GPS check alone. 

- Daily attendance: local date in configured `APP_TIMEZONE` , count distinct valid attendance records; include permitted weekend entries. Progress and totals use canonical effective accepted durations, not client-computed hours. 

- Open tickets: nonterminal statuses ( `OPEN` , `IN_PROGRESS` , `WAITING_FOR_USER` , `REOPENED` ). Report resolved and closed separately. Define date range and denominator for each aggregate; use UTC for stored event times. 

Page 8 of 25 

Standalone implementation blueprint · 28 November 2026 ADMIN A1.0 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL / ADMIN PORTAL** 

ARCHITECTURE A1.0 

###### **7. Frontend design and navigation** 

Use TernSkool’s existing design tokens, Inter typography, shared components and responsive conventions. Use the current project brand token (the existing standards specify `#004798` ), not a new palette. Admin shell is visually consistent but unmistakably labeled TernSkool Admin. 

|**Screen**|**Main content and actions**|
|---|---|
|Admin Login / MFA|Credentials, second factor, recovery guidance; no public<br>signup|
|Dashboard|Intern/Instructor counts, active classrooms, timed-in<br>count, open tickets, flagged activity, trends, recent<br>incidents|
|Users|Search, role/status filters, safe detail, suspend/restore/<br>revoke with reason and confirmation|
|Classrooms|Owner/co-instructor names if available, member count,<br>term, target hours, status, read-only details|
|Attendance|Date/class/status filters; completed, open, flagged,<br>weekend and verification summaries; read-only rows|
|Issue Tickets|Queue, priority/status/assignee filters, ticket<br>conversation, public reply, internal note, assign, resolve,<br>close|
|Security|Event queue, safe evidence detail, review status, link<br>ticket, findings|
|Audit Logs|Actor/action/date filters, redacted detail, authorized<br>export|
|Announcements|Draft editor, audience, schedule/publish/archive; user-<br>side notices|
|System Health|Service status, last check, failures, telemetry freshness,<br>runbook links|
|Reports|Aggregate period filters, preview, bounded export|
|Settings|Own profile, MFA/recovery, admin management only for<br>manager|
|User Help & Support|Create ticket, own ticket list, conversation, status,<br>attachment, reopen|



###### **Responsive and interaction rules** 

- Desktop retains visible filter card. Mobile and tablet use one labeled filter icon, which opens a popup card with the same fields. Save applies and closes; Cancel/Close discards drafts; Clear resets draft only until Save. Show active filter count and reset pagination after applying. 

- Reuse existing design breakpoint conventions; test 360 px mobile, tablet and desktop. Use appropriate table overflow/cards, modal focus trap and return focus, keyboard and screen-reader labels. 

- Use server state for permissions and sensitive actions; no optimistic suspension, ticket transition or permission changes. Show loading, empty, no-match, error, forbidden, success and stale-data states. Internal notes must be visually distinguished from public messages. 

Page 9 of 25 

Standalone implementation blueprint · 28 November 2026 ADMIN A1.0 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL / ADMIN PORTAL** 

ARCHITECTURE A1.0 

###### **8. Security, privacy and operations** 

###### **8.1 Authentication and authorization** 

- Add a dedicated Admin session cookie (host-only, HttpOnly, Secure in production, appropriate SameSite, explicit expiry) and distinct JWT audience/purpose. Reuse reviewed signing/verification libraries; never accept user tokens as admin tokens or admin tokens as academic actor sessions. Recommended initial admin session absolute lifetime eight hours, idle 30 minutes and step-up freshness 10 minutes; verify these values with the school. 

- Require MFA on all admin login; enrollment, reset and recovery require proof of control and audited provisioning/recovery. Rate-limit login, MFA, invites, ticket uploads and exports; use D1 for durable one-use challenges. Check account status, current role/capability and session revocation at every protected operation. 

- Keep public registration and OAuth role selection explicitly restricted. No client-provided role/ capability can create ADMIN. No public admin role selection, no silent account conversion, no universal admin bypass. Apply CSRF, Origin checks, XSS sanitization, security headers and private cache rules. 

###### **8.2 Audit, privacy and retention** 

Record actor ID, action, target, reason, timestamp, request ID and safe outcome for admin logins, account/session actions, admin invites/disable, ticket state/assignment, security reviews, announcement changes, exports and sensitive detail access. Protect evidence from UI edits/deletion. Separate internal notes from public replies in storage and DTOs. Limit screenshots and free text, advise users not to upload credentials, redact secrets, set school-approved retention. Enforce access revocation on download, including short-lived links. 

###### **8.3 Health and deployment** 

Monitor Worker request errors/latency, D1 readiness, R2 access, Resend delivery/outbox, OAuth errors, OpenFreeMap availability, PDF failures and Cron last success using actual telemetry and bounded checks. Show source, last checked timestamp and UNKNOWN when unavailable or stale. Avoid sending test emails or writing persistent objects on every dashboard refresh. No provider secret or unrestricted provider dashboard in UI. 

Use separate local/staging/production bindings. Store Admin auth/MFA secrets securely; reuse existing env configuration where safe. Add additive migrations, back up D1 and preserve R2 evidence; test SQLite role-constraint migration including foreign keys and existing records. No database reset. Feature-gate Admin until auth, migration and permission tests pass. Keep a forward-fix and code rollback plan; never restore over new attendance records without a reviewed recovery procedure. 

Page 10 of 25 

Standalone implementation blueprint · 28 November 2026 ADMIN A1.0 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL / ADMIN PORTAL** 

ARCHITECTURE A1.0 

###### **9. Sequential Admin implementation backlog** 

Begin only after the existing Intern and Instructor application is complete and its relevant contracts are verified. Do not reopen or renumber the main 54-task workflow or the separate co-instructor revision. Admin has its own 13 feature pairs / 26 issues. Each pair is backend first, then frontend. If a dependency already exists, reuse it and test it. 

|**Order**|**Pair**|**Deliverable**|**Priority**|
|---|---|---|---|
|01–02|ADM-01|Admin identity, MFA and<br>protected access|Required|
|03–04|ADM-02|Admin shell and dashboard|Required|
|05–06|ADM-03|User management|Required|
|07–08|ADM-04|Classroom monitoring|Required|
|09–10|ADM-05|Support tickets across both<br>user portals and Admin|Required|
|11–12|ADM-06|Attendance monitoring,<br>read-only|Required|
|13–14|ADM-07|Security event monitoring<br>and review|Required|
|15–16|ADM-08|Audit log inspection and<br>export|Required|
|17–18|ADM-09|System announcements|Recommended|
|19–20|ADM-10|System health|Recommended|
|21–22|ADM-11|Operational reports and<br>analytics|Optional|
|23–24|ADM-12|Admin settings and<br>management|Required security subset|
|25–26|ADM-13|Integration, security QA<br>and deployment|Required|



###### **Issue conventions** 

Use the displayed stable BE-ADM / FE-ADM ID and title in GitHub. Each issue includes Summary, Tasks, Done when and Depends on. Checklists can be copied from the Markdown companion. Admin issue IDs are distinct from existing BE/FE IDs. If an optional module is deferred, document that explicitly and hide its unfinished navigation; never mark it implemented. 

###### **Shared definition of done** 

Inspect actual repository and preserve existing contracts. Every backend issue implements authorization, server validation, safe DTOs, applicable audit and tested migrations/constraints. Every frontend issue uses real endpoints, shared design, responsive states and accessibility. Run actual lint, type check, focused unit/integration tests and production build; record results and blockers, not assumed passes. Academic write-denial tests apply to every Admin feature. 

Page 11 of 25 

Standalone implementation blueprint · 28 November 2026 ADMIN A1.0 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL / ADMIN PORTAL** 

ARCHITECTURE A1.0 

###### **Pair ADM-01 — Admin identity, MFA and access** 

###### **BE-ADM-01 — Admin identity and protected authentication** 

**Summary:** Deliver the Worker-side contract, data access and security boundary for admin identity, mfa and access. 

###### **Tasks** 

- Audit role checks, public registration/OAuth, existing status and session constraints. Add reviewed ADMIN identity/profile/invitation/MFA migrations without changing ordinary users. 

- Provision first Admin securely with manager capability; implement dedicated credential and MFA challenge flow, recovery, separate cookie/audience, session expiry and revocation. 

- 

- Keep public signup limited to INTERN/INSTRUCTOR; implement explicit admin guards, step-up checks, rate limits and role/status rechecks. 

- Test migration, public privilege escalation, cross-portal tokens, MFA replay and expired/revoked sessions. 

**Done when:** Provisioned Admin can authenticate only after MFA; public registration cannot create ADMIN; Admin cannot use academic mutation routes. 

**Depends on:** Core release; existing auth, D1 and audit foundation. 

###### **FE-ADM-01 — Admin login and protected route shell** 

**Summary:** Integrate the corresponding authorized workflow with the separate Admin Portal and existing user portals where applicable. 

###### **Tasks** 

- Build dedicated login, MFA enrollment/verification and recovery screens with safe generic errors. 

- Add protected admin layout and auth provider using server-authoritative state; no public admin registration link. 

- Implement session expiry, logout and unauthorized fallback; do not render private content before authorization. 

**Done when:** Admin login and logout work end to end, invalid/expired sessions fail, other users cannot enter Admin routes. 

**Depends on:** BE-ADM-01; matching prerequisite frontend contracts. 

Page 12 of 25 

Standalone implementation blueprint · 28 November 2026 ADMIN A1.0 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL / ADMIN PORTAL** 

ARCHITECTURE A1.0 

###### **Pair ADM-02 — Dashboard and admin navigation** 

###### **BE-ADM-02 — Operational dashboard aggregate APIs** 

**Summary:** Deliver the Worker-side contract, data access and security boundary for dashboard and admin navigation. 

###### **Tasks** 

- Implement bounded counts for Interns, Instructors, active classrooms, timed-in Interns and attendance trends using canonical core queries. 

- Expose ticket/security counts only when their modules exist; report unavailable data as unavailable, not zero. 

- Add safe recent activity projection, local-date boundaries and permission checks; avoid N+1 queries and raw PII. 

**Done when:** Counts reconcile with seeded core data; unavailable integrations are represented honestly; query and access tests pass. 

**Depends on:** ADM-01; core classroom and attendance aggregate contracts. 

###### **FE-ADM-02 — Admin dashboard and navigation** 

**Summary:** Integrate the corresponding authorized workflow with the separate Admin Portal and existing user portals where applicable. 

###### **Tasks** 

- Build Admin sidebar, header, page titles, profile and logout; only expose implemented navigation. 

- Show KPI cards, attendance trend, recent operational events and ticket/security sections as they become available. 

- Reuse design tokens and shared components; add loading, empty, unavailable and failure states. 

**Done when:** Dashboard uses real aggregate APIs, adapts to mobile/tablet/desktop and never presents mock metrics as live. 

**Depends on:** BE-ADM-02; matching prerequisite frontend contracts. 

Page 13 of 25 

Standalone implementation blueprint · 28 November 2026 ADMIN A1.0 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL / ADMIN PORTAL** 

ARCHITECTURE A1.0 

###### **Pair ADM-03 — User management** 

###### **BE-ADM-03 — Account monitoring and lifecycle APIs** 

**Summary:** Deliver the Worker-side contract, data access and security boundary for user management. 

###### **Tasks** 

- Implement paginated Intern/Instructor account search and safe details. Do not expose credentials or private profile data. 

- Implement suspend, restore and revoke-sessions for ordinary users; require reason, confirmation via UI and recent MFA server-side. 

- Atomically enforce account status/revocation and audit; preserve all academic records and apply existing login and QDTR status checks. 

- Test wrong-role access, concurrent actions and attempts to target Admin accounts via ordinary user endpoints. 

**Done when:** Suspension blocks new protected actions and revokes sessions; restore does not resurrect revoked sessions; no academic data changes. 

**Depends on:** ADM-01, ADM-02; core account/session contracts. 

###### **FE-ADM-03 — User list, account details and actions** 

**Summary:** Integrate the corresponding authorized workflow with the separate Admin Portal and existing user portals where applicable. 

###### **Tasks** 

- Build All Users, Interns and Instructors views with search, status filters and safe details. 

- Build All Users, Interns and Instructors views with search, status filters and safe details. • Add suspend/restore/revoke confirmation dialogs showing impact, reason and step-up authentication. • Render actual server state and access failures; use responsive filter card. 

**Done when:** Admin can monitor and manage ordinary accounts; sensitive fields never appear and actions require confirmed server success. 

**Depends on:** BE-ADM-03; matching prerequisite frontend contracts. 

Page 14 of 25 

Standalone implementation blueprint · 28 November 2026 ADMIN A1.0 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL / ADMIN PORTAL** 

ARCHITECTURE A1.0 

###### **Pair ADM-04 — Classroom monitoring** 

###### **BE-ADM-04 — Read-only classroom monitoring APIs** 

**Summary:** Deliver the Worker-side contract, data access and security boundary for classroom monitoring. 

###### **Tasks** 

- Build paginated classroom list with owner, authorized co-instructor summary if implemented, term, status and counts. 

- Build safe classroom details: enrollment, attendance/report completion aggregates and activity metadata; no report bodies or private attachments by default. 

- Scope operational queries; reuse canonical progress counts and preserve classroom archive rules. 

- Test attempts to mutate ownership, roster, settings, pins, formats and invitation codes with Admin credentials. 

**Done when:** Admin can monitor all in-scope classrooms through read-only queries; core Instructor and co-instructor boundaries remain unchanged. 

**Depends on:** ADM-01, ADM-02; core classroom and membership features. 

###### **FE-ADM-04 — Classroom monitoring screens** 

**Summary:** Integrate the corresponding authorized workflow with the separate Admin Portal and existing user portals where applicable. 

###### **Tasks** 

- Build classroom list, search/filter, read-only detail and aggregate cards. 

- 

- Distinguish owner and co-instructors; show archived classes as historical records. 

- 

- Do not render classroom editing, enrollment, evaluation or correction buttons. 

- 

**Done when:** Admin can inspect classroom summaries without any academic mutation controls; all list and detail states work. 

**Depends on:** BE-ADM-04; matching prerequisite frontend contracts. 

Page 15 of 25 

Standalone implementation blueprint · 28 November 2026 ADMIN A1.0 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL / ADMIN PORTAL** 

ARCHITECTURE A1.0 

###### **Pair ADM-05 — Issue tickets and technical support** 

###### **BE-ADM-05 — Support ticket lifecycle, messages and private evidence** 

**Summary:** Deliver the Worker-side contract, data access and security boundary for issue tickets and technical support. 

###### **Tasks** 

- Add ticket, message, attachment and history tables with validated categories, status, priority, assignment and version constraints. 

- Implement own-ticket user APIs and Admin queue, details, assignment, public reply, internal note, transitions and reopen rules. 

- Authorize R2 evidence through ticket and message visibility; cap file inputs and protect against IDOR, XSS and duplicate retries. 

- 

- Notify participants through outbox; audit status, assignment and resolution. Require user-visible resolution; never edit academic records from a ticket. 

**Done when:** Users access only their tickets/public messages; Admin actions are validated and audited; cross-ticket, internal-note and unauthorized file access fail. 

**Depends on:** ADM-01, ADM-02; core R2/file and Resend/outbox services. 

###### **FE-ADM-05 — Help & Support and Admin ticket desk** 

**Summary:** Integrate the corresponding authorized workflow with the separate Admin Portal and existing user portals where applicable. 

###### **Tasks** 

- Add Help & Support entry to both existing portals, ticket creation with screenshot, My Tickets and detail conversation. 

- Build Admin queue with category/status/priority/assignee filters, assign, reply, internal note, request info, resolve/close and history. 

- 

- Show correction workflow guidance for attendance record disputes; handle stale edits, upload and notification errors. 

**Done when:** End-to-end ticket submission, reply, evidence access, resolution and reopening work with correct visibility. 

**Depends on:** BE-ADM-05; matching prerequisite frontend contracts. 

Page 16 of 25 

Standalone implementation blueprint · 28 November 2026 ADMIN A1.0 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL / ADMIN PORTAL** 

ARCHITECTURE A1.0 

###### **Pair ADM-06 — Read-only attendance monitoring** 

###### **BE-ADM-06 — Attendance overview and diagnostic queries** 

**Summary:** Deliver the Worker-side contract, data access and security boundary for read-only attendance monitoring. 

###### **Tasks** 

- Implement date/class/status filters, bounded attendance summary and minimal read-only DTR detail. 

- Reuse accepted duration calculation, local date, weekend policy, open/flagged status and correction counts. 

- Summarize location check outcomes without exposing raw coordinates; allow purpose-limited diagnostics where approved. 

- Explicitly test Admin denial for time-in/out, undo, corrections, location reset and any attendance mutation. 

**Done when:** Counts match canonical attendance, including weekend and corrected records; no Admin operation creates or modifies attendance. 

**Depends on:** ADM-01, ADM-04; completed attendance revisions and core progress service. 

###### **FE-ADM-06 — Attendance monitoring interface** 

**Summary:** Integrate the corresponding authorized workflow with the separate Admin Portal and existing user portals where applicable. 

###### **Tasks** 

- Build attendance summary cards and read-only table with date, class, status, effective time values where necessary and verification result. 

- Add responsive filters and no-match/error states; link technical issues to support without offering attendance actions. 

- Label open/flagged/incomplete and verification failures accurately; do not label them proof of misconduct. 

**Done when:** Monitoring reflects core data and exposes no edit, approve, reject, delete or time-in/out controls. 

**Depends on:** BE-ADM-06; matching prerequisite frontend contracts. 

Page 17 of 25 

Standalone implementation blueprint · 28 November 2026 ADMIN A1.0 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL / ADMIN PORTAL** 

ARCHITECTURE A1.0 

###### **Pair ADM-07 — Security monitoring** 

###### **BE-ADM-07 — Security event ingestion and review** 

**Summary:** Deliver the Worker-side contract, data access and security boundary for security monitoring. 

###### **Tasks** 

- Reuse actual authentication, QDTR, rate-limit and location-check event sources; extend structured event metadata only when necessary. 

- Implement redacted event list/detail and append-only review actions with findings, reviewer and optional ticket link. 

- 

- Define severity and review state; rate-limit noisy event generation and preserve original evidence. 

- 

- Treat GPS/IP anomalies as signals, not proof; no automated academic changes or suspension based only on anomalies. 

**Done when:** Real recorded events are visible, reviewed without rewriting evidence, and inaccessible to unauthorized users. 

**Depends on:** ADM-01, ADM-05; core security event instrumentation. 

###### **FE-ADM-07 — Security queue and investigations** 

**Summary:** Integrate the corresponding authorized workflow with the separate Admin Portal and existing user portals where applicable. 

###### **Tasks** 

- Build event filters, severity/state labels, safe evidence detail and review dialog. 

- Build event filters, severity/state labels, safe evidence detail and review dialog. • Add ticket linking and explicit findings; direct account actions through existing guarded account lifecycle rather than bypassing it. 

- Display uncertain or unavailable evidence and avoid false claims of spoof detection. 

- 

**Done when:** Admin can investigate and resolve review records; original event and audit history remain unchanged. 

**Depends on:** BE-ADM-07; matching prerequisite frontend contracts. 

Page 18 of 25 

Standalone implementation blueprint · 28 November 2026 ADMIN A1.0 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL / ADMIN PORTAL** 

ARCHITECTURE A1.0 

###### **Pair ADM-08 — Audit logs** 

###### **BE-ADM-08 — Central audit query and redacted export** 

**Summary:** Deliver the Worker-side contract, data access and security boundary for audit logs. 

###### **Tasks** 

- Extend existing audit coverage for admin actions, ticket transitions, account lifecycle, permission changes and sensitive detail/export access. 

- Implement bounded actor/action/date/result queries and redacted DTOs. 

- 

- Implement recent-MFA bounded CSV export with CSV formula-injection protection, no secrets, retention policy and export audit. 

- Verify immutable audit evidence, event consistency and no arbitrary audit deletion or update route. 

**Done when:** Sensitive actions are traceable; audit/export access is denied to ordinary users and no original logs can be modified through UI/API. 

**Depends on:** ADM-01, ADM-03, ADM-05, ADM-07; existing audit foundation. 

###### **FE-ADM-08 — Audit history and export interface** 

**Summary:** Integrate the corresponding authorized workflow with the separate Admin Portal and existing user portals where applicable. 

###### **Tasks** 

- Build searchable audit history, detail and filters; clearly label redacted information. 

- 

- Add export confirmation and step-up, loading/error states and pagination. 

- 

- No edit or delete controls; display actor and timestamps consistently. 

- 

**Done when:** Admin can inspect and export authorized audit data; unauthorized and oversized requests fail safely. 

**Depends on:** BE-ADM-08; matching prerequisite frontend contracts. 

Page 19 of 25 

Standalone implementation blueprint · 28 November 2026 

ADMIN A1.0 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL / ADMIN PORTAL** 

ARCHITECTURE A1.0 

###### **Pair ADM-09 — System announcements** 

###### **BE-ADM-09 — System announcement lifecycle** 

**Summary:** Deliver the Worker-side contract, data access and security boundary for system announcements. 

###### **Tasks** 

- Add system announcement table with audience, status and publish window; keep separate from classroom announcements. 

- Implement draft/edit/publish/archive and authorized user feed with audience/time filtering. 

- 

- Validate plain text or existing sanitized format, audit publishing and use idempotent scheduled activation if required. 

**Done when:** Published notices reach intended roles, drafts/expired/archive notices do not leak, and classroom announcements are unchanged. 

**Depends on:** ADM-01, ADM-02; core notification/feed and Cron services. 

###### **FE-ADM-09 — Announcement editor and user notices** 

**Summary:** Integrate the corresponding authorized workflow with the separate Admin Portal and existing user portals where applicable. 

###### **Tasks** 

- Build Admin list/editor, audience selection, preview, publish/archive confirmation and optional schedule. 

- Add user-side operational notice area without overwriting existing classroom announcements. 

- 

- Handle scheduled, published, archived and empty states with shared styles. 

- 

**Done when:** System notices display only for matching audience and active window; existing classroom feeds remain functional. 

**Depends on:** BE-ADM-09; matching prerequisite frontend contracts. 

Page 20 of 25 

Standalone implementation blueprint · 28 November 2026 ADMIN A1.0 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL / ADMIN PORTAL** 

ARCHITECTURE A1.0 

###### **Pair ADM-10 — System health** 

###### **BE-ADM-10 — Operational health and telemetry adapters** 

**Summary:** Deliver the Worker-side contract, data access and security boundary for system health. 

###### **Tasks** 

- Inventory existing Worker readiness, D1/R2, Resend outbox, OAuth, maps, PDF and Cron metrics. 

- Implement timestamped service status projections, freshness thresholds, bounded checks and failure aggregation. 

- Use verified provider telemetry if available; otherwise report UNKNOWN with reason. Avoid expensive or destructive health probes. 

- Protect metric endpoints, redact provider configuration and document runbook links. 

- 

**Done when:** Service status reflects actual evidence and timestamp; stale/missing telemetry is unknown, not fabricated healthy data. 

**Depends on:** ADM-01, ADM-02; core runtime/monitoring and Cron contracts. 

###### **FE-ADM-10 — System health dashboard** 

**Summary:** Integrate the corresponding authorized workflow with the separate Admin Portal and existing user portals where applicable. 

###### **Tasks** 

- Build status cards, last successful check, recent failures and metrics with clear data provenance. • Display degraded, unavailable and unknown states, plus manual refresh and runbook references. • Avoid secrets, infrastructure write controls and fake live metrics. 

**Done when:** Admin can distinguish confirmed problems from unavailable monitoring data; checks remain responsive and private. 

**Depends on:** BE-ADM-10; matching prerequisite frontend contracts. 

Page 21 of 25 

Standalone implementation blueprint · 28 November 2026 ADMIN A1.0 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL / ADMIN PORTAL** 

ARCHITECTURE A1.0 

###### **Pair ADM-11 — Operational reports and analytics** 

###### **BE-ADM-11 — Aggregate report queries and export** 

**Summary:** Deliver the Worker-side contract, data access and security boundary for operational reports and analytics. 

###### **Tasks** 

- Implement period-based user growth, classroom activity, attendance summaries, ticket resolution and security review aggregates. 

- Reuse canonical counts and define denominators, timezone and report scope; health trends only if instrumented. 

- Add bounded redacted CSV/PDF exports using verified existing renderer where applicable; step-up, audit and private access. 

- Limit expensive queries and block raw academic, sensitive location or unrestricted user exports. 

- 

**Done when:** Report totals reconcile with source data; access, limits, formula escaping and export ownership are tested. 

**Depends on:** ADM-02, ADM-04, ADM-05, ADM-06, ADM-07, ADM-08; ADM-10 if health reports enabled. 

###### **FE-ADM-11 — Operational reports and export UI** 

**Summary:** Integrate the corresponding authorized workflow with the separate Admin Portal and existing user portals where applicable. 

###### **Tasks** 

- Build report selection, date range filters, aggregate previews and export controls. 

- 

- Show units, date boundaries, zero/unknown and loading/error states. 

- 

- Use responsive tables and charts; hide reports whose dependencies were deferred. 

**Done when:** Reports show consistent real aggregates and authorized export downloads without exposing raw academic evidence. 

**Depends on:** BE-ADM-11; matching prerequisite frontend contracts. 

Page 22 of 25 

Standalone implementation blueprint · 28 November 2026 ADMIN A1.0 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL / ADMIN PORTAL** 

ARCHITECTURE A1.0 

###### **Pair ADM-12 — Admin settings and management** 

###### **BE-ADM-12 — Admin profile, MFA recovery and manager operations** 

**Summary:** Deliver the Worker-side contract, data access and security boundary for admin settings and management. 

###### **Tasks** 

- Implement own profile/security settings and step-up-controlled MFA recovery/reset using verified flow. 

- Complete manager-only invite/list/disable endpoints using one-use verified invitations and audited provisioning. 

- Protect last active manager using atomic conditional rules; disable/revoke Admin sessions immediately and document emergency recovery. 

- Keep ordinary admins from escalating capabilities; no public signup or unrestricted role changes. 

**Done when:** Only authorized managers can provision or disable other Admins; last-manager and recovery tests pass; existing users cannot be promoted silently. 

**Depends on:** ADM-01, ADM-03, ADM-08. 

###### **FE-ADM-12 — Admin settings and administrator management** 

**Summary:** Integrate the corresponding authorized workflow with the separate Admin Portal and existing user portals where applicable. 

###### **Tasks** 

- Build profile, password/MFA security and recovery guidance screens. 

- 

- For managers only, show Admin list, invite email, invitation status and disable confirmation. 

- 

- Display step-up requirements, expiry, failure and recovery states without exposing secrets. 

- 

**Done when:** Admin self-service and manager-only controls follow server permissions; invitation acceptance and revocation work end to end. 

**Depends on:** BE-ADM-12; matching prerequisite frontend contracts. 

Page 23 of 25 

Standalone implementation blueprint · 28 November 2026 

ADMIN A1.0 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL / ADMIN PORTAL** 

ARCHITECTURE A1.0 

###### **Pair ADM-13 — Integration QA and production release** 

###### **BE-ADM-13 — Security regression, migrations and deployment readiness** 

**Summary:** Deliver the Worker-side contract, data access and security boundary for integration qa and production release. 

###### **Tasks** 

- Test core migration from real prior schema; verify record counts/FKs, auth role checks and rollback/ forward-fix plan. 

- Run direct API negative tests for all Admin academic writes, cross-portal sessions, IDOR, CSRF, ticket attachment/internal note leakage and permission revocation. 

- Verify audit, support state machine, concurrency, rate limits, backups, provider failure and actual Worker runtime. 

- Apply migrations in isolated staging; feature-gate Admin release; document recovery and monitoring, then deploy reviewed release. 

**Done when:** All required integration/security tests pass in staging; no academic regression or privilege bypass; production smoke checks and recovery plan are documented. 

**Depends on:** All required Admin pairs; explicitly documented optional deferrals; core release verified. 

###### **FE-ADM-13 — End-to-end acceptance and handover** 

**Summary:** Integrate the corresponding authorized workflow with the separate Admin Portal and existing user portals where applicable. 

###### **Tasks** 

- Test Admin login/MFA, dashboard, users, classrooms, ticket conversations, read-only attendance, reviews, exports and settings using actual APIs. 

- Test Intern/Instructor normal attendance, correction, reporting, registration and co-instructor permissions after enabling Admin. 

- Verify 360px mobile, tablet and desktop, filter Save/Cancel, focus, errors and no unauthorized UI states. 

- Run lint/type-check/tests/build and record results; deliver admin guide, support runbook and known limitations. 

**Done when:** Required Admin and core journeys pass; optional deferrals are recorded; monitoring and handover are ready. 

**Depends on:** BE-ADM-13; matching prerequisite frontend contracts. 

Page 24 of 25 

Standalone implementation blueprint · 28 November 2026 ADMIN A1.0 REFERENCE | v1.9 normative supplement takes precedence 

**TERNSKOOL / ADMIN PORTAL** 

ARCHITECTURE A1.0 

###### **10. Acceptance, rollout and handover** 

###### **Required pre-release checks** 

|**Area**|**Acceptance evidence**|
|---|---|
|Identity|Public registration remains Intern/Instructor only; MFA<br>and session isolation work; Admin cannot enter<br>academic actor routes.|
|Academic integrity|Admin create/edit/delete/undo attendance, correction<br>decisions, grades, reports, roster/settings, pin resets and<br>format changes all denied; core users retain original<br>permissions.|
|Tickets|User ownership, internal note isolation, attachment<br>scope, status transitions, assignment, concurrency and<br>notification idempotency verified.|
|Account security|Reason and step-up required; revoke/suspend enforced<br>on subsequent API requests; restore does not revive<br>sessions; last manager protected.|
|Privacy|Sensitive DTOs redacted, export limits enforced, audit<br>logs immutable, retention and school approval<br>documented.|
|Monitoring|Aggregates reconcile; location flags not proof; stale/<br>unavailable telemetry clearly marked.|
|UX|Desktop/mobile/tablet, accessible focus, filter Save/<br>Cancel/Clear, real API loading/error/empty states.|
|Deployment|Reviewed migration from core schema, staging<br>verification, backup/restore drill, health and smoke<br>checks, rollback/forward-fix plan.|



###### **Rollout sequence** 

1. Finish and verify the core application; record exact baseline commit, adapter, migrations, co-instructor and revision status. 

2. Create separate Admin implementation branch/backlog. Inspect live role constraints and auth/session code, then build ADM-01 onward; keep feature flag OFF until security gates pass. 

3. Test additive migration and any necessary SQLite table rebuild in isolated staging. Confirm existing core records, files and routes remain intact. 

4. Provision first Admin securely, test MFA and recovery, run staging acceptance with representative accounts and anonymized data. 

5. Apply reviewed production migration, deploy gated release, verify core flows, enable Admin access for authorized accounts, observe monitoring and support queue. 

###### **Decisions to confirm before implementation** 

School approval for system-wide monitoring, retention, sensitive evidence access, suspension authority, MFA and recovery policy, ticket reopen window, notification rules and export limits. Confirm whether optional analytics and announcements belong in first Admin release. Proposed thresholds and schema/ path names are not verified against actual code. 

**Handover:** Deliver Admin setup and provisioning instructions, support ticket runbook, security incident procedure, data retention policy, recovery plan, migration/route list, test evidence and known limitations. The current Intern/Instructor documentation remains unchanged; once starting ADM-01, make only necessary shared integration updates and maintain this separate Admin specification. 

Page 25 of 25 

Standalone implementation blueprint · 28 November 2026 ADMIN A1.0 REFERENCE | v1.9 normative supplement takes precedence 

