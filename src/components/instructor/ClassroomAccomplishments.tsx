"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError, apiRequest } from "@/shared/api-client";
import { formatDate, formatDateTime } from "@/shared/date-format";
import type { FileMetadataDto } from "@/shared/files";
import { useAutoDismissMessage } from "@/shared/use-auto-dismiss-message";
import { Alert, EmptyState, Pagination, StatusBadge, Table, Textarea } from "@/components/shared/controls";
import { Button } from "@/components/shared/button";
import { Dialog } from "@/components/shared/dialog";
import { PrivateFileLink } from "@/components/shared/FileUpload";

type PaginationData = { page: number; pageSize: number; total: number; totalPages: number };
type ReportPagination = { dailyReports: PaginationData; weeklyReports: PaginationData };

type InternRef = {
  userId: string;
  firstName: string;
  lastName: string;
  internCode: string;
};

type DailyReport = {
  id: string;
  membershipId: string;
  title: string;
  activities: string;
  reportDate: string;
  status: string;
  submittedAt: string | null;
  feedback: string | null;
  reviewedAt: string | null;
  versionNo: number;
  intern: InternRef;
  files: FileMetadataDto[];
  versions: Array<{
    versionNo: number; title: string; activities: string; submittedAt: string;
    reviewStatus: string | null; feedback: string | null; reviewedAt: string | null;
    files: FileMetadataDto[];
  }>;
};

type WeeklyReport = {
  id: string;
  membershipId: string;
  weekStart: string;
  weekEnd: string;
  status: string;
  submittedAt: string | null;
  feedback: string | null;
  reviewedAt: string | null;
  generatedAt: string;
  intern: InternRef;
  file: FileMetadataDto;
};

type ReportResponse = {
  classroomId: string;
  dailyReports: DailyReport[];
  weeklyReports: WeeklyReport[];
  pagination: ReportPagination;
};

type ReviewTarget =
  | {
    id: string;
    kind: "daily";
    internName: string;
    submittedAt: string | null;
    title: string;
    activities: string;
    files: FileMetadataDto[];
    versions: DailyReport["versions"];
  }
  | {
    id: string;
    kind: "weekly";
    internName: string;
    submittedAt: string | null;
    weekStart: string;
    weekEnd: string;
    file: FileMetadataDto;
  };

const PAGE_SIZE = 20;

function reportStatus(status: string): { label: string; variant: "success" | "warning" | "danger" | "neutral" } {
  switch (status) {
    case "SUBMITTED": return { label: "Submitted", variant: "warning" };
    case "APPROVED": return { label: "Approved", variant: "success" };
    case "NEEDS_REVISION": return { label: "Revision needed", variant: "danger" };
    default: return { label: status.replaceAll("_", " "), variant: "neutral" };
  }
}

function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "Unable to load Accomplishment Reports. Please try again.";
}

