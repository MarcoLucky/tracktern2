"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert, Card, EmptyState, Input, Pagination, StatusBadge, Table, Textarea } from "@/components/shared/controls";
import { Button } from "@/components/shared/button";
import { Dialog } from "@/components/shared/dialog";
import { PageTitle } from "@/components/shared/page-title";
import type {
  AttendanceAction,
  AttendanceRecordDto,
  AttendanceStatus,
  InternAttendanceDto,
  PaginationMeta,
} from "@/shared/api";
import { ApiError, apiRequest } from "@/shared/api-client";
import { formatDate, formatDateTimeInput, formatTime } from "@/shared/date-format";

const PAGE_SIZE = 20;
const EMPTY_PAGINATION: PaginationMeta = { page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 0 };

function attendanceStatus(status: AttendanceStatus): { label: string; variant: "success" | "warning" | "danger" } {
  if (status === "OPEN") return { label: "Open", variant: "warning" };
  if (status === "COMPLETE") return { label: "Complete", variant: "success" };
  return { label: "Flagged", variant: "danger" };
}

function formatAttendanceDate(value: string, today: string): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  const label = new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(date);
  return value === today ? `${label} · Today` : label;
}

function formatLongDate(value: string, timezone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "long",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(value));
}

function formatMonth(value: string): string {
  const [year, month] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" })
    .format(new Date(Date.UTC(year, month - 1, 1)));
}

function shiftMonth(value: string, offset: number): string {
  const [year, month] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 + offset, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function mondayOfWeek(value: string): string {
  const [year, month, day] = value.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const mondayOffset = (weekday + 6) % 7;
  return new Date(Date.UTC(year, month - 1, day - mondayOffset)).toISOString().slice(0, 10);
}

function addCalendarDays(value: string, days: number): string {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function formatSessionTimer(elapsedMilliseconds: number): string {
  const seconds = Math.max(0, Math.floor(elapsedMilliseconds / 1_000));
  const hours = Math.floor(seconds / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

function greetingFor(value: string, timezone: string): string {
  const hour = Number(new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour: "2-digit",
    hourCycle: "h23",
  }).format(new Date(value)));
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function errorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof ApiError)) return fallback;
  if (error.code === "RATE_LIMITED") return "Please wait before submitting another attendance action.";
  if (error.code === "ATTENDANCE_WEEKEND") return "Weekend attendance is disabled for this classroom.";
  if (error.code === "ACTIVE_MEMBERSHIP_REQUIRED") return "An active classroom membership is required to record attendance.";
  if (error.code === "ATTENDANCE_REQUIRES_TIMEOUT_REVIEW") return "This time-out is overdue. Submit a request for Instructor approval instead.";
  if (error.code === "ATTENDANCE_UNDO_EXPIRED") return "The 30-second time-in undo period has ended.";
  if (error.code === "ATTENDANCE_UNDO_NOT_ALLOWED") return "This time-in can no longer be undone.";
  if (error.code === "ATTENDANCE_ACTION_NOT_ALLOWED") return "Your attendance state changed. Refresh the page and try again.";
  return error.message || fallback;
}

