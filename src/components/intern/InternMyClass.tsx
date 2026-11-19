"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ApiError, apiRequest } from "@/shared/api-client";
import { classroomBackground } from "@/shared/classroom-background";
import { Alert, Card, EmptyState, Input, StatusBadge } from "@/components/shared/controls";
import { Button } from "@/components/shared/button";
import { Dialog } from "@/components/shared/dialog";
import { PageTitle } from "@/components/shared/page-title";

type MembershipClassroom = {
  id: string;
  name: string;
  description: string | null;
  targetMinutes: number;
  semester: string;
  academicYear: string;
  classroomStatus: "ACTIVE" | "ARCHIVED";
  membershipStatus: "ACTIVE" | "COMPLETED" | "LEFT";
  joinedAt: string;
  endedAt: string | null;
  instructorFirstName: string;
  instructorLastName: string;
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
  const [classrooms, setClassrooms] = useState<MembershipClassroom[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [code, setCode] = useState("");
  const [joinDialogOpen, setJoinDialogOpen] = useState(false);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState("");
  const [joinMessage, setJoinMessage] = useState("");
  const [viewingClassroom, setViewingClassroom] = useState<MembershipClassroom | null>(null);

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

  useEffect(() => { void refresh(); }, [refresh]);

  async function joinClassroom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setJoinError("");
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
      setJoinError(joinErrorMessage(error));
    } finally {
      setJoining(false);
    }
  }

  return (
    <section>
      <PageTitle title="My Class" description="Join a classroom with the invitation code shared by your Instructor." />
      <div className="mb-5 flex justify-end">
        <Button type="button" onClick={() => { setJoinError(""); setJoinDialogOpen(true); }}>Join classroom</Button>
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
                <div
                  role="img"
                  aria-label="Default classroom cover image"
                  className="relative h-36 bg-cover bg-center"
                  style={{ backgroundImage: `url("${classroomBackground(classroom.id)}")` }}
                >
                  <span aria-hidden="true" className="absolute inset-0 bg-slate-950/10" />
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
                      {classroom.membershipStatus === "ACTIVE" ? (classroom.classroomStatus === "ACTIVE" ? "Active" : "Class closed") : classroom.membershipStatus === "COMPLETED" ? "Completed" : "Ended"}
                    </StatusBadge>
                  </div>

                  <dl className="mt-4 space-y-2.5 text-sm">
                    <div className="flex items-start gap-2">
                      <dt className="shrink-0 font-semibold text-slate-700">Target:</dt>
                      <dd className="font-semibold text-slate-950">{displayTarget(classroom.targetMinutes)}</dd>
                    </div>
                    <div className="flex items-start gap-2">
                      <dt className="shrink-0 font-semibold text-slate-700">Instructor:</dt>
                      <dd className="min-w-0 break-words font-medium text-slate-950">
                        {classroom.instructorFirstName} {classroom.instructorLastName}
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-auto border-t border-slate-100 pt-4">
                    <p className="text-xs text-slate-500">
                      Joined {new Date(classroom.joinedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                    </p>
                    <Button className="mt-3 w-full" type="button" variant="secondary" onClick={() => setViewingClassroom(classroom)}>
                      View
                    </Button>
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ul>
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
          {joinError && <p className="mt-3 text-sm text-red-700" role="alert">{joinError}</p>}
        </form>
      </Dialog>

      <Dialog
        open={viewingClassroom !== null}
        title={viewingClassroom?.name ?? "Classroom details"}
        description={viewingClassroom ? `${viewingClassroom.semester} \u00b7 ${viewingClassroom.academicYear}` : undefined}
        onClose={() => setViewingClassroom(null)}
      >
        {viewingClassroom && (
          <dl className="grid gap-4 sm:grid-cols-2">
            <div><dt className="text-sm font-medium text-slate-600">Membership</dt><dd className="mt-1 font-semibold text-slate-950">{viewingClassroom.membershipStatus === "ACTIVE" ? "Active" : viewingClassroom.membershipStatus === "COMPLETED" ? "Completed" : "Ended"}</dd></div>
            <div><dt className="text-sm font-medium text-slate-600">Classroom</dt><dd className="mt-1 font-semibold text-slate-950">{viewingClassroom.classroomStatus === "ACTIVE" ? "Open" : "Archived"}</dd></div>
            <div><dt className="text-sm font-medium text-slate-600">Target hours</dt><dd className="mt-1 text-slate-950">{displayTarget(viewingClassroom.targetMinutes)}</dd></div>
            <div><dt className="text-sm font-medium text-slate-600">Instructor</dt><dd className="mt-1 text-slate-950">{viewingClassroom.instructorFirstName} {viewingClassroom.instructorLastName}</dd></div>
            <div><dt className="text-sm font-medium text-slate-600">Joined</dt><dd className="mt-1 text-slate-950">{new Date(viewingClassroom.joinedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</dd></div>
            {viewingClassroom.description && <div className="sm:col-span-2"><dt className="text-sm font-medium text-slate-600">Description</dt><dd className="mt-1 whitespace-pre-wrap text-slate-950">{viewingClassroom.description}</dd></div>}
          </dl>
        )}
      </Dialog>
    </section>
  );
}
