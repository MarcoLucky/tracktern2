TrackTern UI Design System
This document defines the visual direction for TrackTern's public landing page and authenticated Intern/Instructor portals. Apply the system consistently, but prioritize clarity, accessibility, and data readability over decoration.

Scope of the latest revision: Sections 10-13 are new and define a strict page layout system for an OJT (On-the-Job Training) monitoring product. Colors (Section 2), typography (Section 3), Cards, and Tables and DTR Records (Section 5) are unchanged and remain authoritative. The layout system positions cards and tables on the page; it never restyles them.

1. Visual Direction
Use a clean institutional technology aesthetic: Royal Blue for primary actions and emphasis, Crisp White for the main surface, and Deep Slate for text and dark contrast sections. Use neutral borders, restrained shadows, clear spacing, and simple cards. Avoid gradients, excessive decoration, and competing accent colors unless a feature has a genuine semantic need.
Layout direction: TrackTern is a records-and-review tool, not a marketing site. Every authenticated page is built from the same ordered page regions (Section 10) and one of the named page blueprints (Section 11). Layout is decided by the blueprint, never improvised per page.

2. Color Palette
Role / Element	Hex	Usage
Primary / Brand	#2563EB	Main CTAs, active navigation, progress fills, primary links
Primary Hover / Active	#1D4ED8	Button hover/pressed states and active links
Primary Light	#EFF6FF	Subtle blue surfaces, icon backgrounds, selected chips
Primary Border Tint	#BFDBFE	Selected outlines, informational pills
Main Background	#FFFFFF	Main page and card surfaces
Neutral Background	#F8FAFC	Page background, alternate sections, table headers
Dark Section	#0A0F1D	Footer, hero contrast section, registration banner
Deep Slate	#0F172A	Main headings, primary text, dark cards
Secondary Text	#475569	Descriptions, labels, supporting copy
Muted Text	#64748B	Metadata, timestamps, helper text
Border / Divider	#E2E8F0	Card outlines, table dividers, input borders
Success	#16A34A	Approved/verified states; pair with a light success surface such as #DCFCE7
Warning	#D97706	Due soon, pending, and attention states
Danger	#DC2626	Rejected states, destructive actions, validation errors


Use semantic colors consistently. Do not communicate a status through color alone; include readable text or an icon with an accessible label.
3. Typography
Use Inter as the primary sans-serif font. Use tabular lining numbers for times, attendance totals, IDs, percentages, and KPI values so columns remain easy to scan.
Hierarchy	Size	Line Height	Weight	Use
Hero title (H1)	48px / text-5xl	1.15–1.2	800	Public landing hero headline
Section heading (H2)	30–36px / text-3xl–`text-4xl`	1.25	700	Major page and section headings
Subsection (H3)	20–24px / text-xl–`text-2xl`	1.3	700	Card groups and content sections
Card title (H4)	15–16px / text-base	1.4	600	Card, table, and component titles
KPI number	36–44px / text-4xl	1.1	800	Hours, progress, counts, percentages
Eyebrow / overline	11–12px / text-xs	1.0	700	Uppercase metadata labels with wider tracking


Content Type	Size	Line Height	Weight / Color	Use
Hero description	18–20px	1.6	400 / #475569	Lead text below landing headline
Section description	15–16px	1.5–1.6	400 / #475569	Supporting section copy
Card description	13–14px	1.5	400 / #64748B	Feature and information cards
Table / log text	12–13px	1.4	500 / #0F172A	DTR values, timestamps, compact records
Microcopy	11–12px	1.3	500 / #64748B	Hints, captions, metadata


