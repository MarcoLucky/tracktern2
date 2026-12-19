"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ApiError, apiRequest } from "@/shared/api-client";
import { classroomBackground } from "@/shared/classroom-background";
import { Alert, Card, EmptyState, Input, Select } from "@/components/shared/controls";
import { Button, ButtonLink } from "@/components/shared/button";
import { Dialog } from "@/components/shared/dialog";
import { PageTitle } from "@/components/shared/page-title";
import { COURSE_OPTIONS } from "@/shared/courses";

type Classroom = {
  id: string;
  name: string;
  course: string | null;
  targetMinutes: number;
  semester: string;
  academicYear: string;
  inviteCode: string | null;
  status: "ACTIVE" | "ARCHIVED";
  accessType: "OWNED" | "ASSIGNED";
  permission: "OWNER" | "VIEW_ONLY" | "EDIT";
  invitationStatus: "PENDING" | "ACCEPTED" | null;
  assignmentId: string | null;
};

function displayTarget(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  const hourLabel = hours === 1 ? "Hour" : "Hours";
  const minuteLabel = remainingMinutes === 1 ? "Minute" : "Minutes";
  const hourPart = hours ? `${hours} ${hourLabel}` : "";
  const minutePart = remainingMinutes ? `${remainingMinutes} ${minuteLabel}` : "";
  return [hourPart, minutePart].filter(Boolean).join(" ");
}

function CopyCodeButton({ code }: { code: string }) {
  const [copyState, setCopyState] = useState<"ready" | "copied" | "failed">("ready");

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
    window.setTimeout(() => setCopyState("ready"), 1800);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="rounded bg-slate-100 px-2 py-1 font-mono text-sm tracking-wider text-slate-900">{code}</code>
      <Button type="button" variant="secondary" onClick={copyCode}>
        {copyState === "copied" ? "Copied" : copyState === "failed" ? "Copy failed" : "Copy code"}
      </Button>
      <span className="sr-only" aria-live="polite">
        {copyState === "copied" ? "Invitation code copied." : copyState === "failed" ? "Could not copy the code. Select and copy it manually." : ""}
      </span>
    </div>
  );
}

