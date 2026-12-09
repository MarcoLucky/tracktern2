"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Card, EmptyState, Input, Pagination, StatusBadge, Table, Textarea } from "@/components/shared/controls";
import { Button } from "@/components/shared/button";
import { Dialog } from "@/components/shared/dialog";
import { PageTitle } from "@/components/shared/page-title";
import type {
  AttendanceAction,
  AttendanceLocationCapture,
  AttendanceRecordDto,
  AttendanceStatus,
  InternAttendanceDto,
  PaginationMeta,
} from "@/shared/api";
import { MAX_ATTENDANCE_LOCATION_ACCURACY_METERS } from "@/shared/api";
import { ApiError, apiRequest } from "@/shared/api-client";
import { formatDate, formatDateTime, formatDateTimeInput, formatTime } from "@/shared/date-format";

const PAGE_SIZE = 20;
const EMPTY_PAGINATION: PaginationMeta = { page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 0 };

class LocationAccuracyError extends Error {
  constructor(accuracyM: number) {
    super(`Your device reports location accuracy of ${Math.ceil(accuracyM).toLocaleString()} m. Turn on device Location Services and Precise Location, then retry. If you are using a desktop without GPS, try a GPS-enabled device.`);
    this.name = "LocationAccuracyError";
  }
}

function captureFreshLocation(): Promise<AttendanceLocationCapture> {
  if (!window.isSecureContext) return Promise.reject(new Error("Location access requires HTTPS or localhost."));
  if (!navigator.geolocation) return Promise.reject(new Error("This browser does not support location access."));
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude, accuracy } = position.coords;
        const capturedAt = new Date(position.timestamp);
        const age = Date.now() - capturedAt.getTime();
        if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90
          || !Number.isFinite(longitude) || longitude < -180 || longitude > 180
          || !Number.isFinite(accuracy) || accuracy < 0 || !Number.isFinite(capturedAt.getTime())) {
          reject(new Error("The browser returned an invalid location. Retry the attendance action."));
          return;
        }
        if (age > 60_000 || age < -5_000) {
          reject(new Error("Your location is no longer current. Retry the attendance action."));
          return;
        }
        if (accuracy > MAX_ATTENDANCE_LOCATION_ACCURACY_METERS) {
          reject(new LocationAccuracyError(accuracy));
          return;
        }
        resolve({ latitude, longitude, accuracyM: accuracy, capturedAt: capturedAt.toISOString() });
      },
      (error) => reject(new Error(
          error.code === error.PERMISSION_DENIED
            ? "Location permission was denied. Allow it in this site’s browser permissions, then retry. Also check that your device’s location services are on."
            : error.code === error.TIMEOUT
              ? "Getting your current location timed out. Retry the attendance action."
              : "Your current location is unavailable. Check your device’s location services and retry.",
        )),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    );
  });
}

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
  if (!(error instanceof ApiError)) return error instanceof Error ? error.message || fallback : fallback;
  if (error.code === "LOCATION_SETUP_REQUIRED") return "Set up an instructor-approved location in My Class before recording attendance.";
  if (error.code === "LOCATION_REQUIRED") return error.serverMessage ?? "A fresh location is required. Allow location access for this site and retry.";
  if (error.code === "LOCATION_ACCURACY_LOW") return error.serverMessage ?? error.message;
  if (error.code === "VALIDATION_FAILED") {
    const details = Object.values(error.fields);
    return details.length ? details.join(" ") : error.serverMessage ?? error.message;
  }
  if (error.code === "OUTSIDE_ALLOWED_LOCATION") return error.serverMessage ?? error.message;
  if (error.code === "POLICY_CHANGED") return "The classroom location policy changed. Refresh attendance and try again.";
  if (error.code === "RATE_LIMITED") return "Please wait before submitting another attendance action.";
  if (error.code === "ATTENDANCE_WEEKEND") return "Weekend attendance is disabled for this classroom.";
  if (error.code === "ACTIVE_MEMBERSHIP_REQUIRED") return "An active classroom membership is required to record attendance.";
  if (error.code === "ATTENDANCE_REQUIRES_TIMEOUT_REVIEW") return "This time-out is overdue. Submit a request for Instructor approval instead.";
  if (error.code === "ATTENDANCE_UNDO_EXPIRED") return "The 30-second time-in undo period has ended.";
  if (error.code === "ATTENDANCE_UNDO_NOT_ALLOWED") return "This time-in can no longer be undone.";
  if (error.code === "ATTENDANCE_ACTION_NOT_ALLOWED") return "Your attendance state changed. Refresh the page and try again.";
  return error.message || fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function apiFailureDetails(value: unknown): { code: string | null; message: string | null } {
  if (!isRecord(value) || !isRecord(value.error)) return { code: null, message: null };
  return {
    code: typeof value.error.code === "string" ? value.error.code : null,
    message: typeof value.error.message === "string" ? value.error.message : null,
  };
}

