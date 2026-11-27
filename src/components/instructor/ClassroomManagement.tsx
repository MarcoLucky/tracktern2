"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ApiError, apiRequest } from "@/shared/api-client";
import { Alert, Card, EmptyState, Input, Pagination, Select, StatusBadge, Table } from "@/components/shared/controls";
import { Button } from "@/components/shared/button";
import { ConfirmDialog } from "@/components/shared/dialog";
import { ClassroomAnnouncements } from "@/components/instructor/ClassroomAnnouncements";
import { ClassroomAccomplishments } from "@/components/instructor/ClassroomAccomplishments";
import { ClassroomAttendance } from "@/components/instructor/ClassroomAttendance";
import { ClassroomRequirements } from "@/components/instructor/ClassroomRequirements";
import { COURSE_OPTIONS } from "@/shared/courses";
import { useAutoDismissMessage } from "@/shared/use-auto-dismiss-message";

type MembershipStatus = "ACTIVE" | "COMPLETED" | "LEFT";
type Classroom = {
  id: string;
  name: string;
  course: string | null;
  targetMinutes: number;
  semester: string;
  academicYear: string;
  inviteCode: string | null;
  status: "ACTIVE" | "ARCHIVED";
  archivedAt: string | null;
  instructorFirstName: string;
  instructorLastName: string;
  instructorEmail: string;
  targetHoursLocked: boolean;
};

type ClassroomIntern = {
  membershipId: string;
  status: MembershipStatus;
  joinedAt: string;
  endedAt: string | null;
  firstName: string;
  lastName: string;
  internCode: string;
  course: string | null;
  companyName: string | null;
  companyLocation: string | null;
};

type RosterResponse = {
  classroomId: string;
  interns: ClassroomIntern[];
};

type SettingsForm = {
  name: string;
  course: string;
  targetHours: string;
  semester: string;
  academicYear: string;
};

type SettingsUpdate = Partial<{
  name: string;
  course: string;
  targetHours: number;
  semester: string;
  academicYear: string;
}>;

const ROSTER_PAGE_SIZE = 20;
const sections = [
  { id: "interns", label: "Interns" },
  { id: "dtr", label: "DTR" },
  { id: "dtr-corrections", label: "DTR Corrections" },
  { id: "requirements", label: "Requirements" },
  { id: "accomplishment-reports", label: "Accomplishment Reports" },
  { id: "grades-evaluation", label: "Grades & Evaluation" },
  { id: "announcements", label: "Announcements" },
  { id: "settings", label: "Classroom Settings" },
] as const;

function formFor(classroom: Classroom): SettingsForm {
  return {
    name: classroom.name,
    course: classroom.course ?? "",
    targetHours: String(classroom.targetMinutes / 60),
    semester: classroom.semester,
    academicYear: classroom.academicYear,
  };
}