For compact UI, preserve legibility. Do not shrink essential form labels, table values, or error messages just to fit more content.
4. Layout and Spacing
- Use a consistent spacing scale based on 4px increments: 4, 8, 12, 16, 24, 32, 48, and 64px.
- Keep content widths readable; use a centered max-width container for public pages and a practical full-width layout for dashboards and data tables.
- Use consistent page padding and align headings, cards, filters, and tables to the same content grid.
- Prefer white cards with a 1px neutral border and restrained shadow only when elevation helps establish hierarchy.
- Use moderate corner radii consistently (for example, 8–12px for cards and inputs, and pill radii only for badges/chips).
- Keep dashboard KPI cards compact and visually consistent.
- Ensure wide tables have a usable responsive treatment; do not silently hide important attendance or submission fields on mobile.
5. Component Rules
Buttons
- Primary actions use #2563EB with white text; hover uses #1D4ED8.
- Secondary actions use a white or neutral surface with a visible #E2E8F0 border.
- Destructive actions use the danger semantic color and should be visually distinct from ordinary actions.
- Provide hover, focus-visible, disabled, and loading states.
- Use clear action labels such as Time In, Submit Report, or Save Changes.
Cards
- Use cards to group related information, not to wrap every small element.
- Keep card title, content, and actions in a predictable order.
- Avoid excessive card nesting and unnecessary decorative icons.
Forms
- Always show persistent labels; placeholders are examples, not substitutes for labels.
- Display validation messages next to the relevant field.
- Mark required fields and explain file limits before upload.
- Preserve entered values after recoverable validation errors.
Tables and DTR Records
- Use clear column headings and consistent alignment.
- Align timestamps, hours, IDs, and numeric values consistently; use tabular numbers.
- Provide pagination, filters, empty states, and loading feedback where the dataset requires them.
- Do not wrap tables in Card or another white card container. Use the shared Table directly with its own scrollable bordered surface; keep section headings, actions, and pagination outside that table surface.
- On small screens, use a deliberate scroll container or a readable row/card transformation.
Status Badges
- Use consistent semantic variants for Approved, Pending, Revision Needed, Rejected, Submitted, and Due Soon.
- Pair color with text. Do not invent a new color for each module.
Empty, Loading, and Error States
- Every data-driven page must have a deliberate empty state with a helpful next action when appropriate.
- Use loading skeletons or concise progress indicators for asynchronous content.
- Explain errors in plain language and provide a retry action when safe.
- Automatically dismiss non-blocking success or information messages for completed actions after 1.5 seconds. Keep errors, validation messages, and persistent instructions visible until resolved or dismissed.
6. Responsive and Accessible Behavior
- Design mobile-first and verify narrow, medium, and wide viewports.
- Use the project's existing breakpoint system; do not add a second breakpoint convention.
- Maintain keyboard navigation, visible focus, semantic headings, accessible names, and sufficient contrast.
- Do not rely on hover alone for important actions.
- Respect reduced-motion preferences and keep animations short and functional.
- Make dialogs and menus usable with keyboard and screen readers.
7. Page-Specific Guidance
Public Landing Page
- Use a strong H1, concise supporting paragraph, and one clear primary CTA.
- Use blue accents and white space to establish trust; reserve the dark surface for selected contrast sections such as the footer.
- Keep feature cards concise and avoid unsupported claims about security or performance.
Intern Portal
- Prioritize attendance, rendered hours, due-soon requirements, and recent submissions.
- Make the DTR timestamp and current status easy to identify.
- Make classroom and report empty states helpful rather than looking broken.
Instructor Portal
- Prioritize classroom counts, currently timed-in Interns, and management actions.
- Keep dense tables readable with filters and pagination.
- Make destructive actions and evaluation eligibility rules explicit.
For the exact region order of each page, follow the blueprints in Section 11.
8. Consistency and Scope
- Reuse existing design tokens and components before creating new ones.
- Avoid page-specific colors, typography scales, or spacing values without a genuine requirement.
- Do not redesign unrelated screens during a feature task.
- The current technology stack is Next.js, Cloudflare Workers, D1, Drizzle ORM, R2, and Resend. Any technology name shown in UI copy or technical cards must match the actual stack; do not carry over PostgreSQL or Prisma from older examples.

9. Shared Primitive Usage
Shared controls live in `src/components/shared/controls.tsx`; native modal dialogs live in `src/components/shared/dialog.tsx`. Prefer these primitives over duplicating form, feedback, table, or status markup.

