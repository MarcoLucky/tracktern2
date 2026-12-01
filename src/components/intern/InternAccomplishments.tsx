"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, apiRequest } from "@/shared/api-client";
import { formatDate, formatDateTime } from "@/shared/date-format";
import type { FileMetadataDto } from "@/shared/files";
import { Alert, Card, EmptyState, Input, Pagination, StatusBadge, Textarea } from "@/components/shared/controls";
import { Button } from "@/components/shared/button";
import { FileUpload, PrivateFileLink } from "@/components/shared/FileUpload";
import { PageTitle } from "@/components/shared/page-title";
import { Dialog, ConfirmDialog } from "@/components/shared/dialog";

type PaginationData = { page: number; pageSize: number; total: number; totalPages: number };
type ReportPagination = { dailyReports: PaginationData; weeklyReports: PaginationData };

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
  classroom: { id: string; name: string };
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
  classroom: { id: string; name: string };
  file: FileMetadataDto;
};

type ReportResponse = {
  dailyReports: DailyReport[];
  weeklyReports: WeeklyReport[];
  pagination: ReportPagination;
};

type CalendarDay = {
  date: string;
  status: "NO_DTR" | "DTR_ONLY" | "SUBMITTED" | "APPROVED" | "NEEDS_REVISION";
  selectable: boolean;
  attendanceId?: string;
  reportId?: string | null;
  reportStatus?: string | null;
  title?: string | null;
  activities?: string | null;
  submittedAt?: string | null;
  feedback?: string | null;
  reviewedAt?: string | null;
  canUnsubmit?: boolean;
  unsubmitUntil?: string | null;
  files?: FileMetadataDto[];
};

type CalendarResponse = { month: string; hasClass: boolean; days: CalendarDay[] };

const PAGE_SIZE = 20;

function currentCampusMonth(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila", year: "numeric", month: "2-digit",
  }).formatToParts(new Date());
  return `${parts.find((part) => part.type === "year")?.value}-${parts.find((part) => part.type === "month")?.value}`;
}

function reportStatus(status: string): { label: string; variant: "success" | "warning" | "danger" | "neutral" } {
  switch (status) {
    case "DRAFT": return { label: "Draft", variant: "neutral" };
    case "SUBMITTED": return { label: "Submitted", variant: "warning" };
    case "APPROVED": return { label: "Approved", variant: "success" };
    case "NEEDS_REVISION": return { label: "Revision needed", variant: "danger" };
    case "GENERATED": return { label: "Generated", variant: "neutral" };
    default: return { label: status.replaceAll("_", " "), variant: "neutral" };
  }
}

function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "Unable to load Accomplishment Reports. Please try again.";
}