export function ClassroomManagement({ classroomId, section }: { classroomId: string; section: string }) {
  const router = useRouter();
  const activeSection = sections.find((item) => item.id === section)?.id ?? "interns";
  const [classroom, setClassroom] = useState<Classroom | null>(null);
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [interns, setInterns] = useState<ClassroomIntern[]>([]);
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(0);
  const [rosterTotal, setRosterTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionMessage, setActionMessage] = useAutoDismissMessage();
  const [settingsError, setSettingsError] = useState("");
  const [settingsMessage, setSettingsMessage] = useAutoDismissMessage();
  const [saving, setSaving] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [endingMembership, setEndingMembership] = useState(false);
  const [membershipToEnd, setMembershipToEnd] = useState<ClassroomIntern | null>(null);
  const [settingsToSave, setSettingsToSave] = useState<SettingsUpdate | null>(null);
  const [targetConfirmOpen, setTargetConfirmOpen] = useState(false);
  const [rotateConfirmOpen, setRotateConfirmOpen] = useState(false);
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);

  const load = useCallback(async () => {
    setError("");
    setActionError("");
    setActionMessage("");
    try {
      const response = await apiRequest<Classroom>(`/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}`);
      setClassroom(response.data);
      setForm(formFor(response.data));
      if (activeSection === "interns") {
        const rosterResponse = await apiRequest<RosterResponse>(
          `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/interns?page=${page}&pageSize=${ROSTER_PAGE_SIZE}`,
        );
        setInterns(rosterResponse.data.interns);
        setPageCount(rosterResponse.meta?.pagination?.totalPages ?? 0);
        setRosterTotal(rosterResponse.meta?.pagination?.total ?? 0);
        const effectivePage = rosterResponse.meta?.pagination?.page;
        if (effectivePage && effectivePage !== page) setPage(effectivePage);
      }
    } catch (loadError) {
      setError(loadError instanceof ApiError ? loadError.message : "Unable to load this classroom. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [activeSection, classroomId, page]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  async function endMembership() {
    if (!membershipToEnd) return;
    setEndingMembership(true);
    setActionError("");
    setActionMessage("");
    try {
      await apiRequest(`/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/memberships/${encodeURIComponent(membershipToEnd.membershipId)}`, { method: "DELETE" });
      setMembershipToEnd(null);
      setLoading(true);
      await load();
    } catch (membershipError) {
      setActionError(membershipError instanceof ApiError ? membershipError.message : "Unable to end this membership. Please try again.");
    } finally {
      setEndingMembership(false);
    }
  }

  function collectSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!classroom || !form || classroom.status === "ARCHIVED") return;
    setSettingsError("");
    setSettingsMessage("");

    const targetHours = Number(form.targetHours);
    const targetMinutes = targetHours * 60;
    if (!Number.isFinite(targetHours) || targetHours <= 0 || !Number.isSafeInteger(targetMinutes)) {
      setSettingsError("Enter a positive target in whole-minute increments.");
      return;
    }

    const changes: SettingsUpdate = {};
    if (form.name.trim() !== classroom.name) changes.name = form.name.trim();
    if (form.course !== (classroom.course ?? "")) changes.course = form.course;
    if (targetMinutes !== classroom.targetMinutes) changes.targetHours = targetHours;
    if (form.semester.trim() !== classroom.semester) changes.semester = form.semester.trim();
    if (form.academicYear.trim() !== classroom.academicYear) changes.academicYear = form.academicYear.trim();
    if (!Object.keys(changes).length) {
      setSettingsMessage("Your classroom settings are up to date.");
      return;
    }
    if (changes.targetHours !== undefined) {
      setSettingsToSave(changes);
      setTargetConfirmOpen(true);
    } else {
      void saveSettings(changes);
    }
  }

  async function saveSettings(changes: SettingsUpdate) {
    setSaving(true);
    setSettingsError("");
    setSettingsMessage("");
    try {
      const response = await apiRequest<Classroom>(`/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}`, {
        method: "PATCH",
        body: changes,
      });
      setClassroom(response.data);
      setForm(formFor(response.data));
      setSettingsToSave(null);
      setTargetConfirmOpen(false);
      setSettingsMessage("Classroom settings saved.");
    } catch (saveError) {
      setSettingsError(saveError instanceof ApiError ? saveError.message : "Unable to save classroom settings. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function rotateInviteCode() {
    setRotating(true);
    setActionError("");
    setActionMessage("");
    try {
      const response = await apiRequest<{ classroomId: string; inviteCode: string; rotatedAt: string }>(
        `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/invite-code/rotate`,
        { method: "POST", body: {} },
      );
      setClassroom((current) => current ? { ...current, inviteCode: response.data.inviteCode } : current);
      setRotateConfirmOpen(false);
      setActionMessage("Invitation code rotated. The previous code no longer works.");
    } catch (rotateError) {
      setActionError(rotateError instanceof ApiError ? rotateError.message : "Unable to rotate the invitation code. Please try again.");
    } finally {
      setRotating(false);
    }
  }

  async function archiveClassroom() {
    setArchiving(true);
    setActionError("");
    setActionMessage("");
    try {
      const response = await apiRequest<{ classroomId: string; status: "ARCHIVED"; archivedAt: string }>(
        `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/archive`,
        { method: "POST", body: {} },
      );
      setClassroom((current) => current ? { ...current, status: response.data.status, archivedAt: response.data.archivedAt, inviteCode: null } : current);
      setArchiveConfirmOpen(false);
      setActionMessage("Classroom archived. Memberships and submitted history have been preserved as read-only records.");
    } catch (archiveError) {
      setActionError(archiveError instanceof ApiError ? archiveError.message : "Unable to archive this classroom. Please try again.");
    } finally {
      setArchiving(false);
    }
  }

  return (
    <section>
      <Button className="mb-4" type="button" variant="secondary" onClick={() => router.push("/instructor/classrooms")}>
        Back to classrooms
      </Button>
      {loading ? (
        <p role="status" className="py-8 text-slate-600">Loading classroom…</p>
      ) : error ? (
        <Alert error>{error}<div className="mt-3"><Button type="button" variant="secondary" onClick={() => { setLoading(true); void load(); }}>Try again</Button></div></Alert>
      ) : !classroom ? (
        <EmptyState title="Classroom not found" description="Return to your classroom list and open one of your classrooms." action={<Button onClick={() => window.location.assign("/instructor/classrooms")}>View classrooms</Button>} />
      ) : (
        <>
          <header className="mb-6 space-y-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <h1 className="ui-heading-1 min-w-0 break-words text-slate-950">{classroom.name}</h1>
              <StatusBadge variant={classroom.status === "ACTIVE" ? "success" : "neutral"}>{classroom.status === "ACTIVE" ? "Active classroom" : "Archived classroom"}</StatusBadge>
            </div>
            <p className="ui-description text-slate-700">{classroom.semester} · {classroom.academicYear}</p>
          </header>
          {classroom.status === "ARCHIVED" && (
            <Alert><p>This classroom is archived. Its history remains available in read-only mode.</p></Alert>
          )}
          <nav aria-label="Classroom sections" className="mb-6 overflow-x-auto border-b border-slate-200">
            <ul className="flex min-w-max gap-1">
              {sections.map((item) => (
                <li key={item.id}>
                  <Link
                    aria-current={activeSection === item.id ? "page" : undefined}
                    className={`block border-b-2 px-3 py-2 text-sm font-medium ${activeSection === item.id ? "border-blue-700 text-blue-900" : "border-transparent text-slate-600 hover:text-slate-950"}`}
                    href={`/instructor/classrooms/${classroomId}?section=${item.id}`}
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {activeSection === "interns" ? (
            <>
              <div className="mb-4">
                <h2 className="ui-heading-2 text-slate-950">Interns</h2>
              </div>
              {actionError && <p className="mb-4 text-sm text-red-700" role="alert">{actionError}</p>}
              {actionMessage && <Alert>{actionMessage}</Alert>}
              {rosterTotal === 0 ? (
                <EmptyState title="No Interns have joined" description={classroom.status === "ACTIVE" ? "Share the invitation code from the classroom settings to enroll Interns." : "This classroom has no membership history."} />
              ) : (
                <>
                  <Table aria-label="Classroom Intern roster">
                    <thead>
                      <tr>
                        <th scope="col">Intern Name</th>
                        <th scope="col">Intern ID</th>
                        <th scope="col">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {interns.map((intern) => (
                        <tr key={intern.membershipId}>
                          <td>
                            <p className="font-semibold text-slate-950">{intern.firstName} {intern.lastName}</p>
                            {(intern.companyName || intern.companyLocation) && (
                              <p className="mt-1 max-w-md text-xs text-slate-600">
                                {[intern.companyName, intern.companyLocation].filter(Boolean).join(" · ")}
                              </p>
                            )}
                          </td>
                          <td className="font-mono tabular-nums">{intern.internCode}</td>
                          <td>
                            <div className="flex flex-wrap items-center gap-2">
                              {intern.status === "ACTIVE" && classroom.status === "ACTIVE" && (
                                <Button type="button" variant="secondary" onClick={() => { setActionError(""); setMembershipToEnd(intern); }}>
                                  Unenroll
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                  <div className="mt-4">
                    <Pagination page={page} pageCount={pageCount} onPageChange={setPage} />
                  </div>
                </>
              )}
            </>
          ) : activeSection === "settings" ? (
            <div className="space-y-5">
              {settingsError && <Alert error>{settingsError}</Alert>}
              {settingsMessage && <Alert>{settingsMessage}</Alert>}
              {actionError && <Alert error>{actionError}</Alert>}
              {actionMessage && <Alert>{actionMessage}</Alert>}
              <Card>
                <h2 className="ui-heading-2 text-slate-950">Classroom settings</h2>
                {form && (
                  <form className="mt-4 space-y-4" onSubmit={collectSettings}>
                    <Input label="Classroom name" maxLength={120} required value={form.name} disabled={classroom.status === "ARCHIVED"} onChange={(event) => setForm({ ...form, name: event.target.value })} />
                    <Select
                      label="Course"
                      required
                      value={form.course}
                      disabled={classroom.status === "ARCHIVED"}
                      hint="Only Interns with this course can join new memberships. Existing members remain enrolled if you change it."
                      onChange={(event) => setForm({ ...form, course: event.target.value })}
                    >
                      <option value="">Select a course</option>
                      {COURSE_OPTIONS.map((course) => <option key={course} value={course}>{course}</option>)}
                    </Select>
                    <Input label="Target hours" type="number" min="0.01" step="any" required value={form.targetHours} disabled={classroom.status === "ARCHIVED" || classroom.targetHoursLocked} onChange={(event) => setForm({ ...form, targetHours: event.target.value })} />
                    {classroom.targetHoursLocked && <p className="text-sm text-slate-600">Target hours are locked because an evaluation exists. Existing evaluations and their history remain unchanged.</p>}
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Input label="Semester" maxLength={60} required value={form.semester} disabled={classroom.status === "ARCHIVED"} onChange={(event) => setForm({ ...form, semester: event.target.value })} />
                      <Input label="Academic year" maxLength={20} required value={form.academicYear} disabled={classroom.status === "ARCHIVED"} onChange={(event) => setForm({ ...form, academicYear: event.target.value })} />
                    </div>
                    <Button type="submit" loading={saving} disabled={classroom.status === "ARCHIVED"}>Save settings</Button>
                  </form>
                )}
                <div className="mt-6 border-t border-slate-200 pt-5">
                  <h3 className="text-base font-semibold text-slate-950">Invitation code</h3>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <p className="font-mono font-semibold text-slate-950">{classroom.inviteCode ?? "Unavailable while archived"}</p>
                    {classroom.status === "ACTIVE" && (
                      <Button type="button" variant="secondary" onClick={() => setRotateConfirmOpen(true)}>
                        Rotate invitation code
                      </Button>
                    )}
                  </div>
                </div>
              </Card>

              <Card className="border-red-200">
                <h2 className="ui-heading-2 text-slate-950">Archive classroom</h2>
                <p className="mt-2 text-sm text-slate-600">Archiving stops new joins and makes this workspace read-only. DTR, submissions, memberships, and evaluations remain available as history.</p>
                {classroom.status === "ACTIVE" ? (
                  <Button className="mt-4" type="button" variant="danger" onClick={() => setArchiveConfirmOpen(true)}>Archive classroom</Button>
                ) : <p className="mt-4 font-medium text-slate-700">This classroom is archived.</p>}
              </Card>
            </div>
          ) : activeSection === "announcements" ? (
            <ClassroomAnnouncements classroomId={classroomId} classroomStatus={classroom.status} />
          ) : activeSection === "requirements" ? (
            <ClassroomRequirements classroomId={classroomId} classroomStatus={classroom.status} />
          ) : activeSection === "accomplishment-reports" ? (
            <ClassroomAccomplishments classroomId={classroomId} classroomStatus={classroom.status} />
          ) : activeSection === "dtr" ? (
            <ClassroomAttendance classroomId={classroomId} />
          ) : (
            <EmptyState
              title={`${sections.find((item) => item.id === activeSection)?.label ?? "Classroom section"} is not available yet`}
              description="This section will show classroom records after its supporting workflow is implemented."
            />
          )}
        </>
      )}

      <ConfirmDialog
        open={membershipToEnd !== null}
        title="Unenroll Intern?"
        description={`This removes ${membershipToEnd ? `${membershipToEnd.firstName} ${membershipToEnd.lastName}` : "the Intern"} from active classroom enrollment and preserves their historical records.`}
        confirmLabel="Unenroll"
        destructive
        loading={endingMembership}
        onConfirm={() => { void endMembership(); }}
        onClose={() => { if (!endingMembership) setMembershipToEnd(null); }}
      />
      <ConfirmDialog
        open={targetConfirmOpen}
        title="Change target hours?"
        description="This changes the target used for future progress and evaluation eligibility. Existing evaluation history will not be rewritten."
        confirmLabel="Change target"
        loading={saving}
        onConfirm={() => { if (settingsToSave) void saveSettings(settingsToSave); }}
        onClose={() => { if (!saving) { setTargetConfirmOpen(false); setSettingsToSave(null); } }}
      />
      <ConfirmDialog
        open={rotateConfirmOpen}
        title="Rotate invitation code?"
        description="The current code will stop working immediately. Interns who have already joined keep their memberships and history."
        confirmLabel="Rotate code"
        loading={rotating}
        onConfirm={() => { void rotateInviteCode(); }}
        onClose={() => { if (!rotating) setRotateConfirmOpen(false); }}
      />
      <ConfirmDialog
        open={archiveConfirmOpen}
        title="Archive classroom?"
        description="Interns will no longer be able to join. Existing DTR, submissions, memberships, and evaluation history will remain accessible as read-only records."
        confirmLabel="Archive classroom"
        destructive
        loading={archiving}
        onConfirm={() => { void archiveClassroom(); }}
        onClose={() => { if (!archiving) setArchiveConfirmOpen(false); }}
      />
    </section>
  );
}