export function InternDtr() {
  const [attendance, setAttendance] = useState<InternAttendanceDto | null>(null);
  const [pagination, setPagination] = useState(EMPTY_PAGINATION);
  const [page, setPage] = useState(1);
  const [selectedMonth, setSelectedMonth] = useState("");
  const [confirmationAction, setConfirmationAction] = useState<AttendanceAction | null>(null);
  const [correctionTarget, setCorrectionTarget] = useState<AttendanceRecordDto | null>(null);
  const [requestedTimeInLocal, setRequestedTimeInLocal] = useState("");
  const [requestedTimeOutLocal, setRequestedTimeOutLocal] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionError, setCorrectionError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [displayTime, setDisplayTime] = useState<number | null>(null);

  const load = useCallback(async (): Promise<InternAttendanceDto | null> => {
    setLoadError("");
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    if (selectedMonth) params.set("month", selectedMonth);
    try {
      const response = await apiRequest<InternAttendanceDto>(`/api/v1/intern/attendance?${params}`);
      setAttendance(response.data);
      setPagination(response.meta?.pagination ?? EMPTY_PAGINATION);
      return response.data;
    } catch (error) {
      setLoadError(errorMessage(error, "Unable to load attendance. Please try again."));
      return null;
    } finally {
      setLoading(false);
    }
  }, [page, selectedMonth]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (attendance && !selectedMonth) setSelectedMonth(attendance.selectedMonth);
  }, [attendance, selectedMonth]);

  const serverTime = attendance?.serverTime;
  useEffect(() => {
    if (!serverTime) return;
    const offset = Date.parse(serverTime) - Date.now();
    const updateClock = () => setDisplayTime(Date.now() + offset);
    updateClock();
    const interval = window.setInterval(updateClock, 1_000);
    return () => window.clearInterval(interval);
  }, [serverTime]);

  function openCorrectionDialog(record: AttendanceRecordDto) {
    setActionError("");
    setActionMessage("");
    setCorrectionError("");
    setCorrectionTarget(record);
    setRequestedTimeInLocal(formatDateTimeInput(record.timeInAt, record.timezone));
    const currentTime = attendance?.serverTime ? Date.parse(attendance.serverTime) : Date.parse(record.timeInAt);
    const latestAllowedTimeOut = Date.parse(record.timeInAt) + 8 * 60 * 60 * 1000;
    const defaultTimeOut = record.timeOutAt
      ?? new Date(Math.min(currentTime, latestAllowedTimeOut)).toISOString();
    setRequestedTimeOutLocal(formatDateTimeInput(
      defaultTimeOut,
      record.timezone,
    ));
    setCorrectionReason("");
  }

  async function openActionDialog(action: AttendanceAction) {
    setActionError("");
    setActionMessage("");
    const refreshed = await load();
    if (!refreshed) return;
    if (refreshed.permittedAction !== action) {
      setActionError("Your attendance state changed. Refresh the page and try again.");
      return;
    }
    setConfirmationAction(action);
  }

  async function submitAction() {
    if (!confirmationAction) return;
    setActionError("");
    setActionMessage("");
    setSubmitting(true);
    try {
      const path = confirmationAction === "TIME_IN" ? "time-in" : "time-out";
      await apiRequest<AttendanceRecordDto>(`/api/v1/intern/attendance/${path}`, { method: "POST" });
      setActionMessage(confirmationAction === "TIME_IN"
        ? "Time In recorded. You can undo it for 30 seconds."
        : "Time Out recorded.");
      setConfirmationAction(null);
      setLoading(true);
      await load();
    } catch (error) {
      setActionError(errorMessage(error, "Unable to record attendance. Please try again."));
    } finally {
      setSubmitting(false);
    }
  }

  async function undoTimeIn() {
    setActionError("");
    setActionMessage("");
    setSubmitting(true);
    try {
      await apiRequest<{ undone: boolean }>("/api/v1/intern/attendance/time-in/undo", { method: "POST" });
      setActionMessage("Time In undone.");
      setLoading(true);
      await load();
    } catch (error) {
      setActionError(errorMessage(error, "Unable to undo time in. Please refresh and try again."));
    } finally {
      setSubmitting(false);
    }
  }

  async function submitCorrection() {
    if (!correctionTarget) return;
    setCorrectionError("");
    setActionMessage("");
    setSubmitting(true);
    try {
      await apiRequest<AttendanceRecordDto>(
        `/api/v1/intern/attendance/${encodeURIComponent(correctionTarget.id)}/correction`,
        {
          method: "POST",
          body: { requestedTimeInLocal, requestedTimeOutLocal, reason: correctionReason },
        },
      );
      setActionMessage("Correction request sent. Attendance will update after Instructor approval.");
      setCorrectionTarget(null);
      setLoading(true);
      await load();
    } catch (error) {
      setCorrectionError(errorMessage(error, "Unable to request an attendance correction. Please try again."));
    } finally {
      setSubmitting(false);
    }
  }

  const permittedAction = attendance?.permittedAction ?? "NONE";
  const displayTimestamp = displayTime === null ? attendance?.serverTime : new Date(displayTime).toISOString();
  const sessionAttendance = attendance?.currentAttendance ?? null;
  const isActiveSession = sessionAttendance?.status === "OPEN" && sessionAttendance.timeOutAt === null;
  const sessionElapsed = isActiveSession && displayTimestamp
    ? Math.max(0, Date.parse(displayTimestamp) - Date.parse(sessionAttendance.timeInAt))
    : null;
  const undoSecondsRemaining = isActiveSession && displayTimestamp && sessionAttendance.correctionStatus === "NONE"
    ? Math.max(0, Math.ceil((Date.parse(sessionAttendance.timeInAt) + 30_000 - Date.parse(displayTimestamp)) / 1_000))
    : 0;
  const undoAvailable = undoSecondsRemaining > 0;
  const weekStart = attendance ? mondayOfWeek(attendance.localDate) : "";
  const weekLabels = attendance?.activeMembership?.weekendAttendanceEnabled
    ? ["M", "T", "W", "T", "F", "Sa", "Su"]
    : ["M", "T", "W", "T", "F"];
  const weekDays = attendance
    ? weekLabels.map((label, index) => ({
      label,
      date: addCalendarDays(weekStart, index),
    }))
    : [];
  const completedWeekDays = weekDays.filter((day) => attendance?.currentWeekCompletedDates.includes(day.date)).length;
  const cardStatus = sessionAttendance?.status === "OPEN"
    ? { label: "Timed in", variant: "success" as const }
    : sessionAttendance?.status === "COMPLETE"
      ? { label: "Timed out", variant: "success" as const }
      : sessionAttendance?.status === "FLAGGED"
        ? { label: "Flagged", variant: "danger" as const }
        : { label: "Not timed in", variant: "warning" as const };

  return (
    <section>
      <PageTitle
        title="Daily Time Record"
        description={`${displayTimestamp ? greetingFor(displayTimestamp, attendance?.timezone ?? "Asia/Manila") : "Welcome"}, ${attendance?.internFirstName ?? "Intern"}. Time in, time out, and check your rendered hours.`}
      />
      {loading && !attendance ? (
        <p role="status" className="py-8 text-slate-600">Loading attendance…</p>
      ) : loadError && !attendance ? (
        <Alert error>
          <p>{loadError}</p>
          <Button className="mt-3" type="button" variant="secondary" onClick={() => { setLoading(true); void load(); }}>Try again</Button>
        </Alert>
      ) : attendance ? (
        <div className="space-y-6">
          <div className="grid gap-4 lg:grid-cols-[1.4fr_0.85fr]">
            <Card className="relative flex min-h-[22rem] flex-col overflow-hidden bg-gradient-to-br from-blue-50 via-slate-50 to-indigo-100 px-5 py-5 sm:px-6">
              <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 size-56 rounded-full bg-white/40" />
              <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
                <StatusBadge variant={cardStatus.variant}>{cardStatus.label}</StatusBadge>
                {attendance.activeMembership ? (
                  <span className="flex items-center gap-1 text-xs text-slate-700">
                    <svg aria-hidden="true" className="size-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 21s7-5.2 7-12a7 7 0 1 0-14 0c0 6.8 7 12 7 12Z" />
                      <circle cx="12" cy="9" r="2.2" />
                    </svg>
                    <span>Classroom: <span className="font-semibold text-slate-900">{attendance.activeMembership.classroomName}</span></span>
                  </span>
                ) : (
                  <span className="text-xs text-slate-600">No active classroom</span>
                )}
              </div>

              {attendance.activeMembership && (
                <p className="relative z-10 mt-2 text-center text-xs text-slate-600">
                  Weekend attendance:{" "}
                  <span className="font-semibold text-slate-800">
                    {attendance.activeMembership.weekendAttendanceEnabled ? "Enabled" : "Disabled"}
                  </span>
                </p>
              )}

              <div className="relative z-10 mt-4 text-center">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-600">Current Time</p>
                <p className="font-mono text-4xl font-bold tabular-nums tracking-tight text-slate-950 sm:text-5xl">
                  {displayTimestamp ? formatTime(displayTimestamp, attendance.timezone) : "—"}
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  {displayTimestamp ? formatLongDate(displayTimestamp, attendance.timezone) : "—"}
                </p>
              </div>

              <div className="relative z-10 mt-4">
                {permittedAction === "TIME_IN" && (
                  <Button
                    className="w-full"
                    type="button"
                    variant="primary"
                    disabled={submitting}
                    onClick={() => { void openActionDialog("TIME_IN"); }}
                  >
                    <span className="flex items-center justify-center gap-2">
                      <svg aria-hidden="true" className="size-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                        <circle cx="12" cy="12" r="9" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 7v5l3 2" />
                      </svg>
                      Time in
                    </span>
                  </Button>
                )}
                {(permittedAction === "TIME_OUT" || sessionAttendance?.status === "COMPLETE") && (
                  <Button
                    className="w-full !bg-orange-700 hover:!bg-orange-800"
                    type="button"
                    variant="primary"
                    disabled={submitting || permittedAction !== "TIME_OUT"}
                    onClick={() => { void openActionDialog("TIME_OUT"); }}
                  >
                    <span className="flex items-center justify-center gap-2">
                      <svg aria-hidden="true" className="size-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                        <circle cx="12" cy="12" r="9" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 7v5l3 2" />
                      </svg>
                      Time out
                    </span>
                  </Button>
                )}
                {permittedAction === "NONE" && !attendance.activeMembership && (
                  <p className="text-center text-sm text-slate-600">Join an active classroom before recording attendance.</p>
                )}
                {attendance.actionBlockedReason === "WEEKEND_ATTENDANCE_DISABLED" && (
                  <p role="status" className="text-center text-sm text-amber-800">
                   
                  </p>
                )}
                {permittedAction === "REQUEST_TIMEOUT_REVIEW" && (
                  <p className="text-center text-sm text-amber-800">This time-out needs Instructor approval. Request a correction from your attendance log.</p>
                )}
                {isActiveSession ? (
                  <p className="mt-2 text-center text-[10px] text-slate-600">Remember to time out before you leave your station.</p>
                ) : permittedAction === "TIME_IN" ? (
                  <p className="mt-2 text-center text-[10px] text-slate-600">One tap to time in. You can undo for 30 seconds.</p>
                ) : null}
                {undoAvailable && (
                  <div className="mt-2 text-center">
                    <Button type="button" variant="ghost" disabled={submitting} onClick={() => { void undoTimeIn(); }}>
                      Undo time in · {undoSecondsRemaining}s
                    </Button>
                  </div>
                )}
                {actionError && <Alert error><p>{actionError}</p></Alert>}
                {actionMessage && <Alert><p>{actionMessage}</p></Alert>}
              </div>

              <div className="relative z-10 mt-auto border-t border-slate-200/80 pt-3">
                <div className="mb-2 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-600">
                  <span>This week</span>
                  <span>{completedWeekDays} of {weekDays.length} days</span>
                </div>
                <div className={`grid ${weekDays.length === 5 ? "grid-cols-5" : "grid-cols-7"} gap-2`}>
                  {weekDays.map((day) => {
                    const complete = attendance.currentWeekCompletedDates.includes(day.date);
                    const today = day.date === attendance.localDate;
                    return (
                      <div key={day.date} className="flex flex-col items-center gap-1">
                        <span className={`grid size-5 place-items-center rounded-full border ${complete ? "border-blue-800 bg-blue-800 text-white" : today ? "border-blue-800 bg-white text-blue-800" : "border-slate-300 bg-white text-slate-500"}`}>
                          {complete ? (
                            <svg aria-hidden="true" className="size-3" fill="none" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="2">
                              <path strokeLinecap="round" strokeLinejoin="round" d="m3.5 8 3 3 6-6" />
                            </svg>
                          ) : today ? <span aria-hidden="true" className="size-1.5 rounded-full bg-blue-800" /> : null}
                        </span>
                        <span className="text-[9px] text-slate-600">{day.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </Card>

            <Card className="flex min-h-[22rem] flex-col divide-y divide-slate-200 overflow-hidden p-0">
              <div className="flex flex-1 flex-col justify-center px-5 py-4">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-600">Today</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-slate-950">{attendance.todayRenderedDuration}</p>
              </div>
              <div className="flex flex-1 flex-col justify-center px-5 py-4">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-600">This month</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-slate-950">{attendance.currentMonthRenderedDuration}</p>
              </div>
              <div className="flex flex-1 flex-col justify-center px-5 py-4">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-600">Current session</p>
                <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-950">
                  {isActiveSession && sessionElapsed !== null ? formatSessionTimer(sessionElapsed) : "—"}
                </p>
              </div>
            </Card>
          </div>

          {loadError && <Alert error><p>{loadError}</p></Alert>}

          <section aria-labelledby="attendance-history-heading" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="attendance-history-heading" className="ui-heading-3 text-slate-950">Attendance Log</h2>
              <div className="flex items-center gap-2">
                <Button
                  aria-label="Previous month"
                  className="min-h-8 px-2 py-1"
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setPage(1);
                    setSelectedMonth(shiftMonth(selectedMonth || attendance.selectedMonth, -1));
                  }}
                >
                  <svg aria-hidden="true" className="size-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="m15 18-6-6 6-6" />
                  </svg>
                </Button>
                <span className="min-w-28 text-center text-xs font-medium text-slate-800">
                  {formatMonth(selectedMonth || attendance.selectedMonth)}
                </span>
                <Button
                  aria-label="Next month"
                  className="min-h-8 px-2 py-1"
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setPage(1);
                    setSelectedMonth(shiftMonth(selectedMonth || attendance.selectedMonth, 1));
                  }}
                >
                  <svg aria-hidden="true" className="size-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="m9 18 6-6-6-6" />
                  </svg>
                </Button>
              </div>
            </div>
            {pagination.total === 0 ? (
              <EmptyState title="No attendance records for this month" description="Choose another month or record attendance to see your DTR history." />
            ) : attendance.records.length === 0 ? (
              <EmptyState title="No records on this page" description="Choose another page or adjust the date range." />
            ) : (
              <Table aria-label="Intern attendance history">
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Time In</th>
                    <th scope="col">Time Out</th>
                    <th scope="col">Hours</th>
                    <th scope="col">Status</th>
                    <th scope="col">Correction</th>
                  </tr>
                </thead>
                <tbody>
                  {attendance.records.map((record: AttendanceRecordDto) => {
                    const status = attendanceStatus(record.status);
                    return (
                      <tr key={record.id}>
                        <td className="whitespace-nowrap">{formatAttendanceDate(record.attendanceDate, attendance.localDate)}</td>
                        <td className="whitespace-nowrap font-mono tabular-nums">{formatTime(record.timeInAt, record.timezone)}</td>
                        <td className="whitespace-nowrap font-mono tabular-nums">
                          {record.timeOutAt ? formatTime(record.timeOutAt, record.timezone) : "—"}
                        </td>
                        <td className="whitespace-nowrap font-mono tabular-nums">{record.renderedDuration ?? (record.status === "OPEN" ? "In progress" : "—")}</td>
                        <td><StatusBadge variant={status.variant}>{status.label}</StatusBadge></td>
                        <td className="whitespace-nowrap">
                          {record.correctionStatus === "PENDING" ? (
                            <StatusBadge variant="warning">Pending</StatusBadge>
                          ) : (
                            <Button
                              aria-label={`Request correction for ${formatAttendanceDate(record.attendanceDate, attendance.localDate)}`}
                              type="button"
                              variant="ghost"
                              disabled={submitting}
                              onClick={() => openCorrectionDialog(record)}
                            >
                              Request correction
                            </Button>
                          )}
                          {record.correctionRequest && record.correctionStatus !== "PENDING" && (
                            <p className="mt-1 text-xs text-slate-600">
                              Last request: {record.correctionStatus.toLowerCase()}
                            </p>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            )}
            <Pagination page={pagination.page} pageCount={pagination.totalPages} onPageChange={setPage} />
          </section>
        </div>
      ) : null}
      <Dialog
        open={confirmationAction !== null}
        title={confirmationAction === "TIME_IN" ? "Confirm time in" : "Confirm time out"}
        description="Review the current campus time and attendance details before confirming."
        onClose={() => { if (!submitting) setConfirmationAction(null); }}
        actions={
          <>
            <Button type="button" variant="secondary" disabled={submitting} onClick={() => setConfirmationAction(null)}>
              Cancel
            </Button>
            <Button type="button" loading={submitting} disabled={!confirmationAction} onClick={() => { void submitAction(); }}>
              Confirm {confirmationAction === "TIME_IN" ? "time in" : "time out"}
            </Button>
          </>
        }
      >
        {attendance && confirmationAction && (
          <div className="space-y-4">
            <div className="text-center">
              <p className="text-5xl font-bold leading-none tabular-nums tracking-tight text-slate-950 sm:text-6xl">
                {formatTime(displayTimestamp ?? attendance.serverTime, attendance.timezone)}
              </p>
              <p className="mt-1 text-sm text-slate-600">
                {formatLongDate(displayTimestamp ?? attendance.serverTime, attendance.timezone)} · live time
              </p>
            </div>

            <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50 text-sm">
              {confirmationAction === "TIME_IN" ? (
                <>
                  <div className="flex items-center justify-between gap-3 px-4 py-3">
                    <span className="text-slate-600">Classroom</span>
                    <span className="text-right font-semibold text-slate-900">{attendance.activeMembership?.classroomName ?? "—"}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-4 py-3">
                    <span className="text-slate-600">Last record</span>
                    <span className="text-right font-semibold text-slate-900">
                      {attendance.lastRecord
                        ? `${formatAttendanceDate(attendance.lastRecord.attendanceDate, attendance.localDate)} · out ${formatTime(attendance.lastRecord.timeOutAt, attendance.lastRecord.timezone)}`
                        : "No previous record"}
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-3 px-4 py-3">
                    <span className="text-slate-600">Timed in at</span>
                    <span className="text-right font-semibold text-slate-900">
                      {sessionAttendance ? formatTime(sessionAttendance.timeInAt, sessionAttendance.timezone) : "—"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-4 py-3">
                    <span className="text-slate-600">Hours rendered today</span>
                    <span className="text-right font-semibold text-slate-900">{attendance.activeSessionDuration ?? "—"}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-4 py-3">
                    <span className="text-slate-600">Classroom</span>
                    <span className="text-right font-semibold text-slate-900">{attendance.activeMembership?.classroomName ?? "—"}</span>
                  </div>
                </>
              )}
            </div>
            <p className="text-sm text-slate-600">
              {confirmationAction === "TIME_IN"
                ? "Your time is recorded the moment you confirm."
                : "This ends your session for now. Missed something? You can request a correction afterwards."}
            </p>
          </div>
        )}
      </Dialog>
      <Dialog
        open={correctionTarget !== null}
        title="Request attendance correction"
        description="Your Instructor will review the requested times before they change this attendance record."
        onClose={() => { if (!submitting) setCorrectionTarget(null); }}
        actions={
          <>
            <Button type="button" variant="secondary" disabled={submitting} onClick={() => setCorrectionTarget(null)}>Cancel</Button>
            <Button
              type="button"
              loading={submitting}
              disabled={!correctionTarget || requestedTimeInLocal === "" || requestedTimeOutLocal === "" || correctionReason.trim().length < 5}
              onClick={() => { void submitCorrection(); }}
            >
              Send correction request
            </Button>
          </>
        }
      >
        {correctionTarget && (
          <div className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
              <p><span className="text-slate-600">Attendance date:</span> {formatDate(correctionTarget.attendanceDate)}</p>
            </div>
            <Input
              label="Requested time in"
              type="datetime-local"
              required
              value={requestedTimeInLocal}
              onChange={(event) => setRequestedTimeInLocal(event.target.value)}
            />
            <Input
              label="Requested time out"
              type="datetime-local"
              required
              value={requestedTimeOutLocal}
              onChange={(event) => setRequestedTimeOutLocal(event.target.value)}
            />
            <Textarea
              label="Reason for correction"
              maxLength={1_000}
              minLength={5}
              required
              rows={3}
              value={correctionReason}
              onChange={(event) => setCorrectionReason(event.target.value)}
            />
            {correctionError && <p role="alert" className="text-sm text-red-700">{correctionError}</p>}
          </div>
        )}
      </Dialog>
    </section>
  );
}
