"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ApiError, apiRequest } from "@/shared/api-client";
import { Alert, Card, EmptyState, Input, Pagination, Select, StatusBadge, Table } from "@/components/shared/controls";
import { BackIcon, Button } from "@/components/shared/button";
import { ConfirmDialog, Dialog } from "@/components/shared/dialog";
import { ClassroomAnnouncements } from "@/components/instructor/ClassroomAnnouncements";
import { ClassroomAccomplishments } from "@/components/instructor/ClassroomAccomplishments";
import { ClassroomAttendance } from "@/components/instructor/ClassroomAttendance";
import { ClassroomRequirements } from "@/components/instructor/ClassroomRequirements";
import { InstructorInternLocations } from "@/components/instructor/InstructorInternLocations";
import { ClassroomLocationSettings } from "@/components/instructor/ClassroomLocationSettings";
import { ClassroomWeeklyReportSettings } from "@/components/instructor/ClassroomWeeklyReportSettings";
import { ClassroomInstructors } from "@/components/instructor/ClassroomInstructors";
import { ClassroomDocumentFormats } from "@/components/instructor/ClassroomDocumentFormats";
import { COURSE_OPTIONS } from "@/shared/courses";
import { DOCUMENT_FORMAT_TYPES, type DocumentFormatType } from "@/shared/document-formats";
import { useAutoDismissMessage } from "@/shared/use-auto-dismiss-message";

type MembershipStatus = "ACTIVE" | "COMPLETED" | "LEFT";
type AttendanceStatus = "OPEN" | "COMPLETE" | "FLAGGED";
type RosterAttendanceFilter = AttendanceStatus | "NONE" | "ALL";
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
  accessType: "OWNED" | "ASSIGNED";
  permission: "OWNER" | "VIEW_ONLY" | "EDIT";
};

type ClassroomIntern = {
  membershipId: string;
  status: MembershipStatus;
  joinedAt: string;
  endedAt: string | null;
  weekendAttendanceEnabled: boolean;
  hasOpenWeekendAttendance: boolean;
  attendanceStatus: AttendanceStatus | null;
  firstName: string;
  lastName: string;
  email: string;
  contactNumber: string | null;
  profileImageId: string | null;
  renderedMinutes: number;
  targetMinutes: number;
  remainingMinutes: number;
  progressPercent: number;
  internCode: string;
  course: string | null;
  companyName: string | null;
  companyLocation: string | null;
};

type RosterResponse = {
  classroomId: string;
  interns: ClassroomIntern[];
  summary: {
    totalInterns: number;
    weekendAttendanceEnabled: number;
    todayTimeIn: number;
    onDutyNow: number;
  };
};

