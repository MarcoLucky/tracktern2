"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError, apiRequest } from "@/shared/api-client";
import { formatAccomplishmentPdfFileName, formatDate } from "@/shared/date-format";
import type { DocumentFormatType } from "@/shared/document-formats";
import type { FileMetadataDto } from "@/shared/files";
import type { DriveStatus } from "@/components/intern/DriveSettings";
import { Alert, Card, Input, StatusBadge } from "@/components/shared/controls";
import { Button } from "@/components/shared/button";
import { ConfirmDialog, Dialog } from "@/components/shared/dialog";
import { PrivateFilePreviewCard } from "@/components/shared/PrivateFilePreviewCard";

export type ReadinessDay = {
  date: string;
  status: "NO_DTR" | "OPEN" | "MISSING" | "SAVED";
  required: boolean;
  saved: boolean;
  included: boolean;
  attendanceId?: string;
  reportId?: string | null;
  versionNo?: number | null;
  minutes?: number | null;
  title?: string | null;
  activities?: string | null;
  attachments?: Array<{ id: string; originalName: string; mimeType: string; sizeBytes: number; category: string; createdAt: string }>;
  lockReason?: string | null;
};

type Readiness = {
  weekStart: string;
  weekEnd: string;
  dueDay: number;
  dueDayName: string;
  autoSubmitEnabled: boolean;
  classroom: { id: string; name: string };
  days: ReadinessDay[];
  summary: { required: number; saved: number; missing: number; open: number; eligible: number; totalMinutes: number; ready: boolean };
  sourceFingerprint: string;
  missingDocumentFormats: DocumentFormatType[];
  report: {
    id: string;
    status: string;
    version: number;
    currentVersionId: string | null;
    formatVersionId: string | null;
    latestSubmittedVersionId: string | null;
    feedback: string | null;
    currentSourceFingerprint: string | null;
    file: FileMetadataDto | null;
  } | null;
};

type GenerationResponse = {
  reportId: string;
  versionId: string;
  versionNo: number;
};

type GenerationJob = {
  jobId: string;
  failureCode?: string | null;
  state: "QUEUED" | "RUNNING" | "READY" | "FAILED" | "STALE";
  reportId?: string | null;
  versionId?: string | null;
};

type ActiveGenerationJob = { jobId: string; weekStart: string };

type Props = {
  refreshToken: number;
  onEditDay: (day: ReadinessDay) => void;
  driveStatus: DriveStatus | null;
  driveStatusLoading: boolean;
  onConnectDrive: () => void;
  onRefreshDrive: () => void;
};

function currentWeekStart(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const today = `${parts.find((part) => part.type === "year")?.value}-${parts.find((part) => part.type === "month")?.value}-${parts.find((part) => part.type === "day")?.value}`;
  const date = new Date(`${today}T00:00:00.000Z`);
  const weekday = date.getUTCDay();
  date.setUTCDate(date.getUTCDate() - (weekday === 0 ? 6 : weekday - 1));
  return date.toISOString().slice(0, 10);
}

function addDays(date: string, count: number): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + count);
  return value.toISOString().slice(0, 10);
}

function generatedPdfName(readiness: Readiness, fallback: string): string {
  const savedDates = readiness.days.filter((day) => day.saved).map((day) => day.date);
  const firstDate = savedDates[0];
  const lastDate = savedDates[savedDates.length - 1];
  return firstDate && lastDate ? formatAccomplishmentPdfFileName(firstDate, lastDate) : fallback;
}

