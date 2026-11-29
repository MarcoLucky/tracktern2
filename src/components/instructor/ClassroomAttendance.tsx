"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Alert, Card, EmptyState, Input, Pagination, Select, StatusBadge, Table, Textarea } from "@/components/shared/controls";
import { Button } from "@/components/shared/button";
import { Dialog } from "@/components/shared/dialog";
import type { InstructorAttendanceRecordDto, InstructorAttendanceSummaryDto, PaginationMeta } from "@/shared/api";
import { ApiError, apiRequest } from "@/shared/api-client";
import { formatDate, formatDateTime, formatTime } from "@/shared/date-format";

const PAGE_SIZE = 20;
const EMPTY_PAGINATION: PaginationMeta = { page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 0 };
const EMPTY_SUMMARY: InstructorAttendanceSummaryDto = {
  totalInterns: 0,
  todayTimeIn: 0,
  todayTimeOut: 0,
  onDutyNow: 0,
};

function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "Unable to load classroom DTR records. Please try again.";
}

export function ClassroomAttendance({
  classroomId,
  mode = "history",
  canReview = true,
}: {
  classroomId: string;
  mode?: "history" | "corrections";
  canReview?: boolean;
}) {
  const [records, setRecords] = useState<InstructorAttendanceRecordDto[]>([]);
  const [pagination, setPagination] = useState(EMPTY_PAGINATION);
  const [summary, setSummary] = useState(EMPTY_SUMMARY);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [status, setStatus] = useState("");
  const [appliedFilters, setAppliedFilters] = useState<{ search?: string; dateFrom?: string; dateTo?: string; status?: string }>({});
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filterValidationError, setFilterValidationError] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reviewTarget, setReviewTarget] = useState<InstructorAttendanceRecordDto | null>(null);
  const [feedback, setFeedback] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [reviewMessage, setReviewMessage] = useState("");

  const load = useCallback(async () => {
    setLoadError("");
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    if (appliedFilters.search) params.set("search", appliedFilters.search);
    if (appliedFilters.dateFrom) params.set("dateFrom", appliedFilters.dateFrom);
    if (appliedFilters.dateTo) params.set("dateTo", appliedFilters.dateTo);
    if (appliedFilters.status) params.set("status", appliedFilters.status);
    if (mode === "corrections") params.set("correctionsOnly", "true");
    try {
      const response = await apiRequest<InstructorAttendanceRecordDto[]>(
        `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/attendance?${params}`,
      );
      setRecords(response.data);
      setPagination(response.meta?.pagination ?? EMPTY_PAGINATION);
      setSummary(response.meta?.summary ?? EMPTY_SUMMARY);
    } catch (error) {
      setLoadError(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [appliedFilters, classroomId, mode, page]);

  useEffect(() => { void load(); }, [load]);

  function commitFilters() {
    if (dateFrom && dateTo && dateFrom > dateTo) {
      setFilterValidationError("From date must be on or before the To date.");
      return;
    }
    setFilterValidationError("");
    setPage(1);
    setAppliedFilters({
      search: search.trim() || undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      status: status || undefined,
    });
    setFiltersOpen(false);
  }

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    commitFilters();
  }

  function openFilters() {
    setSearch(appliedFilters.search ?? "");
    setDateFrom(appliedFilters.dateFrom ?? "");
    setDateTo(appliedFilters.dateTo ?? "");
    setStatus(appliedFilters.status ?? "");
    setFilterValidationError("");
    setFiltersOpen(true);
  }

  function discardFilters() {
    setSearch(appliedFilters.search ?? "");
    setDateFrom(appliedFilters.dateFrom ?? "");
    setDateTo(appliedFilters.dateTo ?? "");
    setStatus(appliedFilters.status ?? "");
    setFilterValidationError("");
    setFiltersOpen(false);
  }

  function clearFilters() {
    setSearch("");
    setDateFrom("");
    setDateTo("");
    setStatus("");
    setFilterValidationError("");
    setPage(1);
    setAppliedFilters({});
    setFiltersOpen(false);
  }

  function openReview(record: InstructorAttendanceRecordDto) {
    if (!record.correctionRequest) return;
    setReviewTarget(record);
    setFeedback("");
    setReviewError("");
  }

  async function submitReview(decision: "APPROVE" | "REJECT") {
    if (!reviewTarget) return;
    setReviewError("");
    setReviewMessage("");
    setReviewing(true);
    try {
      await apiRequest<InstructorAttendanceRecordDto>(
        `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/attendance/${encodeURIComponent(reviewTarget.id)}/correction`,
        {
          method: "POST",
          body: { decision, feedback },
        },
      );
      setReviewMessage(decision === "APPROVE"
        ? "Attendance correction approved. The rendered hours have been updated."
        : "Attendance correction rejected. The original attendance remains unchanged.");
      setReviewTarget(null);
      setLoading(true);
      await load();
    } catch (error) {
      setReviewError(errorMessage(error));
    } finally {
      setReviewing(false);
    }
  }

  const summaryItems = [
    { label: "Total Interns", value: summary.totalInterns },
    { label: "Today's Time In", value: summary.todayTimeIn },
    { label: "Today's Time Out", value: summary.todayTimeOut },
    { label: "On Duty Now", value: summary.onDutyNow },
  ];
  const appliedFilterCount = [appliedFilters.search, appliedFilters.dateFrom, appliedFilters.dateTo, appliedFilters.status]
    .filter(Boolean).length;

  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <div>
            <h2 className="ui-heading-2 text-slate-950">
              {mode === "corrections" ? "DTR Corrections" : "Daily Time Records"}
            </h2>
            <p className="mt-2 text-sm text-slate-700">
              {mode === "corrections"
                ? "Review correction requests for attendance records in this classroom."
                : "Attendance history for Interns enrolled in this classroom."}
            </p>
          </div>
        </div>
        <p className="text-sm text-slate-600">
          {pagination.total} {mode === "corrections" ? "request(s)" : "record(s)"}
        </p>
      </header>
      {mode === "history" && (
        <div aria-label="Attendance summary" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {summaryItems.map((item) => (
            <Card key={item.label} className="min-w-0 p-3 sm:p-4">
              <p className="text-xs font-medium text-slate-700">{item.label}</p>
              <p className="mt-1 break-words text-xl font-bold tabular-nums text-slate-950 sm:text-2xl">{item.value}</p>
            </Card>
          ))}
        </div>
      )}
      <form className="hidden items-end gap-3 lg:grid lg:grid-cols-[1.2fr_1fr_1fr_1fr_auto_auto]" onSubmit={applyFilters}>
        <Input label="Search Intern or ID" maxLength={100} value={search} onChange={(event) => setSearch(event.target.value)} />
        <Input label="From date" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
        <Input label="To date" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
        <Select label="Status" value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="">All statuses</option>
          <option value="OPEN">Open</option>
          <option value="COMPLETE">Complete</option>
          <option value="FLAGGED">Flagged</option>
        </Select>
        <Button type="submit" variant="primary">Apply filters</Button>
        <Button type="button" variant="ghost" onClick={clearFilters}>Clear</Button>
      </form>
      {filterValidationError && <p className="text-sm text-red-700" role="alert">{filterValidationError}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3 lg:hidden">
        <p className="text-sm text-slate-600" aria-live="polite">
          {appliedFilterCount ? `${appliedFilterCount} filter${appliedFilterCount === 1 ? "" : "s"} applied` : "No filters applied"}
        </p>
        <Button type="button" variant="primary" className="min-h-11" onClick={openFilters}>
          <span className="flex items-center gap-2">
            <svg aria-hidden="true" className="size-4" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24">
              <path d="M4 6h16M7 12h10m-7 6h4" />
            </svg>
            Filters
          </span>
        </Button>
      </div>
      <Dialog
        open={filtersOpen}
        title="Filter attendance"
        description="Choose filters and save to refresh the records."
        className="max-sm:mb-0 max-sm:mt-auto max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none"
        onClose={discardFilters}
        actions={
          <>
            <Button type="button" variant="secondary" onClick={discardFilters}>Cancel</Button>
            <Button type="button" variant="primary" onClick={commitFilters}>Save Filters</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input label="Search Intern or ID" maxLength={100} value={search} onChange={(event) => setSearch(event.target.value)} />
          <Input label="From date" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
          <Input label="To date" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
          <Select label="Status" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">All statuses</option>
            <option value="OPEN">Open</option>
            <option value="COMPLETE">Complete</option>
            <option value="FLAGGED">Flagged</option>
          </Select>
          {filterValidationError && <p className="text-sm text-red-700" role="alert">{filterValidationError}</p>}
          <Button type="button" variant="ghost" onClick={() => { setSearch(""); setDateFrom(""); setDateTo(""); setStatus(""); setFilterValidationError(""); }}>
            Clear filters
          </Button>
        </div>
      </Dialog>
      {loading ? (
        <p role="status" className="py-8 text-slate-600">Loading DTR records…</p>
      ) : loadError ? (
        <Alert error>
          <p>{loadError}</p>
          <Button className="mt-3" type="button" variant="secondary" onClick={() => { setLoading(true); void load(); }}>Try again</Button>
        </Alert>
      ) : pagination.total === 0 ? (
        <EmptyState
          title={mode === "corrections" ? "No DTR corrections" : "No attendance records yet"}
          description={mode === "corrections"
            ? "Correction requests for this classroom will appear here."
            : "DTR entries for this classroom will appear here after Interns record attendance."}
        />
      ) : records.length === 0 ? (
        <EmptyState title="No records on this page" description="Choose another page or adjust the filters." />
      ) : (
        <>
        <Table aria-label={mode === "corrections" ? "Classroom DTR corrections" : "Classroom DTR history"}>
          <thead>
            <tr>
              <th scope="col">Intern</th>
              <th scope="col">Date</th>
              {mode === "corrections" ? (
                <>
                  <th scope="col">Requested Time In</th>
                  <th scope="col">Requested Time Out</th>
                  <th scope="col">Status</th>
                  <th scope="col">Action</th>
                </>
              ) : (
                <>
                  <th scope="col">Time In</th>
                  <th scope="col">Time Out</th>
                  <th scope="col">Hours</th>
                  <th scope="col">Status</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {records.map((record) => (
              <tr key={record.id}>
                <td>
                  <div className="flex items-center gap-3">
                    <span className="relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-slate-100 text-slate-500">
                      <img alt="" className="absolute inset-0 size-full object-cover" src="/no_profile/no_profile_icon.avif" />
                      {record.intern.profileImageId && (
                        <img
                          alt=""
                          className="absolute inset-0 size-full object-cover"
                          src={`/api/v1/files/${encodeURIComponent(record.intern.profileImageId)}/download?inline=1`}
                          onError={(event) => { event.currentTarget.style.display = "none"; }}
                        />
                      )}
                    </span>
                    <div>
                      <p className="font-semibold text-slate-950">{record.intern.firstName} {record.intern.lastName}</p>
                    </div>
                  </div>
                </td>
                <td className="whitespace-nowrap">{formatDate(record.attendanceDate)}</td>
                {mode === "corrections" ? (
                  <>
                    <td className="whitespace-nowrap font-mono tabular-nums">
                      {record.correctionRequest ? formatTime(record.correctionRequest.requestedTimeInAt, record.timezone, true) : "—"}
                    </td>
                    <td className="whitespace-nowrap font-mono tabular-nums">
                      {record.correctionRequest ? formatTime(record.correctionRequest.requestedTimeOutAt, record.timezone, true) : "—"}
                    </td>
                    <td>
                      {record.correctionRequest ? (
                        <StatusBadge
                          variant={record.correctionRequest.status === "APPROVED"
                            ? "success"
                            : record.correctionRequest.status === "REJECTED" ? "danger" : "warning"}
                        >
                          {record.correctionRequest.status === "APPROVED"
                            ? "Approved"
                            : record.correctionRequest.status === "REJECTED" ? "Rejected" : "Pending"}
                        </StatusBadge>
                      ) : "—"}
                    </td>
                    <td className="min-w-40">
                      {record.correctionRequest?.status === "PENDING" ? (
                        canReview
                          ? <Button type="button" variant="secondary" onClick={() => openReview(record)}>Review request</Button>
                          : <span className="text-sm text-slate-600">Pending review</span>
                      ) : <span className="text-sm text-slate-600">Reviewed</span>}
                    </td>
                  </>
                ) : (
                  <>
                    <td className="whitespace-nowrap font-mono tabular-nums">{formatTime(record.timeInAt, record.timezone, true)}</td>
                    <td className="whitespace-nowrap font-mono tabular-nums">
                      {record.timeOutAt ? formatTime(record.timeOutAt, record.timezone, true) : "Open"}
                    </td>
                    <td className="whitespace-nowrap font-mono tabular-nums">
                      {record.renderedHours === null ? "—" : `${record.renderedHours} h`}
                    </td>
                    <td>{record.status === "FLAGGED" ? "Pending review" : record.status === "OPEN" ? "Open" : "Complete"}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </Table>
        </>
      )}
      {!loading && !loadError && <Pagination page={pagination.page} pageCount={pagination.totalPages} onPageChange={setPage} />}
      {reviewMessage && <Alert><p>{reviewMessage}</p></Alert>}
      <Dialog
        open={reviewTarget !== null}
        title="Review attendance correction"
        description={reviewTarget
          ? `${reviewTarget.intern.firstName} ${reviewTarget.intern.lastName} · ${formatDate(reviewTarget.attendanceDate)}`
          : undefined}
        onClose={() => { if (!reviewing) setReviewTarget(null); }}
        actions={
          <>
            <Button type="button" variant="secondary" disabled={reviewing} onClick={() => setReviewTarget(null)}>Cancel</Button>
            <Button type="button" variant="secondary" loading={reviewing} disabled={reviewing} onClick={() => { void submitReview("REJECT"); }}>Reject</Button>
            <Button
              type="button"
              loading={reviewing}
              disabled={reviewing}
              onClick={() => { void submitReview("APPROVE"); }}
            >
              Approve correction
            </Button>
          </>
        }
      >
        {reviewTarget?.correctionRequest && (
          <div className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
              <p><span className="text-slate-600">Time in:</span> {formatDateTime(reviewTarget.timeInAt, "—", reviewTarget.timezone)}</p>
              <p className="mt-1"><span className="text-slate-600">Time out:</span> {formatDateTime(reviewTarget.timeOutAt, "—", reviewTarget.timezone)}</p>
              <p className="mt-3"><span className="text-slate-600">Intern requested time in:</span> {formatDateTime(reviewTarget.correctionRequest.requestedTimeInAt, "—", reviewTarget.timezone)}</p>
              <p className="mt-1"><span className="text-slate-600">Intern requested time out:</span> {formatDateTime(reviewTarget.correctionRequest.requestedTimeOutAt, "—", reviewTarget.timezone)}</p>
              <p className="mt-2 whitespace-pre-wrap"><span className="text-slate-600">Reason:</span> {reviewTarget.correctionRequest.reason}</p>
            </div>
            <Textarea label="Instructor feedback (optional)" maxLength={1_000} rows={3} value={feedback} onChange={(event) => setFeedback(event.target.value)} />
            {reviewError && <p role="alert" className="text-sm text-red-700">{reviewError}</p>}
          </div>
        )}
      </Dialog>
    </section>
  );
}