export function InstructorClassrooms() {
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [createdCode, setCreatedCode] = useState("");
  const [inviteActionId, setInviteActionId] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState("");
  const [inviteMessage, setInviteMessage] = useState("");

  const refresh = useCallback(async () => {
    setLoadError("");
    try {
      const response = await apiRequest<Classroom[]>("/api/v1/instructor/classrooms");
      setClassrooms(response.data);
    } catch (error) {
      setLoadError(error instanceof ApiError ? error.message : "Unable to load classrooms. Please try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  async function respondToInvite(classroom: Classroom, decision: "accept" | "reject") {
    if (!classroom.assignmentId) return;
    setInviteActionId(classroom.id);
    setInviteError(""); setInviteMessage("");
    try {
      await apiRequest(`/api/v1/instructor/classrooms/${encodeURIComponent(classroom.id)}/instructors/${encodeURIComponent(classroom.assignmentId)}/${decision}`, { method: "POST", body: {} });
      setInviteMessage(decision === "accept" ? `You accepted the invitation to ${classroom.name}.` : `You declined the invitation to ${classroom.name}.`);
      await refresh();
    } catch (error) {
      setInviteError(error instanceof ApiError ? error.message : "Unable to respond to this classroom invitation.");
    } finally { setInviteActionId(null); }
  }

  useEffect(() => { void refresh(); }, [refresh]);

  async function createClassroom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    setFieldErrors({});
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const targetHours = Number(form.get("targetHours"));
    const targetMinutes = Math.round(targetHours * 60);
    if (!Number.isFinite(targetHours) || targetHours <= 0 || !Number.isSafeInteger(targetMinutes) || targetMinutes < 1 || Math.abs(targetHours * 60 - targetMinutes) >= 1e-8) {
      setFieldErrors({ targetHours: "Enter a positive target that converts to whole minutes." });
      return;
    }

    setSaving(true);
    try {
      const response = await apiRequest<Classroom & { inviteCode: string }>("/api/v1/instructor/classrooms", {
        method: "POST",
        body: {
          name: String(form.get("name") ?? "").trim(),
          course: String(form.get("course") ?? ""),
          targetHours,
          semester: String(form.get("semester") ?? "").trim(),
          academicYear: String(form.get("academicYear") ?? "").trim(),
        },
      });
      setCreatedCode(response.data.inviteCode);
      setDialogOpen(false);
      formElement.reset();
      await refresh();
    } catch (error) {
      if (error instanceof ApiError) {
        setFormError(error.message);
        setFieldErrors(error.fields);
      } else {
        setFormError("Unable to create the classroom. Please try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <section>
      <PageTitle title="Classrooms" description="Create a classroom, share its invitation code, and manage its roster." />
      {createdCode && (
        <Alert>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-semibold">Classroom created. Share this invitation code with your Interns.</p>
              <div className="mt-2"><CopyCodeButton code={createdCode} /></div>
            </div>
            <Button type="button" variant="ghost" onClick={() => setCreatedCode("")}>Dismiss</Button>
          </div>
        </Alert>
      )}
      {inviteError && <Alert error>{inviteError}</Alert>}
      {inviteMessage && <Alert>{inviteMessage}</Alert>}

      <div className="mb-5 flex justify-end">
        <Button onClick={() => { setFormError(""); setFieldErrors({}); setDialogOpen(true); }}>Create classroom</Button>
      </div>

      {loading ? (
        <p role="status" className="py-8 text-slate-600">Loading your classrooms…</p>
      ) : loadError ? (
        <Alert error>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p>{loadError}</p>
            <Button type="button" variant="secondary" onClick={() => { setLoading(true); void refresh(); }}>Try again</Button>
          </div>
        </Alert>
      ) : classrooms.length === 0 ? (
        <EmptyState
          title="No classrooms yet"
          description="Create your first classroom to receive a private invitation code for Intern enrollment."
          action={<Button onClick={() => { setFormError(""); setFieldErrors({}); setDialogOpen(true); }}>Create classroom</Button>}
        />
      ) : (
        <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {classrooms.map((classroom) => (
            <li key={classroom.id}>
              <Card className="flex h-full flex-col overflow-hidden p-0 transition-shadow hover:shadow-md">
                <div
                  role="img"
                  aria-label="Default classroom cover image"
                  className={`relative h-36 bg-cover bg-center ${classroom.invitationStatus === "PENDING" ? "opacity-60" : ""}`}
                  style={{ backgroundImage: `url("${classroomBackground(classroom.id)}")` }}
                >
                  <span aria-hidden="true" className="absolute inset-0 bg-slate-950/10" />
                </div>
                <div className="flex flex-1 flex-col p-5">
                  <div className={classroom.invitationStatus === "PENDING" ? "opacity-60" : ""}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
                        {classroom.semester}
                      </p>
                      <h2 className="ui-heading-3 mt-1 break-words text-slate-950">{classroom.name}</h2>
                      <p className="mt-1 text-xs font-medium text-slate-600">{classroom.accessType === "OWNED" ? "Owned classroom" : `Assigned classroom · ${classroom.permission === "EDIT" ? "Edit" : "View Only"}`}</p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${classroom.invitationStatus === "PENDING" ? "bg-amber-50 text-amber-800" : classroom.status === "ACTIVE" ? "bg-green-50 text-green-800" : "bg-slate-100 text-slate-700"}`}>
                      {classroom.invitationStatus === "PENDING" ? "Invitation pending" : classroom.status === "ACTIVE" ? "Active" : "Archived"}
                    </span>
                  </div>

                  <dl className="mt-4 space-y-3 text-sm">
                    <div className="flex items-start gap-2">
                      <dt className="shrink-0 font-semibold text-slate-700">Target Hours:</dt>
                      <dd className="font-semibold text-slate-950">{displayTarget(classroom.targetMinutes)}</dd>
                    </div>
                    <div className="flex items-start gap-2">
                      <dt className="shrink-0 font-semibold text-slate-700">Course:</dt>
                      <dd className="font-medium text-slate-950">{classroom.course ?? "Not assigned"}</dd>
                    </div>
                    <div className="flex items-start gap-2">
                      <dt className="shrink-0 font-semibold text-slate-700">Academic Year:</dt>
                      <dd className="font-medium text-slate-950">{classroom.academicYear}</dd>
                    </div>
                    {classroom.accessType === "OWNED" && <div className="flex flex-wrap items-center gap-2">
                      <dt className="shrink-0 font-semibold text-slate-700">Invitation Code:</dt>
                      <dd className="min-w-0">
                        {classroom.inviteCode
                          ? <CopyCodeButton code={classroom.inviteCode} />
                          : <span className="text-slate-600">Unavailable for archived classrooms</span>}
                      </dd>
                    </div>}
                  </dl>
                  </div>

                  <div className="mt-auto border-t border-slate-100 pt-4">
                    {classroom.invitationStatus === "PENDING" ? (
                      <div className="grid grid-cols-2 gap-2">
                        <Button className="w-full" variant="success" type="button" loading={inviteActionId === classroom.id} disabled={inviteActionId !== null} onClick={() => void respondToInvite(classroom, "accept")}>Accept</Button>
                        <Button className="w-full" variant="secondary" type="button" loading={inviteActionId === classroom.id} disabled={inviteActionId !== null} onClick={() => void respondToInvite(classroom, "reject")}>Reject</Button>
                      </div>
                    ) : (
                    <ButtonLink className="w-full" href={`/instructor/classrooms/${classroom.id}`}>
                        Manage classroom
                    </ButtonLink>
                    )}
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={dialogOpen}
        title="Create classroom"
        description="Add the classroom details. TernSkool will generate its invitation code."
        onClose={() => { if (!saving) setDialogOpen(false); }}
        actions={
          <>
            <Button type="button" variant="secondary" disabled={saving} onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button type="submit" form="create-classroom-form" loading={saving}>Create classroom</Button>
          </>
        }
      >
        <form id="create-classroom-form" className="space-y-4" onSubmit={createClassroom}>
          <Input autoComplete="off" label="Classroom name" name="name" maxLength={120} required error={fieldErrors.name} />
          <Input label="Target hours" name="targetHours" type="number" min="0" step="any" required error={fieldErrors.targetHours} hint="The target is stored as a whole number of minutes." />
          <Input label="Semester" name="semester" maxLength={60} placeholder="First Semester" required error={fieldErrors.semester} />
          <Input label="Academic year" name="academicYear" maxLength={20} placeholder="2026-2027" required error={fieldErrors.academicYear} />
          <Select label="Course" name="course" required error={fieldErrors.course} hint="Only Interns with this course can join.">
            <option value="">Select a course</option>
            {COURSE_OPTIONS.map((course) => <option key={course} value={course}>{course}</option>)}
          </Select>
          {formError && <p className="text-sm text-red-700" role="alert">{formError}</p>}
        </form>
      </Dialog>

    </section>
  );
}

export function InstructorClassroomDashboard() {
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await apiRequest<Classroom[]>("/api/v1/instructor/classrooms");
      setClassrooms(response.data.filter((classroom) => classroom.accessType === "ASSIGNED"));
      setError("");
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Unable to load assigned classrooms.");
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function respond(classroom: Classroom, decision: "accept" | "reject") {
    if (!classroom.assignmentId) return;
    setBusyId(classroom.id); setError("");
    try {
      await apiRequest(`/api/v1/instructor/classrooms/${encodeURIComponent(classroom.id)}/instructors/${encodeURIComponent(classroom.assignmentId)}/${decision}`, { method: "POST", body: {} });
      await load();
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Unable to respond to the classroom invitation.");
    } finally { setBusyId(null); }
  }

  return <section className="mt-6 space-y-3" aria-labelledby="assigned-classrooms-heading">
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div><h2 id="assigned-classrooms-heading" className="ui-heading-2 text-slate-950">Assigned Classrooms</h2><p className="mt-1 text-sm text-slate-600">Classrooms shared with you by another Instructor.</p></div>
      {!loading && <ButtonLink variant="secondary" href="/instructor/classrooms">View all classrooms</ButtonLink>}
    </div>
    {error && <Alert error>{error}<Button className="ml-2" type="button" variant="secondary" onClick={() => { setLoading(true); void load(); }}>Retry</Button></Alert>}
    {loading ? <p role="status" className="py-3 text-sm text-slate-600">Loading assigned classrooms…</p> : classrooms.length === 0 ? <p className="text-sm text-slate-600">No assigned classrooms yet.</p> : <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {classrooms.map((classroom) => <li key={classroom.id}><Card className="flex h-full flex-col gap-3 p-4">
        <div className={classroom.invitationStatus === "PENDING" ? "opacity-60" : ""}><p className="font-semibold text-slate-950">{classroom.name}</p><p className="mt-1 text-sm text-slate-600">{classroom.semester} · {classroom.academicYear}</p><p className="mt-2 text-xs font-medium text-slate-700">{classroom.invitationStatus === "PENDING" ? "Invitation pending" : `${classroom.permission === "EDIT" ? "Edit" : "View Only"} access`}</p></div>
        {classroom.invitationStatus === "PENDING" ? <div className="mt-auto grid grid-cols-2 gap-2">
          <Button type="button" variant="success" loading={busyId === classroom.id} disabled={busyId !== null} onClick={() => void respond(classroom, "accept")}>Accept</Button>
          <Button type="button" variant="secondary" loading={busyId === classroom.id} disabled={busyId !== null} onClick={() => void respond(classroom, "reject")}>Reject</Button>
        </div> : <ButtonLink variant="secondary" href={`/instructor/classrooms/${classroom.id}`}>Open classroom</ButtonLink>}
      </Card></li>)}
    </ul>}
  </section>;
}