export function ClassroomAccomplishments({
  classroomId,
  classroomStatus,
  canReview = true,
}: {
  classroomId: string;
  classroomStatus: "ACTIVE" | "ARCHIVED";
  canReview?: boolean;
}) {
  const [dailyReports, setDailyReports] = useState<DailyReport[]>([]);
  const [weeklyReports, setWeeklyReports] = useState<WeeklyReport[]>([]);
  const [pagination, setPagination] = useState<ReportPagination>({
    dailyReports: { page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 0 },
    weeklyReports: { page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 0 },
  });
  const [dailyPage, setDailyPage] = useState(1);
  const [weeklyPage, setWeeklyPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reviewTarget, setReviewTarget] = useState<ReviewTarget | null>(null);
  const [feedback, setFeedback] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [message, setMessage] = useAutoDismissMessage();

  const load = useCallback(async () => {
    setLoadError("");
    try {
      const response = await apiRequest<ReportResponse>(
        `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/accomplishments?dailyPage=${dailyPage}&weeklyPage=${weeklyPage}&pageSize=${PAGE_SIZE}`,
      );
      setDailyReports(response.data.dailyReports);
      setWeeklyReports(response.data.weeklyReports);
      setPagination(response.data.pagination);
    } catch (error) {
      setLoadError(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [classroomId, dailyPage, weeklyPage]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  async function submitReview(status: "APPROVED" | "NEEDS_REVISION") {
    if (!reviewTarget) return;
    setReviewError("");
    if (status === "NEEDS_REVISION" && !feedback.trim()) {
      setReviewError("Add feedback before requesting a revision.");
      return;
    }
    setReviewing(true);
    try {
      const endpoint = reviewTarget.kind === "daily"
        ? `/api/v1/accomplishments/${encodeURIComponent(reviewTarget.id)}/review`
        : `/api/v1/weekly-reports/${encodeURIComponent(reviewTarget.id)}/review`;
      await apiRequest(endpoint, {
        method: "POST",
        body: { status, feedback: feedback.trim() || undefined },
      });
      setReviewTarget(null);
      setFeedback("");
      setMessage(status === "APPROVED" ? "Report approved." : "Revision requested.");
      await load();
    } catch (error) {
      setReviewError(error instanceof ApiError ? error.message : "Unable to save the review. Please try again.");
    } finally {
      setReviewing(false);
    }
  }

  function openDailyReview(report: DailyReport) {
    setReviewTarget({
      id: report.id,
      kind: "daily",
      internName: `${report.intern.firstName} ${report.intern.lastName}`,
      submittedAt: report.submittedAt,
      title: report.title,
      activities: report.activities,
      files: report.files,
      versions: report.versions,
    });
    setFeedback("");
    setReviewError("");
  }

  function openWeeklyReview(report: WeeklyReport) {
    setReviewTarget({
      id: report.id,
      kind: "weekly",
      internName: `${report.intern.firstName} ${report.intern.lastName}`,
      submittedAt: report.submittedAt,
      weekStart: report.weekStart,
      weekEnd: report.weekEnd,
      file: report.file,
    });
    setFeedback("");
    setReviewError("");
  }

  const hasReports = dailyReports.length > 0 || weeklyReports.length > 0;

  return (
    <section className="space-y-5">
      {message && <Alert>{message}</Alert>}
      {classroomStatus !== "ACTIVE" && <Alert>This classroom is archived. Report history is read-only.</Alert>}
      {loading ? (
        <p role="status" className="py-6 text-slate-600">Loading Accomplishment Reports…</p>
      ) : loadError ? (
        <Alert error>
          <p>{loadError}</p>
          <Button className="mt-3" type="button" variant="secondary" onClick={() => { setLoading(true); void load(); }}>Try again</Button>
        </Alert>
      ) : !hasReports && pagination.dailyReports.total === 0 && pagination.weeklyReports.total === 0 ? (
        <EmptyState title="No Accomplishment Reports yet" description="Submitted daily and weekly reports from enrolled Interns will appear here." />
      ) : (
        <>
          <section className="space-y-4">
            <div>
              <h2 className="ui-heading-2 text-slate-950">Daily reports</h2>
              <p className="mt-1 text-sm text-slate-600">{pagination.dailyReports.total} report(s)</p>
            </div>
            {dailyReports.length === 0 ? (
              <p className="text-sm text-slate-600">No daily reports on this page.</p>
            ) : (
              <>
              <Table aria-label="Daily Accomplishment Reports">
                <thead>
                  <tr>
                    <th scope="col">Intern</th>
                    <th scope="col">Date</th>
                    <th scope="col">Time submitted</th>
                    <th scope="col">Report</th>
                    <th scope="col">Files</th>
                    <th scope="col">Status and feedback</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {dailyReports.map((report) => {
                    const status = reportStatus(report.status);
                    return (
                      <tr key={report.id}>
                        <td>
                          <p className="font-semibold text-slate-950">{report.intern.firstName} {report.intern.lastName}</p>
                          <p className="mt-1 font-mono text-xs text-slate-600">{report.intern.internCode}</p>
                        </td>
                        <td className="whitespace-nowrap">{formatDate(report.reportDate)}</td>
                        <td className="whitespace-nowrap tabular-nums">{formatDateTime(report.submittedAt)}</td>
                        <td className="min-w-52">
                          <p className="font-semibold">{report.title} · v{report.versionNo}</p>
                          <p className="mt-1 whitespace-pre-wrap text-slate-600">{report.activities}</p>
                        </td>
                        <td>
                          <ul className="space-y-1">
                            {report.files.map((file) => <li key={file.id}><PrivateFileLink file={file} /></li>)}
                          </ul>
                        </td>
                        <td className="min-w-48">
                          <StatusBadge variant={status.variant}>{status.label}</StatusBadge>
                          {report.feedback && <p className="mt-2 whitespace-pre-wrap">{report.feedback}</p>}
                          {report.reviewedAt && <p className="mt-1 text-xs text-slate-500">{formatDateTime(report.reviewedAt)}</p>}
                        </td>
                        <td>
                          {canReview && report.status === "SUBMITTED" && classroomStatus === "ACTIVE" ? (
                            <Button type="button" variant="secondary" onClick={() => openDailyReview(report)}>Review</Button>
                          ) : <span className="text-sm text-slate-500">No action</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
              </>
            )}
            <Pagination page={pagination.dailyReports.page} pageCount={pagination.dailyReports.totalPages} onPageChange={setDailyPage} />
          </section>

          <section className="space-y-4">
            <div>
              <h2 className="ui-heading-2 text-slate-950">Weekly reports</h2>
              <p className="mt-1 text-sm text-slate-600">{pagination.weeklyReports.total} report(s)</p>
            </div>
            {weeklyReports.length === 0 ? (
              <p className="text-sm text-slate-600">No weekly reports on this page.</p>
            ) : (
              <>
              <Table aria-label="Weekly Accomplishment Reports">
                <thead>
                  <tr>
                    <th scope="col">Intern</th>
                    <th scope="col">Report period</th>
                    <th scope="col">Time submitted</th>
                    <th scope="col">File</th>
                    <th scope="col">Status and feedback</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {weeklyReports.map((report) => {
                    const status = reportStatus(report.status);
                    return (
                      <tr key={report.id}>
                        <td>
                          <p className="font-semibold text-slate-950">{report.intern.firstName} {report.intern.lastName}</p>
                          <p className="mt-1 font-mono text-xs text-slate-600">{report.intern.internCode}</p>
                        </td>
                        <td className="whitespace-nowrap">{formatDate(report.weekStart)} – {formatDate(report.weekEnd)}</td>
                        <td className="whitespace-nowrap tabular-nums">{formatDateTime(report.submittedAt)}</td>
                        <td><PrivateFileLink file={report.file} /></td>
                        <td className="min-w-48">
                          <StatusBadge variant={status.variant}>{status.label}</StatusBadge>
                          {report.feedback && <p className="mt-2 whitespace-pre-wrap">{report.feedback}</p>}
                          {report.reviewedAt && <p className="mt-1 text-xs text-slate-500">{formatDateTime(report.reviewedAt)}</p>}
                        </td>
                        <td>
                          {canReview && report.status === "SUBMITTED" && classroomStatus === "ACTIVE" ? (
                            <Button type="button" variant="secondary" onClick={() => openWeeklyReview(report)}>Review</Button>
                          ) : <span className="text-sm text-slate-500">No action</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
              </>
            )}
            <Pagination page={pagination.weeklyReports.page} pageCount={pagination.weeklyReports.totalPages} onPageChange={setWeeklyPage} />
          </section>
        </>
      )}

      <Dialog
        open={reviewTarget !== null}
        title="Review Accomplishment Report"
        description={reviewTarget ? `${reviewTarget.internName} · ${formatDateTime(reviewTarget.submittedAt)}` : undefined}
        onClose={() => { if (!reviewing) { setReviewTarget(null); setFeedback(""); } }}
        actions={
          <>
            <Button type="button" variant="secondary" disabled={reviewing} onClick={() => { setReviewTarget(null); setFeedback(""); }}>Cancel</Button>
            {canReview && <Button type="button" variant="secondary" loading={reviewing} disabled={reviewing} onClick={() => void submitReview("NEEDS_REVISION")}>Request revision</Button>}
            {canReview && <Button type="button" loading={reviewing} disabled={reviewing} onClick={() => void submitReview("APPROVED")}>Approve report</Button>}
          </>
        }
      >
        {reviewTarget && (
          <div className="space-y-4">
            {reviewTarget.kind === "daily" ? (
              <>
                <div>
                  <h3 className="font-semibold text-slate-950">{reviewTarget.title}</h3>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{reviewTarget.activities}</p>
                </div>
                <ul className="space-y-1 text-sm">
                  {reviewTarget.files.map((file) => <li key={file.id}><PrivateFileLink file={file} /></li>)}
                </ul>
                {reviewTarget.versions.length > 1 && (
                  <details className="border-t border-slate-200 pt-3">
                    <summary className="cursor-pointer font-medium text-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">
                      Earlier versions ({reviewTarget.versions.length - 1})
                    </summary>
                    <div className="mt-3 space-y-3">
                      {reviewTarget.versions.slice(1).map((version) => (
                        <article key={version.versionNo} className="rounded-lg border border-slate-200 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h4 className="font-semibold">Version {version.versionNo}</h4>
                            <StatusBadge variant={version.reviewStatus === "APPROVED" ? "success" : version.reviewStatus === "NEEDS_REVISION" ? "danger" : "warning"}>
                              {version.reviewStatus === "APPROVED" ? "Approved" : version.reviewStatus === "NEEDS_REVISION" ? "Revision needed" : "Submitted"}
                            </StatusBadge>
                          </div>
                          <p className="mt-1 text-xs text-slate-600">Submitted {formatDateTime(version.submittedAt)}</p>
                          <p className="mt-2 font-medium">{version.title}</p>
                          <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{version.activities}</p>
                          {version.feedback && <p className="mt-2 whitespace-pre-wrap text-sm text-red-800">Instructor feedback: {version.feedback}</p>}
                          {version.files.length > 0 && <ul className="mt-2 space-y-1 text-sm">{version.files.map((file) => <li key={file.id}><PrivateFileLink file={file} /></li>)}</ul>}
                        </article>
                      ))}
                    </div>
                  </details>
                )}
              </>
            ) : (
              <div>
                <p className="text-sm text-slate-700">Week of {formatDate(reviewTarget.weekStart)} to {formatDate(reviewTarget.weekEnd)}</p>
                <p className="mt-2 text-sm"><PrivateFileLink file={reviewTarget.file} /></p>
              </div>
            )}
            <Textarea label="Instructor feedback" rows={4} maxLength={4_000} value={feedback} onChange={(event) => setFeedback(event.target.value)} />
            {reviewError && <p role="alert" className="text-sm text-red-700">{reviewError}</p>}
          </div>
        )}
      </Dialog>
    </section>
  );
}