function generationJobStorageKey(weekStart: string): string {
  return `ternskool-weekly-generation:${weekStart}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isDocumentFormatType(value: unknown): value is DocumentFormatType {
  return value === "MONTHLY_DTR" || value === "WEEKLY_ACCOMPLISHMENT";
}

function isReadinessResponse(value: unknown): value is Readiness {
  if (!isRecord(value) || !isRecord(value.summary)) return false;
  const summary = value.summary;
  const reportIsValid = value.report === null || (
    isRecord(value.report)
    && (value.report.formatVersionId === null || typeof value.report.formatVersionId === "string")
    && (value.report.file === null || (
      isRecord(value.report.file)
      && typeof value.report.file.id === "string"
      && typeof value.report.file.originalName === "string"
      && value.report.file.mimeType === "application/pdf"
      && typeof value.report.file.sizeBytes === "number"
      && typeof value.report.file.category === "string"
      && typeof value.report.file.createdAt === "string"
    ))
  );
  return typeof value.weekStart === "string"
    && typeof value.weekEnd === "string"
    && typeof value.dueDay === "number"
    && typeof value.dueDayName === "string"
    && typeof value.autoSubmitEnabled === "boolean"
    && typeof value.sourceFingerprint === "string"
    && Array.isArray(value.missingDocumentFormats)
    && value.missingDocumentFormats.every(isDocumentFormatType)
    && Array.isArray(value.days)
    && typeof summary.required === "number"
    && typeof summary.saved === "number"
    && typeof summary.missing === "number"
    && typeof summary.open === "number"
    && typeof summary.eligible === "number"
    && typeof summary.totalMinutes === "number"
    && typeof summary.ready === "boolean"
    && reportIsValid;
}

function errorText(error: unknown): string {
  if (!(error instanceof ApiError)) return "The weekly report request could not be completed. Please try again.";
  if (error.code.startsWith("DRIVE_")) return error.serverMessage ?? error.message;
  if (error.code === "DOCUMENT_FORMATS_NOT_PUBLISHED") {
    return "Your Instructor must publish the Weekly Accomplishment Report format in Classroom Settings before generating or submitting this weekly report.";
  }
  if (error.code === "WEEK_SOURCE_STALE" || error.code === "WEEKLY_REPORT_VERSION_CONFLICT") {
    return "This week changed in another session. Readiness has been refreshed; review it before retrying.";
  }
  if (error.code === "WEEK_HAS_OPEN_DTR" || error.code === "WEEK_HAS_MISSING_DAILY_REPORTS" || error.code === "NO_ELIGIBLE_DAYS") {
    return error.message;
  }
  return error.message;
}

const WEEKLY_FORMAT_SETUP_MESSAGE = "Ask your Instructor to publish the Weekly Accomplishment Report format in Classroom Settings before generating or submitting this weekly report. Monthly DTR is only required to download your DTR.";

function dayState(day: ReadinessDay): { label: string; variant: "success" | "warning" | "danger" | "neutral" } {
  if (day.status === "SAVED") return { label: "Saved", variant: "success" };
  if (day.status === "MISSING") return { label: "Needs a saved entry", variant: "warning" };
  if (day.status === "OPEN") return { label: "DTR is still open", variant: "danger" };
  return { label: "No DTR", variant: "neutral" };
}

export function InternWeeklyComposer({ refreshToken, onEditDay, driveStatus, driveStatusLoading, onConnectDrive, onRefreshDrive }: Props) {
  const [weekStart, setWeekStart] = useState(currentWeekStart);
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingPreference, setSavingPreference] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generationJob, setGenerationJob] = useState<ActiveGenerationJob | null>(null);
  const [generationJobState, setGenerationJobState] = useState<GenerationJob["state"] | null>(null);
  const [pollingGenerationJob, setPollingGenerationJob] = useState(false);
  const [pollEpoch, setPollEpoch] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [connectPrompt, setConnectPrompt] = useState(false);
  const [formatRequiredDialogOpen, setFormatRequiredDialogOpen] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [readyVersion, setReadyVersion] = useState<{ reportId: string; versionId: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const readinessResponse = await apiRequest<unknown>(
        `/api/v1/intern/weekly-reports/readiness?weekStart=${encodeURIComponent(weekStart)}`,
      );
      if (!isReadinessResponse(readinessResponse.data)) {
        throw new Error("The server returned an invalid weekly report response.");
      }
      const readinessData = readinessResponse.data;
      setReadiness(readinessData);
      setReadyVersion((current) => {
        const report = readinessData.report;
        if (!report?.id || !report.currentVersionId) return current;
        return { reportId: report.id, versionId: report.currentVersionId };
      });
    } catch (loadError) {
      setReadiness(null);
      setError(errorText(loadError));
    } finally {
      setLoading(false);
    }
  }, [weekStart]);

  useEffect(() => { void load(); }, [load, refreshToken]);

  useEffect(() => {
    if (readiness?.weekStart !== weekStart) return;
    setFormatRequiredDialogOpen(readiness.missingDocumentFormats.includes("WEEKLY_ACCOMPLISHMENT"));
  }, [readiness, weekStart]);

  useEffect(() => {
    try {
      const savedJobId = window.sessionStorage.getItem(generationJobStorageKey(weekStart));
      setGenerationJob(savedJobId ? { jobId: savedJobId, weekStart } : null);
      setGenerationJobState(savedJobId ? "QUEUED" : null);
    } catch {
      setError("This browser could not restore the pending PDF request. Refresh weekly reports or try generating again.");
    }
  }, [weekStart]);

  useEffect(() => {
    if (!generationJob) return;
    const activeJob = generationJob;
    let cancelled = false;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    setPollingGenerationJob(true);
    let lastPollError: unknown = null;

    async function poll() {
      for (let pollCount = 0; pollCount < 60; pollCount += 1) {
        try {
          const response = await apiRequest<GenerationJob>(
            `/api/v1/intern/weekly-reports/jobs/${encodeURIComponent(activeJob.jobId)}`,
          );
          if (cancelled) return;
          lastPollError = null;
          setGenerationJobState(response.data.state);
          if (response.data.state === "READY") {
            if (!response.data.reportId || !response.data.versionId) {
              setError("The PDF job finished without a downloadable version. Refresh weekly reports before retrying.");
            } else {
              setReadyVersion({ reportId: response.data.reportId, versionId: response.data.versionId });
              setNotice("PDF generated and saved. Review this exact version before submitting it.");
            }
            try {
              window.sessionStorage.removeItem(generationJobStorageKey(activeJob.weekStart));
            } catch {
              setError("The PDF is ready, but this browser could not clear its saved job reference.");
            }
            setGenerationJob(null);
            if (activeJob.weekStart === weekStart) await load();
            setPollingGenerationJob(false);
            return;
          }
          if (response.data.state === "FAILED" || response.data.state === "STALE") {
            try {
              window.sessionStorage.removeItem(generationJobStorageKey(activeJob.weekStart));
            } catch {
              setError("The PDF request ended, but this browser could not clear its saved job reference.");
            }
            setGenerationJob(null);
            if (activeJob.weekStart === weekStart) await load();
            if (response.data.failureCode === "DOCUMENT_FORMATS_NOT_PUBLISHED") {
              setFormatRequiredDialogOpen(true);
            } else {
              setError(response.data.failureCode?.startsWith("DRIVE_")
                ? "Check your Drive connection and restore or replace unavailable daily images before generating again."
                : response.data.state === "STALE"
                  ? "Daily entries changed while the PDF was being generated. Readiness has been refreshed; generate a new version."
                  : "PDF generation failed after retrying. Your saved daily entries are unchanged; try generating again.");
            }
            setPollingGenerationJob(false);
            return;
          }
        } catch (pollError) {
          if (cancelled) return;
          lastPollError = pollError;
        }
        await new Promise<void>((resolve) => {
          timeout = setTimeout(resolve, 2_000);
        });
        if (cancelled) return;
      }
      if (!cancelled) {
        setPollingGenerationJob(false);
        setNotice("PDF generation is still in progress. Check its status or reload this page to resume.");
        if (lastPollError) setError(errorText(lastPollError));
      }
    }

    void poll();
    return () => {
      cancelled = true;
      if (timeout) clearTimeout(timeout);
    };
  }, [generationJob, pollEpoch, weekStart, load]);

  async function changeWeek(nextStart: string) {
    setWeekStart(nextStart);
    setReadyVersion(null);
    setNotice("");
  }

  async function saveAutoSubmit(enabled: boolean) {
    setSavingPreference(true);
    setError("");
    setNotice("");
    try {
      await apiRequest("/api/v1/intern/weekly-reports/preferences", {
        method: "PUT",
        body: { weeklyAutoSubmitEnabled: enabled },
      });
      setNotice(enabled
        ? "Auto-submit is on. A complete report will be submitted by the classroom deadline."
        : "Auto-submit is off. Submit each weekly report manually.");
      await load();
    } catch (saveError) {
      setError(errorText(saveError));
    } finally {
      setSavingPreference(false);
    }
  }

  async function generate() {
    if (readiness?.missingDocumentFormats.includes("WEEKLY_ACCOMPLISHMENT")) {
      setFormatRequiredDialogOpen(true);
      return;
    }
    if (!readiness?.summary.ready || !readiness.sourceFingerprint) return;
    setGenerating(true);
    setError("");
    setNotice("");
    try {
      const response = await apiRequest<GenerationResponse | GenerationJob>("/api/v1/intern/weekly-reports/generate", {
        method: "POST",
        headers: { Prefer: "respond-async" },
        body: {
          weekStart,
          expectedVersion: readiness.report?.version ?? 0,
          expectedSourceFingerprint: readiness.sourceFingerprint,
          idempotencyKey: crypto.randomUUID(),
        },
      });
      if ("jobId" in response.data) {
        window.sessionStorage.setItem(generationJobStorageKey(weekStart), response.data.jobId);
        setGenerationJob({ jobId: response.data.jobId, weekStart });
        setGenerationJobState(response.data.state);
        setNotice("PDF generation has started. You can leave this page and return to check its status.");
      } else {
        setReadyVersion({ reportId: response.data.reportId, versionId: response.data.versionId });
        setNotice("PDF generated and saved. Review this exact version before submitting it.");
        await load();
      }
    } catch (generateError) {
      if (generateError instanceof ApiError && generateError.code === "DOCUMENT_FORMATS_NOT_PUBLISHED") {
        setFormatRequiredDialogOpen(true);
      } else {
        setError(errorText(generateError));
      }
      await load();
    } finally {
      setGenerating(false);
    }
  }

  async function submit() {
    if (!readiness?.report?.id || !readiness.report.currentVersionId || !canSubmit) return;
    if (!driveStatus?.connected) {
      setConfirmSubmit(false);
      setConnectPrompt(true);
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      await apiRequest(`/api/v1/intern/weekly-reports/${encodeURIComponent(readiness.report.id)}/submit`, {
        method: "POST",
        body: {
          versionId: readiness.report.currentVersionId,
          expectedVersion: readiness.report.version,
          idempotencyKey: crypto.randomUUID(),
        },
      });
      setConfirmSubmit(false);
      setNotice("Weekly report submitted to your classroom Instructor.");
      await load();
    } catch (submitError) {
      if (submitError instanceof ApiError && submitError.code === "DOCUMENT_FORMATS_NOT_PUBLISHED") {
        setFormatRequiredDialogOpen(true);
      } else {
        setError(errorText(submitError));
      }
      if (submitError instanceof ApiError && ["DRIVE_CONNECTION_REQUIRED", "DRIVE_RECONNECT"].includes(submitError.code)) {
        setConnectPrompt(true);
        onRefreshDrive();
      }
      setConfirmSubmit(false);
      await load();
    } finally {
      setSubmitting(false);
    }
  }

  function requestSubmit() {
    if (readiness?.missingDocumentFormats.includes("WEEKLY_ACCOMPLISHMENT")) {
      setFormatRequiredDialogOpen(true);
      return;
    }
    if (!driveStatus?.connected) {
      setConnectPrompt(true);
      return;
    }
    setConfirmSubmit(true);
  }

  const report = readiness?.report ?? null;
  const generatingOrPolling = generating || pollingGenerationJob;
  const currentPdfStale = Boolean(report?.currentSourceFingerprint
    && readiness?.sourceFingerprint
    && report.currentSourceFingerprint !== readiness.sourceFingerprint);
  const canGenerate = Boolean(readiness?.summary.ready
    && !readiness.missingDocumentFormats.includes("WEEKLY_ACCOMPLISHMENT")
    && report?.status !== "SUBMITTED"
    && report?.status !== "APPROVED"
    && !generatingOrPolling
    && !generationJob);
  const canSubmit = Boolean(report?.id
    && report.currentVersionId
    && readyVersion?.reportId === report.id
    && readyVersion.versionId === report.currentVersionId
    && report.status === "GENERATED"
    && report.formatVersionId
    && !currentPdfStale
    && readiness?.summary.ready
    && !readiness.missingDocumentFormats.includes("WEEKLY_ACCOMPLISHMENT")
    && !submitting);
  const dueDate = readiness ? addDays(weekStart, readiness.dueDay === 7 ? 6 : 6 + readiness.dueDay) : "";

  return (
    <div className="space-y-4">
      {error && <Alert error><p>{error}</p><Button className="mt-3" type="button" variant="secondary" onClick={() => void load()}>Refresh</Button></Alert>}
      {notice && <Alert>{notice}</Alert>}
      {generationJob && (
        <Alert>
          <p role="status">PDF generation status: {generationJobState ?? "QUEUED"}.</p>
          {!pollingGenerationJob && <Button className="mt-3" type="button" variant="secondary" onClick={() => {
            setError("");
            setPollingGenerationJob(true);
            setPollEpoch((value) => value + 1);
          }}>Check status</Button>}
        </Alert>
      )}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="ui-heading-2 text-slate-950">Weekly accomplishment report</h2>
            <p className="mt-1 text-sm text-slate-600">Save each eligible daily entry first, then generate and submit one PDF.</p>
          </div>
          <div className="flex items-end gap-2">
            <Button type="button" variant="secondary" aria-label="Previous week" onClick={() => void changeWeek(addDays(weekStart, -7))}>←</Button>
            <Input label="Monday week start" type="date" value={weekStart} onChange={(event) => void changeWeek(event.target.value)} />
            <Button type="button" variant="secondary" aria-label="Next week" onClick={() => void changeWeek(addDays(weekStart, 7))}>→</Button>
          </div>
        </div>

        {loading ? <p role="status" className="py-4 text-slate-600">Loading weekly readiness…</p> : readiness ? (
          <>
            <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-2">
              <p><span className="font-semibold">Report week:</span> {formatDate(readiness.weekStart)} – {formatDate(readiness.weekEnd)}</p>
              <p><span className="font-semibold">Deadline:</span> {readiness.dueDayName}, {formatDate(dueDate)} at 11:59 PM (Asia/Manila)</p>
            </div>
            <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-blue-800"
                checked={readiness.autoSubmitEnabled}
                disabled={savingPreference}
                onChange={(event) => void saveAutoSubmit(event.target.checked)}
              />
              <span>
                <span className="font-semibold text-slate-950">Auto-submit ready weekly reports</span>
                <span className="mt-1 block text-slate-600">When enabled, complete reports are submitted at the classroom deadline. Incomplete weeks are skipped and you are notified.</span>
              </span>
            </label>

            {report?.currentVersionId && !report.formatVersionId && !readiness.missingDocumentFormats.includes("WEEKLY_ACCOMPLISHMENT") && (
              <Alert error>This report was generated before the required formats were published. Generate a new version before submitting.</Alert>
            )}

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {readiness.days.map((day) => {
                const state = dayState(day);
                const canEditDay = Boolean(day.attendanceId && (day.status === "MISSING" || day.status === "SAVED") && !day.lockReason);
                return (
                  <article
                    key={day.date}
                    role={canEditDay ? "button" : undefined}
                    tabIndex={canEditDay ? 0 : undefined}
                    aria-label={canEditDay ? `${formatDate(day.date)}: ${state.label}. Open daily entry editor.` : undefined}
                    onClick={canEditDay ? () => onEditDay(day) : undefined}
                    onKeyDown={canEditDay ? (event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onEditDay(day);
                      }
                    } : undefined}
                    className={`rounded-lg border border-slate-200 p-3 ${canEditDay ? "cursor-pointer transition-colors hover:border-blue-400 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700" : ""}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="font-semibold text-slate-950">{formatDate(day.date)}</h3>
                        {day.title && <p className="mt-1 text-sm font-medium">{day.title}</p>}
                      </div>
                      <StatusBadge variant={state.variant}>{state.label}</StatusBadge>
                    </div>
                    {day.activities && <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-sm text-slate-700">{day.activities}</p>}
                    {day.lockReason && <p className="mt-2 text-xs text-amber-800">{day.lockReason}</p>}
                  </article>
                );
              })}
            </div>

            {readiness.summary.missing > 0 && <Alert>Save an entry for each completed DTR before generating the report.</Alert>}
            {readiness.summary.open > 0 && <Alert error>At least one DTR is still open. Close it before generating this weekly report.</Alert>}
            {readiness.summary.required === 0 && <Alert>This week has no DTR dates to include.</Alert>}
            {report?.feedback && <Alert error={report.status === "NEEDS_REVISION"}><p className="font-semibold">Instructor feedback</p><p className="mt-1 whitespace-pre-wrap">{report.feedback}</p></Alert>}
            {currentPdfStale && <Alert error>The saved PDF is stale because a daily source changed. Generate a new version before submitting.</Alert>}

            {report?.currentVersionId && report.file && (
              <section aria-labelledby="generated-pdf-heading" className="space-y-2">
                <h3 id="generated-pdf-heading" className="font-semibold text-slate-950">Generated PDF</h3>
                <div className="max-w-sm">
                  <PrivateFilePreviewCard
                    file={{ ...report.file, originalName: generatedPdfName(readiness, report.file.originalName) }}
                    showMetadata={false}
                    largePreview
                  />
                </div>
              </section>
            )}

            <div className="flex flex-wrap gap-3">
              <Button type="button" variant="secondary" loading={generatingOrPolling} disabled={!canGenerate} onClick={() => void generate()}>
                {report?.currentVersionId ? "Generate new PDF version" : "Generate PDF"}
              </Button>
              {canSubmit && <Button type="button" variant="success" onClick={requestSubmit}>Submit to Instructor</Button>}
              {report?.status === "SUBMITTED" && <StatusBadge variant="success">Already Submitted</StatusBadge>}
              {report?.status === "APPROVED" && <StatusBadge variant="success">Approved</StatusBadge>}
            </div>
          </>
        ) : null}
      </Card>

      <Dialog
        open={formatRequiredDialogOpen}
        title="Weekly Accomplishment Report format not published"
        description={WEEKLY_FORMAT_SETUP_MESSAGE}
        onClose={() => setFormatRequiredDialogOpen(false)}
      />

      <Dialog
        open={connectPrompt}
        title="Connect Google Drive to submit"
        description="A Google Drive account must be connected before you can submit a weekly accomplishment report."
        onClose={() => setConnectPrompt(false)}
        actions={
          <>
            <Button type="button" variant="secondary" onClick={() => setConnectPrompt(false)}>Cancel</Button>
            {driveStatus?.enabled && !driveStatus.connected && (
              <Button type="button" onClick={onConnectDrive}>
                {driveStatus.reconnect ? "Reconnect Google Drive" : "Connect Google Drive"}
              </Button>
            )}
            {!driveStatus && !driveStatusLoading && (
              <Button type="button" variant="secondary" onClick={onRefreshDrive}>Retry status check</Button>
            )}
          </>
        }
      >
        {driveStatusLoading
          ? <p role="status" className="text-sm text-slate-600">Checking Google Drive connection…</p>
          : !driveStatus
            ? <Alert error>Google Drive connection status could not be verified. Retry the status check before connecting.</Alert>
            : !driveStatus.enabled
              ? <Alert error>Google Drive connections are currently paused. Try again later.</Alert>
              : driveStatus.connected
                ? <Alert>Your Google Drive is connected. You can close this message and retry submitting.</Alert>
                : <Alert>Connect your Google Drive account, then return here and retry the submission.</Alert>}
      </Dialog>

      <ConfirmDialog
        open={confirmSubmit}
        title="Submit this weekly report?"
        description="This submits the generated PDF for the selected week to your classroom Instructor. Daily entries are not submitted separately."
        confirmLabel="Submit report"
        onClose={() => { if (!submitting) setConfirmSubmit(false); }}
        onConfirm={() => void submit()}
      />
    </div>
  );
}