export function InternDtr({ historyOnly = false }: { historyOnly?: boolean }) {
  const [attendance, setAttendance] = useState<InternAttendanceDto | null>(null);
  const [pagination, setPagination] = useState(EMPTY_PAGINATION);
  const [page, setPage] = useState(1);
  const [selectedMonth, setSelectedMonth] = useState("");
  const [statusFilter, setStatusFilter] = useState<AttendanceStatus | "">("");
  const [confirmationAction, setConfirmationAction] = useState<AttendanceAction | null>(null);
  const [correctionTarget, setCorrectionTarget] = useState<AttendanceRecordDto | null>(null);
  const [requestedTimeOutLocal, setRequestedTimeOutLocal] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionError, setCorrectionError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [monthlyDtrError, setMonthlyDtrError] = useState("");
  const [monthlyDtrLoading, setMonthlyDtrLoading] = useState(false);
  const [monthlyDtrFormatDialogOpen, setMonthlyDtrFormatDialogOpen] = useState(false);
  const locationAccuracyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [displayTime, setDisplayTime] = useState<number | null>(null);

  useEffect(() => () => {
    if (locationAccuracyTimer.current !== null) clearTimeout(locationAccuracyTimer.current);
  }, []);

  const load = useCallback(async (): Promise<InternAttendanceDto | null> => {
    setLoadError("");
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    if (selectedMonth) params.set("month", selectedMonth);
    if (statusFilter) params.set("status", statusFilter);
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
  }, [page, selectedMonth, statusFilter]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (attendance && !selectedMonth) setSelectedMonth(attendance.selectedMonth);
  }, [attendance, selectedMonth]);

  async function downloadMonthlyDtr() {
    const month = selectedMonth || attendance?.selectedMonth;
    if (!month) return;
    setMonthlyDtrError("");
    setMonthlyDtrLoading(true);
    try {
      const response = await fetch(
        `/api/v1/intern/attendance/monthly-dtr?month=${encodeURIComponent(month)}`,
        {
          credentials: "same-origin",
          headers: { Accept: "application/pdf, application/json" },
          redirect: "error",
        },
      );
      const contentType = response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
      if (!response.ok || contentType !== "application/pdf") {
        let body: unknown = null;
        try {
          body = await response.json();
        } catch {
          body = null;
        }
        const failure = apiFailureDetails(body);
        if (failure.code === "DOCUMENT_FORMATS_NOT_PUBLISHED") {
          setMonthlyDtrFormatDialogOpen(true);
          return;
        }
        throw new Error(failure.message ?? "The Monthly DTR could not be generated. Please try again.");
      }

      const pdf = await response.blob();
      if (pdf.size === 0) throw new Error("The generated Monthly DTR was empty. Please try again.");
      const url = URL.createObjectURL(pdf);
      const link = document.createElement("a");
      link.href = url;
      link.download = `Monthly-DTR-${month}.pdf`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    } catch (error) {
      setMonthlyDtrError(error instanceof Error ? error.message : "The Monthly DTR could not be generated. Please try again.");
    } finally {
      setMonthlyDtrLoading(false);
    }
  }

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
    if (refreshed.actionBlockedReason === "LOCATION_SETUP_REQUIRED") {
      setActionError("Set up an instructor-approved location in My Class before recording attendance.");
      return;
    }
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
      const location = attendance?.activeMembership?.locationRequired ? await captureFreshLocation() : undefined;
      await apiRequest<AttendanceRecordDto>(`/api/v1/intern/attendance/${path}`, {
        method: "POST",
        body: location ? { location } : {},
      });
      setActionMessage(confirmationAction === "TIME_IN"
        ? "Time In recorded. You can undo it for 30 seconds."
        : "Time Out recorded.");
      setConfirmationAction(null);
      setLoading(true);
      await load();
    } catch (error) {
      if (error instanceof LocationAccuracyError || (error instanceof ApiError && error.code === "LOCATION_ACCURACY_LOW")) {
        const message = error instanceof LocationAccuracyError
          ? error.message
          : errorMessage(error, "Your location accuracy is too low. Enable device location services and retry.");
        setActionError(message);
        if (locationAccuracyTimer.current !== null) clearTimeout(locationAccuracyTimer.current);
        locationAccuracyTimer.current = setTimeout(() => {
          locationAccuracyTimer.current = null;
          setActionError((current) => current === message ? "" : current);
        }, 5_000);
      } else {
        setActionError(errorMessage(error, "Unable to record attendance. Please try again."));
      }
      if (error instanceof ApiError && error.code === "POLICY_CHANGED") void load();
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
          body: { requestedTimeOutLocal, reason: correctionReason },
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
  const downloadMonth = selectedMonth || attendance?.selectedMonth || "";

  return (
    <section>
      {historyOnly ? (
        <header className="mb-4">
          <h2 className="ui-heading-2 text-slate-950">Attendance Log</h2>
          <p className="mt-1 text-sm text-slate-600">Review your recorded time in and time out, rendered hours, and attendance status.</p>
        </header>
      ) : (
        <PageTitle
          title="Daily Time Record"
          description={`${displayTimestamp ? greetingFor(displayTimestamp, attendance?.timezone ?? "Asia/Manila") : "Welcome"}, ${attendance?.internFirstName ?? "Intern"}. Time in, time out, and check your rendered hours.`}
        />
      )}
      {loading && !attendance ? (
        <p role="status" className="py-8 text-slate-600">Loading attendance…</p>
      ) : loadError && !attendance ? (
        <Alert error>
          <p>{loadError}</p>
          <Button className="mt-3" type="button" variant="secondary" onClick={() => { setLoading(true); void load(); }}>Try again</Button>
        </Alert>
      ) : attendance ? (
        <div className="space-y-6">
          {!historyOnly && <>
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
              {attendance.activeMembership?.locationRequired && (
                <p className="relative z-10 mt-1 text-center text-xs text-amber-800">
                  A fresh device location is checked against your classroom radius for each action.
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
                    disabled={submitting || attendance.actionBlockedReason === "LOCATION_SETUP_REQUIRED"}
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
                    disabled={submitting || permittedAction !== "TIME_OUT" || attendance.actionBlockedReason === "LOCATION_SETUP_REQUIRED"}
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
                  <p role="status" className="text-center text-sm text-amber-800">Weekend attendance is disabled for this classroom.</p>
                )}
                {attendance.actionBlockedReason === "LOCATION_SETUP_REQUIRED" && (
                  <p role="status" className="text-center text-sm text-amber-800">Set up a location in My Class before recording attendance.</p>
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
                {actionError && !confirmationAction && <Alert error><p>{actionError}</p></Alert>}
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
          </>}

          {loadError && <Alert error><p>{loadError}</p></Alert>}

          <section
            aria-labelledby={historyOnly ? undefined : "attendance-history-heading"}
            aria-label={historyOnly ? "Attendance Log" : undefined}
            className="space-y-4"
          >
            <div className="flex flex-wrap items-end justify-between gap-3">
              {!historyOnly && <h2 id="attendance-history-heading" className="ui-heading-3 text-slate-950">Attendance Log</h2>}
              <div className={`ml-auto grid w-full gap-3 ${historyOnly ? "sm:w-[28rem] sm:grid-cols-[12rem_auto]" : "sm:w-[36rem] sm:grid-cols-2"}`}>
                <div>
                  <label className="sr-only" htmlFor="attendance-month-filter">Month</label>
                  <input
                    id="attendance-month-filter"
                    aria-label="Month"
                    className="block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 shadow-sm focus-visible:border-blue-600"
                    type="month"
                    value={selectedMonth || attendance?.selectedMonth || ""}
                    onChange={(event) => { setPage(1); setSelectedMonth(event.target.value); }}
                  />
                </div>
                {!historyOnly && (
                  <label className="block">
                    <span className="sr-only">Status</span>
                    <select
                      aria-label="Status"
                      className="block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 shadow-sm focus-visible:border-blue-600"
                      value={statusFilter}
                      onChange={(event) => { setPage(1); setStatusFilter(event.target.value as AttendanceStatus | ""); }}
                    >
                      <option value="">All statuses</option>
                      <option value="OPEN">Open</option>
                      <option value="COMPLETE">Complete</option>
                      <option value="FLAGGED">Flagged</option>
                    </select>
                  </label>
                )}
                <Button
                  type="button"
                  variant="primary"
                  className={historyOnly ? "" : "sm:col-span-2 sm:justify-self-end"}
                  loading={monthlyDtrLoading}
                  disabled={!attendance.activeMembership || !downloadMonth || monthlyDtrLoading}
                  onClick={() => void downloadMonthlyDtr()}
                >
                  Download Monthly DTR
                </Button>
              </div>
            </div>
            {monthlyDtrError && <Alert error>{monthlyDtrError}</Alert>}
            {!historyOnly && statusFilter && (
              <div className="flex justify-end">
                <Button type="button" variant="secondary" onClick={() => { setPage(1); setStatusFilter(""); }}>Clear filters</Button>
              </div>
            )}
            {pagination.total === 0 ? (
              <EmptyState
                title={statusFilter ? "No attendance records match these filters" : "No attendance records for this month"}
                description={statusFilter ? "Adjust or clear your status filter to see more records." : "Choose another month or record attendance to see your DTR history."}
              />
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
      {!historyOnly && <Dialog
        open={confirmationAction !== null}
        title={confirmationAction === "TIME_IN" ? "Confirm time in" : "Confirm time out"}
        description={attendance?.activeMembership?.locationRequired
          ? "A fresh device location will be checked against your classroom radius when you confirm. Allow location access when your browser asks. If access was blocked before, change this site’s Location permission in your browser settings and retry."
          : "Review the current campus time and attendance details before confirming."}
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
        {submitting && attendance?.activeMembership?.locationRequired && (
          <p role="status" className="mb-4 text-center text-sm text-slate-600">
            Requesting a fresh location and checking it against your classroom radius.
          </p>
        )}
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
              {actionError && (
                <p role="alert" aria-live="assertive" className="border-t border-slate-200 px-4 py-3 font-medium text-red-700">
                  {actionError}
                </p>
              )}
            </div>
            <p className="text-sm text-slate-600">
              {confirmationAction === "TIME_IN"
                ? "Your time is recorded the moment you confirm."
                : "This ends your session for now. Missed something? You can request a correction afterwards."}
            </p>
          </div>
        )}
      </Dialog>}
      <Dialog
        open={correctionTarget !== null}
        title="Request attendance correction"
        description="Only the time out can be corrected. Your recorded time in will remain unchanged."
        onClose={() => { if (!submitting) setCorrectionTarget(null); }}
        actions={
          <>
            <Button type="button" variant="secondary" disabled={submitting} onClick={() => setCorrectionTarget(null)}>Cancel</Button>
            <Button
              type="button"
              loading={submitting}
              disabled={!correctionTarget || requestedTimeOutLocal === "" || correctionReason.trim().length < 5}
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
            <div className="space-y-1.5">
              <span className="text-sm font-medium text-slate-900">Recorded time in (unchanged)</span>
              <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                {formatDateTime(correctionTarget.timeInAt, "—", correctionTarget.timezone)}
              </p>
            </div>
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
      <Dialog
        open={monthlyDtrFormatDialogOpen}
        title="Monthly DTR format not published"
        description="Ask your Instructor to publish the Monthly DTR format in Classroom Settings before downloading your DTR. The Weekly Accomplishment Report format is independent."
        onClose={() => setMonthlyDtrFormatDialogOpen(false)}
      />
    </section>
  );
}
