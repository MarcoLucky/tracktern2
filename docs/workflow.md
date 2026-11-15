TrackTern Sequential Development Workflow
This is one continuous, strictly numbered implementation sequence from an empty or partially built repository to production release. Follow tasks from 1 through 48 in order; do not treat them as separate phases or restart numbering between modules. Complete each task's Done when checks before moving to the next dependent task. Inspect the current repository first and skip only work that is already implemented and verified.
1. Confirm the product rules
- Confirm the Intern and Instructor roles, public registration, immediate account creation, five-digit Intern ID, classroom rules, attendance rules, reporting rules, and required-hour evaluation rules.
- Confirm the application timezone and the source of truth for attendance timestamps.
- Confirm the QDTR identity-verification method. An Intern ID alone must not be enough to create or alter an attendance record.
- Confirm file limits, allowed file types, report formats, retention rules, and weather provider.
Done when: The business rules and edge cases are written down, contradictions are resolved, and no implementation depends on an unstated assumption.
2. Audit the existing repository
- Inspect the current Next.js setup, Worker runtime/adapter, routing, package scripts, dependencies, D1 bindings, Drizzle schema, R2 setup, Resend integration, and existing tests.
- Identify reusable components, API handlers, validation, authentication, and database utilities.
- Check that the chosen Next.js-on-Workers deployment path supports the app's required routing, rendering, uploads, OAuth, and API behavior.
Done when: The existing implementation and gaps are documented; the runtime can run a small page, Worker endpoint, and D1 query locally.
3. Establish the development baseline
- Configure TypeScript, linting, formatting, environment files, package scripts, and consistent error handling.
- Keep the existing package manager and conventions unless there is a clear reason to change them.
Done when: A clean install, type check, lint, and basic development start work using documented commands.
4. Configure Cloudflare environments
- Configure local, preview/staging, and production Worker settings.
- Define D1, R2, and required environment bindings for each environment.
- Keep secrets out of source control and provide safe .dev.vars.example placeholders.
Done when: The local Worker can read its D1 binding and write/read a test object in local R2; preview and production bindings are documented separately.
5. Set up D1 and Drizzle migrations
- Create the initial D1 schema and migration workflow.
- Define the core user, profile, session, classroom, membership, and audit-related records needed by later modules.
- Add foreign keys, unique constraints, check constraints, and query-driven indexes.
- Use SQLite-compatible types and date/time conventions.
Done when: A new local D1 database can be created entirely from migrations, constraints behave as expected, and migration instructions are documented.
6. Build the shared Worker/API foundation
- Establish the existing route-handler pattern, request parsing, validation, response format, error mapping, and safe logging.
- Add reusable database access only where multiple modules genuinely need it.
- Define API versioning and naming consistently with the architecture.
Done when: A sample endpoint validates input, reads D1, returns the standard response, and handles malformed input and database errors without exposing secrets.
7. Implement the security foundation
- Configure trusted origins, CORS policy, CSRF protection for cookie-authenticated mutations, secure headers, and rate limiting for sensitive routes.
- Establish authentication and authorization helpers with role and record-ownership checks.
- Ensure secrets and private data are never returned to the browser or written to logs.
Done when: Automated tests prove that guests, wrong-role users, and users who do not own a record cannot access protected operations.
8. Establish the design system
- Add Inter typography, color tokens, spacing, responsive rules, buttons, fields, cards, badges, tables, dialogs, and reusable feedback states.
- Follow #file:docs/design.md and reuse existing UI dependencies where suitable.
Done when: Shared components use the documented tokens, work on mobile and desktop, and provide visible focus and accessible labels.
9. Build application layouts and navigation
- Implement the public layout and separate Intern and Instructor authenticated layouts.
- Add role-aware navigation, page titles, profile identity display, breadcrumbs where needed, and common loading/error/empty states.
- Do not treat public browsing as an account role.
Done when: Public, Intern, and Instructor routes render the correct layout and navigation, and unauthorized users are redirected or shown an appropriate access response.
10. Implement user and profile data
- Add the D1 schema and resources for Intern and Instructor accounts, profile fields, session records, OAuth identities, OTP/reset records, and required timestamps.
- Store passwords with a suitable password-hashing algorithm; never store plaintext passwords.
Done when: Both account types can be represented without role ambiguity, sensitive fields are excluded from public resources, and database constraints prevent duplicate account identities.
11. Implement five-digit Intern ID generation
- Generate an ID only for Intern accounts during server-side account creation.
- Keep IDs as five-character strings so leading zeroes are preserved.
- Enforce uniqueness in D1 and make generation safe under simultaneous registrations.
- Define behavior for collisions and exhaustion; never accept a client-selected Intern ID.
Done when: Every newly created Intern receives exactly one unique five-digit ID, concurrent registrations do not duplicate IDs, and Instructor accounts do not receive an Intern ID.
12. Implement public registration
- Build the registration UI for First Name, Last Name, Email, Password, Confirm Password, and account type.
- Allow both Intern and Instructor to register publicly and create their account immediately.
- Validate the role against the allowed values on the server; do not accept arbitrary role or privilege fields.
- Apply email normalization, duplicate checks, password rules, and rate limits.
Done when: Intern and Instructor registrations both succeed without invitation or manual approval; invalid roles, duplicate emails, weak passwords, and forged privilege fields are rejected.
13. Implement login, logout, and session handling
- Implement email/password login, JWT session issuance, secure HttpOnly cookie settings, expiry, logout, and session revocation.
- Add Google OAuth sign-in and safely link identities to existing accounts.
- Protect role-specific routes and API operations on the server.
Done when: Both roles can log in and out, expired/revoked sessions fail, Google OAuth handles success and failure safely, and role boundaries are enforced by API tests.
14. Implement email verification and password recovery
- Integrate Resend for verification and password-reset OTP delivery.
- Store only a protected representation of OTPs, enforce expiry and attempt limits, and prevent OTP reuse.
- Avoid revealing whether an email address is registered in password-recovery responses.
Done when: Valid OTPs complete the intended flow, expired/incorrect/reused OTPs fail, and email delivery failures are handled without falsely reporting success.
15. Implement shared account settings
- Add profile photo, contact number, and role-appropriate profile fields.
- Implement password and email changes with current-credential or OTP verification as appropriate.
- Use private R2 storage for profile images and enforce ownership and upload validation.
Done when: Users can update only their own allowed fields, sensitive changes require verification, old private files are cleaned up safely, and unauthorized changes are rejected.
16. Implement shared file-storage utilities
- Add the minimal R2 upload, metadata, authorized download, and deletion operations needed by requirements, reports, and profile images.
- Enforce file type, size, ownership, and safe object-key rules on the server.
Done when: Valid files can be uploaded and downloaded by authorized users, invalid files are rejected, private objects are not publicly readable, and deletion removes the intended object without deleting unrelated files.
17. Build the landing page
- Implement the public hero, product explanation, feature sections, workflow explanation, calls to action, and footer.
- Apply the design system, responsive layouts, metadata, and accessible navigation.
Done when: The landing page works across supported screen sizes, all links lead to real routes, and no placeholder feature claims are presented as working functionality.
18. Build the QDTR page and weather display
- Show current date/time and a weather-backed page background or summary.
- Fetch weather through a Worker-side integration or approved provider; handle missing keys, rate limits, and provider failure gracefully.
- Keep weather failure independent from attendance functionality.
Done when: Weather renders when the provider is available, a useful fallback appears when unavailable, and no private provider key is exposed to the browser.
19. Implement secure QDTR attendance actions
- Build the Intern ID input and the approved additional identity-verification step.
- Implement time-in and time-out using server timestamps and the configured application timezone.
- Enforce Monday–Friday attendance on the backend, not only by disabling buttons in the UI.
- Prevent duplicate time-ins, time-outs without an open entry, multiple open entries, and invalid time ordering.
Done when: Valid attendance actions create the correct DTR record; Saturday/Sunday and invalid transitions are rejected by the API; an Intern ID alone cannot authorize attendance.
20. Build the Instructor dashboard
- Display active classrooms, enrolled Intern counts, currently timed-in Interns, and managed classroom information.
- Add server-side pagination of five currently timed-in rows per page.
- Use real API data and clear loading, empty, and error states.
Done when: Dashboard values match D1 data, pagination returns the correct five-row pages, and Instructors cannot see another Instructor's private classroom data.
21. Implement classroom creation and management
- Add classroom create, list, detail, update, and delete operations.
- Store classroom name, target hours, semester, academic year, settings, and owner Instructor.
- Generate a unique classroom invitation code server-side.
Done when: An Instructor can manage only their own classrooms, codes are unique, invalid target hours are rejected, and deletion follows the agreed membership/data-retention rules.
22. Implement Intern classroom joining
- Allow an authenticated Intern to enter a valid classroom code.
- Enforce valid code, active classroom, no duplicate membership, and any agreed enrollment limit.
- Link the Intern to the classroom with a membership record.
Done when: A valid Intern can join once, invalid/expired codes fail, Instructors cannot join as Interns, and a membership cannot be duplicated.
23. Implement classroom Intern management
- Show Intern name, five-digit ID, rendered hours, remaining hours, progress percentage, and available actions.
- Calculate totals from approved/valid DTR entries using one shared server-side rule.
Done when: Classroom totals match DTR records, progress cannot exceed the agreed display rule, and an Instructor sees only Interns enrolled in their classroom.
24. Implement classroom announcements
- Allow the Instructor to create, edit, list, and delete classroom announcements.
- Show relevant announcements to enrolled Interns.
- Add Resend notifications only where required by the product rules.
Done when: Only the classroom owner can manage announcements and only enrolled Interns can read private classroom announcements.
25. Implement classroom requirements and submissions
- Allow the Instructor to create requirements with title, deadline, instructions, and optional template file.
- Allow enrolled Interns to view requirements, download templates, upload submissions, and leave comments.
- Store submission metadata in D1 and files in private R2.
Done when: Requirements are scoped to the correct classroom, submission files meet size/type rules, late submissions follow the defined policy, and unauthorized users cannot view or replace another Intern's files.
26. Implement DTR correction requests
- Allow Interns to request a correction with date, requested time-in/time-out, and reason.
- Allow the classroom Instructor to review, approve, or reject requests and provide feedback.
- Preserve original attendance values and record the correction decision for auditability.
Done when: Requests follow valid state transitions, only the responsible Instructor can decide them, and approved changes update rendered-hour calculations without erasing the original record.
27. Implement Grades and Evaluation
- Allow an Instructor to submit a grade, remarks, and evaluation for an enrolled Intern.
- Enforce the classroom target-hour requirement on the backend before evaluation.
- Display evaluation results to the correct Intern.
Done when: Evaluation is blocked until required hours are complete, only the classroom owner can submit it, and Interns can read but not modify their evaluation.
28. Implement Classroom Settings
- Allow the classroom owner to update classroom name, image, target hours, term information, and supported settings.
- Validate changes and keep existing records consistent when target hours change.
Done when: Only the owner can change settings, updated details appear in both portals, and progress calculations use the current agreed target-hour policy.
29. Build the Intern dashboard
- Display rendered-hour progress, announcements, recent DTR records, recent accomplishment reports, and due-soon requirements.
- Use the Intern's own data and active classroom context.
Done when: Dashboard figures match underlying records, multiple/empty classroom cases are handled, and no other Intern's data is exposed.
30. Build My Class and classroom details
- Allow the Intern to enter a classroom code and view joined classroom cards.
- Show classroom information, Instructor details, announcements, requirements, class DTR calendar, and grades/remarks.
- Display explicit empty states when the Intern has not joined a classroom or a section has no data.
Done when: An Intern sees only their memberships and classroom content; unjoined accounts see the correct empty state and cannot access a classroom by guessing its ID.
31. Build the Intern DTR page
- Show time-in/time-out controls, the attendance-history table, rendered hours, status, and correction actions.
- Show the DTR correction request table with Instructor feedback.
- Reuse the same server-side attendance rules as QDTR.
Done when: The page reflects authoritative attendance records, weekend actions are impossible through both UI and API, and request/history tables show correct statuses and feedback.
32. Build daily Accomplishment Reports
- Add a calendar with No DTR, DTR Only, Submitted, Approved, and Revision Needed states.
- Allow report entry only for eligible DTR dates.
- Capture task title, automatic DTR date, description/activities, and attachments.
- Support submission, revision, and Instructor review states.
Done when: Calendar states match report and DTR records, reports are linked to the correct attendance date, and unauthorized or ineligible dates cannot receive a report.
33. Build weekly Accomplishment Report submission
- Summarize the week's daily reports into one generated file.
- Submit the weekly report to the correct classroom Instructor and preserve submission metadata/status.
- Handle missing daily reports according to the agreed weekly submission policy.
Done when: The generated document contains the correct week's reports, can be downloaded by authorized users, and is linked to the correct Intern and classroom.
34. Build the Intern Requirements page
- List each classroom requirement, deadline, instructions, template, submission status, submitted files, and comments.
- Reuse the classroom requirement and R2 upload logic.
Done when: The Intern sees only assigned requirements and their own submission data; downloads and uploads obey ownership and file rules.
35. Build the Progress page and DTR PDF export
- Show all DTR records, rendered-hour totals, remaining hours, and progress toward the classroom target.
- Generate a downloadable PDF containing a readable attendance table.
Done when: PDF totals equal the source DTR records, all required columns are present, and users can export only their own authorized records.
36. Complete the Intern and Instructor profile experience
- Finish profile display, avatar, name, email, contact number, role-specific profile fields, and account actions.
- Ensure shared navigation shows the correct page title and signed-in user's identity; show the Intern ID for Intern accounts.
Done when: Profile and navbar data match the authenticated account and are updated after profile changes without exposing sensitive fields.
37. Implement notifications and scheduled jobs
- Send required emails for OTPs, password resets, classroom requirements, submissions, corrections, and evaluations.
- Add Cloudflare Cron Triggers only for actual scheduled work such as cleanup or deadline reminders.
- Make scheduled actions safe to run more than once.
Done when: Notifications are sent only for valid events, failures are observable/retryable, and scheduled jobs do not create duplicate messages or records.
38. Implement audit and data-retention rules
- Record security-sensitive actions such as attendance corrections, evaluation changes, account security changes, and classroom ownership actions.
- Define deletion/retention behavior for DTR records, submissions, R2 objects, OTPs, and sessions.
Done when: Important changes are traceable, expired temporary data is cleaned safely, and deletion cannot remove records that must be retained.
39. Complete empty, loading, error, and responsive states
- Review every public, Intern, and Instructor module for realistic no-data, slow-network, validation, permission, and server-error cases.
- Verify keyboard navigation, focus visibility, labels, contrast, and mobile table/card behavior.
Done when: Every module has an intentional state for no data and errors, and core flows remain usable at supported viewport sizes and with keyboard navigation.
40. Add and run database and backend tests
- Test schema constraints, migrations, registration, Intern ID uniqueness, authentication, permissions, classroom ownership, attendance, reports, submissions, and evaluation rules.
- Test concurrency-sensitive operations using the actual supported D1/Worker test environment.
Done when: Relevant backend tests pass against a local/test D1 environment and no test relies on PostgreSQL-only behavior.
41. Add and run frontend and end-to-end tests
- Test public registration, login, Google OAuth callback handling, classroom joining, QDTR, DTR, reports, requirements, correction, and evaluation workflows.
- Cover empty states, error states, and role restrictions.
Done when: Critical Intern and Instructor journeys pass end to end and the interface displays the expected API state.
42. Perform a security review
- Review authorization on every protected endpoint, CSRF, XSS, upload validation, R2 access, rate limits, session expiry/revocation, OTP abuse, and data leakage.
- Verify that role selection cannot be used to forge extra privileges and that Instructor data is scoped to owned classrooms.
Done when: Security tests cover the identified risks, secrets are absent from the repository/client bundle, and no known critical access-control defect remains.
43. Run quality and production checks
- Run formatting, lint, TypeScript checks, unit/integration tests, and the production build.
- Review bundle size, unnecessary dependencies, duplicate logic, dead code, and logs.
Done when: All required checks pass or documented pre-existing blockers are reported; the production build completes without task-related warnings/errors.
44. Conduct user acceptance testing
- Test complete Intern and Instructor journeys using safe development accounts and representative class data.
- Verify every module's acceptance criteria and the hour/report calculations with realistic scenarios.
Done when: Product requirements are demonstrated by actual UI/API behavior and all release-blocking defects are resolved.
45. Prepare staging
- Create staging Worker, D1 database, R2 bucket, Resend configuration, OAuth callback URLs, custom environment variables, and test accounts.
- Apply migrations and deploy the staging build.
Done when: Staging runs independently of local and production data and all critical workflows pass against staging services.
46. Prepare production security and operations
- Configure production secrets, least-privilege bindings, trusted domains, OAuth callbacks, email sender settings, backups/export strategy, monitoring, and alerting.
- Document migration, rollback, and incident procedures.
Done when: Production configuration contains no development secrets or test data and recovery/rollback steps are documented.
47. Deploy production
- Apply reviewed D1 migrations, deploy the Worker/Next.js application, verify R2 and Resend, and connect the production domain.
- Run smoke tests immediately after deployment.
Done when: Public pages, authentication, D1-backed features, uploads, emails, and both role portals work in production.
48. Final acceptance and handover
- Verify all module Done When requirements, security checks, backup status, monitoring, and documentation.
- Provide setup instructions, environment-variable names, migration commands, deploy commands, and known limitations.
Done when: All critical requirements are implemented and verified, deployment and recovery instructions are usable, and remaining limitations are explicitly documented.
Final Project Completion Criteria
TrackTern is ready for release when:
- Public Intern and Instructor registration creates the selected account type immediately and securely.
- Every Intern has a unique five-digit ID.
- Both roles can authenticate and access only authorized resources.
- Instructors can manage their own classrooms, members, announcements, requirements, corrections, and evaluations.
- Interns can join classrooms, record valid weekday attendance, submit daily/weekly reports and requirements, and view progress/evaluations.
- Rendered hours and eligibility calculations use one consistent server-side rule.
- Private attachments and generated reports are securely stored and downloadable by authorized users.
- All important empty/error/loading states are implemented.
- Required tests, security checks, and production build pass.
- Production is deployed with secrets, migrations, monitoring, and recovery procedures configured.