"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Alert, EmptyState, Input, Pagination, Select, Table, Textarea } from "@/components/shared/controls";
import { Button } from "@/components/shared/button";
import { Dialog } from "@/components/shared/dialog";
import type { InstructorAttendanceRecordDto, PaginationMeta } from "@/shared/api";
import { ApiError, apiRequest } from "@/shared/api-client";
import { formatDate, formatDateTime, formatDateTimeInput, formatTime } from "@/shared/date-format";

const PAGE_SIZE = 20;
const EMPTY_PAGINATION: PaginationMeta = { page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 0 };

function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "Unable to load classroom DTR records. Please try again.";
}

export function ClassroomAttendance({ classroomId }: { classroomId: string }) {
  const [records, setRecords] = useState<InstructorAttendanceRecordDto[]>([]);
  const [pagination, setPagination] = useState(EMPTY_PAGINATION);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [status, setStatus] = useState("");
  const [appliedFilters, setAppliedFilters] = useState<{ search?: string; dateFrom?: string; dateTo?: string; status?: string }>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reviewTarget, setReviewTarget] = useState<InstructorAttendanceRecordDto | null>(null);
  const [approvedTimeInLocal, setApprovedTimeInLocal] = useState("");
  const [approvedTimeOutLocal, setApprovedTimeOutLocal] = useState("");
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
    try {
      const response = await apiRequest<InstructorAttendanceRecordDto[]>(
        `/api/v1/instructor/classrooms/${encodeURIComponent(classroomId)}/attendance?${params}`,
      );
      setRecords(response.data);
      setPagination(response.meta?.pagination ?? EMPTY_PAGINATION);
    } catch (error) {
      setLoadError(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [appliedFilters, classroomId, page]);

  useEffect(() => { void load(); }, [load]);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setAppliedFilters({
      search: search.trim() || undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      status: status || undefined,
    });
  }

  function clearFilters() {
    setSearch("");
    setDateFrom("");
    setDateTo("");
    setStatus("");
    setPage(1);
    setAppliedFilters({});
  }

  function openReview(record: InstructorAttendanceRecordDto) {
    if (!record.correctionRequest) return;
    setReviewTarget(record);
    setApprovedTimeInLocal(formatDateTimeInput(record.correctionRequest.requestedTimeInAt, record.timezone));
    setApprovedTimeOutLocal(formatDateTimeInput(record.correctionRequest.requestedTimeOutAt, record.timezone));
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
          body: {
            decision,
            ...(decision === "APPROVE" ? { approvedTimeInLocal, approvedTimeOutLocal } : {}),
            feedback,
          },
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

  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="ui-heading-2 text-slate-950">Daily Time Records</h2>
          <p className="mt-2 text-sm text-slate-700">Attendance history for Interns enrolled in this classroom.</p>
        </div>
        <p className="text-sm text-slate-600">{pagination.total} record(s)</p>
      </header>
      <form className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr_1fr_auto_auto]" onSubmit={applyFilters}>
        <Input label="Search Intern or ID" maxLength={100} value={search} onChange={(event) => setSearch(event.target.value)} />
        <Input label="From date" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
        <Input label="To date" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
        <Select label="Status" value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="">All statuses</option>
          <option value="OPEN">Open</option>
          <option value="COMPLETE">Complete</option>
          <option value="FLAGGED">Flagged</option>
        </Select>
        <Button type="submit" variant="secondary">Apply filters</Button>
        <Button type="button" variant="ghost" onClick={clearFilters}>Clear</Button>
      </form>
      {loading ? (
        <p role="status" className="py-8 text-slate-600">Loading DTR records…</p>
      ) : loadError ? (
        <Alert error>
          <p>{loadError}</p>
          <Button className="mt-3" type="button" variant="secondary" onClick={() => { setLoading(true); void load(); }}>Try again</Button>
        </Alert>
      ) : pagination.total === 0 ? (
        <EmptyState title="No attendance records yet" description="DTR entries for this classroom will appear here after Interns record attendance." />
      ) : records.length === 0 ? (
        <EmptyState title="No records on this page" description="Choose another page or adjust the filters." />
      ) : (
        <Table aria-label="Classroom DTR history">
          <thead>
            <tr>
              <th scope="col">Intern</th>
              <th scope="col">Date</th>
              <th scope="col">Time In</th>
              <th scope="col">Time Out</th>
              <th scope="col">Hours</th>
              <th scope="col">Status</th>
              <th scope="col">Correction</th>
            </tr>
          </thead>
          <tbody>
            {records.map((record) => (
              <tr key={record.id}>
                <td>
                  <p className="font-semibold text-slate-950">{record.intern.firstName} {record.intern.lastName}</p>
                  <p className="font-mono text-xs tabular-nums text-slate-600">{record.intern.internCode}</p>
                </td>
                <td className="whitespace-nowrap">{formatDate(record.attendanceDate)}</td>
                <td className="whitespace-nowrap font-mono tabular-nums">{formatTime(record.timeInAt, record.timezone, true)}</td>
                <td className="whitespace-nowrap font-mono tabular-nums">
                  {record.timeOutAt ? formatTime(record.timeOutAt, record.timezone, true) : "Open"}
                </td>
                <td className="whitespace-nowrap font-mono tabular-nums">
                  {record.renderedHours === null ? "—" : `${record.renderedHours} h`}
                </td>
                <td>{record.status === "FLAGGED" ? "Pending review" : record.status === "OPEN" ? "Open" : "Complete"}</td>
                <td className="min-w-40">
                  {record.correctionRequest?.status === "PENDING" ? (
                    <Button type="button" variant="secondary" onClick={() => openReview(record)}>Review request</Button>
                  ) : record.status === "FLAGGED" && record.timeOutAt === null ? (
                    <span className="text-sm text-slate-600">Awaiting Intern request</span>
                  ) : <span className="text-sm text-slate-500">—</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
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
              disabled={!approvedTimeInLocal || !approvedTimeOutLocal}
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
            <Input
              label="Approved time in"
              type="datetime-local"
              required
              value={approvedTimeInLocal}
              onChange={(event) => setApprovedTimeInLocal(event.target.value)}
            />
            <Input
              label="Approved time out"
              type="datetime-local"
              required
              value={approvedTimeOutLocal}
              onChange={(event) => setApprovedTimeOutLocal(event.target.value)}
            />
            <Textarea label="Instructor feedback (optional)" maxLength={1_000} rows={3} value={feedback} onChange={(event) => setFeedback(event.target.value)} />
            {reviewError && <p role="alert" className="text-sm text-red-700">{reviewError}</p>}
          </div>
        )}
      </Dialog>
    </section>
  );
}
