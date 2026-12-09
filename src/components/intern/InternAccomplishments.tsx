"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, apiRequest } from "@/shared/api-client";
import { formatDate, formatDateTime } from "@/shared/date-format";
import type { FileMetadataDto } from "@/shared/files";
import { Alert, Card, EmptyState, Input, Textarea } from "@/components/shared/controls";
import { Button } from "@/components/shared/button";
import { FileUpload, PrivateFileLink } from "@/components/shared/FileUpload";
import { PageTitle } from "@/components/shared/page-title";
import { ConfirmDialog, Dialog } from "@/components/shared/dialog";
import { DriveSettings, type DriveStatus } from "@/components/intern/DriveSettings";
import { InternWeeklyComposer, type ReadinessDay } from "@/components/intern/InternWeeklyComposer";

function driveCallbackMessage(result: string): string {
  switch (result) {
    case "connected":
      return "Google Drive connected.";
    case "connected-quota-unknown":
      return "Google Drive connected, but its storage quota could not be verified. Google will report insufficient storage if an upload cannot be saved.";
    case "switched":
      return "Google Drive account switched. Existing images remain linked to the previous account.";
    case "switched-quota-unknown":
      return "Google Drive account switched, but its storage quota could not be verified. Existing images remain linked to the previous account.";
    case "DRIVE_STORAGE_FULL":
      return "This Google account is out of storage and was not connected. Choose an account with available space.";
    case "DRIVE_ACCOUNT_CHANGED":
      return "Use Switch Google account to connect a different account.";
    default:
      return "Google Drive connection was unsuccessful. Check your consent and try again.";
  }
}

type CalendarStatus = "NO_DTR" | "OPEN_INELIGIBLE" | "DTR_ONLY" | "SAVED" | "INCLUDED";
type CalendarDay = {
  date: string;
  status: CalendarStatus;
  selectable: boolean;
  attendanceId?: string;
  minutes?: number | null;
  reportId?: string | null;
  versionNo?: number | null;
  lockReason?: string | null;
  title?: string | null;
  activities?: string | null;
  files?: FileMetadataDto[];
};
type CalendarResponse = { month: string; hasClass: boolean; days: CalendarDay[] };
type DailyVersion = {
  versionNo: number;
  title: string;
  activities: string;
  savedAt: string;
  attachments: FileMetadataDto[];
};
type DailyReportDetail = {
  reportId: string;
  attendanceId: string;
  date: string;
  minutes: number | null;
  versionNo: number;
  title: string;
  activities: string;
  attachments: FileMetadataDto[];
  lockReason: string | null;
  versions: DailyVersion[];
};
type SaveResponse = { reportId: string; versionNo: number; status: "SAVED" };
type EditorSnapshot = { title: string; activities: string; attachmentIds: string[] };

function currentCampusMonth(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila", year: "numeric", month: "2-digit",
  }).formatToParts(new Date());
  return `${parts.find((part) => part.type === "year")?.value}-${parts.find((part) => part.type === "month")?.value}`;
}

function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "Unable to load Accomplishment Reports. Please try again.";
}

function saveErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return errorMessage(error);
  if (error.code === "STALE_VERSION") {
    return "This entry changed since you opened it. Your edits are still here; reload the saved version and compare before retrying.";
  }
  if (error.code === "WEEKLY_REPORT_LOCKED") {
    return "This date is locked by a weekly report. Your edits are still here; copy them before closing this editor.";
  }
  if (error.code === "DTR_NOT_ELIGIBLE") {
    return "This DTR is no longer eligible for editing. Your edits are still here.";
  }
  if (error.code === "REPORT_ALREADY_EXISTS") {
    return "A saved entry now exists for this date. Your edits are still here; reload the date to compare.";
  }
  return error.message;
}

function formatHours(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return "Unavailable";
  const hours = minutes / 60;
  return Number.isInteger(hours) ? String(hours) : hours.toFixed(2);
}

function snapshot(title: string, activities: string, attachments: FileMetadataDto[]): EditorSnapshot {
  return { title, activities, attachmentIds: attachments.map((file) => file.id) };
}

function sameSnapshot(left: EditorSnapshot, right: EditorSnapshot): boolean {
  return left.title === right.title
    && left.activities === right.activities
    && left.attachmentIds.length === right.attachmentIds.length
    && left.attachmentIds.every((id, index) => id === right.attachmentIds[index]);
}