type RosterFilters = {
  search?: string;
  attendanceStatus?: Exclude<RosterAttendanceFilter, "ALL">;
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

function attendanceStatusBadge(status: AttendanceStatus | null): { label: string; variant: "success" | "warning" | "info" | "neutral" } {
  if (status === "OPEN") return { label: "On Duty", variant: "info" };
  if (status === "COMPLETE") return { label: "Complete", variant: "success" };
  if (status === "FLAGGED") return { label: "Pending Review", variant: "warning" };
  return { label: "Not Timed In", variant: "neutral" };
}

type InternProfileIconKind = "user" | "id" | "mail" | "phone" | "course" | "company" | "location" | "clock" | "target" | "percent";

function InternProfileIcon({ kind, className = "size-4" }: { kind: InternProfileIconKind; className?: string }) {
  let icon: ReactNode;
  switch (kind) {
    case "user":
      icon = <><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></>;
      break;
    case "id":
      icon = <><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="2" /><path d="M6.5 15a3 3 0 0 1 5 0m3-4h3m-3 3h3" /></>;
      break;
    case "mail":
      icon = <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m4 7 8 6 8-6" /></>;
      break;
    case "phone":
      icon = <path d="M7 3h3l1.5 4-2 1.5a15 15 0 0 0 6 6L17 12l4 1.5v3a2 2 0 0 1-2.2 2A17 17 0 0 1 5.5 5.2 2 2 0 0 1 7 3Z" />;
      break;
    case "course":
      icon = <><path d="m2 9 10-5 10 5-10 5L2 9Z" /><path d="M6 11v5c3.5 3 8.5 3 12 0v-5m4-2v6" /></>;
      break;
    case "company":
      icon = <><rect x="5" y="3" width="14" height="18" rx="1" /><path d="M9 7h1m4 0h1M9 11h1m4 0h1M9 15h1m4 0h1M10 21v-3h4v3" /></>;
      break;
    case "location":
      icon = <><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></>;
      break;
    case "clock":
      icon = <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>;
      break;
    case "target":
      icon = <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></>;
      break;
    case "percent":
      icon = <><path d="m19 5-14 14" /><circle cx="7" cy="7" r="2" /><circle cx="17" cy="17" r="2" /></>;
      break;
  }
  return (
    <svg aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24">
      {icon}
    </svg>
  );
}

function formatHours(minutes: number): string {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(minutes / 60);
}

function InternProfileCard({
  intern,
  canManage,
  onClose,
  onLocations,
  onUnenroll,
}: {
  intern: ClassroomIntern;
  canManage: boolean;
  onClose: () => void;
  onLocations: () => void;
  onUnenroll: () => void;
}) {
  const progressPercent = intern.progressPercent;
  const details: { label: string; value: string | null; icon: InternProfileIconKind }[] = [
    { label: "First name", value: intern.firstName, icon: "user" },
    { label: "Last name", value: intern.lastName, icon: "user" },
    { label: "Intern ID", value: intern.internCode, icon: "id" },
    { label: "Login email", value: intern.email, icon: "mail" },
    { label: "Contact number", value: intern.contactNumber, icon: "phone" },
    { label: "Course", value: intern.course, icon: "course" },
    { label: "Company name", value: intern.companyName, icon: "company" },
    { label: "Company location", value: intern.companyLocation, icon: "location" },
  ];
  const progressStats = [
    { label: "Rendered Hours", value: `${formatHours(intern.renderedMinutes)} hours`, icon: "clock" as const },
    { label: "Target Hours", value: `${formatHours(intern.targetMinutes)} hours`, icon: "target" as const },
    { label: "Percent Complete", value: `${progressPercent}%`, icon: "percent" as const },
  ];

  return (
    <div className="-mt-4 space-y-4">
      <header className="flex min-w-0 items-center gap-3">
        <span className="relative grid size-14 shrink-0 place-items-center overflow-hidden rounded-full bg-slate-100">
          <img alt="" className="absolute inset-0 size-full object-cover" src="/no_profile/no_profile_icon.avif" />
          {intern.profileImageId && (
            <img
              alt=""
              className="absolute inset-0 size-full object-cover"
              src={`/api/v1/files/${encodeURIComponent(intern.profileImageId)}/download?inline=1`}
              onError={(event) => { event.currentTarget.style.display = "none"; }}
            />
          )}
        </span>
        <div className="min-w-0 border-l border-slate-300 pl-4">
          <h2 className="ui-heading-2 break-words text-slate-950">{intern.firstName} {intern.lastName}</h2>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600">
            <InternProfileIcon kind="id" className="size-4 shrink-0" />
            <span>Intern ID: {intern.internCode}</span>
          </p>
        </div>
      </header>

      <section aria-label="OJT progress" className="rounded-xl border border-blue-100 bg-blue-50/70 p-3 sm:p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-blue-100 text-blue-700">
              <InternProfileIcon kind="course" className="size-5" />
            </span>
            <h3 className="font-bold text-slate-950">OJT Progress</h3>
          </div>
          <span className="shrink-0 rounded-full bg-green-100 px-2.5 py-1 text-xs font-semibold text-green-800">
            {progressPercent}% Complete
          </span>
        </div>
        <div
          aria-label="OJT Progress"
          aria-valuemax={100}
          aria-valuemin={0}
          aria-valuenow={progressPercent}
          className="mt-3 h-2.5 overflow-hidden rounded-full bg-blue-100"
          role="progressbar"
        >
          <div className="h-full rounded-full bg-blue-600" style={{ width: `${progressPercent}%` }} />
        </div>
        <div className="mt-3 grid grid-cols-3 divide-x divide-blue-200">
          {progressStats.map((stat) => (
            <div className="flex min-w-0 items-center gap-2 px-2 first:pl-0 last:pr-0" key={stat.label}>
              <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-blue-100 text-blue-700">
                <InternProfileIcon kind={stat.icon} />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] leading-tight text-slate-600">{stat.label}</p>
                <p className="break-words text-xs font-bold leading-tight text-slate-950 sm:text-sm">{stat.value}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <dl className="grid grid-cols-2 gap-2 max-[380px]:grid-cols-1">
        {details.map((detail) => (
          <div className="flex min-w-0 items-center gap-2 rounded-lg border border-slate-200 bg-white p-2 shadow-sm" key={detail.label}>
            <span className="grid size-8 shrink-0 place-items-center rounded-md bg-blue-50 text-blue-700">
              <InternProfileIcon kind={detail.icon} />
            </span>
            <span aria-hidden="true" className="h-8 shrink-0 border-l border-slate-200" />
            <div className="min-w-0">
              <dt className="text-xs leading-tight text-slate-600">{detail.label}</dt>
              <dd className="mt-0.5 break-words text-sm font-semibold leading-4 text-slate-950">{detail.value || "Not provided"}</dd>
            </div>
          </div>
        ))}
      </dl>

      <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-4">
        <Button type="button" variant="secondary" onClick={onClose}>Close</Button>
        {canManage && (
          <>
            <Button type="button" variant="success" onClick={onLocations}>Locations</Button>
            <Button type="button" variant="danger" onClick={onUnenroll}>Unenroll</Button>
          </>
        )}
      </footer>
    </div>
  );
}

export function ClassroomManagement({ classroomId, section }: { classroomId: string; section: string }) {
  const router = useRouter();
  const activeSection = sections.find((item) => item.id === section)?.id ?? "interns";
  const [classroom, setClassroom] = useState<Classroom | null>(null);
  const [missingDocumentFormatCount, setMissingDocumentFormatCount] = useState<number | null>(null);
  const [documentFormatStatusError, setDocumentFormatStatusError] = useState("");
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [interns, setInterns] = useState<ClassroomIntern[]>([]);
  const [informationTarget, setInformationTarget] = useState<ClassroomIntern | null>(null);
  const [locationTarget, setLocationTarget] = useState<ClassroomIntern | null>(null);
  const [rosterSummary, setRosterSummary] = useState<RosterResponse["summary"]>({
    totalInterns: 0,
    weekendAttendanceEnabled: 0,
    todayTimeIn: 0,
    onDutyNow: 0,
  });
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(0);
  const [rosterTotal, setRosterTotal] = useState(0);
  const [rosterSearch, setRosterSearch] = useState("");
  const [attendanceStatusFilter, setAttendanceStatusFilter] = useState<RosterAttendanceFilter>("ALL");
  const [appliedRosterFilters, setAppliedRosterFilters] = useState<RosterFilters>({});
  const [rosterFiltersOpen, setRosterFiltersOpen] = useState(false);
  const [addInternDialogOpen, setAddInternDialogOpen] = useState(false);
  const [internCodeToAdd, setInternCodeToAdd] = useState("");
  const [addInternError, setAddInternError] = useState("");
  const [addingIntern, setAddingIntern] = useState(false);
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
  const [savingWeekendMemberships, setSavingWeekendMemberships] = useState<Set<string>>(new Set());
  const [weekendAttendanceErrors, setWeekendAttendanceErrors] = useState<Record<string, string>>({});
  const [weekendAttendanceBlockTarget, setWeekendAttendanceBlockTarget] = useState<ClassroomIntern | null>(null);
  const [settingsToSave, setSettingsToSave] = useState<SettingsUpdate | null>(null);
  const [targetConfirmOpen, setTargetConfirmOpen] = useState(false);
  const [rotateConfirmOpen, setRotateConfirmOpen] = useState(false);
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);

  const load = useCallback(async (requestedPage = page, filters = appliedRosterFilters) => {
    setError("");
    setActionError("");
    setActionMessage("");
    try {
      const response = await apiRequest<Classroom>(`/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}`);
      setClassroom(response.data);
      setForm(formFor(response.data));
      if (activeSection === "interns") {
        const params = new URLSearchParams({
          page: String(requestedPage),
          pageSize: String(ROSTER_PAGE_SIZE),
        });
        if (filters.search) params.set("search", filters.search);
        if (filters.attendanceStatus) params.set("attendanceStatus", filters.attendanceStatus);
        const rosterResponse = await apiRequest<RosterResponse>(
          `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/interns?${params}`,
        );
        setInterns(rosterResponse.data.interns);
        setRosterSummary(rosterResponse.data.summary);
        setPageCount(rosterResponse.meta?.pagination?.totalPages ?? 0);
        setRosterTotal(rosterResponse.meta?.pagination?.total ?? 0);
        const effectivePage = rosterResponse.meta?.pagination?.page;
        if (effectivePage && effectivePage !== requestedPage) setPage(effectivePage);
      }
    } catch (loadError) {
      setError(loadError instanceof ApiError ? loadError.message : "Unable to load this classroom. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [activeSection, appliedRosterFilters, classroomId, page]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  useEffect(() => {
    if (!classroom || classroom.permission === "VIEW_ONLY") {
      setMissingDocumentFormatCount(null);
      setDocumentFormatStatusError("");
      return;
    }
    let active = true;
    setMissingDocumentFormatCount(null);
    setDocumentFormatStatusError("");
    void apiRequest<{
      formats: Array<{ type: DocumentFormatType; published: { id: string } | null }>;
    }>(`/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/document-formats`)
      .then((response) => {
        if (!active) return;
        const publishedTypes = new Set(
          response.data.formats.filter((format) => format.published !== null).map((format) => format.type),
        );
        setMissingDocumentFormatCount(DOCUMENT_FORMAT_TYPES.filter((type) => !publishedTypes.has(type)).length);
      })
      .catch((statusError: unknown) => {
        if (!active) return;
        setDocumentFormatStatusError(statusError instanceof ApiError
          ? statusError.message
          : "Unable to check the classroom document format setup. Please try again.");
      });
    return () => { active = false; };
  }, [classroomId, classroom?.permission]);

  function commitRosterFilters() {
    setPage(1);
    setAppliedRosterFilters({
      search: rosterSearch.trim() || undefined,
      attendanceStatus: attendanceStatusFilter === "ALL" ? undefined : attendanceStatusFilter,
    });
    setRosterFiltersOpen(false);
  }

  function applyRosterFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    commitRosterFilters();
  }

  function openRosterFilters() {
    setRosterSearch(appliedRosterFilters.search ?? "");
    setAttendanceStatusFilter(appliedRosterFilters.attendanceStatus ?? "ALL");
    setRosterFiltersOpen(true);
  }

  function discardRosterFilters() {
    setRosterSearch(appliedRosterFilters.search ?? "");
    setAttendanceStatusFilter(appliedRosterFilters.attendanceStatus ?? "ALL");
    setRosterFiltersOpen(false);
  }

  function clearRosterFilters() {
    setRosterSearch("");
    setAttendanceStatusFilter("ALL");
    setPage(1);
    setAppliedRosterFilters({});
    setRosterFiltersOpen(false);
  }

  async function addIntern() {
    setAddingIntern(true);
    setAddInternError("");
    try {
      const response = await apiRequest<{
        membershipId: string;
        classroomId: string;
        joinedAt: string;
        intern: { id: string; firstName: string; lastName: string; internCode: string };
      }>(`/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/interns`, {
        method: "POST",
        body: { internCode: internCodeToAdd.trim() },
      });
      setAddInternDialogOpen(false);
      setInternCodeToAdd("");
      setRosterSearch("");
      setAttendanceStatusFilter("ALL");
      setAppliedRosterFilters({});
      setPage(1);
      await load(1, {});
      setActionMessage(`${response.data.intern.firstName} ${response.data.intern.lastName} was added to the classroom.`);
    } catch (addError) {
      setAddInternError(addError instanceof ApiError ? addError.message : "Unable to add this Intern. Please try again.");
    } finally {
      setAddingIntern(false);
    }
  }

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

  async function saveWeekendAttendance(intern: ClassroomIntern, enabled: boolean) {
    setWeekendAttendanceErrors((current) => {
      const next = { ...current };
      delete next[intern.membershipId];
      return next;
    });
    setSavingWeekendMemberships((current) => new Set(current).add(intern.membershipId));
    try {
      const response = await apiRequest<{ membershipId: string; weekendAttendanceEnabled: boolean }>(
        `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/memberships/${encodeURIComponent(intern.membershipId)}`,
        { method: "PATCH", body: { enabled } },
      );
      setInterns((current) => current.map((item) => item.membershipId === intern.membershipId
        ? { ...item, weekendAttendanceEnabled: response.data.weekendAttendanceEnabled }
        : item));
      setActionMessage(`Weekend attendance ${enabled ? "enabled" : "disabled"} for ${intern.firstName} ${intern.lastName}.`);
    } catch (saveError) {
      const message = saveError instanceof ApiError ? saveError.message : "Unable to update weekend attendance. Please try again.";
      setWeekendAttendanceErrors((current) => ({ ...current, [intern.membershipId]: message }));
      if (saveError instanceof ApiError && saveError.code === "ATTENDANCE_WEEKEND_RECORD_OPEN") {
        setInterns((current) => current.map((item) => item.membershipId === intern.membershipId
          ? { ...item, hasOpenWeekendAttendance: true }
          : item));
        setWeekendAttendanceBlockTarget(intern);
      }
    } finally {
      setSavingWeekendMemberships((current) => {
        const next = new Set(current);
        next.delete(intern.membershipId);
        return next;
      });
    }
  }

  function requestWeekendAttendanceChange(intern: ClassroomIntern) {
    if (intern.weekendAttendanceEnabled && intern.hasOpenWeekendAttendance) {
      setWeekendAttendanceBlockTarget(intern);
      return;
    }
    void saveWeekendAttendance(intern, !intern.weekendAttendanceEnabled);
  }

  async function refreshWeekendAttendanceBlock() {
    const membershipId = weekendAttendanceBlockTarget?.membershipId;
    setLoading(true);
    await load();
    if (membershipId) {
      setWeekendAttendanceErrors((current) => {
        const next = { ...current };
        delete next[membershipId];
        return next;
      });
    }
    setWeekendAttendanceBlockTarget(null);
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

  const rosterKpis = [
    { label: "Total Interns", value: rosterSummary.totalInterns },
    { label: "Weekend Attendance", value: rosterSummary.weekendAttendanceEnabled, note: "Enabled" },
    { label: "Currently Time In", value: rosterSummary.todayTimeIn },
    { label: "Currently On Duty", value: rosterSummary.onDutyNow },
  ];
  const appliedRosterFilterCount = Number(Boolean(appliedRosterFilters.search))
    + Number(Boolean(appliedRosterFilters.attendanceStatus));

  return (
    <section>
      <Button
        aria-label="Back to classrooms"
        className="mb-4 size-10 px-0 py-0"
        title="Back to classrooms"
        type="button"
        variant="secondary"
        onClick={() => router.push("/instructor/classrooms")}
      >
        <BackIcon />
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
          <nav aria-label="Classroom sections" className="mb-6 overflow-x-auto overscroll-x-contain border-b border-slate-200">
            <ul className="flex min-w-max gap-1">
              {sections.filter((item) => item.id !== "settings" || classroom.permission !== "VIEW_ONLY").map((item) => (
                <li key={item.id}>
                  <Link
                    aria-current={activeSection === item.id ? "page" : undefined}
                    className={`block min-h-11 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium lg:min-h-0 lg:py-2 ${activeSection === item.id ? "border-blue-700 text-blue-900" : "border-transparent text-slate-600 hover:text-slate-950"}`}
                    href={`/instructor/classrooms/${classroomId}?section=${item.id}`}
                  >
                    {item.label}
                    {item.id === "settings" && (missingDocumentFormatCount ?? 0) > 0 && (
                      <span
                        aria-label={`${missingDocumentFormatCount} document format${missingDocumentFormatCount === 1 ? "" : "s"} need to be published`}
                        className="ml-2 inline-flex size-5 items-center justify-center rounded-full bg-red-100 text-xs font-bold leading-none text-red-700"
                      >
                        {missingDocumentFormatCount}
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {activeSection === "interns" ? (
            <div className="space-y-5">
              <header className="flex flex-col items-stretch justify-between gap-4 sm:flex-row sm:items-start">
                <div>
                  <h2 className="ui-heading-2 text-slate-950">Interns</h2>
                  <p className="mt-1 text-sm text-slate-600">View the Interns enrolled in this classroom and manage their membership.</p>
                </div>
                {classroom.permission !== "VIEW_ONLY" && <Button
                  type="button"
                  className="w-full sm:w-auto"
                  disabled={classroom.status === "ARCHIVED"}
                  onClick={() => {
                    setAddInternError("");
                    setInternCodeToAdd("");
                    setAddInternDialogOpen(true);
                  }}
                >
                  <span className="flex items-center gap-2">
                    <svg aria-hidden="true" className="size-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m8-11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm10-2v6m3-3h-6" />
                    </svg>
                    Add Interns
                  </span>
                </Button>}
              </header>

              <div aria-label="Classroom Intern summary" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                {rosterKpis.map((item) => (
                  <Card key={item.label} className="flex min-w-0 items-center p-3 sm:p-4">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-700">{item.label}</p>
                      <p className="mt-1 flex flex-wrap items-baseline gap-x-2 text-xl font-bold tabular-nums text-slate-950 sm:text-2xl">
                        {item.value}
                        {item.note && <span className="text-xs font-medium text-slate-600">{item.note}</span>}
                      </p>
                    </div>
                  </Card>
                ))}
              </div>

              {actionError && <p className="mb-4 text-sm text-red-700" role="alert">{actionError}</p>}
              {actionMessage && <Alert>{actionMessage}</Alert>}
              <form className="hidden items-end gap-3 lg:grid lg:grid-cols-[minmax(16rem,1fr)_12rem_auto_auto]" onSubmit={applyRosterFilters}>
                <Input
                  label="Search intern name or ID"
                  maxLength={100}
                  value={rosterSearch}
                  onChange={(event) => setRosterSearch(event.target.value)}
                />
                <Select
                  label="Attendance"
                  value={attendanceStatusFilter}
                  onChange={(event) => setAttendanceStatusFilter(event.target.value as RosterAttendanceFilter)}
                >
                  <option value="ALL">All statuses</option>
                  <option value="OPEN">On Duty</option>
                  <option value="COMPLETE">Complete</option>
                  <option value="FLAGGED">Pending Review</option>
                  <option value="NONE">Not Timed In</option>
                </Select>
                <Button type="submit" variant="primary">Apply Filters</Button>
                <Button type="button" variant="secondary" onClick={clearRosterFilters}>Clear</Button>
              </form>

              <div className="flex flex-wrap items-center justify-between gap-3 lg:hidden">
                <p className="text-sm text-slate-600" aria-live="polite">
                  {appliedRosterFilterCount ? `${appliedRosterFilterCount} filter${appliedRosterFilterCount === 1 ? "" : "s"} applied` : "No filters applied"}
                </p>
                <Button type="button" variant="primary" className="min-h-11" onClick={openRosterFilters}>
                  <span className="flex items-center gap-2">
                    <svg aria-hidden="true" className="size-4" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24">
                      <path d="M4 6h16M7 12h10m-7 6h4" />
                    </svg>
                    Filters
                  </span>
                </Button>
              </div>

              <Dialog
                open={rosterFiltersOpen}
                title="Filter Interns"
                description="Choose filters and save to refresh the roster."
                className="max-sm:mb-0 max-sm:mt-auto max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none"
                onClose={discardRosterFilters}
                actions={
                  <>
                    <Button type="button" variant="secondary" onClick={discardRosterFilters}>Cancel</Button>
                    <Button type="button" variant="primary" onClick={commitRosterFilters}>Save Filters</Button>
                  </>
                }
              >
                <div className="space-y-4">
                  <Input
                    label="Search intern name or ID"
                    maxLength={100}
                    value={rosterSearch}
                    onChange={(event) => setRosterSearch(event.target.value)}
                  />
                  <Select
                    label="Attendance"
                    value={attendanceStatusFilter}
                    onChange={(event) => setAttendanceStatusFilter(event.target.value as RosterAttendanceFilter)}
                  >
                    <option value="ALL">All statuses</option>
                    <option value="OPEN">On Duty</option>
                    <option value="COMPLETE">Complete</option>
                    <option value="FLAGGED">Pending Review</option>
                    <option value="NONE">Not Timed In</option>
                  </Select>
                  <Button type="button" variant="ghost" onClick={() => { setRosterSearch(""); setAttendanceStatusFilter("ALL"); }}>
                    Clear filters
                  </Button>
                </div>
              </Dialog>

              {rosterTotal === 0 ? (
                <EmptyState
                  title={appliedRosterFilters.search || appliedRosterFilters.attendanceStatus
                    ? "No Interns match these filters"
                    : "No Interns have joined"}
                  description={appliedRosterFilters.search || appliedRosterFilters.attendanceStatus
                    ? "Adjust the search or attendance filter and try again."
                    : classroom.status === "ACTIVE"
                      ? "Use Add Interns or share the classroom invitation code."
                      : "This classroom has no membership history."}
                />
              ) : (
                <>
                  <Table aria-label="Classroom Intern roster">
                    <thead>
                      <tr>
                        <th scope="col">Intern Name</th>
                        <th scope="col">Intern ID</th>
                        <th scope="col">Weekend Attendance</th>
                        <th scope="col">Attendance Status</th>
                        <th scope="col">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {interns.map((intern) => (
                        <tr key={intern.membershipId}>
                          <td>
                            <div className="flex items-center gap-3">
                              <span className="relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-slate-100 text-slate-500">
                                <img alt="" className="absolute inset-0 size-full object-cover" src="/no_profile/no_profile_icon.avif" />
                                {intern.profileImageId && (
                                  <img
                                    alt=""
                                    className="absolute inset-0 size-full object-cover"
                                    src={`/api/v1/files/${encodeURIComponent(intern.profileImageId)}/download?inline=1`}
                                    onError={(event) => { event.currentTarget.style.display = "none"; }}
                                  />
                                )}
                              </span>
                              <div>
                                <p className="font-semibold text-slate-950">{intern.firstName} {intern.lastName}</p>
                                {(intern.companyName || intern.companyLocation) && (
                                  <p className="mt-1 max-w-md text-xs text-slate-600">
                                    {[intern.companyName, intern.companyLocation].filter(Boolean).join(" · ")}
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="font-mono tabular-nums">{intern.internCode}</td>
                          <td>
                            <div className="flex items-center gap-2">
                              <button
                                aria-label={`Weekend Attendance for ${intern.firstName} ${intern.lastName}`}
                                aria-checked={intern.weekendAttendanceEnabled}
                                aria-describedby={[
                                  intern.hasOpenWeekendAttendance ? `weekend-${intern.membershipId}-open` : "",
                                  weekendAttendanceErrors[intern.membershipId] ? `weekend-${intern.membershipId}-error` : "",
                                ].filter(Boolean).join(" ") || undefined}
                                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-not-allowed disabled:opacity-50 ${intern.weekendAttendanceEnabled ? "border-blue-700 bg-blue-700" : "border-slate-400 bg-slate-300"}`}
                                disabled={classroom.permission === "VIEW_ONLY" || intern.status !== "ACTIVE" || classroom.status !== "ACTIVE" || savingWeekendMemberships.has(intern.membershipId)}
                                onClick={() => requestWeekendAttendanceChange(intern)}
                                role="switch"
                                type="button"
                              >
                                <span
                                  aria-hidden="true"
                                  className={`inline-block size-4 rounded-full bg-white shadow transition-transform ${intern.weekendAttendanceEnabled ? "translate-x-5" : "translate-x-1"}`}
                                />
                              </button>
                              <span className="text-sm font-medium text-slate-800">
                                {intern.weekendAttendanceEnabled ? "Enabled" : "Disabled"}
                              </span>
                            </div>
                            {savingWeekendMemberships.has(intern.membershipId) && (
                              <p className="mt-1 text-xs text-slate-600" role="status">Saving weekend attendance…</p>
                            )}
                            {intern.hasOpenWeekendAttendance && (
                              <p className="mt-1 text-xs text-amber-800" id={`weekend-${intern.membershipId}-open`}>
                                Open weekend DTR; time out before disabling.
                              </p>
                            )}
                            {weekendAttendanceErrors[intern.membershipId] && (
                              <p className="mt-1 text-xs text-red-700" id={`weekend-${intern.membershipId}-error`} role="alert">
                                {weekendAttendanceErrors[intern.membershipId]}
                              </p>
                            )}
                          </td>
                          <td>
                            {(() => {
                              const badge = attendanceStatusBadge(intern.attendanceStatus);
                              return <StatusBadge variant={badge.variant}>{badge.label}</StatusBadge>;
                            })()}
                          </td>
                          <td>
                            <Button
                              aria-label={`View information for ${intern.firstName} ${intern.lastName}`}
                              className="size-12 p-0"
                              title={`View information for ${intern.firstName} ${intern.lastName}`}
                              type="button"
                              variant="secondary"
                              onClick={() => setInformationTarget(intern)}
                            >
                              <svg aria-hidden="true" className="size-7" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24">
                                <circle cx="12" cy="12" r="9" />
                                <path d="M12 11v5m0-8h.01" />
                              </svg>
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-slate-600">Showing {interns.length} of {rosterTotal} intern(s)</p>
                    <Pagination page={page} pageCount={pageCount} onPageChange={setPage} />
                  </div>
                </>
              )}
            </div>
              ) : activeSection === "settings" && classroom.permission !== "VIEW_ONLY" ? (
            <div className="space-y-5">
              {settingsError && <Alert error>{settingsError}</Alert>}
              {documentFormatStatusError && <Alert error>{documentFormatStatusError}</Alert>}
              {settingsMessage && <Alert>{settingsMessage}</Alert>}
              {actionError && <Alert error>{actionError}</Alert>}
              {actionMessage && <Alert>{actionMessage}</Alert>}
              <header>
                <h2 className="ui-heading-2 text-slate-950">Classroom settings</h2>
                <p className="mt-1 text-sm text-slate-600">Update the classroom name, eligible course, target hours, semester, and academic year.</p>
              </header>
              <Card>
                {form && (
                  <form className="space-y-4" onSubmit={collectSettings}>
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

              {classroom.permission === "OWNER" && (
                <ClassroomWeeklyReportSettings classroomId={classroomId} disabled={classroom.status === "ARCHIVED"} />
              )}
              <ClassroomDocumentFormats
                classroomId={classroomId}
                disabled={classroom.status === "ARCHIVED"}
                onSetupStatusChange={setMissingDocumentFormatCount}
              />
              <ClassroomLocationSettings classroomId={classroomId} disabled={classroom.status === "ARCHIVED"} />

              {classroom.permission === "OWNER" && (
                <ClassroomInstructors
                  classroomId={classroomId}
                  ownerName={`${classroom.instructorFirstName} ${classroom.instructorLastName}`}
                  ownerEmail={classroom.instructorEmail}
                  allowOwnershipTransfer={classroom.status === "ACTIVE"}
                  onOwnershipTransferred={async (newOwnerName) => {
                    await load();
                    setActionMessage(`Ownership transferred to ${newOwnerName}. You remain an EDIT Co-Instructor.`);
                  }}
                />
              )}

              {classroom.permission === "OWNER" && <Card className="border-red-200">
                <h2 className="ui-heading-2 text-slate-950">Archive classroom</h2>
                <p className="mt-2 text-sm text-slate-600">Archiving stops new joins and makes this workspace read-only. DTR, submissions, memberships, and evaluations remain available as history.</p>
                {classroom.status === "ACTIVE" ? (
                  <Button className="mt-4" type="button" variant="danger" onClick={() => setArchiveConfirmOpen(true)}>Archive classroom</Button>
                ) : <p className="mt-4 font-medium text-slate-700">This classroom is archived.</p>}
              </Card>}
            </div>
          ) : activeSection === "announcements" ? (
            <ClassroomAnnouncements classroomId={classroomId} classroomStatus={classroom.status} readOnly={classroom.permission === "VIEW_ONLY"} />
          ) : activeSection === "requirements" ? (
            <ClassroomRequirements classroomId={classroomId} classroomStatus={classroom.status} ownerOnly={classroom.permission === "VIEW_ONLY"} />
          ) : activeSection === "accomplishment-reports" ? (
            <ClassroomAccomplishments classroomId={classroomId} classroomStatus={classroom.status} canReview={classroom.permission !== "VIEW_ONLY"} />
          ) : activeSection === "dtr" ? (
            <ClassroomAttendance classroomId={classroomId} canReview={classroom.permission !== "VIEW_ONLY"} />
          ) : activeSection === "dtr-corrections" ? (
            <ClassroomAttendance classroomId={classroomId} mode="corrections" canReview={classroom.permission !== "VIEW_ONLY"} />
          ) : (
            <EmptyState
              title={`${sections.find((item) => item.id === activeSection)?.label ?? "Classroom section"} is not available yet`}
              description="This section will show classroom records after its supporting workflow is implemented."
            />
          )}
        </>
      )}
      {informationTarget && (
        <Dialog
          open
          title="Intern profile"
          hideTitle
          className="max-w-xl"
          onClose={() => setInformationTarget(null)}
          actions={null}
        >
          <InternProfileCard
            intern={informationTarget}
            canManage={classroom?.permission !== "VIEW_ONLY" && informationTarget.status === "ACTIVE" && classroom?.status === "ACTIVE"}
            onClose={() => setInformationTarget(null)}
            onLocations={() => {
              setInformationTarget(null);
              setLocationTarget(informationTarget);
            }}
            onUnenroll={() => {
              setInformationTarget(null);
              setActionError("");
              setMembershipToEnd(informationTarget);
            }}
          />
        </Dialog>
      )}
      <Dialog
        open={addInternDialogOpen}
        title="Add Intern to classroom"
        description="Enter the Intern ID to add an active, course-eligible Intern to this classroom."
        onClose={() => {
          if (!addingIntern) {
            setAddInternDialogOpen(false);
            setAddInternError("");
          }
        }}
        actions={
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={addingIntern}
              onClick={() => setAddInternDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="add-intern-form"
              loading={addingIntern}
              disabled={internCodeToAdd.trim().length !== 5}
            >
              Add Intern
            </Button>
          </>
        }
      >
        <form
          id="add-intern-form"
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void addIntern();
          }}
        >
          <Input
            label="Intern ID"
            autoComplete="off"
            inputMode="numeric"
            maxLength={5}
            required
            value={internCodeToAdd}
            onChange={(event) => {
              setInternCodeToAdd(event.target.value);
              setAddInternError("");
            }}
          />
          {addInternError && <p role="alert" className="text-sm text-red-700">{addInternError}</p>}
        </form>
      </Dialog>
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
      <Dialog
        open={weekendAttendanceBlockTarget !== null}
        title="Weekend attendance can't be disabled yet"
        description={`${weekendAttendanceBlockTarget ? `${weekendAttendanceBlockTarget.firstName} ${weekendAttendanceBlockTarget.lastName}` : "This Intern"} has an open weekend DTR. They must time out before this setting can be disabled. Refresh the roster after time-out to continue.`}
        onClose={() => setWeekendAttendanceBlockTarget(null)}
        actions={
          <>
            <Button type="button" variant="secondary" onClick={() => setWeekendAttendanceBlockTarget(null)}>Close</Button>
            <Button type="button" loading={loading} onClick={() => { void refreshWeekendAttendanceBlock(); }}>Refresh roster</Button>
          </>
        }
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
      {locationTarget && <InstructorInternLocations classroomId={classroomId} membershipId={locationTarget.membershipId}
        internName={`${locationTarget.firstName} ${locationTarget.lastName}`} onClose={() => setLocationTarget(null)} />}
    </section>
  );
}