export function InternAccomplishments({ showPageTitle = true }: { showPageTitle?: boolean } = {}) {
  const [dailyReports, setDailyReports] = useState<DailyReport[]>([]);
  const [weeklyReports, setWeeklyReports] = useState<WeeklyReport[]>([]);
  const [pagination, setPagination] = useState<ReportPagination>({
    dailyReports: { page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 0 },
    weeklyReports: { page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 0 },
  });
  const [weeklyPage, setWeeklyPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [month, setMonth] = useState(currentCampusMonth);
  const monthPickerRef = useRef<HTMLInputElement>(null);
  const [activeTab, setActiveTab] = useState<"daily" | "weekly">("daily");
  const [calendar, setCalendar] = useState<CalendarResponse | null>(null);
  const [calendarLoading, setCalendarLoading] = useState(true);
  const [calendarError, setCalendarError] = useState("");
  const [selectedDay, setSelectedDay] = useState<CalendarDay | null>(null);
  const [highlightedDate, setHighlightedDate] = useState("");
  const [reportId, setReportId] = useState("");
  const [title, setTitle] = useState("");
  const [activities, setActivities] = useState("");
  const [attachments, setAttachments] = useState<FileMetadataDto[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [formError, setFormError] = useState("");
  const [confirmSubmit, setConfirmSubmit] = useState(false);

  const load = useCallback(async () => {
    setLoadError("");
    try {
      const response = await apiRequest<ReportResponse>(
        `/api/v1/intern/accomplishments?dailyPage=1&weeklyPage=${weeklyPage}&pageSize=${PAGE_SIZE}`,
      );
      setDailyReports(response.data.dailyReports);
      setWeeklyReports(response.data.weeklyReports);
      setPagination(response.data.pagination);
    } catch (error) {
      setLoadError(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [weeklyPage]);

  useEffect(() => { void load(); }, [load]);

  const loadCalendar = useCallback(async () => {
    setCalendarError("");
    try {
      const response = await apiRequest<CalendarResponse>(`/api/v1/intern/accomplishments/calendar?month=${month}`);
      setCalendar(response.data);
    } catch (error) {
      setCalendarError(errorMessage(error));
    } finally {
      setCalendarLoading(false);
    }
  }, [month]);

  useEffect(() => { setCalendarLoading(true); void loadCalendar(); }, [loadCalendar]);

  function openDay(day: CalendarDay) {
    setSelectedDay(day);
    setHighlightedDate(day.date);
    setReportId(day.reportId ?? "");
    setTitle(day.title ?? "");
    setActivities(day.activities ?? "");
    setAttachments(day.files?.length ? day.files : dailyReports.find((report) => report.id === day.reportId)?.files ?? []);
    setFormError("");
  }

  async function submitReport() {
    if (!selectedDay?.attendanceId || uploading) return;
    setSubmitting(true);
    setFormError("");
    try {
      const body = { title, activities, attachmentIds: attachments.map((file) => file.id) };
      if (reportId) {
        await apiRequest(`/api/v1/intern/accomplishments/${encodeURIComponent(reportId)}/submit`, { method: "POST", body });
      } else {
        await apiRequest("/api/v1/intern/accomplishments", {
          method: "POST", body: { ...body, attendanceId: selectedDay.attendanceId },
        });
      }
      setConfirmSubmit(false);
      setSelectedDay(null);
      await Promise.all([loadCalendar(), load()]);
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  async function unsubmitReport() {
    if (!reportId || !selectedDay?.canUnsubmit) return;
    setSubmitting(true);
    setFormError("");
    try {
      await apiRequest(`/api/v1/intern/accomplishments/${encodeURIComponent(reportId)}/unsubmit`, { method: "POST" });
      setSelectedDay(null);
      await Promise.all([loadCalendar(), load()]);
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  function changeMonth(offset: number) {
    const [year, currentMonth] = month.split("-").map(Number);
    const next = new Date(Date.UTC(year, currentMonth - 1 + offset, 1));
    setMonth(`${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`);
  }

  const monthDate = new Date(`${month}-01T00:00:00.000Z`);
  const monthLabel = monthDate.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  const calendarOffset = monthDate.getUTCDay();
  const editing = selectedDay?.status === "DTR_ONLY" || selectedDay?.status === "NEEDS_REVISION";
  const selectedReport = selectedDay?.reportId
    ? dailyReports.find((report) => report.id === selectedDay.reportId) ?? null
    : null;

  function calendarStatus(status: CalendarDay["status"]) {
    switch (status) {
      case "DTR_ONLY": return { label: "DTR Only", variant: "neutral" as const, legendClass: "bg-blue-800", textClass: "text-blue-800", cellClass: "border-blue-700 bg-white text-slate-950" };
      case "SUBMITTED": return { label: "Submitted", variant: "warning" as const, legendClass: "bg-amber-400", textClass: "text-amber-700", cellClass: "border-amber-500 bg-white text-slate-950" };
      case "APPROVED": return { label: "Approved", variant: "success" as const, legendClass: "bg-green-800", textClass: "text-green-800", cellClass: "border-green-700 bg-white text-slate-950" };
      case "NEEDS_REVISION": return { label: "Revision Needed", variant: "danger" as const, legendClass: "bg-rose-600", textClass: "text-rose-700", cellClass: "border-rose-600 bg-white text-slate-950" };
      default: return { label: "No DTR", variant: "neutral" as const, legendClass: "bg-slate-500", textClass: "text-slate-600", cellClass: "border-slate-200 bg-slate-100 text-slate-900" };
    }
  }

  return (
    <section>
      {showPageTitle && <PageTitle title="Accomplishment Reports" description="Review your daily and weekly reports, submission status, and Instructor feedback." />}
      <section aria-label="Accomplishment report calendar" className="mb-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" aria-label="Accomplishment report sections" className="inline-flex rounded-lg border border-slate-300 bg-white p-1">
            <button type="button" role="tab" aria-selected={activeTab === "daily"} onClick={() => setActiveTab("daily")}
              className={`rounded-md px-4 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 ${activeTab === "daily" ? "bg-blue-800 text-white" : "text-slate-700 hover:bg-slate-100"}`}>
              Daily Reports
            </button>
            <button type="button" role="tab" aria-selected={activeTab === "weekly"} onClick={() => setActiveTab("weekly")}
              className={`rounded-md px-4 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 ${activeTab === "weekly" ? "bg-blue-800 text-white" : "text-slate-700 hover:bg-slate-100"}`}>
              Weekly Reports
            </button>
          </div>
          {activeTab === "daily" && <label className="relative grid size-10 cursor-pointer place-items-center rounded-lg border border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-slate-50 focus-within:outline focus-within:outline-2 focus-within:outline-blue-700" title="Choose month">
            <svg aria-hidden="true" className="size-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
              <rect x="3.5" y="5" width="17" height="15" rx="2" />
              <path strokeLinecap="round" d="M7.5 3.5v3M16.5 3.5v3M3.5 9.5h17" />
            </svg>
            <input
              ref={monthPickerRef}
              type="month"
              aria-label="Choose calendar month"
              value={month}
              onChange={(event) => setMonth(event.target.value)}
              className="absolute inset-0 size-full cursor-pointer opacity-0"
            />
          </label>}
        </div>
        {activeTab === "daily" && <>
        {calendarLoading ? (
          <p role="status" className="py-6 text-slate-600">Loading calendar…</p>
        ) : calendarError ? (
          <Alert error><p>{calendarError}</p><Button className="mt-3" type="button" variant="secondary" onClick={() => { setCalendarLoading(true); void loadCalendar(); }}>Try again</Button></Alert>
        ) : !calendar?.hasClass ? (
          <EmptyState title="No classroom yet" description="Join a classroom before your daily reports can appear here." />
        ) : (
          <Card className="space-y-3">
            <div className="flex items-center justify-center gap-3">
              <Button type="button" variant="secondary" aria-label="Previous month" onClick={() => changeMonth(-1)}>←</Button>
              <h2 className="min-w-40 text-center ui-heading-3 text-slate-950" aria-live="polite">{monthLabel}</h2>
              <Button type="button" variant="secondary" aria-label="Next month" onClick={() => changeMonth(1)}>→</Button>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-slate-600" aria-hidden="true">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => <span key={day} className="py-2">{day}</span>)}
            </div>
            <div className="grid grid-cols-7 gap-1" role="grid" aria-label={`Daily report calendar for ${monthLabel}`}>
              {Array.from({ length: calendarOffset }, (_, index) => <span key={`blank-${index}`} aria-hidden="true" />)}
              {calendar?.days.map((day) => {
                const display = calendarStatus(day.status);
                const dayNumber = Number(day.date.slice(-2));
                return (
                  <button
                    key={day.date}
                    type="button"
                    role="gridcell"
                    aria-label={`${formatDate(day.date)}: ${display.label}`}
                    onClick={() => openDay(day)}
                    className={`min-h-16 rounded-lg border-2 p-1.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 hover:ring-2 hover:ring-blue-700 ${display.cellClass} ${highlightedDate === day.date ? "ring-2 ring-blue-700" : ""}`}
                  >
                    <span className="block text-sm font-semibold">{dayNumber}</span>
                    <span className={`mt-1 inline-flex max-w-full px-1 text-[10px] font-semibold leading-tight ${display.textClass}`}>{display.label}</span>
                  </button>
                );
              })}
            </div>
          </Card>
        )}
        <div role="group" aria-label="Calendar status legend" className="flex flex-wrap gap-x-5 gap-y-2 py-3 text-sm">
          {(["NO_DTR", "DTR_ONLY", "SUBMITTED", "APPROVED", "NEEDS_REVISION"] as const).map((status) => {
            const display = calendarStatus(status);
            return <span key={status} className="inline-flex items-center gap-2"><span aria-hidden="true" className={`size-2.5 rounded-full ${display.legendClass}`} />{display.label}</span>;
          })}
        </div>
        </>}
      </section>

      <Dialog
        open={selectedDay !== null}
        title={editing ? (selectedDay?.status === "NEEDS_REVISION" ? "Revise daily report" : "Daily report") : "Daily report status"}
        description={selectedDay ? `${selectedDay.status === "NO_DTR" ? "Selected date" : "DTR entry"} · ${formatDate(selectedDay.date)}` : undefined}
        onClose={() => { if (!uploading && !submitting) setSelectedDay(null); }}
        actions={editing ? <>
          <Button type="button" variant="secondary" disabled={uploading || submitting} onClick={() => setSelectedDay(null)}>Close</Button>
          <Button type="button" loading={submitting} disabled={uploading || submitting || !title.trim() || !activities.trim()} onClick={() => setConfirmSubmit(true)}>Submit report</Button>
        </> : <Button type="button" variant="secondary" onClick={() => setSelectedDay(null)}>Close</Button>}
      >
        {selectedDay?.status === "NO_DTR" ? (
          <p role="status" className="rounded-lg border border-slate-300 bg-slate-100 p-4 font-medium text-slate-900">
            You have no attendance record for this date.
          </p>
        ) : selectedDay && (editing ? (
          <div className="space-y-4">
            {selectedDay.status === "NEEDS_REVISION" && selectedDay.feedback && <Alert error><p className="font-semibold">Instructor feedback</p><p className="mt-1 whitespace-pre-wrap">{selectedDay.feedback}</p></Alert>}
            <Input label="Task Title" required maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} />
            <Textarea label="Task Description & Activities" required rows={6} maxLength={10_000} value={activities} onChange={(event) => setActivities(event.target.value)} />
            <FileUpload purpose="DAILY_REPORT_ATTACHMENT" parentId={selectedDay.attendanceId} value={attachments} onChange={setAttachments} deleteOnRemove={false} onBusyChange={setUploading} />
            {formError && <p role="alert" className="text-sm text-red-700">{formError}</p>}
          </div>
        ) : (
          <div className="space-y-4">
            <StatusBadge variant={calendarStatus(selectedDay.status).variant}>{calendarStatus(selectedDay.status).label}</StatusBadge>
            {selectedDay.title && <h3 className="font-semibold text-slate-950">{selectedDay.title}</h3>}
            {selectedDay.activities && <p className="whitespace-pre-wrap text-sm text-slate-700">{selectedDay.activities}</p>}
            {selectedReport?.files.length ? <ul className="space-y-1 text-sm">{selectedReport.files.map((file) => <li key={file.id}><PrivateFileLink file={file} /></li>)}</ul> : null}
            {selectedDay.feedback && <Alert error={selectedDay.status === "NEEDS_REVISION"}><p className="font-semibold">Instructor feedback</p><p className="mt-1 whitespace-pre-wrap">{selectedDay.feedback}</p></Alert>}
            {selectedDay.submittedAt && <p className="text-sm text-slate-600">Submitted: {formatDateTime(selectedDay.submittedAt)}</p>}
            {selectedDay.canUnsubmit && <div className="space-y-2">
              <p className="text-sm text-slate-600">You can unsubmit this report until {selectedDay.unsubmitUntil ? formatDateTime(selectedDay.unsubmitUntil) : "the Instructor reviews it"}.</p>
              <Button type="button" variant="secondary" loading={submitting} disabled={submitting} onClick={() => void unsubmitReport()}>Unsubmit report</Button>
            </div>}
            {formError && <p role="alert" className="text-sm text-red-700">{formError}</p>}
            {selectedReport && selectedReport.versions.length > 1 && <details className="border-t border-slate-200 pt-3">
              <summary className="cursor-pointer font-medium text-blue-800">Submission history ({selectedReport.versions.length} versions)</summary>
              <div className="mt-3 space-y-3">
                {selectedReport.versions.map((version) => <article key={version.versionNo} className="rounded-lg border border-slate-200 p-3">
                  <p className="font-semibold">Version {version.versionNo} · {version.reviewStatus ? reportStatus(version.reviewStatus).label : "Submitted"}</p>
                  <p className="mt-1 text-xs text-slate-600">{formatDateTime(version.submittedAt)}</p>
                  <p className="mt-2 font-medium">{version.title}</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{version.activities}</p>
                  {version.feedback && <p className="mt-2 text-sm text-red-800">Instructor feedback: {version.feedback}</p>}
                  {version.files.map((file) => <p className="mt-2 text-sm" key={file.id}><PrivateFileLink file={file} /></p>)}
                </article>)}
              </div>
            </details>}
          </div>
        ))}
      </Dialog>
      <ConfirmDialog
        open={confirmSubmit}
        title="Submit daily report?"
        description="After submission, this version is locked while your Instructor reviews it."
        confirmLabel="Submit report"
        loading={submitting}
        onClose={() => setConfirmSubmit(false)}
        onConfirm={() => void submitReport()}
      />
      {activeTab === "weekly" && (loading ? (
        <p role="status" className="py-8 text-slate-600">Loading Accomplishment Reports…</p>
      ) : loadError ? (
        <Alert error>
          <p>{loadError}</p>
          <Button className="mt-3" type="button" variant="secondary" onClick={() => { setLoading(true); void load(); }}>Try again</Button>
        </Alert>
      ) : weeklyReports.length === 0 ? (
        <EmptyState title="No weekly reports yet" description="Submitted weekly reports and Instructor feedback will appear here." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {weeklyReports.map((report) => {
            const status = reportStatus(report.status);
            return <Card key={report.id} className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="ui-heading-3 text-slate-950">Week of {formatDate(report.weekStart)} – {formatDate(report.weekEnd)}</h2>
                  <p className="mt-1 text-sm text-slate-600">{report.classroom.name} · Generated {formatDateTime(report.generatedAt)}</p>
                </div>
                <StatusBadge variant={status.variant}>{status.label}</StatusBadge>
              </div>
              <p className="text-sm text-slate-600">Submitted: {formatDateTime(report.submittedAt)}</p>
              <PrivateFileLink file={report.file}>View weekly report PDF</PrivateFileLink>
              {report.feedback && <Alert error={report.status === "NEEDS_REVISION"}><p className="font-semibold">Instructor feedback</p><p className="mt-1 whitespace-pre-wrap">{report.feedback}</p></Alert>}
            </Card>;
          })}
          <Pagination page={pagination.weeklyReports.page} pageCount={pagination.weeklyReports.totalPages} onPageChange={setWeeklyPage} />
        </div>
      ))}
    </section>
  );
}
