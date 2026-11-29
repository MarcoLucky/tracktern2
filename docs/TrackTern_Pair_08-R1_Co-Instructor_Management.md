# Pair 08-R1 — Classroom Co-Instructor Management

**Feature:** Allow the main Instructor (classroom owner) to add other registered Instructors to their classroom using their email addresses and assign access permissions.

**Related modules:** Classroom Settings, Classroom Management, Authentication, Role-Based Access Control, DTR, Accomplishment Reports, Requirements, and Evaluations.

## BE-08-R1 — Classroom Co-Instructor Management and Permissions

### Summary

Extend the existing classroom ownership system to support multiple Instructors within a classroom. The main Instructor retains full ownership and controls the permissions of added Instructors.

### Tasks

- [ ] Create a `classroom_instructors` table containing:
  - ID
  - Classroom ID (FK)
  - Instructor User ID (FK)
  - Permission (`VIEW_ONLY` or `EDIT`)
  - Added By (FK)
  - Created At
  - Updated At
- [ ] Implement an API to add an existing Instructor using their registered email address.
- [ ] Implement an API to retrieve the classroom's Co-Instructors.
- [ ] Implement an API to update Co-Instructor permissions.
- [ ] Implement an API to remove Co-Instructors.
- [ ] Prevent duplicate Instructor assignments.
- [ ] Prevent adding Intern accounts as Co-Instructors.
- [ ] Prevent the main Instructor from removing themselves or modifying their ownership permissions.
- [ ] Update existing classroom authorization helpers to support Co-Instructor access.
- [ ] Include assigned classrooms in the Co-Instructor's classroom list and dashboard.
- [ ] Enforce View Only and Edit permissions on all affected backend endpoints.
- [ ] Immediately revoke classroom access when a Co-Instructor is removed.
- [ ] Record Instructor assignments, permission changes, removals, and review actions in the audit logs.
- [ ] Add D1 migrations, constraints, indexes, and authorization tests.
- [ ] Preserve existing classroom ownership and data.

### Permission Matrix

| Action | Main Instructor | View Only | Edit |
|---|:---:|:---:|:---:|
| View classroom overview | Yes | Yes | Yes |
| View Interns | Yes | Yes | Yes |
| View DTR records | Yes | Yes | Yes |
| View DTR corrections | Yes | Yes | Yes |
| Approve/reject DTR corrections | Yes | No | Yes |
| View accomplishment reports | Yes | Yes | Yes |
| Approve/request revision of reports | Yes | No | Yes |
| View requirements and submissions | Yes | Yes | Yes |
| Approve/request revision of submissions | Yes | No | Yes |
| Download authorized documents | Yes | Yes | Yes |
| View grades and evaluations | Yes | Yes | Yes |
| Submit/edit grades and evaluations | Yes | No | No |
| Create/edit announcements | Yes | No | No |
| Create/edit requirements | Yes | No | No |
| Enable weekend attendance | Yes | No | No |
| Reset Intern location pins | Yes | No | No |
| Manage document formats | Yes | No | No |
| Modify classroom settings | Yes | No | No |
| Add/remove Co-Instructors | Yes | No | No |
| Change Co-Instructor permissions | Yes | No | No |
| Rotate classroom invitation code | Yes | No | No |
| Archive/delete classroom | Yes | No | No |

### Done When

- [ ] The main Instructor can add registered Instructors using their email addresses.
- [ ] Added Instructors can access their assigned classrooms.
- [ ] View Only Instructors cannot perform mutations, even through direct API requests.
- [ ] Edit Instructors can approve, reject, or request revisions on permitted classroom records.
- [ ] Co-Instructors cannot modify classroom ownership, settings, or other Instructors' permissions.
- [ ] Permission changes and access revocation take effect immediately.
- [ ] All sensitive actions are auditable.
- [ ] Existing classroom functionality remains operational.
- [ ] Backend, database, and authorization tests pass.

**Depends on:** BE-05, BE-07, BE-08.

---

## FE-08-R1 — Classroom Co-Instructor Settings Interface

### Summary

Add an Instructor Management section inside the existing Classroom Settings page, allowing the main Instructor to add, view, remove, and manage Co-Instructor permissions.

### Tasks

- [ ] Add an **Instructors** section inside Classroom Settings.
- [ ] Display the main Instructor as Classroom Owner.
- [ ] Add an Add Instructor button.
- [ ] Create an Add Instructor dialog containing:
  - Instructor Email
  - Permission (View Only or Edit)
  - Cancel button
  - Add Instructor button
- [ ] Display all assigned Instructors with their name, email, permission, and available actions.
- [ ] Add a Change Permission action.
- [ ] Add a Remove Instructor action with a confirmation dialog.
- [ ] Display permission descriptions when assigning access.
- [ ] Display assigned classrooms on the Co-Instructor's Classrooms page.
- [ ] Distinguish owned classrooms from assigned classrooms.
- [ ] Hide or disable mutation actions for View Only Instructors.
- [ ] Display permitted approval and rejection actions for Edit Instructors.
- [ ] Restrict Classroom Settings and Instructor Management to the main Instructor.
- [ ] Handle invalid email, unregistered Instructor, duplicate assignment, loading, empty, error, and success states.
- [ ] Follow existing `design.md` and responsive design standards.
- [ ] Reuse existing shared components and API utilities.

### Proposed UI Design

**Location:** Instructor > Classroom > Settings > Instructors

The following is a static representation of the proposed interface using sample accounts.

```text
Classroom Settings
General | Attendance | Locations | Document Formats | Instructors

Classroom Instructors                         [+ Add Instructor]
Manage Instructors and their classroom permissions.

Ana Dela Cruz                                 Owner
ana@example.com

Maria Santos                                  [View Only v] [Remove]
maria@example.com

John Reyes                                    [Edit v]      [Remove]
john@example.com
```

**Add Instructor dialog**

- Instructor Email: registered Instructor's email address.
- View Only: can view classroom data but cannot modify records.
- Edit: can view data and approve, reject, or request revisions on permitted records.
- Buttons: Cancel and Add Instructor.

**Remove Instructor dialog:** Confirm that the selected Instructor will lose access to the classroom. Buttons: Cancel and Remove.

### Done When

- [ ] The main Instructor can add another Instructor through Classroom Settings.
- [ ] The main Instructor can assign View Only or Edit permissions.
- [ ] The main Instructor can change permissions and remove assigned Instructors.
- [ ] Assigned classrooms appear in the Co-Instructor's account.
- [ ] The interface displays actions based on server-authorized permissions.
- [ ] Removed Instructors can no longer access the classroom.
- [ ] All screens work on desktop, tablet, and mobile.
- [ ] Frontend and end-to-end tests pass.

**Depends on:** FE-08, BE-08-R1.

---

## Implementation Notes

- Do not create another account role called `CO_INSTRUCTOR`. The account role remains `INSTRUCTOR`; permissions are assigned per classroom.
- One Instructor can own multiple classrooms and be a Co-Instructor in other classrooms.
- An Instructor can have different permissions across different classrooms.
- Adding an Instructor requires an existing registered Instructor account.
- Edit permission is limited to reviewing and approving/rejecting records, not full classroom administration.
- Future features must reuse the updated classroom authorization helpers instead of checking classroom ownership alone.
- Do not rebuild existing working modules or change existing feature-pair numbering.

**Recommended implementation order:** BE-08-R1 → FE-08-R1 → Resume your current development workflow.

This is a standalone task specification. No existing Markdown files or architecture documents have been modified.
