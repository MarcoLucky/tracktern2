"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ApiError, apiRequest } from "@/shared/api-client";
import { classroomBackground } from "@/shared/classroom-background";
import { formatDate } from "@/shared/date-format";
import type { FileMetadataDto } from "@/shared/files";
import { Alert, Card, EmptyState, Input, StatusBadge } from "@/components/shared/controls";
import { Button } from "@/components/shared/button";
import { Dialog } from "@/components/shared/dialog";
import { PageTitle } from "@/components/shared/page-title";
import { useClassroomNavigation } from "@/components/shared/ClassroomNavigationContext";
import { AnnouncementFeed } from "@/components/shared/announcements";
import { useAutoDismissMessage } from "@/shared/use-auto-dismiss-message";
import { InternAccomplishments } from "./InternAccomplishments";
import { InternRequirements } from "./InternRequirements";
import { InternLocations } from "./InternLocations";
import { InternDtr } from "./InternDtr";

type MembershipClassroom = {
  id: string;
  name: string;
  targetMinutes: number;
  semester: string;
  academicYear: string;
  classroomStatus: "ACTIVE" | "ARCHIVED";
  membershipStatus: "ACTIVE" | "COMPLETED" | "LEFT";
  joinedAt: string;
  endedAt: string | null;
  instructorFirstName: string;
  instructorLastName: string;
  instructorEmail: string;
  image: FileMetadataDto | null;
};

type ClassroomDetail = MembershipClassroom;

const classroomSections = [
  { id: "dtr", label: "Attendance Logs" },
  { id: "accomplishment-reports", label: "Accomplishment Reports" },
  { id: "requirements", label: "Requirements" },
  { id: "announcements", label: "Announcements" },
  { id: "progress", label: "Progress" },
  { id: "settings", label: "Settings" },
] as const;

type ClassroomSection = (typeof classroomSections)[number]["id"];

function ClassroomTabHeading({ title, description }: { title: string; description: string }) {
  return (
    <header className="mb-4">
      <h2 className="ui-heading-2 text-slate-950">{title}</h2>
      <p className="mt-1 text-sm text-slate-600">{description}</p>
    </header>
  );
}

function displayTarget(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  const hourLabel = hours === 1 ? "Hour" : "Hours";
  const minuteLabel = remainingMinutes === 1 ? "Minute" : "Minutes";
  const hourPart = hours ? `${hours} ${hourLabel}` : "";
  const minutePart = remainingMinutes ? `${remainingMinutes} ${minuteLabel}` : "";
  return [hourPart, minutePart].filter(Boolean).join(" ");
}

function fileUrl(file: FileMetadataDto): string {
  return `/api/v1/files/${encodeURIComponent(file.id)}/download?inline=1`;
}

function joinErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return "Unable to join this classroom. Please try again.";
  switch (error.code) {
    case "INVALID_INVITE_CODE": return "We couldn’t find a classroom with that code. Check it with your Instructor and try again.";
    case "CLASSROOM_CLOSED": return "This classroom is closed. Ask the Instructor for an active invitation code.";
    case "ALREADY_JOINED": return "You already have a membership record for this classroom.";
    case "ACTIVE_CLASSROOM_EXISTS": return "You are already enrolled in another classroom. Ask that classroom’s Instructor to end your membership before joining this one.";
    default: return error.message;
  }
}

