import { isDriveKey, readDriveImage } from "@/server/drive/storage";
import { hasActiveDriveConnection, type DriveEnvironment, type DriveTokenCache } from "@/server/drive/connection";
import { RequestError } from "@/server/http";
import { requireInstructorClassroomAccess } from "@/server/dal/access";
import { requireRole, type AuthenticatedActor } from "@/server/auth/session";
import { getInternReportMembership, type InternReportMembership } from "./membership";
import type { FileMetadataDto } from "@/shared/files";
import { formatAccomplishmentPdfFileName } from "@/shared/date-format";
import { validateDocumentLayout } from "@/server/documents/layout";
import {
  renderDocumentPdf,
  type DocumentInlineImage,
  type DocumentRenderData,
} from "@/server/documents/render";
import {
  listMissingPublishedClassroomDocumentFormats,
  requirePublishedClassroomDocumentFormats,
  type DocumentFormatEnvironment,
} from "@/server/documents/service";

type AttachmentSnapshot = {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  checksum: string;
  createdAt: string;
  storageKey: string;
  ownerUserId: string;
  parentId: string | null;
  category: string;
  scanStatus: string;
};

type AttendanceSnapshot = {
  attendanceId: string;
  date: string;
  attendanceStatus: string;
  timeOutAt: string | null;
  minutes: number | null;
  reportId: string | null;
  reportStatus: string | null;
  versionNo: number | null;
  title: string | null;
  activities: string | null;
  legacyVerificationState: string | null;
  attachments: AttachmentSnapshot[];
};

export type WeeklyEnvironment = DocumentFormatEnvironment & DriveEnvironment & {
  APP_ORIGIN?: string;
};

const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const RENDERER_VERSION = "ternskool-pdf-1";
const MAX_WEEKLY_INLINE_IMAGE_BYTES = 10 * 1024 * 1024;
const WEEKLY_FORMAT_TYPES = ["WEEKLY_ACCOMPLISHMENT"] as const;

function makeId(): string {
  return crypto.randomUUID();
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function isMonday(date: string): boolean {
  return new Date(`${date}T00:00:00.000Z`).getUTCDay() === 1;
}

function weeklyError(code: string, message: string, status = 409): RequestError {
  return new RequestError(status, code, message);
}

function fileDto(row: {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  category: string;
  createdAt: string;
}): FileMetadataDto {
  return {
    id: row.id, originalName: row.originalName, mimeType: row.mimeType,
    sizeBytes: row.sizeBytes, createdAt: row.createdAt, category: row.category as FileMetadataDto["category"],
  };
}

async function sourceSnapshot(
  database: D1Database,
  membershipId: string,
  weekStart: string,
): Promise<AttendanceSnapshot[]> {
  const weekEndExclusive = addDays(weekStart, 7);
  const rows = await database.prepare(`
    SELECT a.id AS attendanceId, a.attendance_date AS date,
      a.status AS attendanceStatus, a.time_out_at AS timeOutAt,
      a.duration_minutes AS minutes, d.id AS reportId,
      d.status AS reportStatus, d.version_no AS versionNo, v.title, v.activities,
      v.legacy_verification_state AS legacyVerificationState
    FROM attendance_records a
    LEFT JOIN daily_accomplishment_reports d
      ON d.attendance_id = a.id AND d.membership_id = a.membership_id
    LEFT JOIN daily_report_versions v
      ON v.daily_report_id = d.id AND v.version_no = d.version_no
    WHERE a.membership_id = ? AND a.attendance_date >= ? AND a.attendance_date < ?
    ORDER BY a.attendance_date, a.id
  `).bind(membershipId, weekStart, weekEndExclusive).all<Omit<AttendanceSnapshot, "attachments">>();

  const savedReports = rows.results.filter((row) =>
    row.reportId && row.versionNo && row.title !== null && row.activities !== null
      && row.legacyVerificationState === null
  );
  const files = savedReports.length
    ? await database.prepare(`
      SELECT f.daily_report_id AS reportId, f.version_no AS versionNo,
        a.id, a.original_name AS originalName, a.mime_type AS mimeType,
        a.size_bytes AS sizeBytes, a.checksum, a.created_at AS createdAt,
        a.storage_key AS storageKey, a.owner_user_id AS ownerUserId,
        a.parent_id AS parentId, a.category, a.scan_status AS scanStatus
      FROM daily_report_version_files f
      INNER JOIN file_assets a ON a.id = f.file_id
      WHERE ${savedReports.map(() => "(f.daily_report_id = ? AND f.version_no = ?)").join(" OR ")}
      ORDER BY a.created_at, a.id
    `).bind(...savedReports.flatMap((row) => [row.reportId, row.versionNo])).all<
      AttachmentSnapshot & { reportId: string; versionNo: number }
    >()
    : { results: [] };
  const filesByVersion = new Map<string, AttachmentSnapshot[]>();
  for (const file of files.results) {
    const key = `${file.reportId}:${file.versionNo}`;
    const entries = filesByVersion.get(key) ?? [];
    entries.push({
      id: file.id,
      originalName: file.originalName,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      checksum: file.checksum,
      createdAt: file.createdAt,
      storageKey: file.storageKey,
      ownerUserId: file.ownerUserId,
      parentId: file.parentId,
      category: file.category,
      scanStatus: file.scanStatus,
    });
    filesByVersion.set(key, entries);
  }
  return rows.results.map((row) => ({
    ...row,
    attachments: row.reportId && row.versionNo
      ? filesByVersion.get(`${row.reportId}:${row.versionNo}`) ?? []
      : [],
  }));
}

async function fingerprint(sources: AttendanceSnapshot[]): Promise<string> {
  const stable = sources.map((row) => ({
    attendanceId: row.attendanceId,
    date: row.date,
    attendanceStatus: row.attendanceStatus,
    timeOutAt: row.timeOutAt,
    minutes: row.minutes,
    reportId: row.reportId,
    reportStatus: row.reportStatus,
    versionNo: row.versionNo,
    title: row.title,
    activities: row.activities,
    legacyVerificationState: row.legacyVerificationState,
    attachments: row.attachments.map(({ id, originalName, mimeType, sizeBytes, checksum }) => ({
      id, originalName, mimeType, sizeBytes, checksum,
    })),
  }));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(stable)));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function isSaved(row: AttendanceSnapshot): boolean {
  return row.attendanceStatus === "COMPLETE"
    && Boolean(row.timeOutAt)
    && Boolean(row.reportId && row.versionNo && row.title?.trim() && row.activities?.trim())
    && row.legacyVerificationState === null;
}

function sourceJson(sources: AttendanceSnapshot[]): string {
  return JSON.stringify(sources.map((row) => ({
    attendanceId: row.attendanceId,
    date: row.date,
    attendanceStatus: row.attendanceStatus,
    timeOutAt: row.timeOutAt,
    minutes: row.minutes,
    reportId: row.reportId,
    reportStatus: row.reportStatus,
    versionNo: row.versionNo,
    title: row.title,
    activities: row.activities,
    legacyVerificationState: row.legacyVerificationState,
    attachments: row.attachments.map(({ id, originalName, mimeType, sizeBytes, checksum }) => ({
      id, originalName, mimeType, sizeBytes, checksum,
    })),
  })));
}

