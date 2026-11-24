TrackTern UI Design System
This document defines the visual direction for TrackTern's public landing page and authenticated Intern/Instructor portals. Apply the system consistently, but prioritize clarity, accessibility, and data readability over decoration.
1. Visual Direction
Use a clean institutional technology aesthetic: Royal Blue for primary actions and emphasis, Crisp White for the main surface, and Deep Slate for text and dark contrast sections. Use neutral borders, restrained shadows, clear spacing, and simple cards. Avoid gradients, excessive decoration, and competing accent colors unless a feature has a genuine semantic need.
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