export function InternMyClass() {
  const { setNavigation } = useClassroomNavigation();
  const [classrooms, setClassrooms] = useState<MembershipClassroom[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [code, setCode] = useState("");
  const [joinDialogOpen, setJoinDialogOpen] = useState(false);
  const [activeClassroomNotice, setActiveClassroomNotice] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState("");
  const [joinCourseRequired, setJoinCourseRequired] = useState(false);
  const [joinMessage, setJoinMessage] = useAutoDismissMessage();
  const [viewingClassroom, setViewingClassroom] = useState<MembershipClassroom | null>(null);
  const [classroomDetail, setClassroomDetail] = useState<ClassroomDetail | null>(null);
  const [activeClassroomSection, setActiveClassroomSection] = useState<ClassroomSection>("dtr");
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);
  const [leavingClassroom, setLeavingClassroom] = useState(false);
  const [leaveError, setLeaveError] = useState("");
  const announcementRouteHandled = useRef(false);

  const refresh = useCallback(async () => {
    setLoadError("");
    try {
      const response = await apiRequest<MembershipClassroom[]>("/api/v1/intern/classrooms");
      setClassrooms(response.data);
    } catch (error) {
      setLoadError(error instanceof ApiError ? error.message : "Unable to load your classrooms. Please try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  const openClassroom = useCallback(async (classroom: MembershipClassroom, section: ClassroomSection = "dtr") => {
    setViewingClassroom(classroom);
    setActiveClassroomSection(section);
    setClassroomDetail(null);
    setDetailError("");
    setDetailLoading(true);
    try {
      const response = await apiRequest<ClassroomDetail>(`/api/v1/classrooms/${encodeURIComponent(classroom.id)}/intern-view`);
      setClassroomDetail(response.data);
    } catch (error) {
      setDetailError(error instanceof ApiError ? error.message : "Unable to load classroom details. Please try again.");
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  function requestJoinClassroom() {
    setJoinError("");
    setJoinCourseRequired(false);
    setJoinMessage("");
    const activeClassroom = classrooms.find((classroom) => classroom.membershipStatus === "ACTIVE");
    if (activeClassroom) {
      setActiveClassroomNotice(`You already have an active classroom (${activeClassroom.name}). Ask its Instructor to end your membership before joining another classroom.`);
      return;
    }
    setJoinDialogOpen(true);
  }

  useEffect(() => {
    if (loading || loadError || announcementRouteHandled.current || typeof window === "undefined") return;
    if (new URLSearchParams(window.location.search).get("section") !== "announcements") return;

    const activeClassroom = classrooms.find((classroom) =>
      classroom.membershipStatus === "ACTIVE" && classroom.classroomStatus === "ACTIVE",
    );
    if (!activeClassroom) return;

    announcementRouteHandled.current = true;
    void openClassroom(activeClassroom, "announcements");
  }, [classrooms, loadError, loading, openClassroom]);

  async function joinClassroom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setJoinError("");
    setJoinCourseRequired(false);
    setJoinMessage("");
    setJoining(true);
    try {
      await apiRequest<{ membershipId: string; classroomId: string; joinedAt: string }>("/api/v1/classroommemberships/join", {
        method: "POST",
        body: { code: code.trim().toUpperCase() },
      });
      setCode("");
      setJoinDialogOpen(false);
      setJoinMessage("You joined the classroom. Its details are now listed below.");
      setLoading(true);
      await refresh();
    } catch (error) {
      if (error instanceof ApiError && error.code === "ACTIVE_CLASSROOM_EXISTS") {
        setJoinDialogOpen(false);
        setActiveClassroomNotice(joinErrorMessage(error));
      } else if (error instanceof ApiError && error.code === "INTERN_COURSE_REQUIRED") {
        setJoinCourseRequired(true);
      } else {
        setJoinError(joinErrorMessage(error));
      }
    } finally {
      setJoining(false);
    }
  }

  async function retryClassroomDetail() {
    if (viewingClassroom) await openClassroom(viewingClassroom, activeClassroomSection);
  }

  function closeClassroomDetail() {
    setViewingClassroom(null);
    setClassroomDetail(null);
    setDetailError("");
  }

  useEffect(() => {
    if (!viewingClassroom) {
      setNavigation(null);
      return;
    }
    setNavigation({
      title: classroomDetail?.name ?? viewingClassroom.name,
      items: [...classroomSections],
      activeId: activeClassroomSection,
      onSelect: (id) => setActiveClassroomSection(id as ClassroomSection),
      onBack: closeClassroomDetail,
    });
    return () => setNavigation(null);
  }, [viewingClassroom, classroomDetail?.name, activeClassroomSection, setNavigation]);

  async function leaveClassroom() {
    if (!classroomDetail) return;
    setLeavingClassroom(true);
    setLeaveError("");
    try {
      const classroomName = classroomDetail.name;
      await apiRequest(`/api/v1/intern/classrooms/${encodeURIComponent(classroomDetail.id)}/leave`, { method: "DELETE" });
      setLeaveDialogOpen(false);
      closeClassroomDetail();
      setJoinMessage(`You left ${classroomName}. Your existing classroom records are retained.`);
      setLoading(true);
      await refresh();
    } catch (error) {
      if (error instanceof ApiError && error.code === "ATTENDANCE_OPEN_CANNOT_LEAVE") {
        setLeaveError(error.serverMessage ?? "Time out before leaving this classroom.");
      } else if (error instanceof ApiError) {
        setLeaveError(error.serverMessage ?? error.message);
      } else {
        setLeaveError("Unable to leave this classroom. Please try again.");
      }
    } finally {
      setLeavingClassroom(false);
    }
  }

  return (
    <section>
      {viewingClassroom ? (
        <>
          {classroomDetail?.classroomStatus === "ARCHIVED" && (
            <div className="mb-5"><Alert>This classroom is archived. Its history remains available in read-only mode.</Alert></div>
          )}
          {detailLoading ? (
            <p role="status" className="py-8 text-slate-600">Loading classroom…</p>
          ) : detailError ? (
            <Alert error>
              <p>{detailError}</p>
              <Button className="mt-3" type="button" variant="secondary" onClick={() => void retryClassroomDetail()}>Try again</Button>
            </Alert>
          ) : classroomDetail && activeClassroomSection === "dtr" ? (
            classroomDetail.membershipStatus === "ACTIVE" && classroomDetail.classroomStatus === "ACTIVE" ? (
              <InternDtr historyOnly />
            ) : (
              <>
                <ClassroomTabHeading title="Attendance Log" description="Review your recorded time in and time out, rendered hours, and attendance status." />
                <EmptyState
                  title="Daily Time Record actions are unavailable"
                  description="Time in and time out are available only in your active classroom. Review your attendance history from the Daily Time Record page."
                />
              </>
            )
          ) : classroomDetail && activeClassroomSection === "settings" ? (
            <div className="space-y-5">
              <ClassroomTabHeading
                title="Classroom Settings"
                description="Review your classroom details, approved locations, and membership settings."
              />
              <Card>
                <div className="mt-4 space-y-4">
                  <Input label="Classroom name" readOnly value={classroomDetail.name} />
                  <Input label="Target hours" readOnly value={displayTarget(classroomDetail.targetMinutes)} />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Input label="Semester" readOnly value={classroomDetail.semester} />
                    <Input label="Academic year" readOnly value={classroomDetail.academicYear} />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Input label="Instructor" readOnly value={`${classroomDetail.instructorFirstName} ${classroomDetail.instructorLastName}`} />
                    <Input label="Instructor email" readOnly value={classroomDetail.instructorEmail} />
                    <Input
                      label="Membership"
                      readOnly
                      value={classroomDetail.membershipStatus === "ACTIVE" ? "Active" : classroomDetail.membershipStatus === "COMPLETED" ? "Completed" : "Ended"}
                    />
                    <Input label="Joined" readOnly value={formatDate(classroomDetail.joinedAt)} />
                  </div>
                </div>
              </Card>
              {classroomDetail.membershipStatus === "ACTIVE" && classroomDetail.classroomStatus === "ACTIVE" ? (
                <InternLocations classroomId={classroomDetail.id} />
              ) : (
                <EmptyState title="Locations are unavailable" description="Location setup is available only while you are actively enrolled in an active classroom." />
              )}
              {classroomDetail.membershipStatus === "ACTIVE" && (
                <Card>
                  <h2 className="text-base font-semibold text-slate-950">Leave classroom</h2>
                  <p className="mt-1 text-sm text-slate-600">Leaving ends your active membership. Your existing attendance and classroom records are retained.</p>
                  <Button className="mt-4" type="button" variant="danger" onClick={() => { setLeaveError(""); setLeaveDialogOpen(true); }}>
                    Leave class
                  </Button>
                </Card>
              )}
            </div>
          ) : classroomDetail && activeClassroomSection === "accomplishment-reports" ? (
            classroomDetail.membershipStatus === "ACTIVE" && classroomDetail.classroomStatus === "ACTIVE" ? (
              <>
                <ClassroomTabHeading title="Accomplishment Reports" description="Review your daily and weekly reports, submission status, and Instructor feedback." />
                <InternAccomplishments showPageTitle={false} />
              </>
            ) : (
              <>
                <ClassroomTabHeading title="Accomplishment Reports" description="Review your daily and weekly reports, submission status, and Instructor feedback." />
                <EmptyState title="Accomplishment Reports are unavailable" description="Reports are available while you are actively enrolled in an active classroom." />
              </>
            )
          ) : classroomDetail && activeClassroomSection === "announcements" ? (
            classroomDetail.membershipStatus === "ACTIVE" && classroomDetail.classroomStatus === "ACTIVE" ? (
              <AnnouncementFeed
                classroomId={classroomDetail.id}
                description="Read updates and instructions shared by your classroom Instructor."
              />
            ) : (
              <>
                <ClassroomTabHeading title="Announcements" description="Read updates and instructions shared by your classroom Instructor." />
                <EmptyState title="Announcements are unavailable" description="Announcements are shown only while you are actively enrolled in an active classroom." />
              </>
            )
          ) : classroomDetail && activeClassroomSection === "requirements" ? (
            classroomDetail.membershipStatus === "ACTIVE" && classroomDetail.classroomStatus === "ACTIVE" ? (
              <>
                <ClassroomTabHeading title="Requirements" description="Review classroom requirements, download templates, and submit your files." />
                <InternRequirements showPageTitle={false} />
              </>
            ) : (
              <>
                <ClassroomTabHeading title="Requirements" description="Review classroom requirements, download templates, and submit your files." />
                <EmptyState
                  title="Requirements are unavailable"
                  description="Requirement submissions are available only while you are actively enrolled in an active classroom."
                />
              </>
            )
          ) : classroomDetail && activeClassroomSection === "progress" ? (
            <>
              <ClassroomTabHeading title="Progress" description="Review your attendance and training progress for this classroom." />
              <EmptyState title="Progress is not available yet" description="Progress details will appear here when this classroom workflow is available." />
            </>
          ) : classroomDetail ? (
            <EmptyState
              title={`${classroomSections.find((item) => item.id === activeClassroomSection)?.label ?? "Classroom section"} is not available yet`}
              description="This section will be available when its workflow is implemented."
            />
          ) : null}
        </>
      ) : (
        <>
          <PageTitle title="My Class" description="Join a classroom with the invitation code shared by your Instructor." />
          <div className="mb-5 flex justify-end">
            <Button type="button" disabled={loading} onClick={requestJoinClassroom}>Join classroom</Button>
          </div>
          {joinMessage && <div className="mb-5"><Alert>{joinMessage}</Alert></div>}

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
            <EmptyState title="You have not joined a classroom" description="Select Join classroom above and enter the code from your Instructor." />
          ) : (
            <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              {classrooms.map((classroom) => (
                <li key={classroom.id}>
                  <Card className="flex h-full flex-col overflow-hidden p-0 transition-shadow hover:shadow-md">
                    <div className="relative h-36 overflow-hidden bg-slate-100">
                      {classroom.image ? (
                        <img src={fileUrl(classroom.image)} alt={`${classroom.name} classroom`} className="h-full w-full object-cover" />
                      ) : (
                        <div
                          role="img"
                          aria-label="Default classroom cover image"
                          className="h-full w-full bg-cover bg-center"
                          style={{ backgroundImage: `url("${classroomBackground(classroom.id)}")` }}
                        />
                      )}
                    </div>
                    <div className="flex flex-1 flex-col p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
                            {classroom.semester} <span aria-hidden="true">{"\u00b7"}</span> {classroom.academicYear}
                          </p>
                          <h2 className="ui-heading-3 mt-1 break-words text-slate-950">{classroom.name}</h2>
                        </div>
                        <StatusBadge variant={classroom.membershipStatus === "ACTIVE" && classroom.classroomStatus === "ACTIVE" ? "success" : "neutral"}>
                          {classroom.membershipStatus === "ACTIVE" ? (classroom.classroomStatus === "ACTIVE" ? "Active" : "Class archived") : classroom.membershipStatus === "COMPLETED" ? "Completed" : "Ended"}
                        </StatusBadge>
                      </div>

                      <dl className="mt-4 space-y-2.5 text-sm">
                        <div className="flex items-start gap-2">
                          <dt className="shrink-0 font-semibold text-slate-700">Target:</dt>
                          <dd className="font-semibold text-slate-950">{displayTarget(classroom.targetMinutes)}</dd>
                        </div>
                        <div className="flex items-start gap-2">
                          <dt className="shrink-0 font-semibold text-slate-700">Instructor:</dt>
                          <dd className="min-w-0 break-words font-medium text-slate-950">{classroom.instructorFirstName} {classroom.instructorLastName}</dd>
                        </div>
                      </dl>

                      <div className="mt-auto border-t border-slate-100 pt-4">
                        <p className="text-xs text-slate-500">
                          Joined {formatDate(classroom.joinedAt)}
                        </p>
                        <Button className="mt-3 w-full" type="button" variant="primary" onClick={() => void openClassroom(classroom)}>
                          View classroom
                        </Button>
                      </div>
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <Dialog
        open={joinDialogOpen}
        title="Join a classroom"
        description="Enter the invitation code from your Instructor. You can be actively enrolled in one classroom at a time."
        onClose={() => { if (!joining) setJoinDialogOpen(false); }}
        actions={
          <>
            <Button type="button" variant="secondary" disabled={joining} onClick={() => setJoinDialogOpen(false)}>Cancel</Button>
            <Button type="submit" form="join-classroom-form" loading={joining}>Join classroom</Button>
          </>
        }
      >
        <form id="join-classroom-form" onSubmit={joinClassroom}>
          <Input
            autoComplete="off"
            label="Classroom invitation code"
            name="code"
            maxLength={16}
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            required
          />
          {joinCourseRequired && (
            <Card className="mt-4 space-y-2 p-4" role="alert">
              <h3 className="ui-heading-3 text-slate-950">Set up your course to join</h3>
              <p className="text-sm text-slate-700">Select your course in account settings, then return and try joining this classroom again.</p>
              <Link className="inline-block text-sm font-semibold text-blue-700 underline underline-offset-2" href="/intern/settings">Go to Settings</Link>
            </Card>
          )}
          {joinError && <p className="mt-3 text-sm text-red-700" role="alert">{joinError}</p>}
        </form>
      </Dialog>

      <Dialog
        open={activeClassroomNotice !== null}
        title="You already have an active classroom"
        description={activeClassroomNotice ?? undefined}
        onClose={() => setActiveClassroomNotice(null)}
      />

      <Dialog
        open={leaveDialogOpen}
        title="Leave this classroom?"
        description="Leaving ends your active membership immediately. You will lose access to active classroom features, but your existing attendance and classroom records will be retained. You cannot rejoin with this classroom’s current invitation code."
        onClose={() => { if (!leavingClassroom) { setLeaveDialogOpen(false); setLeaveError(""); } }}
        actions={
          <>
            <Button type="button" variant="secondary" disabled={leavingClassroom} onClick={() => { setLeaveDialogOpen(false); setLeaveError(""); }}>
              Cancel
            </Button>
            <Button type="button" variant="danger" loading={leavingClassroom} onClick={() => void leaveClassroom()}>
              Leave class
            </Button>
          </>
        }
      >
        {leaveError && <Alert error><p>{leaveError}</p></Alert>}
      </Dialog>

    </section>
  );
}