function sourceGuardStatement(
  database: D1Database,
  reportId: string,
  membershipId: string,
  weekStart: string,
  expectedVersion: number,
  sourceJsonValue: string,
  sourceCount: number,
) {
  const expectedRow = `
    json_extract(j.value, '$.attendanceId') IS a.id
    AND json_extract(j.value, '$.date') IS a.attendance_date
    AND json_extract(j.value, '$.attendanceStatus') IS a.status
    AND json_extract(j.value, '$.timeOutAt') IS a.time_out_at
    AND json_extract(j.value, '$.minutes') IS a.duration_minutes
    AND json_extract(j.value, '$.reportId') IS d.id
    AND json_extract(j.value, '$.reportStatus') IS d.status
    AND json_extract(j.value, '$.versionNo') IS d.version_no
    AND json_extract(j.value, '$.title') IS v.title
    AND json_extract(j.value, '$.activities') IS v.activities
    AND json_extract(j.value, '$.legacyVerificationState') IS v.legacy_verification_state
  `;
  return database.prepare(`
    UPDATE weekly_accomplishment_reports SET version = version
    WHERE id = ? AND membership_id = ? AND version = ?
      AND status IN ('GENERATED', 'NEEDS_REVISION')
      AND (SELECT COUNT(*) FROM attendance_records
        WHERE membership_id = ? AND attendance_date >= ? AND attendance_date < ?) = ?
      AND NOT EXISTS (
        SELECT 1 FROM attendance_records a
        LEFT JOIN daily_accomplishment_reports d
          ON d.attendance_id = a.id AND d.membership_id = a.membership_id
        LEFT JOIN daily_report_versions v
          ON v.daily_report_id = d.id AND v.version_no = d.version_no
        WHERE a.membership_id = ? AND a.attendance_date >= ? AND a.attendance_date < ?
          AND NOT EXISTS (
            SELECT 1 FROM json_each(?) j WHERE ${expectedRow}
          )
      )
      AND NOT EXISTS (
        SELECT 1 FROM json_each(?) j
        WHERE NOT EXISTS (
          SELECT 1 FROM attendance_records a
          LEFT JOIN daily_accomplishment_reports d
            ON d.attendance_id = a.id AND d.membership_id = a.membership_id
          LEFT JOIN daily_report_versions v
            ON v.daily_report_id = d.id AND v.version_no = d.version_no
          WHERE a.membership_id = ? AND a.attendance_date >= ? AND a.attendance_date < ?
            AND ${expectedRow}
        )
      )
      AND NOT EXISTS (
        SELECT 1 FROM daily_report_version_files f
        WHERE EXISTS (
          SELECT 1 FROM json_each(?) j
          WHERE json_extract(j.value, '$.reportId') = f.daily_report_id
            AND json_extract(j.value, '$.versionNo') = f.version_no
            AND NOT EXISTS (
              SELECT 1 FROM json_each(json_extract(j.value, '$.attachments')) af
              WHERE json_extract(af.value, '$.id') = f.file_id
            )
        )
      )
      AND NOT EXISTS (
        SELECT 1 FROM json_each(?) j
        JOIN json_each(json_extract(j.value, '$.attachments')) af
        WHERE NOT EXISTS (
          SELECT 1 FROM daily_report_version_files f
          INNER JOIN file_assets a ON a.id = f.file_id
          WHERE f.daily_report_id = json_extract(j.value, '$.reportId')
            AND f.version_no = json_extract(j.value, '$.versionNo')
            AND a.id = json_extract(af.value, '$.id')
            AND a.original_name IS json_extract(af.value, '$.originalName')
            AND a.mime_type IS json_extract(af.value, '$.mimeType')
            AND a.size_bytes IS json_extract(af.value, '$.sizeBytes')
            AND a.checksum IS json_extract(af.value, '$.checksum')
        )
      )
  `).bind(
    reportId, membershipId, expectedVersion,
    membershipId, weekStart, addDays(weekStart, 7), sourceCount,
    membershipId, weekStart, addDays(weekStart, 7), sourceJsonValue,
    sourceJsonValue, membershipId, weekStart, addDays(weekStart, 7),
    sourceJsonValue, sourceJsonValue,
  );
}

async function readinessForMembership(
  database: D1Database,
  membership: InternReportMembership,
  weekStart: string,
) {
  const sources = await sourceSnapshot(database, membership.id, weekStart);
  const fingerprintValue = await fingerprint(sources);
  const report = await database.prepare(`
    SELECT w.id, w.status, w.version, w.current_version_id AS currentVersionId,
      w.latest_submitted_version_id AS latestSubmittedVersionId,
      w.feedback, w.generated_at AS generatedAt,
      v.format_version_id AS currentFormatVersionId,
      v.source_fingerprint AS currentSourceFingerprint,
      f.id AS generatedFileId, f.original_name AS fileName,
      f.mime_type AS fileMimeType, f.size_bytes AS fileSizeBytes,
      f.category AS fileCategory, f.created_at AS fileCreatedAt
    FROM weekly_accomplishment_reports w
    LEFT JOIN weekly_report_versions v ON v.id = w.current_version_id
    LEFT JOIN file_assets f ON f.id = v.generated_file_id
    WHERE w.membership_id = ? AND w.week_start = ? LIMIT 1
  `).bind(membership.id, weekStart).first<{
    id: string; status: string; version: number; currentVersionId: string | null;
    latestSubmittedVersionId: string | null; feedback: string | null; generatedAt: string;
    currentFormatVersionId: string | null; currentSourceFingerprint: string | null;
    generatedFileId: string | null; fileName: string | null; fileMimeType: string | null;
    fileSizeBytes: number | null; fileCategory: string | null; fileCreatedAt: string | null;
  }>();

  const currentItems = new Set<string>();
  if (report?.currentVersionId) {
    const itemRows = await database.prepare(`
      SELECT daily_report_id AS reportId FROM weekly_report_version_items
      WHERE weekly_version_id = ?
    `).bind(report.currentVersionId).all<{ reportId: string }>();
    itemRows.results.forEach((row) => currentItems.add(row.reportId));
  }

  const attendanceByDate = new Map(sources.map((source) => [source.date, source]));
  const lockStatuses = await Promise.all(sources
    .filter((source) => source.reportId)
    .map(async (source) => [source.reportId as string, await dailyLockReason(database, source.reportId)] as const));
  const lockReasons = new Map(lockStatuses);
  let required = 0;
  let saved = 0;
  let missing = 0;
  let open = 0;
  let eligible = 0;
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(weekStart, index);
    const source = attendanceByDate.get(date);
    if (!source) return { date, status: "NO_DTR" as const, required: false, saved: false, included: false, minutes: null };
    required += 1;
    const isEligible = source.attendanceStatus === "COMPLETE" && Boolean(source.timeOutAt);
    if (!isEligible) {
      open += 1;
      return {
        date,
        status: "OPEN" as const,
        required: true,
        saved: false,
        included: false,
        attendanceId: source.attendanceId,
        minutes: source.minutes,
        lockReason: null,
      };
    }
    eligible += 1;
    const savedEntry = isSaved(source);
    if (savedEntry) saved += 1;
    else missing += 1;
    return {
      date,
      status: savedEntry ? "SAVED" as const : "MISSING" as const,
      required: true,
      saved: savedEntry,
      included: savedEntry && Boolean(source.reportId && currentItems.has(source.reportId)),
      attendanceId: source.attendanceId,
      reportId: source.reportId,
      versionNo: source.versionNo,
      minutes: source.minutes,
      title: source.title,
      activities: source.activities,
      attachments: source.attachments.map((file) => fileDto({
        ...file,
        category: "DAILY_REPORT_ATTACHMENT",
      })),
      lockReason: source.reportId ? lockReasons.get(source.reportId) ?? null : null,
    };
  });

  const totalMinutes = sources.reduce((total, source) =>
    total + (isSaved(source) && typeof source.minutes === "number" ? source.minutes : 0), 0);
  return {
    membership,
    days,
    sourceFingerprint: fingerprintValue,
    summary: { required, saved, missing, open, eligible, totalMinutes, ready: required > 0 && missing === 0 && open === 0 },
    report: report ? {
      id: report.id,
      status: report.status,
      version: report.version,
      currentVersionId: report.currentVersionId,
      latestSubmittedVersionId: report.latestSubmittedVersionId,
      formatVersionId: report.currentFormatVersionId,
      feedback: report.feedback,
      generatedAt: report.generatedAt,
      currentSourceFingerprint: report.currentSourceFingerprint,
      file: report.generatedFileId && report.fileName && report.fileMimeType
        && report.fileSizeBytes !== null && report.fileCategory && report.fileCreatedAt
        ? fileDto({
          id: report.generatedFileId,
          originalName: report.fileName,
          mimeType: report.fileMimeType,
          sizeBytes: report.fileSizeBytes,
          category: report.fileCategory,
          createdAt: report.fileCreatedAt,
        })
        : null,
    } : null,
  };
}

async function dailyLockReason(database: D1Database, reportId: string | null): Promise<string | null> {
  if (!reportId) return null;
  const row = await database.prepare(`
    SELECT w.status
    FROM weekly_report_versions v
    INNER JOIN weekly_report_version_items i ON i.weekly_version_id = v.id
    INNER JOIN weekly_accomplishment_reports w ON w.id = v.weekly_report_id
    WHERE i.daily_report_id = ? AND v.id = w.latest_submitted_version_id
      AND v.review_status IN ('SUBMITTED', 'APPROVED')
    UNION ALL
    SELECT w.status
    FROM weekly_report_items i
    INNER JOIN weekly_accomplishment_reports w ON w.id = i.weekly_report_id
    WHERE i.daily_report_id = ? AND w.status IN ('SUBMITTED', 'APPROVED')
    LIMIT 1
  `).bind(reportId, reportId).first<{ status: string }>();
  if (row?.status === "SUBMITTED") return "This day is locked while its weekly report is awaiting review.";
  if (row?.status === "APPROVED") return "This day is locked because its weekly report was approved.";
  return null;
}

