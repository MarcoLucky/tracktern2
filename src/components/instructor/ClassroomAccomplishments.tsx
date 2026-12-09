"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, apiRequest } from "@/shared/api-client";
import { formatAccomplishmentPdfFileName, formatDate } from "@/shared/date-format";
import type { FileMetadataDto } from "@/shared/files";
import { useAutoDismissMessage } from "@/shared/use-auto-dismiss-message";
import { Alert, Input, Pagination, Select, StatusBadge, Table, Textarea } from "@/components/shared/controls";
import { Button } from "@/components/shared/button";
import { Dialog } from "@/components/shared/dialog";
import { PrivateFileLink } from "@/components/shared/FileUpload";
import { PrivateFilePreviewCard } from "@/components/shared/PrivateFilePreviewCard";

type PaginationData = { page: number; pageSize: number; total: number; totalPages: number };
type ReportPagination = { weeklyReports: PaginationData };
type DashboardFilterStatus = "ALL" | "SUBMITTED" | "REVIEWED" | "NEEDS_REVISION";

type InternRef = {
  userId: string;
  firstName: string;
  lastName: string;
  internCode: string;
  profileImageId: string | null;
};

type WeeklyReport = {
  id: string;
  membershipId: string;
  weekStart: string;
  weekEnd: string;
  firstEntryDate: string;
  lastEntryDate: string;
  status: string;
  submittedAt: string | null;
  feedback: string | null;
  reviewedAt: string | null;
  generatedAt: string;
  expectedVersion: number;
  versionId: string | null;
  versionNo: number | null;
  intern: InternRef;
  file: FileMetadataDto;
};

type WeekSummary = {
  weekStart: string;
  weekEnd: string;
  dueDate: string;
  totalInterns: number;
  submitted: number;
  pending: number;
  pendingReview: number;
  reviewed: number;
};

type ReportResponse = {
  classroomId: string;
  month: string;
  weeks: WeekSummary[];
  selectedWeek: WeekSummary;
  weeklyReports: WeeklyReport[];
  pagination: ReportPagination;
};

type ReviewTarget = {
  id: string;
  internName: string;
  weekStart: string;
  weekEnd: string;
  versionId: string;
  expectedVersion: number;
  file: FileMetadataDto;
};

const PAGE_SIZE = 20;

function CalendarIcon({ className = "size-5" }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" viewBox="0 0 24 24">
      <rect height="17" rx="2" width="18" x="3" y="4" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </svg>
  );
}

function reportStatus(status: string): { label: string; variant: "success" | "warning" | "danger" | "neutral" } {
  switch (status) {
    case "SUBMITTED": return { label: "Submitted", variant: "warning" };
    case "APPROVED": return { label: "Reviewed", variant: "success" };
    case "NEEDS_REVISION": return { label: "Revision Needed", variant: "danger" };
    default: return { label: status.replaceAll("_", " "), variant: "neutral" };
  }
}

