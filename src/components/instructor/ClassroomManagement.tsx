"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ApiError, apiRequest } from "@/shared/api-client";
import { Alert, Card, EmptyState, StatusBadge } from "@/components/shared/controls";
import { Button } from "@/components/shared/button";
import { ConfirmDialog } from "@/components/shared/dialog";
import { PageTitle } from "@/components/shared/page-title";

type Classroom = {
  id: string;
  name: string;
  description: string | null;
  targetMinutes: number;
  semester: string;
  academicYear: string;
  inviteCode: string | null;
  status: "ACTIVE" | "ARCHIVED";
  createdAt: string;
};

type ClassroomIntern = {
  membershipId: string;
  status: "ACTIVE" | "COMPLETED" | "LEFT";
  joinedAt: string;
  endedAt: string | null;
  firstName: string;
  lastName: string;
  internCode: string;
};

const sections = [
  { id: "interns", label: "Interns" },
  { id: "dtr", label: "DTR" },
  { id: "dtr-corrections", label: "DTR Corrections" },
  { id: "requirements", label: "Requirements" },
  { id: "grades-evaluation", label: "Grades & Evaluation" },
  { id: "announcements", label: "Announcements" },
  { id: "settings", label: "Classroom Settings" },
] as const;

function displayTarget(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return remainingMinutes ? `${hours} hr ${remainingMinutes} min` : `${hours} hr`;
}

export function ClassroomManagement({ classroomId, section }: { classroomId: string; section: string }) {
  const router = useRouter();
  const activeSection = sections.find((item) => item.id === section)?.id ?? "interns";
  const [classroom, setClassroom] = useState<Classroom | null>(null);
  const [interns, setInterns] = useState<ClassroomIntern[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [endingMembership, setEndingMembership] = useState(false);
  const [membershipToEnd, setMembershipToEnd] = useState<ClassroomIntern | null>(null);
  const [actionError, setActionError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await apiRequest<Classroom[]>("/api/v1/instructor/classrooms");
      const ownClassroom = response.data.find((item) => item.id === classroomId);
      if (!ownClassroom) {
        setClassroom(null);
        setError("This classroom was not found in your classrooms.");
        return;
      }
      setClassroom(ownClassroom);
      if (activeSection === "interns") {
        const roster = await apiRequest<{ classroomId: string; interns: ClassroomIntern[] }>(`/api/v1/instructor/classrooms/${classroomId}/interns`);
        setInterns(roster.data.interns);
      }
    } catch (loadError) {
      setError(loadError instanceof ApiError ? loadError.message : "Unable to load this classroom. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [activeSection, classroomId]);

  useEffect(() => { setLoading(true); void load(); }, [load]);

  async function endMembership() {
    if (!membershipToEnd) return;
    setEndingMembership(true);
    setActionError("");
    try {
      await apiRequest(`/api/v1/instructor/classrooms/${classroomId}/memberships/${membershipToEnd.membershipId}`, { method: "DELETE" });
      setMembershipToEnd(null);
      await load();
    } catch (membershipError) {
      setActionError(membershipError instanceof ApiError ? membershipError.message : "Unable to end this membership. Please try again.");
    } finally {
      setEndingMembership(false);
    }
  }

  return (
    <section>
      <Button className="mb-4" type="button" variant="secondary" onClick={() => router.push("/instructor/classrooms")}>
        ← Back
      </Button>
      {loading ? (
        <p role="status" className="py-8 text-slate-600">Loading classroom…</p>
      ) : error ? (
        <Alert error>{error}<div className="mt-3"><Button type="button" variant="secondary" onClick={() => { setLoading(true); void load(); }}>Try again</Button></div></Alert>
      ) : !classroom ? (
        <EmptyState title="Classroom not found" description="Return to your classroom list and open one of your classrooms." action={<Button onClick={() => window.location.assign("/instructor/classrooms")}>View classrooms</Button>} />
      ) : (
        <>
          <PageTitle title={classroom.name} description={`${classroom.semester} · ${classroom.academicYear}`} />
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
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="ui-heading-2 text-slate-950">Interns</h2>
                  <p className="mt-1 text-sm text-slate-600">{interns.filter((intern) => intern.status === "ACTIVE").length} currently active</p>
                </div>
                <StatusBadge variant={classroom.status === "ACTIVE" ? "success" : "neutral"}>{classroom.status === "ACTIVE" ? "Active classroom" : "Archived classroom"}</StatusBadge>
              </div>
              {actionError && <p className="mb-4 text-sm text-red-700" role="alert">{actionError}</p>}
              {interns.length === 0 ? (
                <EmptyState title="No Interns have joined" description="Share the invitation code from your classroom list to enroll Interns." />
              ) : (
                <ul className="grid gap-3 md:grid-cols-2">
                  {interns.map((intern) => (
                    <li key={intern.membershipId}>
                      <Card>
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <h3 className="font-semibold text-slate-950">{intern.firstName} {intern.lastName}</h3>
                            <p className="mt-1 text-sm text-slate-600">Intern ID: {intern.internCode}</p>
                            <p className="mt-1 text-sm text-slate-500">Joined {new Date(intern.joinedAt).toLocaleDateString()}</p>
                          </div>
                          <StatusBadge variant={intern.status === "ACTIVE" ? "success" : "neutral"}>{intern.status === "ACTIVE" ? "Active" : intern.status === "COMPLETED" ? "Completed" : "Ended"}</StatusBadge>
                        </div>
                        {intern.status === "ACTIVE" && (
                          <Button className="mt-4" type="button" variant="secondary" onClick={() => { setActionError(""); setMembershipToEnd(intern); }}>
                            End membership
                          </Button>
                        )}
                      </Card>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : activeSection === "settings" ? (
            <Card>
              <h2 className="ui-heading-2 text-slate-950">Classroom Settings</h2>
              <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                <div><dt className="text-sm font-medium text-slate-600">Name</dt><dd className="mt-1 text-slate-950">{classroom.name}</dd></div>
                <div><dt className="text-sm font-medium text-slate-600">Target hours</dt><dd className="mt-1 text-slate-950">{displayTarget(classroom.targetMinutes)}</dd></div>
                <div><dt className="text-sm font-medium text-slate-600">Semester</dt><dd className="mt-1 text-slate-950">{classroom.semester}</dd></div>
                <div><dt className="text-sm font-medium text-slate-600">Academic year</dt><dd className="mt-1 text-slate-950">{classroom.academicYear}</dd></div>
                <div className="sm:col-span-2"><dt className="text-sm font-medium text-slate-600">Description</dt><dd className="mt-1 text-slate-950">{classroom.description || "No description provided."}</dd></div>
              </dl>
              <p className="mt-5 text-sm text-slate-600">Classroom editing and image upload will be available when classroom settings APIs are added.</p>
            </Card>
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
        title="End Intern membership?"
        description={`This ends ${membershipToEnd ? `${membershipToEnd.firstName} ${membershipToEnd.lastName}` : "the Intern"}'s active membership and keeps the historical record. The Intern can then join another classroom.`}
        confirmLabel="End membership"
        destructive
        loading={endingMembership}
        onConfirm={() => { void endMembership(); }}
        onClose={() => { if (!endingMembership) setMembershipToEnd(null); }}
      />
    </section>
  );
}