export async function getInternWeeklyReadiness(
  database: D1Database,
  actor: AuthenticatedActor,
  weekStart: string,
) {
  requireRole(actor, "INTERN");
  if (!validDate(weekStart) || !isMonday(weekStart)) {
    throw new RequestError(422, "VALIDATION_FAILED", "Choose a Monday to start the report week.", {
      weekStart: "Use a valid Monday date in YYYY-MM-DD format.",
    });
  }
  const membership = await getInternReportMembership(database, actor.userId, true);
  const readiness = await readinessForMembership(database, membership, weekStart);
  const missingDocumentFormats = await listMissingPublishedClassroomDocumentFormats(
    database,
    membership.classroomId,
    WEEKLY_FORMAT_TYPES,
  );
  return {
    weekStart,
    weekEnd: addDays(weekStart, 6),
    dueDay: membership.dueDay,
    dueDayName: DAY_NAMES[membership.dueDay - 1] ?? "Sunday",
    autoSubmitEnabled: Boolean(membership.autoSubmitEnabled),
    classroom: { id: membership.classroomId, name: membership.classroomName },
    days: readiness.days,
    summary: readiness.summary,
    missingDocumentFormats,
    sourceFingerprint: readiness.sourceFingerprint,
    report: readiness.report,
  };
}

export async function listInternWeeklyReports(
  database: D1Database,
  actor: AuthenticatedActor,
) {
  requireRole(actor, "INTERN");
  const membership = await getInternReportMembership(database, actor.userId, true).catch((error: unknown) => {
    if (error instanceof RequestError && error.status === 404) return null;
    throw error;
  });
  if (!membership) return { membershipId: null, classroom: null, reports: [] };
  const reports = await database.prepare(`
    SELECT w.id, w.week_start AS weekStart, w.week_end AS weekEnd,
      w.status, w.version, w.current_version_id AS currentVersionId,
      w.latest_submitted_version_id AS latestSubmittedVersionId,
      w.submitted_at AS submittedAt, w.feedback,
      w.generated_at AS generatedAt
    FROM weekly_accomplishment_reports w
    WHERE w.membership_id = ?
    ORDER BY w.week_start DESC, w.id DESC
    LIMIT 100
  `).bind(membership.id).all<{
    id: string; weekStart: string; weekEnd: string; status: string; version: number;
    currentVersionId: string | null; latestSubmittedVersionId: string | null;
    submittedAt: string | null; feedback: string | null; generatedAt: string;
  }>();
  const history = await Promise.all(reports.results.map(async (report) => {
    const versions = await database.prepare(`
      SELECT v.id, v.version_no AS versionNo, v.generation_state AS generationState,
        v.generated_file_id AS generatedFileId, v.pdf_checksum AS pdfChecksum,
        v.generated_at AS generatedAt, v.submitted_at AS submittedAt,
        v.review_status AS reviewStatus, v.feedback, f.original_name AS fileName,
        f.mime_type AS mimeType, f.size_bytes AS sizeBytes, f.category, f.created_at AS fileCreatedAt
      FROM weekly_report_versions v
      INNER JOIN file_assets f ON f.id = v.generated_file_id
      WHERE v.weekly_report_id = ? AND v.membership_id = ?
      ORDER BY v.version_no DESC
    `).bind(report.id, membership.id).all<{
      id: string; versionNo: number; generationState: string; generatedFileId: string;
      pdfChecksum: string; generatedAt: string; submittedAt: string | null;
      reviewStatus: string | null; feedback: string | null; fileName: string;
      mimeType: string; sizeBytes: number; category: string; fileCreatedAt: string;
    }>();
    return {
      ...report,
      versions: versions.results.map((version) => ({
        ...version,
        file: fileDto({
          id: version.generatedFileId,
          originalName: version.fileName,
          mimeType: version.mimeType,
          sizeBytes: version.sizeBytes,
          category: version.category,
          createdAt: version.fileCreatedAt,
        }),
      })),
    };
  }));
  return {
    membershipId: membership.id,
    classroom: { id: membership.classroomId, name: membership.classroomName },
    reports: history,
  };
}