```tsx
import { Card, Input, StatusBadge, Table } from "@/components/shared/controls";
import { ConfirmDialog } from "@/components/shared/dialog";

<Card>
  <Input label="Email" type="email" required autoComplete="email" />
  <StatusBadge variant="warning">Pending review</StatusBadge>
</Card>

<Table aria-label="Attendance records">
  <thead><tr><th scope="col">Date</th><th scope="col">Hours</th></tr></thead>
  <tbody><tr><td>2026-01-05</td><td className="tabular-nums">8.00</td></tr></tbody>
</Table>

<ConfirmDialog
  open={confirmOpen}
  title="Archive classroom?"
  description="Interns will no longer be able to join this classroom."
  destructive
  onConfirm={archiveClassroom}
  onClose={() => setConfirmOpen(false)}
/>
```

Use persistent field labels and expose validation through `error`; provide `retryHref` to `ErrorState` only when retrying is safe. `Button` supports primary, secondary, danger, and ghost variants plus a loading state. `Table` provides a horizontal scroll container for narrow screens; keep all important columns available.

10. Page Layout System (Mandatory)
Every authenticated Intern and Instructor page is assembled from the same ordered regions. Do not reorder them, skip a region that applies, or add decorative regions.

10.1 Page shell
- Persistent navigation plus a content area. Navigation is a sidebar on wide viewports and a top bar with a drawer on narrow viewports. Navigation items keep the same labels and order in both.
- Content area background is Neutral Background (#F8FAFC). Page padding is 16px on narrow, 24px on medium, 32px on wide viewports.
- Detail and form pages use a left-aligned container with a max-width of 1040px. List, dashboard, and table pages use the full content area, capped at 1280px. Never center page headers or content blocks inside the portals.

10.2 Region order (top to bottom)
1. Back link (child pages only)
2. Page header
3. Context tabs (pages that belong to a classroom)
4. Summary strip (optional, maximum four figures)
5. Toolbar (search, filters, sort, bulk actions)
6. Primary content (table, list of cards, form, or detail layout)
7. Content footer (record count and pagination)
Vertical gap between regions is 24px. Gap inside a region is 8 to 16px.

10.3 Back link
- A text link with a left chevron, placed above the page header. It is not a bordered button.
- The label names the destination ("Back to requirements", "Back to classrooms").
- Minimum target height is 44px.

10.4 Page header
- One h1 per page, styled at Section heading (H2) size, 700 weight, left-aligned. The 48px Hero title is reserved for the public landing page.
- A one-line description in Section description style sits below the title. It must add information, not repeat the title.
- For entity pages (a classroom, a submission), place the status badge immediately after the title.
- The single primary action for the page sits right-aligned on the title row. On narrow viewports it moves below the description and becomes full width.
- A header contains at most one primary button.

10.5 Context tabs (classroom pages)
- Tabs are an underlined horizontal list directly under the page header, with a 1px divider (#E2E8F0) spanning the content width.
- The active tab uses Primary text color, a 3px bottom border in #2563EB, 600 weight, and aria-current="page".
- Inactive tabs use Secondary Text color. Tabs never collapse into a dropdown or a hamburger. On narrow viewports the list scrolls horizontally.
- Classroom tab order is fixed: Interns, DTR, DTR Corrections, Requirements, Accomplishment Reports, Grades & Evaluation, Announcements, Classroom Settings.

10.6 Summary strip
- Up to four figures in a single row, built from the existing Card. Each shows a number (use tabular numbers) and a label.
- Figures must be actionable counts for that page (for example Submitted, To review, Accepted). Do not add decorative metrics.
- On narrow viewports the figures stay in one row when there are three or fewer, otherwise they wrap into two columns.

10.7 Toolbar
- Left side: search input with a persistent label (visually hidden label is allowed only for a search field that has a visible search icon and placeholder), then status filter chips.
- Filter chips show their counts. Selected chip uses Primary Light background, Primary Border Tint outline, and Primary text. Chips are real toggle buttons with aria-pressed.
- Right side: sort select with a visible label, then bulk actions.
- On narrow viewports the search is full width and the chips scroll horizontally.
- Default sort for anything with a deadline is soonest due date first. State the active sort.

10.8 Action hierarchy
- Each row, card, or record exposes one primary action, at most one secondary action, and an overflow menu for the rest.
- The overflow menu is a single icon button with an accessible name that lists what it contains (for example "More actions: close or archive").
- Destructive actions (archive, delete, close) are never always-visible colored buttons. They live in the overflow menu and always open a ConfirmDialog that states the consequence.
- Bulk actions (for example Approve all) always open a ConfirmDialog that states how many records are affected.
- Icon-only buttons are allowed only for overflow, close, and download, and each needs an accessible name and a tooltip. Primary meaning is never icon-only.
- Do not use more than one filled primary button inside the same card or the same dialog footer.

10.9 Dates, deadlines, and times
- Show a relative deadline paired with the absolute time ("Due tomorrow, 3:04 PM"), using tabular numbers. Past deadlines read "Overdue" with the absolute time.
- Use one format across every page: "Nov 25, 2026" for dates, 12-hour time with AM/PM, shown in the user's local timezone.
- Due within 24 hours uses the Due Soon status with Warning color plus text. Never rely on color alone.

10.10 Detail pages (for example, My submission)
- Header with status badge, then a lifecycle strip, then a two-column body.
- Lifecycle strip: ordered steps (Submitted, Reviewed, Accepted or Revision Needed), each with an icon and text. Completed steps use Success. A revision step uses Warning. Do not invent timestamps that the record does not have.
- Two-column body: the main column (about two thirds) holds the record itself (file, comment, instructor feedback). The side column (about one third) holds reference information (template, details). On narrow viewports it is one column, main first, then side.

10.11 File display
- A file row shows a text file-type label (PDF, PNG, DOCX), the file name (allow wrapping at any character), file type and size, then Preview or Open and Download actions.
- Before upload, show accepted file types and the size limit next to the upload control.

10.12 Review flow (Instructor)
- Opens in the native dialog from `dialog.tsx` on medium and wide viewports. On narrow viewports it becomes a bottom sheet: full width, anchored to the bottom, 12px radius on the top corners, with a visible close button.
- Content order: Intern name and requirement name, submitted file(s), Intern comment, Instructor feedback field.
- The feedback field has a persistent label and helper text that says when feedback is required. Feedback is required when requesting a revision, and its validation error appears next to the field.
- Footer order, right aligned: Cancel (ghost), Request revision (secondary), Accept submission (primary). A Reject action, if it exists, uses the danger variant.
- On narrow viewports Accept submission is full width on top, with Request revision and Cancel side by side below it.
- The dialog traps focus, closes with Escape, and returns focus to the control that opened it.

10.13 State placement
- Empty states render inside the primary content region where the table or list would be, with one clear next action.
- Loading skeletons mirror the final layout of the region they replace.
- Errors appear next to the content that failed, with a retry action when safe.

11. Page Blueprints (OJT Monitoring)
Pick the blueprint that matches the page. Regions follow Section 10.2 order. If a region is not listed, it is not used.

Intern Dashboard
- Page header (greeting is not required; title is "Dashboard") → Summary strip (rendered hours, timed-in status, due-soon requirements) → Current DTR status with the Time In or Time Out action → Due-soon requirements list → Recent submissions list.

Intern DTR
- Page header with the Time In or Time Out primary action → Summary strip (hours rendered, hours remaining) → Toolbar (date range filter) → DTR Table → Content footer. The current timestamp and status stay visible at the top.

Intern Requirements (list)
- Page header → Toolbar (search, status chips: All, To do, Submitted, Accepted, sorted soonest due first) → Requirement cards → Content footer.
- Each requirement card order: title and status badge, due line (relative plus absolute) and posted date, description clamped to two lines, actions (View submission or Submit file as primary, Download template as secondary).

Intern Submission (detail)
- Back link ("Back to requirements") → Page header with status badge → Lifecycle strip → Two-column body (file, comment, instructor feedback | template, details).

Intern Accomplishment Reports
- Page header with Submit Report as the primary action → Toolbar → Report list or Table → Content footer. Include a helpful empty state with a Submit Report action.

Instructor Dashboard
- Page header → Summary strip (classroom count, Interns, currently timed-in Interns, items needing review) → Currently timed-in Interns Table → Classrooms list.

Instructor Classroom (shell for all tabs)
- Back link ("Back to classrooms") → Page header (classroom name, Active classroom badge, term and school year as description) → Context tabs → The active tab's blueprint below.

Instructor Requirements tab
- Tab content header (section title and description, with Create requirement as the primary action) → Table (requirement, status, due, posted, submission review progress, actions with Review submissions as the primary action and the rest in overflow) → Content footer showing the record count.

Instructor Submissions
- Back link ("Back to requirements") → Page header (title, requirement name as description) → Summary strip (Submitted, To review, Accepted) → Toolbar (search, status chips, Download all, Approve all) → Table (Intern, submitted date and time, status, reviewed date and time, actions) → Content footer. Review opens the review flow in 10.12.

Instructor Interns, DTR, and DTR Corrections tabs
- Tab content header → Toolbar (search, status chips, date range where it applies) → Table → Content footer. DTR Corrections defaults to Pending review first.

Instructor Grades & Evaluation tab
- Tab content header → Summary strip (eligible, not yet eligible) → Table with an explicit eligibility column that states the rule in text → Content footer. Evaluation eligibility rules appear above the table as a short, persistent instruction.

Instructor Announcements tab
- Tab content header with a Post announcement primary action → Announcement list in reverse chronological order → Content footer.

Instructor Classroom Settings tab
- Single-column form, max-width 640px, grouped by headed sections (Details, Term, Access). Save Changes is the primary action in a sticky footer row. Danger zone (archive classroom) is the last section and uses ConfirmDialog.

Forms and onboarding (sign in, register, join classroom)
- Single column, max-width 480px, labels above fields, required marks, validation next to each field, one primary button. No decorative side panels.

Public landing page
- Follows Section 7 only. The layout system in Section 10 does not apply to it.

12. Layout Anti-Patterns (Do Not)
- Do not invent a new page layout. Use a blueprint from Section 11, or extend the closest blueprint and note the deviation in the PR description.
- Do not center headers, titles, or content blocks inside the portals.
- Do not use gradients, glass effects, glows, or decorative illustrations in the portals.
- Do not add icons inside colored tiles as page decoration.
- Do not add colored left or top stripes to cards or rows.
- Do not use emoji in UI.
- Do not place more than one primary button in a header, card, or dialog footer.
- Do not use red or green buttons to express approve or reject outcomes. Use the button variants from Section 5. Status color belongs on badges.
- Do not nest cards inside cards, and do not wrap tables in cards.
- Do not replace tabs with a dropdown, and do not hide required table columns on narrow viewports.
- Do not use placeholder text as a label.
- Do not show marketing copy, slogans, or filler text in the portals.
- Do not use spacing, widths, radii, or font sizes outside the scales in Sections 3 and 4.
- Do not add dark full-width sections to the portals. The dark surface is for the landing page footer and selected contrast sections only.
- Do not add charts or metrics that are not backed by real data fields.
- Do not mix date or time formats between pages.
- Do not use all caps except for the Eyebrow style.

13. Build Procedure (Agent Checklist)
Follow these steps in order for every page or feature.
1. Name the page type and find its blueprint in Section 11.
2. Build the page shell and fill the regions in the order given in Section 10.2.
3. Use the shared primitives from Section 9 for every control, table, badge, and dialog. Create a new component only when no primitive fits.
4. Set exactly one primary action for the page, and one primary action per record. Move everything else to secondary or overflow actions.
5. Add empty, loading, and error states for each data region.
6. Check narrow, medium, and wide viewports with the existing breakpoints. Confirm that no table column or action is hidden on narrow viewports.
7. Verify keyboard order, visible focus, accessible names, 4.5:1 text contrast, and that status never relies on color alone.
8. Confirm that no new color, font size, spacing value, or component style was introduced. If one was needed, state why.