TernSkool Sequential Development Workflow
Version 1.8 — 28 November 2026

This is one continuous implementation sequence from an empty or partially built repository to production release. Follow the 54 numbered tasks in order, using the stable BE/FE issue IDs from the revised System Architecture Design v1.8. There are 24 original feature pairs and three added pairs (13-R1, 13-R2 and 17-T); existing issue IDs are not renumbered. The numbers 1–54 here are execution positions, not GitHub issue numbers. Do not restart numbering between modules or create duplicate issues for existing features.
How to use this workflow
- Read architecture.md, standards.md, design.md (when applicable), the System Architecture Design v1.8 revision, and the relevant GitHub task. Inspect the existing repository before coding; preserve working code, migrations, routes, dependencies and established contracts. Use the revised rules where older documentation conflicts.
- Pair 13 is reported complete. Do not rebuild Pairs 01–13; verify relevant existing contracts and skip only implemented, verified work. The new revision issues are planned work, not completed features. The next task is 27. BE-13-R1; then FE-13-R1, BE-13-R2, FE-13-R2, Pairs 14–16, Pair 17-T, and Pairs 17–24.
- Complete backend before its matching frontend. For every task, pass its Done when checks before starting dependent work, or record an explicit agreed contract. Reuse actual endpoints; do not accept mock-only flows.
- Before the first new task, confirm product rules and remaining decisions: timezone, QDTR second factor, attendance accuracy/freshness and exception policy, document formats, file limits, retention and weather provider. Preserve public registration without invitation/approval; password registration creates the account after verified email, as described in architecture.md.
- All tasks require applicable role/ownership checks, validation, safe DTOs, accessibility, loading/empty/error states, and focused tests. Record actual files, migrations, routes, commands/results and unresolved assumptions. Run relevant lint, type-check, tests and build; never report unrun checks as passed.
- Use additive migrations and keep existing records intact. New weekend and location flags default OFF. No production database reset. The proposed schema/API names and accuracy policy must be reconciled with actual code before implementation.
Sequential implementation tasks
1. BE-01 — Runnable Cloudflare Worker foundation
- Audit the existing Next.js setup, Worker adapter, package scripts, dependencies, D1/R2 bindings, Resend and tests; prove routing, rendering, secure cookies, OAuth, uploads and PDF compatibility.
- Configure TypeScript, lint/format scripts, local/staging/production environments, typed bindings and placeholder-only .dev.vars.example; isolate secrets and data.
- Add health/readiness endpoints and clean-install CI baseline.
Done when: Clean checkout runs locally; Worker endpoint, D1 query and R2 read/write succeed; adapter limitations and environment setup are documented.
2. FE-01 — Next.js application shell and route groups
- Establish public, Intern and Instructor layouts and route groups; public browsing is not an account role.
- Build shared header/footer, role-aware navigation shell and route loading/error/not-found/access states.
Done when: Layouts render in Worker runtime on mobile and desktop; no protected data leaks or duplicate layout markup.
3. BE-02 — D1 schema and Drizzle foundation
- Define identity, profile, OAuth, session, OTP, classroom, membership, audit and workflow entities following approved schema.
- Use SQLite-compatible types, UTC timestamps, local dates, integer minutes, foreign keys, CHECK/UNIQUE constraints and query-driven indexes.
- Commit reviewed Drizzle migrations, minimal DAL and safe development seeds.
Done when: Fresh local D1 migrates cleanly; constraints and concurrent uniqueness tests pass without PostgreSQL assumptions.
4. FE-02 — Design system and reusable UI primitives
- Follow docs/design.md and standards.md: Inter, existing brand tokens, responsive spacing, fields, buttons, cards, tables, pagination, dialogs and status badges.
- Reuse accessible loading, empty, error, confirmation and toast components; keep labels, contrast and keyboard focus.
Done when: Shared primitives work on supported widths and match documented tokens; no duplicate styling system.
5. BE-03 — Worker API and security foundation
- Standardize /api/v1, validation, safe DTO/error envelopes, request IDs and redacted logs.
- Implement trusted origins, CORS, CSRF, secure headers, rate limits and session/role/ownership helpers; use parameterized D1 access.
Done when: Sample API works; malformed, guest, wrong-role and cross-owner calls fail safely; secrets never reach client or logs.
6. FE-03 — Shared API client and protected navigation
- Create typed same-origin API client, normalized errors, field validation, pending/duplicate-submit handling and safe retries.
- Connect role-aware route guards and session-dependent UI; clear private cached state at logout/account change.
Done when: Protected routes expose no private data before authorization; API errors have consistent accessible states.
7. BE-04 — Public registration and Intern ID generation
- Validate normalized email, names, password and explicit allowed role; preserve verified-email registration flow and no Instructor invitation or manual approval.
- Hash passwords securely and allocate a server-generated unique five-digit string ID only to Interns, with bounded collision handling and D1 uniqueness.
- Reject client-generated ID, status, privilege or later role changes.
Done when: Both roles can register through the approved flow; leading zeros survive; concurrent uniqueness and invalid-input tests pass.
8. FE-04 — Public registration experience
- Build First Name, Last Name, Email, Password, Confirm Password and account type inputs; use existing form and API helpers.
- Show verification/next-step state, then returned read-only Intern ID after account creation; no Instructor approval screen.
Done when: Both registration flows work; validation errors are readable and no privileged fields are submitted.
9. BE-05 — Authentication, session lifecycle and Google OAuth
- Implement credential login, server-authoritative identity, JWT secure HttpOnly cookies, refresh/rotation, expiry, revocation and logout using existing D1 session contract.
- Use approved Google Authorization Code + PKCE flow with state and verified email; do not silently merge accounts or switch roles.
Done when: Both roles authenticate; expired/revoked sessions fail; OAuth success/failure and role boundaries are tested.
10. FE-05 — Login, Google sign-in and role-aware session UI
- Connect login, Google registration/login intent, logout and role-based navigation to real API.
- Show authenticated user identity, correct page titles and Intern ID; handle errors, verification redirects and expired sessions.
Done when: Both roles navigate correctly; sign-out clears private data; no JWT is stored in browser storage.
11. BE-06 — Resend, OTP and account recovery
- Implement verification and password recovery with protected OTP representation, expiry, attempt/resend limits, one-time consumption and generic recovery responses.
- Preserve pending-registration encryption/cleanup, verified account creation and D1 session revocation; use existing Resend outbox, retry and Cron contract.
Done when: Valid OTP completes intended action; invalid/expired/reused challenges fail; delivery failures are observable and never reported as delivery success.
12. FE-06 — Verification and password recovery screens
- Build verification, resend countdown, forgot-password, OTP and reset screens with accessible errors and safe retry states.
- Reuse actual pending-registration and session behavior; avoid account enumeration.
Done when: Verification and recovery flows work end to end, including expiry, retry and provider failure.
13. BE-07 — Classroom lifecycle and membership APIs
- Create/list owned classrooms, generate/rotate unique invitation code, validate target hours and term metadata.
- Enforce active classroom, valid code, active Intern, no duplicate membership and one active OJT membership; archive with retention rather than destructive deletion.
Done when: Classroom and membership operations are owner scoped, concurrent joins are safe and historical evidence survives archiving.
14. FE-07 — Classroom creation and Intern joining
- Build Instructor classroom list/create and Intern My Class join flow; show classroom cards, invitation code and no-class guidance.
- Integrate real API and accessible loading, validation and success states.
Done when: Instructor can create class; eligible Intern joins once; invalid code, unauthorized and archived classroom states work.
15. BE-08 — Owned classroom detail, roster and settings APIs
- Expose owned classroom detail, member roster and allowed settings (name, image metadata, target hours, term).
- Scope every member read through classroom ownership; return progress DTO contract and reuse canonical hours when available; do not invent totals.
Done when: Only owner updates settings; enrolled Intern sees permitted class data; settings/roster contract is verified.
16. FE-08 — Classroom overview, roster and settings
- Build Instructor classroom tabs, Interns table (name, ID, progress/action columns), classroom settings and Intern My Class detail shell.
- Reuse class data for announcements, requirements, DTR and grades as their pairs are completed; do not mock missing backend dependencies.
Done when: Owned tabs and settings function; no-class, empty roster and error states work; later pair controls extend these existing screens.
17. BE-09 — Announcements and member visibility
- Create, edit, list and soft-archive announcements using existing class-scoped routes, plain-text validation and optional private attachment contract.
- Preserve author/timestamp/audit history and active-member visibility; send notifications only if required.
Done when: Only owner mutates; active members see active feed; archived content and private attachments remain correctly scoped.
18. FE-09 — Announcement composer and Intern feed
- Build create/edit/archive controls and Intern announcement feed using shared components.
- Show attachments only through authorized downloads when file support is available; handle pending/error/empty states.
Done when: Announcement changes are reflected in the correct class; no unauthorized attachment or archived feed leakage.
19. BE-10 — Private R2 upload and download service
- Implement upload intents, completion, private metadata, authorized download and retention-aware deletion for profile/class images, templates, attachments and generated PDFs.
- Validate file limits, signatures, type, ownership and object keys; reuse existing bindings and avoid public bucket access.
Done when: Valid files are accessible only to authorized actors; invalid files and cross-class downloads fail; referenced files cannot be deleted unsafely.
20. FE-10 — Shared file upload and download controls
- Build reusable file picker/uploader, progress, validation, retry and private download controls.
- Integrate supported existing upload categories; no raw storage credentials or permanent public file URLs.
Done when: Real uploads/downloads work; rejected files, errors and permission states are understandable.
21. BE-11 — Profile and account settings APIs
- Support own allowed profile fields, contact details and R2 image references.
- Require current credential/OTP verification for password/email changes; preserve existing session revocation and email-change policy.
Done when: Only owner changes allowed fields; sensitive updates require verification and old file cleanup preserves referenced data.
22. FE-11 — Intern and Instructor account settings
- Build profile/avatar, name, contact, email and password actions using current settings and verification flows.
- Refresh navbar identity after profile updates; show Intern ID read-only.
Done when: Both roles update own profile safely; pending, error and verified-change states work.
23. BE-12 — Requirements and submission workflow
- Implement owned requirement publishing, deadline/instructions and optional private template; allow eligible Intern submission with files/comments.
- Implement versioned review, feedback and existing bulk actions where supported; enforce classroom, deadline and private-file authorization.
Done when: Only permitted submissions/reviews succeed; version history, deadlines and file access tests pass.
24. FE-12 — Requirements and submission interface
- Build Instructor requirements and submission table, template controls, review/feedback and existing bulk actions.
- Build Intern requirement cards, deadline/instructions, template download, uploader, comment and status.
Done when: Intern submits and Instructor reviews real data; empty, late, error and revision states behave correctly.
25. BE-13 — Shared attendance engine and DTR history (reported complete)
- Preserve the existing authoritative portal attendance service, UTC timestamps, campus-local date, active membership and one-record/day rules.
- Keep 30-second portal undo, eight-hour time-out limit, flagged incomplete records, integer-minute calculation and conditional D1 writes. Public QDTR writes remain disabled until approved identity verification exists.
- Verify history and owned-class list; the original weekday-only default is revised by BE-13-R1 and location checks by BE-13-R2.
Done when: Existing weekday, undo, duration, duplicate, membership and history behavior is verified; no rebuild or historical data rewrite.
26. FE-13 — Intern DTR and Instructor DTR view (reported complete)
- Preserve the existing DTR card, time controls, undo, history, rendered hours, status and correction actions; preserve Instructor DTR table and pagination.
- Use server-provided permitted actions; replace unconditional weekend disabling only in FE-13-R1.
Done when: Existing completed attendance UI remains functional; revision tasks extend rather than duplicate it.
27. BE-13-R1 — Membership weekend attendance policy
- Add weekend_attendance_enabled (default 0) to classroom_memberships; expose it in owned roster and own attendance eligibility DTOs.
- Add authorized PATCH for one membership; validate boolean, active membership and classroom ownership. Audit previous/new values and actor.
- Replace hard-coded Saturday/Sunday rule in shared attendance service with server timezone + membership permission. Recheck on time-in and time-out; preserve one-record/day, second factor, and server minutes.
- Update policy/allowed-action responses and regression tests; never modify historical records when a switch changes.
Done when: Existing weekday and duplicate/replay tests still pass; both weekend days succeed only for enabled members. Disabled members and wrong-class or intern mutation requests fail; toggle audit and persistent value verified.
28. FE-13-R1 — Weekend attendance controls
- Add Weekend Attendance switch to each Intern row/action drawer; show Enabled/Disabled, pending, save error and accessible text. Confirm disabling if an open weekend DTR exists.
- Refresh row after successful mutation; display server policy and reason on Intern DTR. Remove unconditional weekend button disabling.
- Show Saturday/Sunday in history and downstream calendars when valid; keep existing filters, corrections and hour display.
Done when: Instructor can enable or disable one intern without affecting others; reload preserves state. Intern sees the correct weekend action and reason; no direct mutation control or client-side bypass.
29. BE-13-R2 — Location slots, locked pins and geofence
- Add classroom location_required and policy revision; create named location slots with radius in meters (1,000-3,000), active state and audit. Reject enablement without active slots.
- Create immutable membership pin per active slot; validate finite lat/lon, name and ownership; enforce one active pin per membership/slot, with atomic create/reset. Instructor reset revokes; no intern edit/delete.
- On each time-in/out load current policy and active pins; validate fresh coordinate DTO and accuracy, compute distance on Worker, accept if any eligible pin meets threshold. Record matched pin, distance and policy snapshot; preserve original DTR fields.
- Return stable errors for setup required, permission/position missing, poor accuracy, outside radius, and changed policy. Guard writes against concurrent slot/reset/policy changes.
- Require reported accuracy <= 3,000 m and accept when Worker-computed position distance is within any active pin radius; reject less reliable readings and positions outside all active pin radii. Default radius 1,000 m; flags OFF; avoid storing raw live coordinates by default.
- Preserve 30-second portal undo and evidence integrity, eight-hour limit and historical eligibility. If policy changes block Time Out, direct to correction/support; audit any approved exception.
Done when: 2 active slots permit 2 independently locked pins, a 3rd is rejected; resets allow replacement without altering history. Inside/outside/boundary, disabled policy, permission failure, cross-class, concurrent pin creation/reset and QDTR parity tests pass.
30. FE-13-R2 — Classroom and intern location workflows
- Add Locations toggle, Add Location, name/radius fields, save/deactivate controls and slot count in classroom settings.
- Show each intern’s configured slots, map pin and radius, and instructor-only Remove/Reset Location confirmation.
- Intern selects company pin with map click or Use Current Location, reviews name/radius and confirms permanent save. Render saved pins read-only; show remaining slots and contact-instructor hint.
- Request fresh position on DTR action only if required; show permission, retry, out-of-range and setup states; reuse the API client.
- Integrate OpenFreeMap via MapLibre for display and browser Geolocation API over HTTPS for position. Request location only on explicit setup or required attendance action; no background tracking. Show attribution, retry and mobile permission states.
Done when: Map and radius display work on desktop/mobile; saved pins cannot be moved after reload; authorized reset restores setup. DTR actions reflect server acceptance; map tile failure never bypasses enforcement.
31. BE-14 — Public weather adapter and QDTR bootstrap
- Implement safe public bootstrap and cached weather context through Worker adapter; weather failures never block attendance.
- Require approved second factor, one-use challenge and rate limits before attendance; return minimal policy/action DTO after verification, never exact company pins publicly.
- Reuse revised shared attendance service, weekend and geofence rules; public writes remain disabled until secure challenge is implemented.
Done when: Public data is safe; verified QDTR enforces identical attendance rules and direct API bypass/replay fails; weather has graceful fallback.
32. FE-14 — Public landing page and QDTR kiosk
- Build landing hero, product explanation, real links, footer, QDTR date/time and weather display.
- Implement ID + approved verification, server-provided permitted actions and conditional geolocation for both Time In/Out; explain weekend/location blocks and retry without exposing pins.
Done when: Landing is responsive; weather failure is non-blocking; verified QDTR uses same rules as Intern DTR, with accessible error states.
33. BE-15 — DTR correction requests and Instructor decisions
- Allow a proposed time-out and reason on eligible attendance records; time-in is immutable. Preserve original snapshots and one pending request per record.
- Only owning Instructor approves/rejects with feedback; apply the approved time-out atomically without changing time-in, retain historical weekend eligibility and location evidence, and validate the original local date and eight-hour limit.
- Record audited exception/support decisions without fabricating location or awarding hours automatically.
Done when: Pending requests do not alter totals; approved corrections reconcile canonical minutes; wrong owner and duplicate reviews fail.
34. FE-15 — Intern corrections and Instructor review queue
- Build request form/history and Instructor decision queue with date, proposed/original times, reason, feedback and status.
- Include valid weekend records and show guidance for location-blocked clock-out; reuse shared API and confirmations.
Done when: Correct roles can request/review; approved and rejected states and totals update accurately; errors are actionable.
35. BE-16 — Private daily accomplishment records and calendar APIs
- Return calendar eligibility from the Intern's own closed DTRs, including eligible weekends; open/incomplete and foreign DTRs remain ineligible.
- Save and edit one private daily record per DTR; derive date, membership and hours from attendance, version every save with an expectedVersion guard, and verify private attachment ownership.
- Enforce weekly locks and idempotent create retries; do not emit daily submission events, instructor notifications or review-queue content.
- Retire daily submit/unsubmit and instructor review APIs while preserving legacy audit history.
Done when: Eligible saves persist; duplicates, stale edits, locked dates and foreign access are denied; no daily submission or instructor review is created.
36. FE-16 — Accomplishment calendar and private daily editor
- Build No DTR, Open/ineligible, DTR only and Saved states; entries included in a weekly PDF remain labeled Saved. Show eligible weekends and server-provided lock reasons.
- Use a calendar date/DTR summary and shared editor for title, activities and private attachments with Save/Cancel and unsaved-change warning; show the source date and hours read-only.
- Preserve editor input on failure and refresh canonical calendar state after a confirmed save; keep legacy history read-only where appropriate and remove daily submit/review navigation.
Done when: Saved content survives reload and remains private; invalid dates cannot open the editor; stale/locked errors support safe recovery and no daily submission action is available.
37. BE-17-T — Generic document formats and render foundation
- Create document_formats and document_format_versions; support one draft and one active published version per classroom/type. Publish atomically; preserve older versions and referenced logo assets.
- Validate layout JSON: text, headings, images (private logo asset IDs), tables, bound scalar fields and repeating rows; enforce page size, margin, style, block/row limits and type-specific field allow-list. Reject raw HTML/JS, remote image URLs and arbitrary expressions.
- Add authorized create/read/save/preview/publish APIs; use R2 uploader with classroom-scoped logos; preview with sample data or explicitly scoped real records.
- Prove renderer runs in Worker runtime with fonts, wrapping, tables, images and page breaks; reuse PDF adapter and store/stream authorized output.
- Include document_format_assets references; bind only type-specific allow-listed fields from architecture.md. Require the published Weekly Accomplishment format before weekly report generation or submission; require Monthly DTR publication only for the Intern's Monthly DTR download. Do not fall back to a default layout. Rate-limit generation and prove Worker PDF compatibility.
Done when: Drafts are not used in exports; separate types publish independently and older versions remain retrievable for snapshots. Unknown fields, cross-class access, unsafe content and oversized layouts are rejected; preview and final PDF use same renderer.
38. FE-17-T — Instructor generic format document editor
- Add Create/Edit Monthly DTR Format and Create/Edit Weekly Accomplishment Format with draft/published indicators.
- Open a blank printable page; toolbar for text, heading, font size, bold/italic/underline, alignment, logo upload, table insertion, rows/columns, and Insert Field. Support moving/removing blocks, basic undo and page preview.
- Display the correct type-specific fields and repeating table rows; label placeholders; save draft, preview sample, publish with confirmation, and warn on unsaved changes.
- Expose distinct Monthly DTR and Weekly Accomplishment data catalogs, static logo/title/signature content, table binding and sample preview. Do not build an unrestricted Word clone or provide intern format editing.
Done when: Instructor creates both layouts independently, saves/reopens drafts and publishes; preview displays logo, title, placeholders and repeating rows. Editor is keyboard usable; no intern editor controls or cross-class assets; exported layout follows preview.
39. BE-17 — Weekly accomplishment aggregation, PDF and review
- Consolidate eligible daily report versions for the selected campus-local Monday–Sunday week, including valid weekends; enforce missing-day policy and no duplicate weekly submission.
- Require only the classroom's published WEEKLY_ACCOMPLISHMENT format; bind authorized report data, record the exact weekly format version and daily item versions, and generate a private R2 PDF. Monthly DTR publication is independent.
- Preserve generated/submitted/review state; unsubmitted regeneration may use latest format but submitted PDFs are immutable.
Done when: Preview and download reflect correct published weekly layout and source data; template edits do not alter submitted PDFs or Monthly DTR; authorization and week-boundary tests pass.
40. FE-17 — Weekly report preview, submission and review
- Build week selector, included/missing daily report summary, format label/version and authorized PDF preview/download. Show an actionable setup dialog and disable generation/submission only while the Weekly Accomplishment format is unpublished.
- Keep Submit separate from generation; show submission status, Instructor review, feedback and history; handle duplicate/generation errors.
Done when: Intern previews/downloads and submits correct week; Instructor reviews only owned class; submitted snapshot remains unchanged.
41. BE-18 — Canonical progress and Monthly DTR export
- Use one canonical server aggregation of accepted closed attendance and approved corrections for rendered/remaining minutes, progress, roster, dashboards and evaluation gate.
- Provide an Intern-only PDF endpoint with month=YYYY-MM, campus-local month boundaries, active membership records and the published MONTHLY_DTR format; include valid weekends and exclude incomplete rows from totals.
- Keep the Instructor responsible for publishing the format, not downloading the Intern's Monthly DTR; use the bounded Worker renderer and private, authorized download.
Done when: Month totals reconcile to accepted records; overall progress is unchanged; monthly format is independent of weekly; Instructor and cross-user/class downloads fail.
42. FE-18 — Intern Progress, roster metrics and Monthly DTR download
- Show target/rendered/remaining hours, progress and DTR history using canonical API; extend Instructor roster hour columns.
- Add month selector and Download Monthly DTR PDF to the Intern's DTR and shared Attendance Logs views, not Progress or Instructor attendance. Show a setup dialog when the published format is missing, plus loading, empty and generation errors; no Intern format editor.
Done when: Downloaded PDF follows the Instructor-published monthly format, selected month and server totals; corrected/time-out data refreshes progress.
43. BE-19 — Role-specific dashboard aggregates and pagination
- Provide Intern progress, recent DTR/reports, announcements and due-soon requirements; Instructor active classes, counts and currently timed-in Interns.
- Use canonical progress and owner scope; paginate currently timed-in rows five per page and include valid weekend activity.
Done when: Aggregates match D1; pagination and cross-class denial tests pass.
44. FE-19 — Intern and Instructor dashboards
- Build both dashboard experiences with real data, five-row pagination for currently timed-in Interns, and per-widget loading/empty/error states.
- Reuse existing class and progress DTOs, navigation and profile identity.
Done when: Both dashboards render correct authorized metrics on mobile/desktop with no mock data.
45. BE-20 — Evaluation eligibility, grade and release rules
- Enforce target-hour gate using canonical accepted minutes; validate grade, remarks, classroom ownership and evaluation state.
- Preserve audit and release rules, including historical evaluation basis when target changes.
Done when: Exact target qualifies, below target fails; only owner can evaluate and correct Intern reads released result.
46. FE-20 — Instructor evaluation and Intern grade view
- Build grade/evaluation form and eligibility/remaining-hour guidance; show released grades and remarks to Intern.
- Use server confirmation, validation and review status.
Done when: Evaluation UI mirrors authoritative gate; Intern cannot edit grades; unauthorized requests fail.
47. BE-21 — Notifications, Resend and scheduled jobs
- Reuse outbox for required OTP/recovery and domain notifications; add reminders and cleanup only when needed.
- Use UTC Cron Triggers, idempotency, bounded retries and observable delivery failures.
Done when: Retries and repeated schedules do not duplicate messages; provider failures are traceable.
48. FE-21 — Notification feedback and existing dashboard states
- Surface required notification/action feedback in existing dashboards and flows, with relevant links and status.
- Do not promise mailbox delivery; preserve role scope and accessible empty/error states.
Done when: Feedback reflects actual server/provider state and only authorized data.
49. BE-22 — Central audit and retention-safe lifecycle
- Audit sensitive account/classroom actions, attendance, corrections, evaluations, weekend toggles, slot lifecycle, pin locks/resets, denied attendance, exceptions and template publication.
- Retain referenced pins, format versions, logos and submitted PDFs; use minimal actor/time/entity metadata, no raw live coordinates in logs; confirm school retention policy.
Done when: Changes are traceable; cleanup cannot delete required evidence; authorization and retention tests pass.
50. FE-22 — History, timelines and safe archive behavior
- Expose existing authorized history/status views and confirmations for archive/reset/publish actions where appropriate.
- Avoid exposing unrelated member data or precise live location; explain irreversible actions and retained history.
Done when: History and archive behavior are clear, authorized and consistent after reload.
51. BE-23 — Worker/D1/R2 security and business-rule testing
- Run migrations against fresh and populated test D1; test auth, OTP/OAuth, uploads, permissions, D1 concurrency, canonical durations, undo and corrections.
- Test weekend toggle, both weekend days, midnight, location OFF, missing/stale/invalid/poor position, 1–3 km and conservative boundary, multiple slots, pin reset/deactivation races, and verified QDTR parity.
- Test template JSON/asset validation, version conflict, independent formats, PDF totals, long tables, monthly/week boundaries and immutable weekly snapshots; review CSRF, XSS, rate limits, session expiry and secret exposure.
Done when: Actual backend/Worker integration tests pass or blockers are documented; no unresolved release-critical security defect.
52. FE-23 — End-to-end, accessibility and quality assurance
- Run critical registration/login, classroom, attendance, QDTR, reports, requirements, corrections and evaluation browser flows.
- Verify weekend switch, map setup/locked pins, mobile permission/error flows, both format editors, preview/download, long tables and responsive keyboard states.
- Run relevant formatting, lint, type-check, tests and production build; conduct representative user acceptance tests.
Done when: Critical journeys pass and release blockers resolved; actual test/build results and known limitations documented.
53. BE-24 — Staging, production deployment and recovery
- Prepare isolated staging and production Worker/D1/R2, Resend, OAuth, secrets, trusted domains, Cron and monitoring; back up D1/R2 and test recovery.
- Apply reviewed additive migrations before deploying code; test populated data with flags OFF, Worker PDF compatibility and rollback without data loss.
- Verify health, auth, private storage, email and new policy/format endpoints; document runbooks, retention, alerts and recovery.
Done when: Staging/production smoke tests succeed; backups, migration history, rollback and monitoring are verified; no dev secrets/test data in production.
54. FE-24 — Production frontend verification and handover
- Verify real production public pages and both portals, legacy attendance/exports, weekend permissions, mobile HTTPS geolocation, map CSP/attribution and both PDF formats.
- Provide Intern/Instructor guides, setup instructions, environment variable names, migration/deploy commands, observed acceptance checks and known limitations.
Done when: All critical UI/API flows verified in production; documentation and recovery guidance are usable; remaining limitations explicitly recorded.
Final Project Completion Criteria
TernSkool is ready for release when:
- Public Intern and Instructor registration follows the approved verification flow without invitation or manual approval; Intern IDs are unique five-digit strings and roles are immutable.
- Both roles authenticate and access only authorized resources; instructors manage only owned classrooms, members, announcements, requirements, corrections and evaluations.
- Existing attendance safeguards remain intact (server timestamps, one record per local date, 30-second portal undo, eight-hour limit, correction history and canonical rendered minutes).
- Weekday attendance works by default; Saturday and Sunday actions require the owning Instructor's per-membership permission and server enforcement.
- Location enforcement is optional and default OFF. When ON, interns register only allowed company slots; pins are immutable except for instructor reset; both Time In and Time Out satisfy the server-validated configured 1–3 km radius and accuracy policy. No continuous tracking; browser geolocation is not tamper-proof.
- Eligible weekend records appear in DTR history, daily/weekly reports, Monthly DTR and progress; policy changes never erase historical evidence.
- Instructors independently create, preview and publish Monthly DTR and Weekly Accomplishment formats with titles, logos, fields and repeating tables. Weekly reports require only the Weekly Accomplishment format and use the exact published weekly version; Monthly DTR downloads require only their own published format and are Intern-only; submitted weekly snapshots remain unchanged.
- Private files and PDFs remain authorized; rendered hours and evaluation eligibility use one consistent server rule.
- Empty/error/loading/permission states, accessibility and responsive interactions are verified; required tests, security checks and production build pass.
- Production is deployed with secrets, reviewed migrations, monitoring and tested D1/R2 recovery procedures; known limitations and stakeholder decisions are documented.