function calendarStatus(status: CalendarStatus) {
  switch (status) {
    case "OPEN_INELIGIBLE":
      return { label: "Open / ineligible", variant: "warning" as const, legendClass: "bg-amber-500", textClass: "text-amber-800", cellClass: "border-amber-400 bg-amber-50 text-slate-950" };
    case "DTR_ONLY":
      return { label: "DTR only", variant: "neutral" as const, legendClass: "bg-blue-800", textClass: "text-blue-800", cellClass: "border-blue-700 bg-white text-slate-950" };
    case "SAVED":
    case "INCLUDED":
      return { label: "Saved", variant: "success" as const, legendClass: "bg-emerald-700", textClass: "text-emerald-800", cellClass: "border-emerald-600 bg-white text-slate-950" };
    default:
      return { label: "No DTR", variant: "neutral" as const, legendClass: "bg-slate-500", textClass: "text-slate-600", cellClass: "border-slate-200 bg-slate-100 text-slate-900" };
  }
}

export function InternAccomplishments({ showPageTitle = true }: { showPageTitle?: boolean } = {}) {
  const [month, setMonth] = useState(currentCampusMonth);
  const [activeTab, setActiveTab] = useState<"daily" | "weekly">("daily");
  const [calendar, setCalendar] = useState<CalendarResponse | null>(null);
  const [calendarLoading, setCalendarLoading] = useState(true);
  const [calendarError, setCalendarError] = useState("");
  const [selectedDay, setSelectedDay] = useState<CalendarDay | null>(null);
  const [reportId, setReportId] = useState("");
  const [expectedVersion, setExpectedVersion] = useState<number | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [title, setTitle] = useState("");
  const [activities, setActivities] = useState("");
  const [attachments, setAttachments] = useState<FileMetadataDto[]>([]);
  const [versions, setVersions] = useState<DailyVersion[]>([]);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [drive, setDrive] = useState<DriveStatus | null>(null);
  const [driveLoading, setDriveLoading] = useState(true);
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveMessage, setDriveMessage] = useState("");
  const [driveStorageFull, setDriveStorageFull] = useState(false);
  const loadDriveStatus = useCallback(async () => {
    setDriveLoading(true);
    try {
      const result = await apiRequest<DriveStatus>("/api/v1/intern/drive");
      setDrive(result.data);
    } catch (error) {
      setDrive(null);
      setDriveMessage(error instanceof ApiError ? error.serverMessage ?? error.message : "Unable to load Google Drive status.");
    } finally {
      setDriveLoading(false);
    }
  }, []);
  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get("drive");
    if (result) {
      const switched = result === "switched" || result === "switched-quota-unknown";
      if (switched) setDriveStorageFull(false);
      if (result === "DRIVE_STORAGE_FULL") setDriveStorageFull(true);
      setDriveMessage(driveCallbackMessage(result));
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete("drive");
      window.history.replaceState(null, "", cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
    }
    void loadDriveStatus();
    window.addEventListener("focus", loadDriveStatus);
    return () => window.removeEventListener("focus", loadDriveStatus);
  }, [loadDriveStatus]);
  async function connectDrive(switchAccount = false) {
    setDriveBusy(true);
    setDriveMessage("");
    try {
      const result = await apiRequest<{ url: string }>("/api/v1/intern/drive", {
        method: "POST",
        body: { switchAccount },
      });
      window.location.assign(result.data.url);
    } catch (error) {
      setDriveMessage(error instanceof ApiError ? error.serverMessage ?? error.message : "Unable to update Google Drive.");
    } finally {
      setDriveBusy(false);
    }
  }
  async function disconnectDrive() {
    if (!window.confirm("Disconnect Google Drive? This stops access to all linked accounts. Existing daily images may need reconnection before future reports can be generated; submitted PDFs remain available.")) return;
    setDriveBusy(true);
    setDriveMessage("");
    try {
      const result = await apiRequest<{ revoked: boolean }>("/api/v1/intern/drive", { method: "DELETE" });
      const notice = result.data.revoked
        ? "Google Drive disconnected."
        : "Disconnected locally. Remove the app under your Google Account’s third-party connections.";
      await loadDriveStatus();
      setDriveMessage(notice);
    } catch (error) {
      setDriveMessage(error instanceof ApiError ? error.serverMessage ?? error.message : "Unable to disconnect Google Drive.");
    } finally {
      setDriveBusy(false);
    }
  }
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [formNotice, setFormNotice] = useState("");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [reloadAfterConfirm, setReloadAfterConfirm] = useState(false);
  const [weeklyRefreshToken, setWeeklyRefreshToken] = useState(0);
  const baseline = useRef<EditorSnapshot | null>(null);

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

  useEffect(() => {
    setCalendarLoading(true);
    void loadCalendar();
  }, [loadCalendar]);

  const isDirty = Boolean(
    selectedDay && baseline.current
    && !sameSnapshot(baseline.current, snapshot(title, activities, attachments)),
  );
  useEffect(() => {
    if (!isDirty) return;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [isDirty]);

  async function openDay(day: CalendarDay) {
    if (!day.selectable || !day.attendanceId) return;
    setSelectedDay(day);
    setReportId(day.reportId ?? "");
    setExpectedVersion(day.versionNo ?? null);
    setIdempotencyKey(crypto.randomUUID());
    setTitle("");
    setActivities("");
    setAttachments([]);
    setVersions([]);
    setFormError("");
    setFormNotice("");
    setConfirmDiscard(false);
    baseline.current = snapshot("", "", []);
    if (!day.reportId) return;

    setDetailsLoading(true);
    try {
      const response = await apiRequest<DailyReportDetail>(
        `/api/v1/intern/accomplishments/${encodeURIComponent(day.reportId)}`,
      );
      const detail = response.data;
      setReportId(detail.reportId);
      setExpectedVersion(detail.versionNo);
      setTitle(detail.title);
      setActivities(detail.activities);
      setAttachments(detail.attachments);
      setVersions(detail.versions);
      setSelectedDay({ ...day, lockReason: detail.lockReason ?? day.lockReason });
      baseline.current = snapshot(detail.title, detail.activities, detail.attachments);
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setDetailsLoading(false);
    }
  }

  async function reloadSelectedReport() {
    if (!reportId) return;
    setDetailsLoading(true);
    setFormError("");
    try {
      const response = await apiRequest<DailyReportDetail>(
        `/api/v1/intern/accomplishments/${encodeURIComponent(reportId)}`,
      );
      const detail = response.data;
      setExpectedVersion(detail.versionNo);
      setTitle(detail.title);
      setActivities(detail.activities);
      setAttachments(detail.attachments);
      setVersions(detail.versions);
      setSelectedDay((current) => current ? { ...current, lockReason: detail.lockReason } : current);
      baseline.current = snapshot(detail.title, detail.activities, detail.attachments);
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setDetailsLoading(false);
    }
  }

  function requestReloadSavedVersion() {
    if (isDirty) {
      setReloadAfterConfirm(true);
      setConfirmDiscard(true);
      return;
    }
    void reloadSelectedReport();
  }

  function closeEditor() {
    setSelectedDay(null);
    setConfirmDiscard(false);
    setReloadAfterConfirm(false);
    baseline.current = null;
  }

  function requestCloseEditor() {
    if (saving || uploading) return;
    if (isDirty) {
      setReloadAfterConfirm(false);
      setConfirmDiscard(true);
      return;
    }
    closeEditor();
  }

  function confirmDiscardChanges() {
    const shouldReload = reloadAfterConfirm;
    setConfirmDiscard(false);
    setReloadAfterConfirm(false);
    if (shouldReload) {
      void reloadSelectedReport();
      return;
    }
    closeEditor();
  }

  async function saveReport() {
    if (!selectedDay?.attendanceId || selectedDay.lockReason || uploading || detailsLoading) return;
    if (reportId && expectedVersion === null) return;
    setSaving(true);
    setFormError("");
    setFormNotice("");
    const currentSnapshot = snapshot(title, activities, attachments);
    try {
      const response = reportId
        ? await apiRequest<SaveResponse>(`/api/v1/intern/accomplishments/${encodeURIComponent(reportId)}`, {
          method: "PATCH",
          body: {
            title,
            activities,
            attachmentIds: attachments.map((file) => file.id),
            expectedVersion,
          },
        })
        : await apiRequest<SaveResponse>("/api/v1/intern/accomplishments", {
          method: "POST",
          body: {
            attendanceId: selectedDay.attendanceId,
            title,
            activities,
            attachmentIds: attachments.map((file) => file.id),
            idempotencyKey,
          },
        });
      const saved = response.data;
      setReportId(saved.reportId);
      setExpectedVersion(saved.versionNo);
      setSelectedDay((current) => current ? {
        ...current,
        status: current.status === "DTR_ONLY" ? "SAVED" : current.status,
        reportId: saved.reportId,
        versionNo: saved.versionNo,
        lockReason: null,
      } : current);
      baseline.current = currentSnapshot;
      setFormNotice("Saved privately to your account.");
      setWeeklyRefreshToken((current) => current + 1);
      await loadCalendar();
      try {
        const detailResponse = await apiRequest<DailyReportDetail>(
          `/api/v1/intern/accomplishments/${encodeURIComponent(saved.reportId)}`,
        );
        const detail = detailResponse.data;
        setExpectedVersion(detail.versionNo);
        setTitle(detail.title);
        setActivities(detail.activities);
        setAttachments(detail.attachments);
        setVersions(detail.versions);
        setSelectedDay((current) => current ? { ...current, lockReason: detail.lockReason } : current);
        baseline.current = snapshot(detail.title, detail.activities, detail.attachments);
      } catch {
        setFormError("Your save was confirmed, but the latest version could not be reloaded. Your saved entry is safe; use Reload saved version to refresh.");
      }
    } catch (error) {
      setFormError(saveErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  function changeMonth(offset: number) {
    const [year, currentMonth] = month.split("-").map(Number);
    const next = new Date(Date.UTC(year, currentMonth - 1 + offset, 1));
    setMonth(`${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`);
  }

  function openWeeklyDay(day: ReadinessDay) {
    if (!day.attendanceId || (day.status !== "MISSING" && day.status !== "SAVED")) return;
    void openDay({
      date: day.date,
      status: day.status === "SAVED" ? "SAVED" : "DTR_ONLY",
      selectable: true,
      attendanceId: day.attendanceId,
      reportId: day.reportId ?? null,
      versionNo: day.versionNo ?? null,
      minutes: day.minutes ?? null,
      lockReason: day.lockReason ?? null,
      title: day.title ?? null,
      activities: day.activities ?? null,
      files: (day.attachments ?? []).map((file) => ({ ...file, category: "DAILY_REPORT_ATTACHMENT" as const })),
    });
  }

  const monthDate = new Date(`${month}-01T00:00:00.000Z`);
  const monthLabel = monthDate.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  const calendarOffset = monthDate.getUTCDay();
  const canEdit = Boolean(
    selectedDay?.selectable && !selectedDay.lockReason
    && (!reportId || (expectedVersion !== null && versions.length > 0)),
  );

  return (
    <section>
      {showPageTitle && <PageTitle title="Accomplishment Reports" description="Save private daily work records and review weekly report status." />}
      <DriveSettings
        status={drive}
        loading={driveLoading}
        busy={driveBusy}
        message={driveMessage}
        storageFull={driveStorageFull}
        onConnect={() => void connectDrive()}
        onReconnect={() => void connectDrive()}
        onSwitch={() => void connectDrive(true)}
        onDisconnect={() => void disconnectDrive()}
        onRefresh={() => { setDriveMessage(""); void loadDriveStatus(); }}
      />
      <section aria-label="Accomplishment reports" className="mb-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" aria-label="Accomplishment report sections" className="inline-flex rounded-lg border border-slate-300 bg-white p-1">
            <button type="button" role="tab" aria-selected={activeTab === "daily"} onClick={() => setActiveTab("daily")}
              className={`rounded-md px-4 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 ${activeTab === "daily" ? "bg-blue-800 text-white" : "text-slate-700 hover:bg-slate-100"}`}>
              Daily calendar
            </button>
            <button type="button" role="tab" aria-selected={activeTab === "weekly"} onClick={() => setActiveTab("weekly")}
              className={`rounded-md px-4 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 ${activeTab === "weekly" ? "bg-blue-800 text-white" : "text-slate-700 hover:bg-slate-100"}`}>
              Weekly reports
            </button>
          </div>
          {activeTab === "daily" && <label className="relative grid size-10 cursor-pointer place-items-center rounded-lg border border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-slate-50 focus-within:outline focus-within:outline-2 focus-within:outline-blue-700" title="Choose month">
            <svg aria-hidden="true" className="size-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
              <rect x="3.5" y="5" width="17" height="15" rx="2" />
              <path strokeLinecap="round" d="M7.5 3.5v3M16.5 3.5v3M3.5 9.5h17" />
            </svg>
            <input type="month" aria-label="Choose calendar month" value={month} onChange={(event) => setMonth(event.target.value)}
              className="absolute inset-0 size-full cursor-pointer opacity-0" />
          </label>}
        </div>
        {activeTab === "daily" && <>
          {calendarLoading ? (
            <p role="status" className="py-6 text-slate-600">Loading calendar…</p>
          ) : calendarError ? (
            <Alert error>
              <p>{calendarError}</p>
              <Button className="mt-3" type="button" variant="secondary" onClick={() => { setCalendarLoading(true); void loadCalendar(); }}>Try again</Button>
            </Alert>
          ) : !calendar?.hasClass ? (
            <EmptyState title="No classroom yet" description="Join a classroom before your DTR dates can appear here." />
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
              <div className="grid grid-cols-7 gap-1" role="grid" aria-label={`Accomplishment calendar for ${monthLabel}`}>
                {Array.from({ length: calendarOffset }, (_, index) => <span key={`blank-${index}`} aria-hidden="true" />)}
                {calendar.days.map((day) => {
                  const display = calendarStatus(day.status);
                  const dayNumber = Number(day.date.slice(-2));
                  return (
                    <button
                      key={day.date}
                      type="button"
                      role="gridcell"
                      disabled={!day.selectable}
                      aria-label={`${formatDate(day.date)}: ${display.label}${day.lockReason ? `. ${day.lockReason}` : ""}`}
                      onClick={() => void openDay(day)}
                      className={`min-h-16 rounded-lg border-2 border-solid p-1.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 ${day.selectable ? "hover:ring-2 hover:ring-blue-700" : "cursor-not-allowed opacity-75"} ${display.cellClass}`}
                    >
                      <span className="block text-sm font-semibold">{dayNumber}</span>
                      <span className={`mt-1 hidden max-w-full px-1 text-[10px] font-semibold leading-tight sm:inline-flex ${display.textClass}`}>{display.label}</span>
                    </button>
                  );
                })}
              </div>
            </Card>
          )}
          <div role="group" aria-label="Calendar status legend" className="flex flex-wrap gap-x-5 gap-y-2 py-3 text-sm">
            {(["NO_DTR", "OPEN_INELIGIBLE", "DTR_ONLY", "SAVED"] as const).map((status) => {
              const display = calendarStatus(status);
              return <span key={status} className="inline-flex items-center gap-2"><span aria-hidden="true" className={`size-2.5 rounded-full ${display.legendClass}`} />{display.label}</span>;
            })}
          </div>
        </>}
      </section>

      {activeTab === "weekly" && (
        <InternWeeklyComposer
          refreshToken={weeklyRefreshToken}
          onEditDay={openWeeklyDay}
          driveStatus={drive}
          driveStatusLoading={driveLoading}
          onConnectDrive={() => void connectDrive()}
          onRefreshDrive={() => void loadDriveStatus()}
        />
      )}

      <Dialog
        open={selectedDay !== null}
        title={selectedDay?.lockReason ? "Saved daily accomplishment" : reportId ? "Edit daily accomplishment" : "Save daily accomplishment"}
        onClose={requestCloseEditor}
        actions={selectedDay ? <>
          <Button type="button" variant="secondary" disabled={saving || uploading} onClick={requestCloseEditor}>Cancel</Button>
          {selectedDay.lockReason ? null : <Button type="button" loading={saving} disabled={!canEdit || uploading || detailsLoading || !title.trim() || !activities.trim()} onClick={() => void saveReport()}>
            {reportId ? "Save changes" : "Save"}
          </Button>}
        </> : undefined}
      >
        {selectedDay && (
          <div className="space-y-4">
            <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm sm:grid-cols-2">
              <p><span className="font-semibold">Date:</span> {formatDate(selectedDay.date)}</p>
              <p><span className="font-semibold">Hours:</span> {formatHours(selectedDay.minutes)}</p>
            </div>
            {selectedDay.lockReason && <Alert><p>{selectedDay.lockReason}</p></Alert>}
            {detailsLoading ? <p role="status" className="py-4 text-slate-600">Loading saved entry…</p> : null}
            {formError && <p role="alert" className="text-sm text-red-700">{formError}</p>}
            {formNotice && <p role="status" className="text-sm font-medium text-emerald-800">{formNotice}</p>}
            {reportId && formError && !detailsLoading && <Button type="button" variant="secondary" onClick={requestReloadSavedVersion}>Reload saved version</Button>}
            {canEdit && (
              <>
                <Input label="Title" required maxLength={120} value={title} disabled={detailsLoading || saving}
                  onChange={(event) => { setTitle(event.target.value); setFormNotice(""); }} />
                <Textarea label="Activities" required rows={6} maxLength={10_000} value={activities} disabled={detailsLoading || saving}
                  onChange={(event) => { setActivities(event.target.value); setFormNotice(""); }} />
                {attachments.some(file => file.mimeType.startsWith("image/")) && <ul aria-label="Daily report images" className="flex flex-wrap gap-2">
                  {attachments.filter(file => file.mimeType.startsWith("image/")).map(file => <li key={file.id}>
                    <a href={`/api/v1/files/${encodeURIComponent(file.id)}/download?inline=1`} target="_blank" rel="noopener noreferrer">
                      <img className="h-20 w-20 rounded object-cover" loading="lazy" alt={file.originalName}
                        src={`/api/v1/files/${encodeURIComponent(file.id)}/download?inline=1`} />
                    </a>
                  </li>)}
                </ul>}
                {drive?.enabled && <p className="text-sm">{drive.connected ? "Images are saved in your Google Drive." : drive.reconnect ? "Reconnect Google Drive above to upload images." : "Connect Google Drive above to add images. You can save the report text at any time."}</p>}
                <FileUpload driveImages={drive?.enabled} purpose="DAILY_REPORT_ATTACHMENT" parentId={selectedDay.attendanceId ?? ""} value={attachments}
                  onChange={(files) => { setAttachments(files); setFormNotice(""); }} deleteOnRemove={false} onBusyChange={setUploading}
                  onDriveStorageFull={() => setDriveStorageFull(true)} />
              </>
            )}
            {!canEdit && !detailsLoading && !selectedDay.lockReason && reportId && (
              <p role="status" className="text-sm text-slate-600">Saved content is temporarily unavailable. Reload the saved version to continue.</p>
            )}
            {!canEdit && !detailsLoading && reportId && (
              <div className="space-y-3">
                {title && <h3 className="font-semibold text-slate-950">{title}</h3>}
                {activities && <p className="whitespace-pre-wrap text-sm text-slate-700">{activities}</p>}
                {attachments.length > 0 && <ul className="space-y-1 text-sm">{attachments.map((file) => <li key={file.id}><PrivateFileLink file={file} /></li>)}</ul>}
              </div>
            )}
            {versions.length > 1 && (
              <details className="border-t border-slate-200 pt-3">
                <summary className="cursor-pointer font-medium text-blue-800">Saved history ({versions.length} versions)</summary>
                <div className="mt-3 space-y-3">
                  {versions.slice(1).map((version) => (
                    <article key={version.versionNo} className="rounded-lg border border-slate-200 p-3">
                      <p className="font-semibold">Version {version.versionNo}</p>
                      <p className="mt-1 text-xs text-slate-600">Saved {formatDateTime(version.savedAt)}</p>
                      <p className="mt-2 font-medium">{version.title}</p>
                      <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{version.activities}</p>
                      {version.attachments.map((file) => <p className="mt-2 text-sm" key={file.id}><PrivateFileLink file={file} /></p>)}
                    </article>
                  ))}
                </div>
              </details>
            )}
          </div>
        )}
      </Dialog>
      <ConfirmDialog
        open={confirmDiscard}
        title={reloadAfterConfirm ? "Reload saved version?" : "Discard unsaved changes?"}
        description={reloadAfterConfirm ? "This will replace your current edits with the saved version." : "Your current edits have not been saved."}
        confirmLabel={reloadAfterConfirm ? "Reload saved version" : "Discard changes"}
        onClose={() => { setConfirmDiscard(false); setReloadAfterConfirm(false); }}
        onConfirm={confirmDiscardChanges}
      />
    </section>
  );
}