export async function getInternWeeklyReport(
  database: D1Database,
  actor: AuthenticatedActor,
  reportId: string,
) {
  requireRole(actor, "INTERN");
  const membership = await getInternReportMembership(database, actor.userId, false);
  const report = await database.prepare(`
    SELECT id, week_start AS weekStart, week_end AS weekEnd, status, version,
      current_version_id AS currentVersionId, latest_submitted_version_id AS latestSubmittedVersionId,
      submitted_at AS submittedAt, feedback, generated_at AS generatedAt
    FROM weekly_accomplishment_reports
    WHERE id = ? AND membership_id = ? LIMIT 1
  `).bind(reportId, membership.id).first();
  if (!report) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  const reportList = await listInternWeeklyReports(database, actor);
  const detail = reportList.reports.find((item) => item.id === reportId);
  if (!detail) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  return detail;
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const copy = Uint8Array.from(bytes);
  const digest = await crypto.subtle.digest("SHA-256", copy.buffer as ArrayBuffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function renderWeeklyPdf(
  environment: WeeklyEnvironment,
  membership: InternReportMembership,
  weekStart: string,
  sources: AttendanceSnapshot[],
) {
  const formatRow = await environment.DB.prepare(`
    SELECT v.id AS versionId, v.layout_json AS layoutJson
    FROM document_formats f
    INNER JOIN document_format_versions v ON v.id = f.published_version_id
    WHERE f.classroom_id = ? AND f.type = 'WEEKLY_ACCOMPLISHMENT' AND v.state = 'PUBLISHED'
    LIMIT 1
  `).bind(membership.classroomId).first<{ versionId: string; layoutJson: string }>();
  if (!formatRow) {
    throw new RequestError(
      409,
      "DOCUMENT_FORMATS_NOT_PUBLISHED",
      "Your instructor must publish the Weekly Accomplishment Report format in Classroom Settings before you can generate or submit a weekly report.",
    );
  }
  const formatVersionId = formatRow.versionId;
  const layout = validateDocumentLayout("WEEKLY_ACCOMPLISHMENT", JSON.parse(formatRow.layoutJson));
  const eligible = sources.filter(isSaved);
  const totalMinutes = eligible.reduce((total, row) => total + (row.minutes ?? 0), 0);
  const imageAttachments = eligible.flatMap((row) => row.attachments)
    .filter((attachment) => attachment.mimeType.startsWith("image/"));
  const eligibleAttendanceIds = new Set(eligible.map((row) => row.attendanceId));
  if (imageAttachments.some((attachment) => !["image/png", "image/jpeg"].includes(attachment.mimeType))) {
    throw weeklyError("UNSUPPORTED_WEEKLY_IMAGE_FORMAT", "Convert attached images to PNG or JPEG before generating the weekly PDF.", 415);
  }
  if (imageAttachments.reduce((total, attachment) => total + attachment.sizeBytes, 0) > MAX_WEEKLY_INLINE_IMAGE_BYTES) {
    throw weeklyError("WEEKLY_IMAGE_LIMIT_EXCEEDED", "Attached images exceed the 10 MB PDF limit. Remove some images and generate the PDF again.", 413);
  }
  const inlineImages = new Map<string, DocumentInlineImage>();
  const driveTokens: DriveTokenCache = new Map();
  for (const attachment of imageAttachments) {
    if (
      attachment.category !== "DAILY_REPORT_ATTACHMENT"
      || attachment.ownerUserId !== membership.internUserId
      || !eligibleAttendanceIds.has(attachment.parentId ?? "")
      || attachment.scanStatus === "DELETE_PENDING"
    ) {
      throw weeklyError("WEEKLY_ATTACHMENT_UNAVAILABLE", "An attached image could not be verified.", 503);
    }
    const object = isDriveKey(attachment.storageKey)
      ? await readDriveImage(environment, attachment.storageKey, attachment.ownerUserId, attachment.mimeType, attachment.sizeBytes, attachment.checksum, driveTokens)
      : await environment.FILES.get(attachment.storageKey);
    if (
      !object
      || object.size !== attachment.sizeBytes
      || object.customMetadata?.ownerUserId !== attachment.ownerUserId
      || object.customMetadata?.checksum !== attachment.checksum
      || object.httpMetadata?.contentType !== attachment.mimeType
    ) {
      throw weeklyError("WEEKLY_ATTACHMENT_UNAVAILABLE", "An attached image could not be verified.", 503);
    }
    const bytes = new Uint8Array(await object.arrayBuffer());
    if (await sha256(bytes) !== attachment.checksum) {
      throw weeklyError("WEEKLY_ATTACHMENT_UNAVAILABLE", "An attached image could not be verified.", 503);
    }
    inlineImages.set(attachment.id, { id: attachment.id, mimeType: attachment.mimeType, bytes });
  }
  const data: DocumentRenderData = {
    fields: {
      "intern.fullName": `${membership.internFirstName} ${membership.internLastName}`,
      "intern.internCode": membership.internCode,
      "intern.companyName": membership.companyName ?? "",
      "instructor.fullName": `${membership.instructorFirstName} ${membership.instructorLastName}`,
      "classroom.name": membership.classroomName,
      "week.start": weekStart,
      "week.end": addDays(weekStart, 6),
      "week.label": `${weekStart} – ${addDays(weekStart, 6)}`,
      "totals.hours": (totalMinutes / 60).toFixed(2),
      "totals.minutes": String(totalMinutes),
      "signature.internLabel": `${membership.internFirstName} ${membership.internLastName}`,
      "signature.instructorLabel": `${membership.instructorFirstName} ${membership.instructorLastName}`,
    },
    repeats: {
      "weekly.days": eligible.map((row) => ({
        "day.date": row.date,
        "day.title": row.title ?? "",
        "day.activities": row.activities ?? "",
        "day.hours": ((row.minutes ?? 0) / 60).toFixed(2),
        "day.attachmentNames": row.attachments
          .filter((file) => !inlineImages.has(file.id))
          .map((file) => file.originalName)
          .join(", "),
        "day.attachmentImages": row.attachments
          .map((file) => inlineImages.get(file.id))
          .filter((image): image is DocumentInlineImage => Boolean(image)),
      })),
    },
  };
  if (inlineImages.size && !layout.blocks.some(block => block.type === "table" && block.repeat === "weekly.days" && block.columns.some(column => column.field === "day.attachmentNames"))) {
    layout.blocks.push({type:"table", repeat:"weekly.days", columns:[{header:"Date",field:"day.date"},{header:"Daily images",field:"day.attachmentNames"}]});
  }
  const pdf = await renderDocumentPdf(layout, data, async (assetId) => {
    const row = await environment.DB.prepare(`
      SELECT owner_user_id AS ownerUserId, storage_key AS storageKey,
        mime_type AS mimeType, size_bytes AS sizeBytes, checksum
      FROM file_assets WHERE id = ? AND parent_id = ? AND category = 'DOCUMENT_FORMAT_LOGO'
        AND scan_status <> 'DELETE_PENDING' LIMIT 1
    `).bind(assetId, membership.classroomId).first<{
      ownerUserId: string; storageKey: string; mimeType: string; sizeBytes: number; checksum: string;
    }>();
    if (!row) throw weeklyError("INVALID_DOCUMENT_ASSET", "The published weekly format references a missing logo.", 503);
    const object = await environment.FILES.get(row.storageKey);
    if (
      !object
      || object.size !== row.sizeBytes
      || object.customMetadata?.ownerUserId !== row.ownerUserId
      || object.customMetadata?.checksum !== row.checksum
      || object.httpMetadata?.contentType !== row.mimeType
    ) {
      throw weeklyError("DOCUMENT_ASSET_UNAVAILABLE", "A document logo could not be verified.", 503);
    }
    const bytes = new Uint8Array(await object.arrayBuffer());
    if (await sha256(bytes) !== row.checksum) {
      throw weeklyError("DOCUMENT_ASSET_UNAVAILABLE", "A document logo could not be verified.", 503);
    }
    return { mimeType: row.mimeType, bytes };
  });
  return { pdf, formatVersionId };
}

async function existingVersionByIdempotency(
  database: D1Database,
  membershipId: string,
  weekStart: string,
  idempotencyKey: string,
) {
  return database.prepare(`
    SELECT w.id AS reportId, v.id AS versionId, v.version_no AS versionNo,
      w.version AS expectedVersion, v.generated_file_id AS fileId,
      v.pdf_checksum AS checksum, v.source_fingerprint AS sourceFingerprint,
      v.generated_at AS generatedAt
    FROM weekly_report_versions v
    INNER JOIN weekly_accomplishment_reports w ON w.id = v.weekly_report_id
    WHERE w.membership_id = ? AND w.week_start = ? AND v.idempotency_key = ?
    LIMIT 1
  `).bind(membershipId, weekStart, idempotencyKey).first<{
    reportId: string; versionId: string; versionNo: number; expectedVersion: number;
    fileId: string; checksum: string; sourceFingerprint: string | null; generatedAt: string;
  }>();
}

export async function generateInternWeeklyReport(
  environment: WeeklyEnvironment,
  actor: AuthenticatedActor,
  input: {
    weekStart: string;
    expectedVersion: number;
    expectedSourceFingerprint: string;
    idempotencyKey: string;
  },
  requestId?: string,
) {
  requireRole(actor, "INTERN");
  if (!validDate(input.weekStart) || !isMonday(input.weekStart)) {
    throw new RequestError(422, "VALIDATION_FAILED", "Choose a Monday to start the report week.", {
      weekStart: "Use a valid Monday date in YYYY-MM-DD format.",
    });
  }
  if (!input.idempotencyKey.trim() || input.idempotencyKey.length > 128) {
    throw new RequestError(422, "VALIDATION_FAILED", "Please retry generating the report.", {
      idempotencyKey: "A generation request key is required.",
    });
  }
  const membership = await getInternReportMembership(environment.DB, actor.userId, true);
  const existing = await existingVersionByIdempotency(environment.DB, membership.id, input.weekStart, input.idempotencyKey);
  if (existing) {
    return {
      reportId: existing.reportId,
      versionId: existing.versionId,
      versionNo: existing.versionNo,
      expectedVersion: existing.expectedVersion,
      generatedFileId: existing.fileId,
      checksum: existing.checksum,
      sourceFingerprint: existing.sourceFingerprint,
      generatedAt: existing.generatedAt,
      idempotentReplay: true,
    };
  }
  await requirePublishedClassroomDocumentFormats(
    environment.DB,
    membership.classroomId,
    WEEKLY_FORMAT_TYPES,
  );
  const state = await readinessForMembership(environment.DB, membership, input.weekStart);
  if (!state.summary.ready) {
    if (state.summary.required === 0) throw weeklyError("NO_ELIGIBLE_DAYS", "This week has no DTR dates to report.");
    if (state.summary.open > 0) throw weeklyError("WEEK_HAS_OPEN_DTR", "Close every DTR in this week before generating the report.");
    throw weeklyError("WEEK_HAS_MISSING_DAILY_REPORTS", "Save an accomplishment for each completed DTR before generating the report.");
  }
  if (state.sourceFingerprint !== input.expectedSourceFingerprint) {
    throw weeklyError("WEEK_SOURCE_STALE", "Daily accomplishments changed. Refresh readiness before generating the report.");
  }
  const currentVersion = state.report?.version ?? 0;
  if (currentVersion !== input.expectedVersion) {
    throw weeklyError("WEEKLY_REPORT_VERSION_CONFLICT", "The weekly report changed. Reload it before generating again.");
  }
  if (state.report && !["GENERATED", "NEEDS_REVISION"].includes(state.report.status)) {
    throw weeklyError("WEEKLY_REPORT_LOCKED", "This weekly report is already submitted or approved.");
  }
  const savedDays = state.days.filter((day) => day.saved);
  const firstEntryDate = savedDays[0]?.date;
  const lastEntryDate = savedDays[savedDays.length - 1]?.date;
  if (!firstEntryDate || !lastEntryDate) {
    throw weeklyError("WEEK_HAS_MISSING_DAILY_REPORTS", "Save an accomplishment for each completed DTR before generating the report.");
  }
  const fileName = formatAccomplishmentPdfFileName(firstEntryDate, lastEntryDate);

  const { pdf, formatVersionId } = await renderWeeklyPdf(environment, membership, input.weekStart, await sourceSnapshot(environment.DB, membership.id, input.weekStart));
  const afterRenderFingerprint = await fingerprint(await sourceSnapshot(environment.DB, membership.id, input.weekStart));
  if (afterRenderFingerprint !== input.expectedSourceFingerprint) {
    throw weeklyError("WEEK_SOURCE_STALE", "Daily accomplishments changed while the PDF was being generated. Refresh and retry.");
  }

  const generatedAt = new Date().toISOString();
  const reportId = state.report?.id ?? makeId();
  const versionId = makeId();
  const fileId = makeId();
  const versionNo = input.expectedVersion + 1;
  const checksum = await sha256(pdf);
  const storageKey = `weekly-reports/${membership.id}/${input.weekStart}/${versionId}.pdf`;
  try {
    await environment.FILES.put(storageKey, pdf, {
      httpMetadata: {
        contentType: "application/pdf",
        contentDisposition: `attachment; filename="${fileName}"`,
      },
      customMetadata: {
        ownerUserId: actor.userId,
        checksum,
        category: "GENERATED_PDF",
        parentId: membership.id,
        reportId,
        versionId,
      },
    });
    const snapshot = await sourceSnapshot(environment.DB, membership.id, input.weekStart);
    const snapshotFingerprint = await fingerprint(snapshot);
    if (snapshotFingerprint !== input.expectedSourceFingerprint) {
      throw weeklyError("WEEK_SOURCE_STALE", "Daily accomplishments changed while the PDF was being saved. Refresh and retry.");
    }
    const snapshotJson = sourceJson(snapshot);

    const statements = [
      environment.DB.prepare(`
        INSERT INTO file_assets (
          id, owner_user_id, storage_key, parent_id, original_name, mime_type,
          size_bytes, checksum, category, scan_status, created_at
        ) VALUES (?, ?, ?, ?, ?, 'application/pdf', ?, ?, 'GENERATED_PDF', 'CLEAN', ?)
      `).bind(fileId, actor.userId, storageKey, membership.id, fileName, pdf.byteLength, checksum, generatedAt),
      environment.DB.prepare(`
        INSERT INTO weekly_accomplishment_reports (
          id, membership_id, week_start, week_end, generated_file_id, status,
          submitted_at, reviewed_by, feedback, generated_at, reviewed_at,
          current_version_id, latest_submitted_version_id, version
        )
        SELECT ?, ?, ?, ?, ?, 'GENERATED', NULL, NULL, NULL, ?, NULL, NULL, NULL, 0
        WHERE EXISTS (SELECT 1 FROM file_assets WHERE id = ?)
        ON CONFLICT(membership_id, week_start) DO NOTHING
      `).bind(reportId, membership.id, input.weekStart, addDays(input.weekStart, 6), fileId, generatedAt, fileId),
      sourceGuardStatement(
        environment.DB,
        reportId,
        membership.id,
        input.weekStart,
        input.expectedVersion,
        snapshotJson,
        snapshot.length,
      ),
      environment.DB.prepare(`
        INSERT INTO weekly_report_versions (
          id, weekly_report_id, membership_id, version_no, generation_state,
          generated_file_id, format_version_id, renderer_version, source_fingerprint,
          snapshot_identity_json, pdf_checksum, generated_at, submitted_at,
          review_status, reviewed_by, reviewed_at, feedback, idempotency_key, submit_idempotency_key
        )
        SELECT ?, w.id, w.membership_id, ?, 'READY', ?, ?, ?, ?, ?, ?, ?, NULL,
          NULL, NULL, NULL, NULL, ?, NULL
        FROM weekly_accomplishment_reports w
        WHERE w.id = ? AND w.membership_id = ? AND w.version = ?
          AND w.status IN ('GENERATED', 'NEEDS_REVISION')
          AND changes() = 1
          AND NOT EXISTS (
            SELECT 1 FROM weekly_report_versions prior
            WHERE prior.weekly_report_id = w.id AND prior.idempotency_key = ?
          )
      `).bind(
        versionId, versionNo, fileId, formatVersionId, RENDERER_VERSION,
        input.expectedSourceFingerprint,
        JSON.stringify({
          intern: { userId: actor.userId, firstName: membership.internFirstName, lastName: membership.internLastName, internCode: membership.internCode, companyName: membership.companyName },
          classroom: { id: membership.classroomId, name: membership.classroomName },
          instructor: { userId: membership.instructorUserId, firstName: membership.instructorFirstName, lastName: membership.instructorLastName },
          weekStart: input.weekStart,
          weekEnd: addDays(input.weekStart, 6),
        }),
        checksum, generatedAt, input.idempotencyKey, reportId, membership.id, input.expectedVersion, input.idempotencyKey,
      ),
      environment.DB.prepare(`
        UPDATE weekly_accomplishment_reports
        SET status = 'GENERATED', generated_file_id = ?, generated_at = ?,
          current_version_id = ?, version = version + 1
        WHERE id = ? AND membership_id = ? AND version = ?
          AND status IN ('GENERATED', 'NEEDS_REVISION')
          AND EXISTS (SELECT 1 FROM weekly_report_versions WHERE id = ? AND weekly_report_id = ?)
      `).bind(fileId, generatedAt, versionId, reportId, membership.id, input.expectedVersion, versionId, reportId),
      ...snapshot.filter(isSaved).map((row) => environment.DB.prepare(`
        INSERT INTO weekly_report_version_items (
          weekly_version_id, membership_id, daily_report_id, daily_version_no,
          attendance_id, attendance_date, effective_minutes, snapshot_title,
          snapshot_activities, attachment_manifest_json
        )
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM weekly_report_versions WHERE id = ?)
      `).bind(
        versionId, membership.id, row.reportId, row.versionNo,
        row.attendanceId, row.date, row.minutes, row.title, row.activities,
        JSON.stringify(row.attachments.map(({ id, originalName, mimeType, sizeBytes, checksum, createdAt }) => ({
          id, originalName, mimeType, sizeBytes, checksum, createdAt,
        }))), versionId,
      )),
      environment.DB.prepare(`
        INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
        SELECT ?, ?, 'WEEKLY_REPORT_GENERATED', 'WEEKLY_REPORT', ?, ?, NULL, ?
        WHERE EXISTS (SELECT 1 FROM weekly_report_versions WHERE id = ?)
      `).bind(makeId(), actor.userId, reportId, JSON.stringify({
        membershipId: membership.id,
        weekStart: input.weekStart,
        versionNo,
        formatVersionId,
        checksum,
        requestId: requestId ?? null,
      }), generatedAt, versionId),
    ];
    const results = await environment.DB.batch(statements);
    if (results[2]?.meta.changes !== 1 || results[3]?.meta.changes !== 1 || results[4]?.meta.changes !== 1) {
      throw weeklyError("WEEKLY_REPORT_VERSION_CONFLICT", "The weekly report changed while the PDF was being generated. Refresh and retry.");
    }
    return {
      reportId,
      versionId,
      versionNo,
      expectedVersion: versionNo,
      generatedFileId: fileId,
      checksum,
      sourceFingerprint: input.expectedSourceFingerprint,
      generatedAt,
      idempotentReplay: false,
    };
  } catch (error) {
    const versionExists = await environment.DB.prepare(`
      SELECT id FROM weekly_report_versions WHERE id = ? LIMIT 1
    `).bind(versionId).first<{ id: string }>().catch(() => null);
    if (!versionExists) {
      await environment.FILES.delete(storageKey).catch((cleanupError) => {
        console.error(JSON.stringify({ event: "weekly_pdf_orphan_cleanup_failed", reportId, versionId, errorType: cleanupError instanceof Error ? cleanupError.name : "unknown" }));
      });
      await environment.DB.prepare(`
        DELETE FROM file_assets WHERE id = ?
          AND NOT EXISTS (SELECT 1 FROM weekly_report_versions WHERE generated_file_id = ?)
      `).bind(fileId, fileId).run().catch((cleanupError) => {
        console.error(JSON.stringify({ event: "weekly_pdf_record_cleanup_failed", reportId, versionId, errorType: cleanupError instanceof Error ? cleanupError.name : "unknown" }));
      });
      await environment.DB.prepare(`
        DELETE FROM weekly_accomplishment_reports
        WHERE id = ? AND membership_id = ? AND generated_file_id = ?
          AND version = 0 AND current_version_id IS NULL
          AND NOT EXISTS (SELECT 1 FROM weekly_report_versions WHERE weekly_report_id = ?)
      `).bind(reportId, membership.id, fileId, reportId).run().catch((cleanupError) => {
        console.error(JSON.stringify({ event: "weekly_report_record_cleanup_failed", reportId, versionId, errorType: cleanupError instanceof Error ? cleanupError.name : "unknown" }));
      });
    }
    throw error;
  }
}

export async function queueInternWeeklyReportGeneration(
  database: D1Database,
  actor: AuthenticatedActor,
  input: {
    weekStart: string;
    expectedVersion: number;
    expectedSourceFingerprint: string;
    idempotencyKey: string;
  },
) {
  requireRole(actor, "INTERN");
  if (!validDate(input.weekStart) || !isMonday(input.weekStart)) {
    throw new RequestError(422, "VALIDATION_FAILED", "Choose a Monday to start the report week.", {
      weekStart: "Use a valid Monday date in YYYY-MM-DD format.",
    });
  }
  if (!input.idempotencyKey.trim() || input.idempotencyKey.length > 128) {
    throw new RequestError(422, "VALIDATION_FAILED", "Please retry generating the report.", {
      idempotencyKey: "A generation request key is required.",
    });
  }
  const membership = await getInternReportMembership(database, actor.userId, true);
  await requirePublishedClassroomDocumentFormats(database, membership.classroomId, WEEKLY_FORMAT_TYPES);
  const state = await readinessForMembership(database, membership, input.weekStart);
  if (!state.summary.ready) {
    if (state.summary.required === 0) throw weeklyError("NO_ELIGIBLE_DAYS", "This week has no DTR dates to report.");
    if (state.summary.open > 0) throw weeklyError("WEEK_HAS_OPEN_DTR", "Close every DTR in this week before generating the report.");
    throw weeklyError("WEEK_HAS_MISSING_DAILY_REPORTS", "Save an accomplishment for each completed DTR before generating the report.");
  }
  if (state.sourceFingerprint !== input.expectedSourceFingerprint) {
    throw weeklyError("WEEK_SOURCE_STALE", "Daily accomplishments changed. Refresh readiness before generating the report.");
  }
  if ((state.report?.version ?? 0) !== input.expectedVersion) {
    throw weeklyError("WEEKLY_REPORT_VERSION_CONFLICT", "The weekly report changed. Reload it before generating again.");
  }
  if (state.report && !["GENERATED", "NEEDS_REVISION"].includes(state.report.status)) {
    throw weeklyError("WEEKLY_REPORT_LOCKED", "This weekly report is already submitted or approved.");
  }
  const existing = await database.prepare(`
    SELECT id, state, weekly_report_id AS reportId, weekly_version_id AS versionId,
      failure_code AS failureCode, updated_at AS updatedAt
    FROM report_generation_jobs
    WHERE membership_id = ? AND week_start = ? AND idempotency_key = ?
    LIMIT 1
  `).bind(membership.id, input.weekStart, input.idempotencyKey).first<{
    id: string; state: string; reportId: string | null; versionId: string | null;
    failureCode: string | null; updatedAt: string;
  }>();
  if (existing) {
    if (existing.state === "QUEUED" || existing.state === "RUNNING") {
      const now = new Date().toISOString();
      await database.prepare(`
        INSERT INTO weekly_report_generation_outbox (
          id, job_id, state, attempts, next_attempt_at, lease_token,
          lease_expires_at, created_at, updated_at
        )
        SELECT ?, id, 'PENDING', 0, ?, NULL, NULL, ?, ?
        FROM report_generation_jobs
        WHERE id = ? AND state IN ('QUEUED', 'RUNNING')
        ON CONFLICT(job_id) DO NOTHING
      `).bind(makeId(), now, now, now, existing.id).run();
    }
    return { jobId: existing.id, state: existing.state };
  }

  const now = new Date().toISOString();
  const jobId = makeId();
  await database.batch([
    database.prepare(`
      INSERT INTO report_generation_jobs (
        id, membership_id, week_start, idempotency_key, source_fingerprint,
        request_snapshot_json, state, attempts, next_attempt_at, lease_token,
        lease_expires_at, weekly_report_id, weekly_version_id, failure_code,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'QUEUED', 0, ?, NULL, NULL, NULL, NULL, NULL, ?, ?)
      ON CONFLICT(membership_id, week_start, idempotency_key) DO NOTHING
    `).bind(
      jobId, membership.id, input.weekStart, input.idempotencyKey,
      input.expectedSourceFingerprint,
      JSON.stringify({
        expectedVersion: input.expectedVersion,
        expectedSourceFingerprint: input.expectedSourceFingerprint,
      }),
      now, now, now,
    ),
    database.prepare(`
      INSERT INTO weekly_report_generation_outbox (
        id, job_id, state, attempts, next_attempt_at, lease_token,
        lease_expires_at, created_at, updated_at
      )
      SELECT ?, id, 'PENDING', 0, ?, NULL, NULL, ?, ?
      FROM report_generation_jobs
      WHERE membership_id = ? AND week_start = ? AND idempotency_key = ?
      ON CONFLICT(job_id) DO NOTHING
    `).bind(makeId(), now, now, now, membership.id, input.weekStart, input.idempotencyKey),
  ]);
  const job = await database.prepare(`
    SELECT id, state, weekly_report_id AS reportId, weekly_version_id AS versionId
    FROM report_generation_jobs
    WHERE membership_id = ? AND week_start = ? AND idempotency_key = ?
    LIMIT 1
  `).bind(membership.id, input.weekStart, input.idempotencyKey).first<{
    id: string; state: string; reportId: string | null; versionId: string | null;
  }>();
  if (!job) throw weeklyError("GENERATION_JOB_UNAVAILABLE", "The PDF generation request could not be queued.", 503);
  return { jobId: job.id, state: job.state };
}

export async function getInternWeeklyReportGenerationJob(
  database: D1Database,
  actor: AuthenticatedActor,
  jobId: string,
) {
  requireRole(actor, "INTERN");
  const job = await database.prepare(`
    SELECT j.id, j.week_start AS weekStart, j.state, j.weekly_report_id AS reportId,
      j.weekly_version_id AS versionId, j.failure_code AS failureCode, j.updated_at AS updatedAt
    FROM report_generation_jobs j
    INNER JOIN classroom_memberships cm ON cm.id = j.membership_id
    WHERE j.id = ? AND cm.intern_user_id = ?
    LIMIT 1
  `).bind(jobId, actor.userId).first<{
    id: string; weekStart: string; state: string; reportId: string | null;
    versionId: string | null; failureCode: string | null; updatedAt: string;
  }>();
  if (!job) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  return {
    jobId: job.id,
    weekStart: job.weekStart,
    state: job.state,
    reportId: job.state === "READY" ? job.reportId : null,
    versionId: job.state === "READY" ? job.versionId : null,
    failureCode: job.failureCode,
    updatedAt: job.updatedAt,
  };
}

export async function submitInternWeeklyReport(
  environment: WeeklyEnvironment,
  actor: AuthenticatedActor,
  reportId: string,
  input: { versionId: string; expectedVersion: number; idempotencyKey: string },
  requestId?: string,
) {
  const database = environment.DB;
  requireRole(actor, "INTERN");
  const membership = await getInternReportMembership(database, actor.userId, false);
  const replay = await database.prepare(`
    SELECT id, version_no AS versionNo, review_status AS reviewStatus, submitted_at AS submittedAt
    FROM weekly_report_versions
    WHERE weekly_report_id = ? AND membership_id = ? AND id = ? AND submit_idempotency_key = ?
    LIMIT 1
  `).bind(reportId, membership.id, input.versionId, input.idempotencyKey).first<{
    id: string; versionNo: number; reviewStatus: string | null; submittedAt: string | null;
  }>();
  if (replay?.reviewStatus === "SUBMITTED") {
    return { reportId, versionId: replay.id, versionNo: replay.versionNo, status: "SUBMITTED", submittedAt: replay.submittedAt, idempotentReplay: true };
  }
  if (!await hasActiveDriveConnection(environment, actor.userId)) {
    throw weeklyError("DRIVE_CONNECTION_REQUIRED", "Connect Google Drive before submitting this weekly report.");
  }

  const active = await getInternReportMembership(database, actor.userId, true);
  if (active.id !== membership.id) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  const current = await database.prepare(`
    SELECT w.version, w.status, w.week_start AS weekStart,
      w.current_version_id AS currentVersionId,
      v.format_version_id AS formatVersionId,
      v.source_fingerprint AS sourceFingerprint, v.review_status AS reviewStatus,
      v.generation_state AS generationState, v.version_no AS versionNo
    FROM weekly_accomplishment_reports w
    INNER JOIN weekly_report_versions v ON v.id = w.current_version_id
    WHERE w.id = ? AND w.membership_id = ? AND v.id = ?
    LIMIT 1
  `).bind(reportId, membership.id, input.versionId).first<{
    version: number; status: string; weekStart: string; currentVersionId: string; formatVersionId: string | null;
    sourceFingerprint: string | null;
    reviewStatus: string | null; generationState: string; versionNo: number;
  }>();
  if (!current) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  if (current.version !== input.expectedVersion) throw weeklyError("WEEKLY_REPORT_VERSION_CONFLICT", "The weekly report changed. Reload it before submitting.");
  if (!["GENERATED", "NEEDS_REVISION"].includes(current.status)) throw weeklyError("WEEKLY_REPORT_LOCKED", "This report cannot be submitted in its current state.");
  if (current.generationState !== "READY" || current.reviewStatus !== null) throw weeklyError("WEEKLY_REPORT_VERSION_INVALID", "This PDF version cannot be submitted.");
  await requirePublishedClassroomDocumentFormats(database, membership.classroomId, WEEKLY_FORMAT_TYPES);
  if (!current.formatVersionId) {
    throw weeklyError(
      "DOCUMENT_FORMATS_NOT_PUBLISHED",
      "This report was generated before the required formats were published. Generate a new version before submitting.",
    );
  }

  const snapshot = await sourceSnapshot(database, membership.id, current.weekStart);
  if (await fingerprint(snapshot) !== current.sourceFingerprint) throw weeklyError("WEEK_SOURCE_STALE", "Daily accomplishments changed after this PDF was generated. Generate a new version.");
  const driveTokens: DriveTokenCache = new Map();
  for (const day of snapshot.filter(isSaved)) {
    for (const file of day.attachments.filter(file => isDriveKey(file.storageKey))) {
      if (file.ownerUserId !== actor.userId || file.parentId !== day.attendanceId || file.category !== "DAILY_REPORT_ATTACHMENT") {
        throw weeklyError("WEEKLY_ATTACHMENT_UNAVAILABLE", "A daily image could not be verified.");
      }
      try {
        await readDriveImage(environment, file.storageKey, actor.userId, file.mimeType, file.sizeBytes, file.checksum, driveTokens);
      } catch (error) {
        if (error instanceof RequestError) throw new RequestError(error.status, error.code, day.date + " (" + file.originalName + "): " + error.message);
        throw error;
      }
    }
  }
  await getInternWeeklyReportPdf(environment, actor, reportId, input.versionId);
  const timestamp = new Date().toISOString();
  const version = await database.prepare(`
    SELECT version_no AS versionNo FROM weekly_report_versions WHERE id = ? AND weekly_report_id = ?
  `).bind(input.versionId, reportId).first<{ versionNo: number }>();
  const results = await database.batch([
    sourceGuardStatement(database, reportId, membership.id, current.weekStart, input.expectedVersion, sourceJson(snapshot), snapshot.length),
    database.prepare(`
      UPDATE weekly_accomplishment_reports
      SET status = 'SUBMITTED', submitted_at = ?, latest_submitted_version_id = ?,
        reviewed_by = NULL, reviewed_at = NULL, feedback = NULL, version = version + 1
      WHERE changes() = 1 AND id = ? AND membership_id = ? AND version = ? AND current_version_id = ?
        AND status IN ('GENERATED', 'NEEDS_REVISION')
        AND EXISTS (SELECT 1 FROM weekly_report_versions WHERE id = ? AND review_status IS NULL AND generation_state = 'READY')
    `).bind(timestamp, input.versionId, reportId, membership.id, input.expectedVersion, input.versionId, input.versionId),
    database.prepare(`
      UPDATE weekly_report_versions
      SET submitted_at = ?, review_status = 'SUBMITTED', submit_idempotency_key = ?
      WHERE id = ? AND weekly_report_id = ? AND review_status IS NULL
        AND EXISTS (SELECT 1 FROM weekly_accomplishment_reports WHERE id = ? AND latest_submitted_version_id = ? AND version = ?)
    `).bind(timestamp, input.idempotencyKey, input.versionId, reportId, reportId, input.versionId, input.expectedVersion + 1),
    database.prepare(`
      INSERT INTO notifications (id, user_id, type, title, body, target_url, read_at, created_at)
      SELECT ?, c.instructor_user_id, 'WEEKLY_REPORT_SUBMITTED', 'Weekly report submitted',
        'An intern submitted a weekly accomplishment report for review.',
        '/instructor/accomplishments', NULL, ?
      FROM classroom_memberships cm
      INNER JOIN classrooms c ON c.id = cm.classroom_id
      WHERE cm.id = ? AND changes() = 1
        AND EXISTS (SELECT 1 FROM weekly_report_versions WHERE id = ? AND review_status = 'SUBMITTED')
    `).bind(makeId(), timestamp, membership.id, input.versionId),
    database.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
      SELECT ?, ?, 'WEEKLY_REPORT_SUBMITTED', 'WEEKLY_REPORT', ?, ?, NULL, ?
      WHERE changes() = 1
        AND EXISTS (SELECT 1 FROM weekly_report_versions WHERE id = ? AND review_status = 'SUBMITTED')
    `).bind(makeId(), actor.userId, reportId, JSON.stringify({
      membershipId: membership.id,
      versionId: input.versionId,
      versionNo: version?.versionNo ?? null,
      requestId: requestId ?? null,
    }), timestamp, input.versionId),
  ]);
  if (results[1]?.meta.changes !== 1 || results[2]?.meta.changes !== 1) {
    throw weeklyError("WEEKLY_REPORT_VERSION_CONFLICT", "The weekly report changed before submission. Refresh and try again.");
  }
  return {
    reportId,
    versionId: input.versionId,
    versionNo: version?.versionNo ?? null,
    status: "SUBMITTED",
    submittedAt: timestamp,
    idempotentReplay: false,
  };
}

export async function getInternWeeklyReportPdf(
  environment: WeeklyEnvironment,
  actor: AuthenticatedActor,
  reportId: string,
  versionId: string,
) {
  requireRole(actor, "INTERN");
  const membership = await getInternReportMembership(environment.DB, actor.userId, false);
  const version = await environment.DB.prepare(`
    SELECT v.generated_file_id AS fileId, f.storage_key AS storageKey,
      f.original_name AS originalName, f.mime_type AS mimeType,
      f.checksum, v.pdf_checksum AS pdfChecksum
    FROM weekly_report_versions v
    INNER JOIN file_assets f ON f.id = v.generated_file_id
    WHERE v.id = ? AND v.weekly_report_id = ? AND v.membership_id = ?
    LIMIT 1
  `).bind(versionId, reportId, membership.id).first<{
    fileId: string; storageKey: string; originalName: string; mimeType: string;
    checksum: string; pdfChecksum: string;
  }>();
  if (!version) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  if (version.mimeType !== "application/pdf" || version.checksum !== version.pdfChecksum) {
    throw weeklyError("WEEKLY_PDF_UNAVAILABLE", "The saved PDF could not be verified.", 503);
  }
  const object = await environment.FILES.get(version.storageKey);
  if (!object || object.customMetadata?.checksum !== version.pdfChecksum) {
    throw weeklyError("WEEKLY_PDF_UNAVAILABLE", "The saved PDF is unavailable. Please try again.", 503);
  }
  const body = new Uint8Array(await object.arrayBuffer());
  if (await sha256(body) !== version.pdfChecksum) {
    throw weeklyError("WEEKLY_PDF_UNAVAILABLE", "The saved PDF could not be verified. Please try again.", 503);
  }
  const verified = new Uint8Array(body.byteLength);
  verified.set(body);
  const dateRange = await environment.DB.prepare(`
    SELECT MIN(attendance_date) AS firstEntryDate, MAX(attendance_date) AS lastEntryDate
    FROM weekly_report_version_items
    WHERE weekly_version_id = ?
  `).bind(versionId).first<{ firstEntryDate: string | null; lastEntryDate: string | null }>();
  const originalName = dateRange?.firstEntryDate && dateRange.lastEntryDate
    ? formatAccomplishmentPdfFileName(dateRange.firstEntryDate, dateRange.lastEntryDate)
    : version.originalName;
  return { bytes: verified.buffer, originalName };
}

export async function updateInternWeeklyAutoSubmit(
  database: D1Database,
  actor: AuthenticatedActor,
  enabled: boolean,
  requestId?: string,
) {
  requireRole(actor, "INTERN");
  const membership = await getInternReportMembership(database, actor.userId, true);
  const timestamp = new Date().toISOString();
  const result = await database.batch([
    database.prepare(`
      UPDATE classroom_memberships SET weekly_auto_submit_enabled = ?
      WHERE id = ? AND intern_user_id = ? AND status = 'ACTIVE'
    `).bind(enabled ? 1 : 0, membership.id, actor.userId),
    database.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
      SELECT ?, ?, 'WEEKLY_AUTO_SUBMIT_PREFERENCE_UPDATED', 'CLASSROOM_MEMBERSHIP', ?, ?, NULL, ?
      WHERE EXISTS (SELECT 1 FROM classroom_memberships WHERE id = ? AND weekly_auto_submit_enabled = ?)
    `).bind(makeId(), actor.userId, membership.id, JSON.stringify({ enabled, requestId: requestId ?? null }), timestamp, membership.id, enabled ? 1 : 0),
  ]);
  if (result[0]?.meta.changes !== 1) throw weeklyError("PREFERENCE_UPDATE_CONFLICT", "The setting could not be updated. Refresh and retry.");
  return { membershipId: membership.id, weeklyAutoSubmitEnabled: enabled };
}

export async function getInternWeeklyAutoSubmit(database: D1Database, actor: AuthenticatedActor) {
  requireRole(actor, "INTERN");
  const membership = await getInternReportMembership(database, actor.userId, true);
  return { membershipId: membership.id, weeklyAutoSubmitEnabled: Boolean(membership.autoSubmitEnabled) };
}

export async function getClassroomWeeklyReportSettings(
  database: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
) {
  await requireInstructorClassroomAccess(database, actor, classroomId);
  const row = await database.prepare(`
    SELECT id, weekly_report_due_day AS dueDay
    FROM classrooms WHERE id = ? LIMIT 1
  `).bind(classroomId).first<{ id: string; dueDay: number }>();
  if (!row) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  return { classroomId, dueDay: row.dueDay, dueDayName: DAY_NAMES[row.dueDay - 1] ?? "Sunday" };
}

export async function updateClassroomWeeklyReportSettings(
  database: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  dueDay: number,
  requestId?: string,
) {
  requireRole(actor, "INSTRUCTOR");
  if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 7) {
    throw new RequestError(422, "VALIDATION_FAILED", "Choose a weekday.", { dueDay: "Select Monday through Sunday." });
  }
  await requireInstructorClassroomAccess(database, actor, classroomId, "REVIEW");
  const timestamp = new Date().toISOString();
  const results = await database.batch([
    database.prepare(`
      UPDATE classrooms SET weekly_report_due_day = ?, updated_at = ?
      WHERE id = ? AND status = 'ACTIVE' AND archived_at IS NULL
    `).bind(dueDay, timestamp, classroomId),
    database.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
      SELECT ?, ?, 'WEEKLY_REPORT_DUE_DAY_UPDATED', 'CLASSROOM', ?, ?, NULL, ?
      WHERE EXISTS (SELECT 1 FROM classrooms WHERE id = ? AND weekly_report_due_day = ?)
    `).bind(makeId(), actor.userId, classroomId, JSON.stringify({ dueDay, requestId: requestId ?? null }), timestamp, classroomId, dueDay),
  ]);
  if (results[0]?.meta.changes !== 1) throw weeklyError("CLASSROOM_ARCHIVED", "Archived classrooms are read-only.");
  return { classroomId, dueDay, dueDayName: DAY_NAMES[dueDay - 1] };
}

export async function reviewWeeklyReportVersion(
  database: D1Database,
  actor: AuthenticatedActor,
  reportId: string,
  input: {
    versionId: string;
    expectedVersion: number;
    status: "APPROVED" | "NEEDS_REVISION";
    feedback?: string;
  },
  requestId?: string,
) {
  requireRole(actor, "INSTRUCTOR");
  const feedback = input.feedback?.trim() || null;
  if (input.status === "NEEDS_REVISION" && !feedback) {
    throw new RequestError(422, "VALIDATION_FAILED", "Provide feedback when requesting a revision.", {
      feedback: "Feedback is required for a revision request.",
    });
  }
  if (feedback && feedback.length > 4_000) {
    throw new RequestError(422, "VALIDATION_FAILED", "Please check your information and try again.", {
      feedback: "Use no more than 4,000 characters.",
    });
  }
  const current = await database.prepare(`
    SELECT w.id, w.membership_id AS membershipId, w.version, w.latest_submitted_version_id AS submittedVersionId,
      v.version_no AS versionNo, cm.intern_user_id AS internUserId, c.id AS classroomId
    FROM weekly_accomplishment_reports w
    INNER JOIN weekly_report_versions v ON v.id = w.latest_submitted_version_id
    INNER JOIN classroom_memberships cm ON cm.id = w.membership_id
    INNER JOIN classrooms c ON c.id = cm.classroom_id
    WHERE w.id = ? AND v.id = ? AND w.status = 'SUBMITTED'
      AND (c.instructor_user_id = ? OR EXISTS (
        SELECT 1 FROM classroom_instructors ci
        WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'
      ))
    LIMIT 1
  `).bind(reportId, input.versionId, actor.userId, actor.userId).first<{
    id: string; membershipId: string; version: number; submittedVersionId: string;
    versionNo: number; internUserId: string; classroomId: string;
  }>();
  if (!current) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  if (current.version !== input.expectedVersion) throw weeklyError("WEEKLY_REPORT_VERSION_CONFLICT", "This weekly report changed. Refresh before reviewing.");

  const timestamp = new Date().toISOString();
  const results = await database.batch([
    database.prepare(`
      UPDATE weekly_accomplishment_reports
      SET status = ?, reviewed_by = ?, feedback = ?, reviewed_at = ?, version = version + 1
      WHERE id = ? AND version = ? AND status = 'SUBMITTED' AND latest_submitted_version_id = ?
    `).bind(input.status, actor.userId, feedback, timestamp, reportId, input.expectedVersion, input.versionId),
    database.prepare(`
      UPDATE weekly_report_versions
      SET review_status = ?, reviewed_by = ?, feedback = ?, reviewed_at = ?
      WHERE id = ? AND weekly_report_id = ? AND review_status = 'SUBMITTED'
        AND EXISTS (SELECT 1 FROM weekly_accomplishment_reports WHERE id = ? AND status = ? AND latest_submitted_version_id = ? AND version = ?)
    `).bind(input.status, actor.userId, feedback, timestamp, input.versionId, reportId, reportId, input.status, input.versionId, input.expectedVersion + 1),
    database.prepare(`
      INSERT INTO notifications (id, user_id, type, title, body, target_url, read_at, created_at)
      SELECT ?, ?, ?, ?, ?, '/intern/accomplishments', NULL, ?
      WHERE changes() = 1
        AND EXISTS (SELECT 1 FROM weekly_report_versions WHERE id = ? AND review_status = ?)
    `).bind(
      makeId(),
      current.internUserId,
      input.status === "APPROVED" ? "WEEKLY_REPORT_APPROVED" : "WEEKLY_REPORT_NEEDS_REVISION",
      input.status === "APPROVED" ? "Weekly report approved" : "Weekly report needs revision",
      input.status === "APPROVED" ? "Your weekly accomplishment report was approved." : feedback ?? "Your weekly accomplishment report needs revision.",
      timestamp,
      input.versionId,
      input.status,
    ),
    database.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
      SELECT ?, ?, 'WEEKLY_REPORT_REVIEWED', 'WEEKLY_REPORT', ?, ?, NULL, ?
      WHERE changes() = 1
        AND EXISTS (SELECT 1 FROM weekly_report_versions WHERE id = ? AND review_status = ?)
    `).bind(makeId(), actor.userId, reportId, JSON.stringify({
      membershipId: current.membershipId,
      versionId: input.versionId,
      versionNo: current.versionNo,
      status: input.status,
      requestId: requestId ?? null,
    }), timestamp, input.versionId, input.status),
  ]);
  if (results[0]?.meta.changes !== 1 || results[1]?.meta.changes !== 1) {
    throw weeklyError("WEEKLY_REPORT_VERSION_CONFLICT", "This weekly report changed before review. Refresh and try again.");
  }
  return {
    reportId,
    versionId: input.versionId,
    versionNo: current.versionNo,
    status: input.status,
    feedback,
    reviewedAt: timestamp,
  };
}

export function weeklyReportDueDate(weekStart: string, dueDay: number): string {
  const offset = dueDay === 7 ? 6 : 6 + dueDay;
  return addDays(weekStart, offset);
}