function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "Unable to load weekly reports. Please try again.";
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
  const [dashboard, setDashboard] = useState<ReportResponse | null>(null);
  const [selectedWeekStart, setSelectedWeekStart] = useState<string | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [weekPickerOpen, setWeekPickerOpen] = useState(false);
  const [weekPickerMonth, setWeekPickerMonth] = useState("");
  const [weekPickerWeeks, setWeekPickerWeeks] = useState<WeekSummary[]>([]);
  const [weekPickerLoading, setWeekPickerLoading] = useState(false);
  const [weekPickerError, setWeekPickerError] = useState("");
  const [searchText, setSearchText] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<DashboardFilterStatus>("ALL");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [reviewTarget, setReviewTarget] = useState<ReviewTarget | null>(null);
  const [feedback, setFeedback] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [message, setMessage] = useAutoDismissMessage();
  const requestSequence = useRef(0);
  const weekPickerRequestSequence = useRef(0);
  const hasLoadedDashboard = useRef(false);

  const load = useCallback(async () => {
    const requestId = ++requestSequence.current;
    setLoadError("");
    if (hasLoadedDashboard.current) setRefreshing(true);
    else setLoading(true);
    try {
      const query = new URLSearchParams({
        page: String(page),
        pageSize: String(PAGE_SIZE),
        search: appliedSearch,
        status: statusFilter,
      });
      if (selectedMonth) query.set("month", selectedMonth);
      if (selectedWeekStart) query.set("weekStart", selectedWeekStart);
      const response = await apiRequest<ReportResponse>(
        `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/weekly-reports?${query.toString()}`,
      );
      if (requestId !== requestSequence.current) return;
      setDashboard(response.data);
      hasLoadedDashboard.current = true;
    } catch (error) {
      if (requestId === requestSequence.current) setLoadError(errorMessage(error));
    } finally {
      if (requestId === requestSequence.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [appliedSearch, classroomId, page, selectedMonth, selectedWeekStart, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setAppliedSearch(searchText.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [searchText]);

  async function submitReview(status: "APPROVED" | "NEEDS_REVISION") {
    if (!reviewTarget) return;
    setReviewError("");
    if (status === "NEEDS_REVISION" && !feedback.trim()) {
      setReviewError("Add feedback before requesting a revision.");
      return;
    }
    setReviewing(true);
    try {
      await apiRequest(`/api/v1/weekly-reports/${encodeURIComponent(reviewTarget.id)}/review`, {
        method: "POST",
        body: {
          versionId: reviewTarget.versionId,
          expectedVersion: reviewTarget.expectedVersion,
          status,
          feedback: feedback.trim() || undefined,
        },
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

  function openWeeklyReview(report: WeeklyReport) {
    if (!report.versionId) return;
    setReviewTarget({
      id: report.id,
      internName: `${report.intern.firstName} ${report.intern.lastName}`,
      weekStart: report.weekStart,
      weekEnd: report.weekEnd,
      versionId: report.versionId,
      expectedVersion: report.expectedVersion,
      file: report.file,
    });
    setFeedback("");
    setReviewError("");
  }

  async function loadWeekOptions(month: string) {
    const requestId = ++weekPickerRequestSequence.current;
    setWeekPickerError("");
    if (!month) {
      setWeekPickerWeeks([]);
      setWeekPickerLoading(false);
      return;
    }
    setWeekPickerWeeks([]);
    setWeekPickerLoading(true);
    try {
      const query = new URLSearchParams({ month });
      const response = await apiRequest<ReportResponse>(
        `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/weekly-reports?${query.toString()}`,
      );
      if (requestId === weekPickerRequestSequence.current) setWeekPickerWeeks(response.data.weeks);
    } catch (error) {
      if (requestId === weekPickerRequestSequence.current) setWeekPickerError(errorMessage(error));
    } finally {
      if (requestId === weekPickerRequestSequence.current) setWeekPickerLoading(false);
    }
  }

  function openWeekPicker() {
    if (!dashboard) return;
    const month = selectedMonth ?? dashboard.month;
    setWeekPickerMonth(month);
    setWeekPickerError("");
    setWeekPickerOpen(true);
    void loadWeekOptions(month);
  }

  function selectReportWeek(week: WeekSummary) {
    setSelectedMonth(weekPickerMonth);
    setSelectedWeekStart(week.weekStart);
    setPage(1);
    setWeekPickerOpen(false);
  }

  const weeklyReports = dashboard?.weeklyReports ?? [];
  const pagination = dashboard?.pagination ?? {
    weeklyReports: { page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 0 },
  };

  return (
    <section className="space-y-5">
      {message && <Alert>{message}</Alert>}
      {classroomStatus !== "ACTIVE" && <Alert>This classroom is archived. Report history is read-only.</Alert>}

      <header className="flex items-start justify-between gap-3">
        <div>
          <h2 className="ui-heading-2 text-slate-950">Weekly Report Submissions</h2>
          <p className="mt-1 text-sm text-slate-600">Review submitted weekly accomplishment PDFs for this classroom.</p>
        </div>
        <Button
          type="button"
          variant="primary"
          className="min-h-12 shrink-0 gap-2 px-4"
          aria-label="Select Week"
          title="Select Week"
          disabled={!dashboard}
          onClick={openWeekPicker}
        >
          <CalendarIcon className="size-7 shrink-0" />
          <span>Select Week</span>
        </Button>
      </header>

      {loadError && (
        <Alert error>
          <p>{loadError}</p>
          <Button className="mt-3" type="button" variant="secondary" onClick={() => void load()}>Try again</Button>
        </Alert>
      )}
      {!dashboard && loading && <p role="status" className="py-6 text-slate-600">Loading weekly submissions…</p>}
      {!dashboard && !loading && !loadError && <p role="status" className="py-6 text-slate-600">Weekly submissions are not available.</p>}

      {dashboard && (
        <section aria-labelledby="selected-week-heading" className="min-w-0 space-y-4">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 id="selected-week-heading" className="ui-heading-3 text-slate-950">Submissions for Selected Week</h3>
                {refreshing && <p role="status" className="text-sm text-slate-600">Updating submissions…</p>}
              </div>
              <p className="mt-1 text-sm text-slate-600">
                {formatDate(dashboard.selectedWeek.weekStart)} – {formatDate(dashboard.selectedWeek.weekEnd)}
                <span className="mx-1.5" aria-hidden="true">·</span>
                Due {formatDate(dashboard.selectedWeek.dueDate)}
              </p>
            </div>

            <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              {[
                { label: "Total interns", value: dashboard.selectedWeek.totalInterns },
                { label: "Submitted", value: dashboard.selectedWeek.submitted },
                { label: "Pending review", value: dashboard.selectedWeek.pendingReview },
                { label: "Reviewed", value: dashboard.selectedWeek.reviewed },
              ].map((stat) => (
                <div key={stat.label} className="ui-card min-w-0">
                  <dt className="text-sm font-medium text-slate-600">{stat.label}</dt>
                  <dd className="mt-2 text-2xl font-semibold tabular-nums text-slate-950">{stat.value}</dd>
                </div>
              ))}
            </dl>

            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_13rem] sm:items-end">
              <Input
                label="Search"
                placeholder="Search by name or Intern ID"
                value={searchText}
                onChange={(event) => setSearchText(event.target.value)}
              />
              <Select
                label="Status"
                value={statusFilter}
                onChange={(event) => {
                  setPage(1);
                  setStatusFilter(event.target.value as DashboardFilterStatus);
                }}
              >
                <option value="ALL">All statuses</option>
                <option value="SUBMITTED">Submitted</option>
                <option value="REVIEWED">Reviewed</option>
                <option value="NEEDS_REVISION">Revision Needed</option>
              </Select>
            </div>
            <Table aria-label="Weekly report submissions" className="min-w-[640px]">
              <thead>
                <tr>
                  <th scope="col">Intern</th>
                  <th scope="col">Submitted Reports</th>
                  <th scope="col">Status</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {weeklyReports.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-sm text-slate-600">
                      {appliedSearch || statusFilter !== "ALL"
                        ? "No submissions match these filters."
                        : "No weekly reports have been submitted for this week."}
                    </td>
                  </tr>
                ) : weeklyReports.map((report) => {
                  const status = reportStatus(report.status);
                  return (
                    <tr key={report.id}>
                      <td>
                        <div className="flex min-w-48 items-center gap-3">
                          <span className="relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-slate-100 text-slate-500">
                            <img alt="" className="absolute inset-0 size-full object-cover" src="/no_profile/no_profile_icon.avif" />
                            {report.intern.profileImageId && (
                              <img
                                alt=""
                                className="absolute inset-0 size-full object-cover"
                                src={`/api/v1/files/${encodeURIComponent(report.intern.profileImageId)}/download?inline=1`}
                                onError={(event) => { event.currentTarget.style.display = "none"; }}
                              />
                            )}
                          </span>
                          <span className="min-w-0 font-semibold text-slate-950">
                            {report.intern.firstName} {report.intern.lastName}
                          </span>
                        </div>
                      </td>
                      <td>
                        <PrivateFilePreviewCard
                          file={{ ...report.file, originalName: formatAccomplishmentPdfFileName(report.firstEntryDate, report.lastEntryDate) }}
                          showMetadata={false}
                          largePreview
                        />
                      </td>
                      <td className="min-w-40">
                        <StatusBadge variant={status.variant}>{status.label}</StatusBadge>
                        {report.feedback && <p className="mt-2 max-w-xs whitespace-pre-wrap text-sm text-slate-600">{report.feedback}</p>}
                      </td>
                      <td>
                        {canReview && report.status === "SUBMITTED" && report.versionId && classroomStatus === "ACTIVE" ? (
                          <Button type="button" variant="secondary" onClick={() => openWeeklyReview(report)}>Review</Button>
                        ) : <span className="text-sm text-slate-500">—</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
            <Pagination
              page={pagination.weeklyReports.page}
              pageCount={pagination.weeklyReports.totalPages}
              onPageChange={setPage}
            />
          </section>
      )}

      <Dialog
        open={weekPickerOpen}
        title="Report Weeks"
        description="Choose a month, then select a Monday–Sunday report week. Pending counts apply only to the current week."
        onClose={() => setWeekPickerOpen(false)}
        actions={<Button type="button" variant="secondary" onClick={() => setWeekPickerOpen(false)}>Close</Button>}
      >
        <div className="space-y-4">
          <Input
            label="Month"
            type="month"
            value={weekPickerMonth}
            leadingIcon={<CalendarIcon className="size-5 text-slate-500" />}
            onChange={(event) => {
              const month = event.target.value;
              setWeekPickerMonth(month);
              void loadWeekOptions(month);
            }}
          />
          {weekPickerError && <Alert error>{weekPickerError}</Alert>}
          {weekPickerLoading ? (
            <p role="status" className="py-3 text-sm text-slate-600">Loading report weeks…</p>
          ) : weekPickerWeeks.length > 0 ? (
            <div className="max-h-[55dvh] space-y-2 overflow-y-auto">
              {weekPickerWeeks.map((week) => {
                const selected = dashboard?.selectedWeek.weekStart === week.weekStart;
                return (
                  <button
                    key={week.weekStart}
                    type="button"
                    aria-pressed={selected}
                    aria-label={`Select week ${formatDate(week.weekStart)} to ${formatDate(week.weekEnd)}; ${week.submitted} submitted${week.pending > 0 ? `, ${week.pending} pending` : ""}`}
                    onClick={() => selectReportWeek(week)}
                    className={`w-full rounded-lg border p-3 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                      selected ? "border-blue-600 bg-blue-50" : "border-slate-200 bg-white hover:border-slate-400"
                    }`}
                  >
                    <p className="font-semibold text-slate-950">{formatDate(week.weekStart)} – {formatDate(week.weekEnd)}</p>
                    <p className="mt-1 text-sm text-slate-600">Due {formatDate(week.dueDate)}</p>
                    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                      <span className="text-slate-700"><span className="font-semibold tabular-nums">{week.submitted}</span> submitted</span>
                      {week.pending > 0 && (
                        <span className="text-slate-600"><span className="font-semibold tabular-nums">{week.pending}</span> pending</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <p role="status" className="py-3 text-sm text-slate-600">Choose a month to view its report weeks.</p>
          )}
        </div>
      </Dialog>

      <Dialog
        open={reviewTarget !== null}
        title="Review Accomplishment Report"
        description={reviewTarget ? reviewTarget.internName : undefined}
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
            <div>
              <p className="text-sm text-slate-700">Week of {formatDate(reviewTarget.weekStart)} to {formatDate(reviewTarget.weekEnd)}</p>
              <p className="mt-2 text-sm"><PrivateFileLink file={reviewTarget.file} /></p>
            </div>
            <Textarea label="Instructor feedback" rows={4} maxLength={4_000} value={feedback} onChange={(event) => setFeedback(event.target.value)} />
            {reviewError && <p role="alert" className="text-sm text-red-700">{reviewError}</p>}
          </div>
        )}
      </Dialog>
    </section>
  );
}
