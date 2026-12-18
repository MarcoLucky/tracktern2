import { RequestError } from "@/server/http";
import { requireRole, type AuthenticatedActor } from "@/server/auth/session";
import type { FileMetadataDto } from "@/shared/files";

type DailySaveInput = {
  attendanceId?: string;
  title: string;
  activities: string;
  attachmentIds: string[];
  idempotencyKey?: string;
  expectedVersion?: number;
};

type FileRow = {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  category: string;
  createdAt: string;
};

function makeId(): string {
  return crypto.randomUUID();
}

function fileDto(row: FileRow): FileMetadataDto {
  return { ...row, category: row.category as FileMetadataDto["category"] };
}

function validateText(title: string, activities: string) {
  if (!title.trim() || title.length > 120 || !activities.trim() || activities.length > 10_000) {
    throw new RequestError(422, "VALIDATION_FAILED", "Please check your report details.", {
      ...(!title.trim() ? { title: "Enter a task title." } : title.length > 120 ? { title: "Use no more than 120 characters." } : {}),
      ...(!activities.trim() ? { activities: "Describe your tasks and activities." } : activities.length > 10_000 ? { activities: "Use no more than 10,000 characters." } : {}),
    });
  }
}

function attachmentFilter(attachmentIds: string[], attendanceId: string, actorId: string) {
  const placeholders = attachmentIds.map(() => "?").join(",");
  const ids = placeholders || "NULL";
  return {
    sql: `id IN (${ids}) AND parent_id = ? AND owner_user_id = ? AND category = 'DAILY_REPORT_ATTACHMENT' AND scan_status <> 'DELETE_PENDING'`,
    values: [...attachmentIds, attendanceId, actorId],
  };
}

async function validateAttachments(
  database: D1Database,
  actor: AuthenticatedActor,
  attendanceId: string,
  attachmentIds: string[],
) {
  if (attachmentIds.length > 5 || new Set(attachmentIds).size !== attachmentIds.length) {
    throw new RequestError(422, "VALIDATION_FAILED", "Please check the report attachments.", {
      attachmentIds: "Choose up to five unique attachments.",
    });
  }
  if (!attachmentIds.length) return;
  const filter = attachmentFilter(attachmentIds, attendanceId, actor.userId);
  const owned = await database.prepare(`SELECT COUNT(*) AS total FROM file_assets WHERE ${filter.sql}`)
    .bind(...filter.values).first<{ total: number }>();
  if (owned?.total !== attachmentIds.length) {
    throw new RequestError(422, "INVALID_ATTACHMENT", "One or more attachments are not available for this report.");
  }
}

async function weeklyLockStatus(database: D1Database, reportId: string): Promise<string | null> {
  const row = await database.prepare(`
    SELECT status FROM (
      SELECT w.status, w.week_start, w.submitted_at, w.id
      FROM weekly_report_versions v
      INNER JOIN weekly_report_version_items i ON i.weekly_version_id = v.id
      INNER JOIN weekly_accomplishment_reports w ON w.id = v.weekly_report_id
      WHERE i.daily_report_id = ? AND v.id = w.latest_submitted_version_id
        AND v.review_status IN ('SUBMITTED', 'APPROVED')
      UNION ALL
      SELECT w.status, w.week_start, w.submitted_at, w.id
      FROM weekly_report_items i
      INNER JOIN weekly_accomplishment_reports w ON w.id = i.weekly_report_id
      WHERE i.daily_report_id = ? AND w.status IN ('SUBMITTED', 'APPROVED')
    )
    ORDER BY week_start DESC, submitted_at DESC, id DESC
    LIMIT 1
  `).bind(reportId, reportId).first<{ status: string }>();
  return row?.status ?? null;
}

function lockReason(status: string | null): string | null {
  if (status === "SUBMITTED") return "This day is locked while its weekly report is awaiting review.";
  if (status === "APPROVED") return "This day is locked because its weekly report was approved.";
  return null;
}

async function saveConflict(
  database: D1Database,
  actor: AuthenticatedActor,
  reportId: string,
): Promise<RequestError> {
  const report = await database.prepare(`
    SELECT d.attendance_id AS attendanceId, d.version_no AS versionNo,
      a.status AS attendanceStatus, a.time_out_at AS timeOutAt
    FROM daily_accomplishment_reports d
    INNER JOIN classroom_memberships cm ON cm.id = d.membership_id
    INNER JOIN attendance_records a ON a.id = d.attendance_id AND a.membership_id = d.membership_id
    WHERE d.id = ? AND cm.intern_user_id = ?
  `).bind(reportId, actor.userId).first<{
    attendanceId: string;
    versionNo: number;
    attendanceStatus: string;
    timeOutAt: string | null;
  }>();
  if (!report) return new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  if (report.attendanceStatus !== "COMPLETE" || !report.timeOutAt) {
    return new RequestError(409, "DTR_NOT_ELIGIBLE", "This DTR is no longer eligible for editing.");
  }
  const locked = await weeklyLockStatus(database, reportId);
  if (locked) return new RequestError(409, "WEEKLY_REPORT_LOCKED", lockReason(locked) ?? "This day is locked.");
  return new RequestError(409, "STALE_VERSION", "This report changed. Reload the saved version before editing again.");
}

export async function getInternAccomplishmentCalendar(
  database: D1Database,
  actor: AuthenticatedActor,
  month: string,
) {
  requireRole(actor, "INTERN");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    throw new RequestError(422, "VALIDATION_FAILED", "Choose a valid calendar month.", { month: "Use YYYY-MM." });
  }
  const firstDate = `${month}-01`;
  const nextMonth = new Date(`${firstDate}T00:00:00.000Z`);
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
  const endDate = nextMonth.toISOString().slice(0, 10);
  const rows = await database.prepare(`
    SELECT a.id AS attendanceId, a.attendance_date AS date, a.status AS attendanceStatus,
      a.time_out_at AS timeOutAt, a.duration_minutes AS minutes, d.id AS reportId,
      d.version_no AS versionNo, v.title, v.activities,
      (
        SELECT status FROM (
          SELECT w.status, w.week_start, w.submitted_at, w.id
          FROM weekly_report_versions v
          INNER JOIN weekly_report_version_items i ON i.weekly_version_id = v.id
          INNER JOIN weekly_accomplishment_reports w ON w.id = v.weekly_report_id
          WHERE i.daily_report_id = d.id AND v.id = w.latest_submitted_version_id
            AND v.review_status IN ('SUBMITTED', 'APPROVED')
          UNION ALL
          SELECT w.status, w.week_start, w.submitted_at, w.id
          FROM weekly_report_items i
          INNER JOIN weekly_accomplishment_reports w ON w.id = i.weekly_report_id
          WHERE i.daily_report_id = d.id AND w.status IN ('SUBMITTED', 'APPROVED')
        )
        ORDER BY week_start DESC, submitted_at DESC, id DESC
        LIMIT 1
      ) AS lockedWeeklyStatus
    FROM attendance_records a
    INNER JOIN classroom_memberships cm ON cm.id = a.membership_id AND cm.intern_user_id = a.intern_user_id
    INNER JOIN classrooms active_class ON active_class.id = cm.classroom_id
    LEFT JOIN daily_accomplishment_reports d ON d.attendance_id = a.id AND d.membership_id = a.membership_id
    LEFT JOIN daily_report_versions v ON v.daily_report_id = d.id AND v.version_no = d.version_no
    WHERE a.intern_user_id = ? AND cm.status='ACTIVE' AND active_class.status='ACTIVE'
      AND active_class.archived_at IS NULL AND a.attendance_date >= ? AND a.attendance_date < ?
    ORDER BY a.attendance_date
  `).bind(actor.userId, firstDate, endDate).all<{
    attendanceId: string;
    date: string;
    attendanceStatus: string;
    timeOutAt: string | null;
    minutes: number | null;
    reportId: string | null;
    versionNo: number | null;
    title: string | null;
    activities: string | null;
    lockedWeeklyStatus: string | null;
  }>();

  const savedVersions = rows.results.filter((row) => row.reportId && row.versionNo);
  const attachmentRows = savedVersions.length
    ? await database.prepare(`
      SELECT f.daily_report_id AS reportId, f.version_no AS versionNo, a.id,
        a.original_name AS originalName, a.mime_type AS mimeType,
        a.size_bytes AS sizeBytes, a.category, a.created_at AS createdAt
      FROM daily_report_version_files f
      INNER JOIN file_assets a ON a.id = f.file_id
      WHERE ${savedVersions.map(() => "(f.daily_report_id = ? AND f.version_no = ?)").join(" OR ")}
      ORDER BY a.created_at, a.id
    `).bind(...savedVersions.flatMap((row) => [row.reportId, row.versionNo]))
      .all<FileRow & { reportId: string; versionNo: number }>()
    : { results: [] };
  const filesByVersion = new Map<string, FileMetadataDto[]>();
  for (const file of attachmentRows.results) {
    const key = `${file.reportId}:${file.versionNo}`;
    const files = filesByVersion.get(key) ?? [];
    files.push(fileDto(file));
    filesByVersion.set(key, files);
  }

  const hasClass = Boolean(await database.prepare(`
    SELECT cm.id FROM classroom_memberships cm
    INNER JOIN classrooms c ON c.id=cm.classroom_id
    WHERE cm.intern_user_id=? AND cm.status='ACTIVE' AND c.status='ACTIVE' AND c.archived_at IS NULL LIMIT 1
  `).bind(actor.userId).first<{ id: string }>());
  const records = new Map(rows.results.map((row) => [row.date, row]));
  const daysInMonth = new Date(Date.UTC(nextMonth.getUTCFullYear(), nextMonth.getUTCMonth(), 0)).getUTCDate();
  const days = Array.from({ length: daysInMonth }, (_, index) => {
    const date = `${month}-${String(index + 1).padStart(2, "0")}`;
    const row = records.get(date);
    if (!row) return { date, status: "NO_DTR" as const, selectable: false, lockReason: null };
    const eligible = row.attendanceStatus === "COMPLETE" && row.timeOutAt !== null;
    if (!eligible) {
      return {
        date,
        status: "OPEN_INELIGIBLE" as const,
        selectable: false,
        attendanceId: row.attendanceId,
        minutes: row.minutes,
        lockReason: null,
      };
    }
    return {
      date,
      status: row.reportId
        ? row.lockedWeeklyStatus ? "INCLUDED" as const : "SAVED" as const
        : "DTR_ONLY" as const,
      selectable: true,
      attendanceId: row.attendanceId,
      minutes: row.minutes,
      reportId: row.reportId,
      versionNo: row.versionNo,
      title: row.title,
      activities: row.activities,
      files: row.reportId && row.versionNo ? filesByVersion.get(`${row.reportId}:${row.versionNo}`) ?? [] : [],
      lockReason: row.reportId ? lockReason(row.lockedWeeklyStatus) : null,
    };
  });
  return { month, hasClass, days };
}

export async function getInternDailyAccomplishment(
  database: D1Database,
  actor: AuthenticatedActor,
  reportId: string,
) {
  requireRole(actor, "INTERN");
  const report = await database.prepare(`
    SELECT d.id AS reportId, d.attendance_id AS attendanceId, d.version_no AS versionNo,
      d.title AS fallbackTitle, d.activities AS fallbackActivities, d.updated_at AS updatedAt,
      a.attendance_date AS date, a.duration_minutes AS minutes,
      (
        SELECT status FROM (
          SELECT w.status, w.week_start, w.submitted_at, w.id
          FROM weekly_report_versions v
          INNER JOIN weekly_report_version_items i ON i.weekly_version_id = v.id
          INNER JOIN weekly_accomplishment_reports w ON w.id = v.weekly_report_id
          WHERE i.daily_report_id = d.id AND v.id = w.latest_submitted_version_id
            AND v.review_status IN ('SUBMITTED', 'APPROVED')
          UNION ALL
          SELECT w.status, w.week_start, w.submitted_at, w.id
          FROM weekly_report_items i
          INNER JOIN weekly_accomplishment_reports w ON w.id = i.weekly_report_id
          WHERE i.daily_report_id = d.id AND w.status IN ('SUBMITTED', 'APPROVED')
        )
        ORDER BY week_start DESC, submitted_at DESC, id DESC
        LIMIT 1
      ) AS lockedWeeklyStatus
    FROM daily_accomplishment_reports d
    INNER JOIN classroom_memberships cm ON cm.id = d.membership_id
    INNER JOIN attendance_records a ON a.id = d.attendance_id AND a.membership_id = d.membership_id
    WHERE d.id = ? AND cm.intern_user_id = ?
  `).bind(reportId, actor.userId).first<{
    reportId: string;
    attendanceId: string;
    versionNo: number;
    fallbackTitle: string;
    fallbackActivities: string;
    updatedAt: string;
    date: string;
    minutes: number | null;
    lockedWeeklyStatus: string | null;
  }>();
  if (!report) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");

  const versionRows = await database.prepare(`
    SELECT version_no AS versionNo, title, activities,
      COALESCE(created_at, submitted_at, ?) AS savedAt
    FROM daily_report_versions
    WHERE daily_report_id = ?
    ORDER BY version_no DESC
    LIMIT 100
  `).bind(report.updatedAt, reportId).all<{
    versionNo: number;
    title: string;
    activities: string;
    savedAt: string;
  }>();
  const versions = versionRows.results.length
    ? versionRows.results
    : [{
      versionNo: report.versionNo,
      title: report.fallbackTitle,
      activities: report.fallbackActivities,
      savedAt: report.updatedAt,
    }];
  const fileRows = await database.prepare(`
    SELECT f.version_no AS versionNo, a.id, a.original_name AS originalName,
      a.mime_type AS mimeType, a.size_bytes AS sizeBytes, a.category, a.created_at AS createdAt
    FROM daily_report_version_files f
    INNER JOIN file_assets a ON a.id = f.file_id
    WHERE f.daily_report_id = ? AND f.version_no IN (${versions.map(() => "?").join(",")})
    ORDER BY a.created_at, a.id
  `).bind(reportId, ...versions.map((version) => version.versionNo)).all<FileRow & { versionNo: number }>();
  const filesByVersion = new Map<number, FileMetadataDto[]>();
  for (const row of fileRows.results) {
    const files = filesByVersion.get(row.versionNo) ?? [];
    files.push(fileDto(row));
    filesByVersion.set(row.versionNo, files);
  }
  const current = versions.find((version) => version.versionNo === report.versionNo) ?? versions[0];
  return {
    reportId,
    attendanceId: report.attendanceId,
    date: report.date,
    minutes: report.minutes,
    versionNo: current.versionNo,
    title: current.title,
    activities: current.activities,
    attachments: filesByVersion.get(current.versionNo) ?? [],
    lockReason: lockReason(report.lockedWeeklyStatus),
    readOnly: false,
    versions: versions.map((version) => ({
      ...version,
      attachments: filesByVersion.get(version.versionNo) ?? [],
    })),
  };
}

export async function saveInternDailyAccomplishment(
  database: D1Database,
  actor: AuthenticatedActor,
  input: DailySaveInput,
  requestId?: string,
) {
  requireRole(actor, "INTERN");
  validateText(input.title, input.activities);
  const attachmentIds = input.attachmentIds;
  const timestamp = new Date().toISOString();

  if (!input.attendanceId) {
    throw new RequestError(422, "VALIDATION_FAILED", "Select an eligible DTR date.", {
      attendanceId: "A completed DTR is required.",
    });
  }
  if (!input.idempotencyKey) {
    throw new RequestError(422, "VALIDATION_FAILED", "Please retry saving this report.", {
      idempotencyKey: "A save key is required.",
    });
  }

  const attendance = await database.prepare(`
    SELECT a.id, a.membership_id AS membershipId
    FROM attendance_records a
    INNER JOIN classroom_memberships cm ON cm.id = a.membership_id AND cm.intern_user_id = a.intern_user_id
    WHERE a.id = ? AND a.intern_user_id = ? AND a.status = 'COMPLETE' AND a.time_out_at IS NOT NULL
  `).bind(input.attendanceId, actor.userId).first<{ id: string; membershipId: string }>();
  if (!attendance) throw new RequestError(404, "DTR_NOT_ELIGIBLE", "A completed DTR for this date was not found.");

  const existing = await database.prepare(`
    SELECT id, version_no AS versionNo, create_idempotency_key AS idempotencyKey
    FROM daily_accomplishment_reports WHERE attendance_id = ?
  `).bind(attendance.id).first<{ id: string; versionNo: number; idempotencyKey: string | null }>();
  if (existing) {
    if (existing.idempotencyKey === input.idempotencyKey) {
      return { reportId: existing.id, versionNo: existing.versionNo, status: "SAVED", idempotentReplay: true };
    }
    throw new RequestError(409, "REPORT_ALREADY_EXISTS", "A saved report already exists for this DTR.");
  }
  const reusedKey = await database.prepare(`
    SELECT id FROM daily_accomplishment_reports
    WHERE membership_id = ? AND create_idempotency_key = ?
  `).bind(attendance.membershipId, input.idempotencyKey).first<{ id: string }>();
  if (reusedKey) throw new RequestError(409, "IDEMPOTENCY_KEY_REUSED", "This save key was already used for another date.");

  await validateAttachments(database, actor, attendance.id, attachmentIds);
  const attachmentConditions = attachmentFilter(attachmentIds, attendance.id, actor.userId);
  const reportId = makeId();
  const versionNo = 1;
  const statements = [
    database.prepare(`
      INSERT INTO daily_accomplishment_reports (
        id, attendance_id, membership_id, title, activities, status, submitted_at,
        reviewed_by, feedback, reviewed_at, version_no, create_idempotency_key, created_at, updated_at
      )
      SELECT ?, a.id, a.membership_id, ?, ?, 'DRAFT', NULL, NULL, NULL, NULL, ?, ?, ?, ?
      FROM attendance_records a
      INNER JOIN classroom_memberships cm ON cm.id = a.membership_id AND cm.intern_user_id = a.intern_user_id
      WHERE a.id = ? AND a.intern_user_id = ? AND a.status = 'COMPLETE' AND a.time_out_at IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM daily_accomplishment_reports WHERE attendance_id = a.id)
        AND (SELECT COUNT(*) FROM file_assets WHERE ${attachmentConditions.sql}) = ?
    `).bind(
      reportId, input.title.trim(), input.activities.trim(), versionNo, input.idempotencyKey,
      timestamp, timestamp, attendance.id, actor.userId, ...attachmentConditions.values, attachmentIds.length,
    ),
    database.prepare(`
      INSERT INTO daily_report_versions (
        daily_report_id, version_no, title, activities, submitted_at, review_status,
        reviewed_by, feedback, reviewed_at, created_by, created_at, legacy_verification_state
      )
      SELECT id, ?, title, activities, NULL, NULL, NULL, NULL, NULL, ?, ?, NULL
      FROM daily_accomplishment_reports
      WHERE id = ? AND version_no = ? AND create_idempotency_key = ? AND changes() = 1
    `).bind(versionNo, actor.userId, timestamp, reportId, versionNo, input.idempotencyKey),
    database.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
      SELECT ?, ?, 'DAILY_REPORT_SAVED', 'DAILY_REPORT', ?, ?, NULL, ?
      WHERE changes() = 1 AND EXISTS (
        SELECT 1 FROM daily_report_versions
        WHERE daily_report_id = ? AND version_no = ? AND created_by = ? AND created_at = ?
      )
    `).bind(
      makeId(), actor.userId, reportId,
      JSON.stringify({ attendanceId: attendance.id, membershipId: attendance.membershipId, versionNo, requestId: requestId ?? null }),
      timestamp, reportId, versionNo, actor.userId, timestamp,
    ),
  ];
  if (attachmentIds.length) {
    statements.push(database.prepare(`
      INSERT INTO daily_report_version_files (daily_report_id, version_no, file_id)
      SELECT ?, ?, id FROM file_assets
      WHERE ${attachmentConditions.sql} AND changes() = 1
        AND EXISTS (SELECT 1 FROM daily_report_versions WHERE daily_report_id = ? AND version_no = ? AND created_at = ?)
    `).bind(reportId, versionNo, ...attachmentConditions.values, reportId, versionNo, timestamp));
  }

  let results: D1Result[];
  try {
    results = await database.batch(statements);
  } catch (error) {
    const duplicate = await database.prepare(`
      SELECT id, version_no AS versionNo, create_idempotency_key AS idempotencyKey
      FROM daily_accomplishment_reports WHERE attendance_id = ?
    `).bind(attendance.id).first<{ id: string; versionNo: number; idempotencyKey: string | null }>();
    if (duplicate?.idempotencyKey === input.idempotencyKey) {
      return { reportId: duplicate.id, versionNo: duplicate.versionNo, status: "SAVED", idempotentReplay: true };
    }
    if (duplicate) throw new RequestError(409, "REPORT_ALREADY_EXISTS", "A saved report already exists for this DTR.");
    throw error;
  }
  if (results[0].meta.changes !== 1 || results[1].meta.changes !== 1) {
    const duplicate = await database.prepare(`
      SELECT id, version_no AS versionNo, create_idempotency_key AS idempotencyKey
      FROM daily_accomplishment_reports WHERE attendance_id = ?
    `).bind(attendance.id).first<{ id: string; versionNo: number; idempotencyKey: string | null }>();
    if (duplicate?.idempotencyKey === input.idempotencyKey) {
      return { reportId: duplicate.id, versionNo: duplicate.versionNo, status: "SAVED", idempotentReplay: true };
    }
    if (duplicate) throw new RequestError(409, "REPORT_ALREADY_EXISTS", "A saved report already exists for this DTR.");
    throw new RequestError(409, "REPORT_SAVE_CONFLICT", "This report changed before it could be saved. Refresh and try again.");
  }
  if (attachmentIds.length) {
    const attachmentResult = results[statements.length - 1];
    if (attachmentResult.meta.changes !== attachmentIds.length) {
      throw new RequestError(409, "REPORT_SAVE_CONFLICT", "An attachment changed before this report was saved. Refresh and try again.");
    }
  }
  return { reportId, versionNo, status: "SAVED", savedAt: timestamp, idempotentReplay: false };
}

export async function updateInternDailyAccomplishment(
  database: D1Database,
  actor: AuthenticatedActor,
  reportId: string,
  input: DailySaveInput,
  requestId?: string,
) {
  requireRole(actor, "INTERN");
  validateText(input.title, input.activities);
  const expectedVersion = input.expectedVersion;
  if (!Number.isInteger(expectedVersion) || (expectedVersion ?? 0) < 1) {
    throw new RequestError(422, "VALIDATION_FAILED", "Reload this report before saving.", {
      expectedVersion: "A current report version is required.",
    });
  }
  const current = await database.prepare(`
    SELECT d.attendance_id AS attendanceId, d.membership_id AS membershipId,
      d.version_no AS versionNo,
      a.status AS attendanceStatus, a.time_out_at AS timeOutAt
    FROM daily_accomplishment_reports d
    INNER JOIN classroom_memberships cm ON cm.id = d.membership_id
    INNER JOIN attendance_records a ON a.id = d.attendance_id AND a.membership_id = d.membership_id
    WHERE d.id = ? AND cm.intern_user_id = ?
  `).bind(reportId, actor.userId).first<{
    attendanceId: string;
    membershipId: string;
    versionNo: number;
    attendanceStatus: string;
    timeOutAt: string | null;
  }>();
  if (!current) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  if (current.attendanceStatus !== "COMPLETE" || !current.timeOutAt) {
    throw new RequestError(409, "DTR_NOT_ELIGIBLE", "This DTR is no longer eligible for editing.");
  }
  const locked = await weeklyLockStatus(database, reportId);
  if (locked) throw new RequestError(409, "WEEKLY_REPORT_LOCKED", lockReason(locked) ?? "This day is locked.");
  if (current.versionNo !== expectedVersion) {
    throw new RequestError(409, "STALE_VERSION", "This report changed. Reload the saved version before editing again.");
  }
  const attachmentIds = input.attachmentIds;
  await validateAttachments(database, actor, current.attendanceId, attachmentIds);
  const attachmentConditions = attachmentFilter(attachmentIds, current.attendanceId, actor.userId);
  const nextVersion = current.versionNo + 1;
  const timestamp = new Date().toISOString();
  const statements = [
    database.prepare(`
      UPDATE daily_accomplishment_reports
      SET title = ?, activities = ?, status = 'DRAFT', submitted_at = NULL,
        reviewed_by = NULL, feedback = NULL, reviewed_at = NULL,
        version_no = ?, updated_at = ?
      WHERE id = ? AND version_no = ?
        AND EXISTS (
          SELECT 1 FROM classroom_memberships cm
          WHERE cm.id = daily_accomplishment_reports.membership_id AND cm.intern_user_id = ?
        )
        AND EXISTS (
          SELECT 1 FROM daily_report_versions v
          WHERE v.daily_report_id = daily_accomplishment_reports.id
            AND v.version_no = daily_accomplishment_reports.version_no
        )
        AND EXISTS (
          SELECT 1 FROM attendance_records a
          WHERE a.id = daily_accomplishment_reports.attendance_id
            AND a.membership_id = daily_accomplishment_reports.membership_id
            AND a.status = 'COMPLETE' AND a.time_out_at IS NOT NULL
        )
        AND NOT EXISTS (
          SELECT 1 FROM weekly_report_items i
          INNER JOIN weekly_accomplishment_reports w ON w.id = i.weekly_report_id
          WHERE i.daily_report_id = daily_accomplishment_reports.id AND w.status IN ('SUBMITTED', 'APPROVED')
        )
        AND NOT EXISTS (
          SELECT 1 FROM weekly_report_versions v
          INNER JOIN weekly_report_version_items i ON i.weekly_version_id = v.id
          INNER JOIN weekly_accomplishment_reports w ON w.id = v.weekly_report_id
          WHERE i.daily_report_id = daily_accomplishment_reports.id
            AND v.id = w.latest_submitted_version_id
            AND v.review_status IN ('SUBMITTED', 'APPROVED')
        )
        AND (SELECT COUNT(*) FROM file_assets WHERE ${attachmentConditions.sql}) = ?
    `).bind(
      input.title.trim(), input.activities.trim(), nextVersion, timestamp,
      reportId, expectedVersion, actor.userId, ...attachmentConditions.values, attachmentIds.length,
    ),
    database.prepare(`
      INSERT INTO daily_report_versions (
        daily_report_id, version_no, title, activities, submitted_at, review_status,
        reviewed_by, feedback, reviewed_at, created_by, created_at, legacy_verification_state
      )
      SELECT id, ?, ?, ?, NULL, NULL, NULL, NULL, NULL, ?, ?, NULL
      FROM daily_accomplishment_reports
      WHERE id = ? AND version_no = ? AND updated_at = ? AND changes() = 1
    `).bind(nextVersion, input.title.trim(), input.activities.trim(), actor.userId, timestamp, reportId, nextVersion, timestamp),
    database.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
      SELECT ?, ?, 'DAILY_REPORT_SAVED', 'DAILY_REPORT', ?, ?, NULL, ?
      WHERE changes() = 1 AND EXISTS (
        SELECT 1 FROM daily_report_versions
        WHERE daily_report_id = ? AND version_no = ? AND created_by = ? AND created_at = ?
      )
    `).bind(
      makeId(), actor.userId, reportId,
      JSON.stringify({ attendanceId: current.attendanceId, membershipId: current.membershipId, versionNo: nextVersion, requestId: requestId ?? null }),
      timestamp, reportId, nextVersion, actor.userId, timestamp,
    ),
  ];
  if (attachmentIds.length) {
    statements.push(database.prepare(`
      INSERT INTO daily_report_version_files (daily_report_id, version_no, file_id)
      SELECT ?, ?, id FROM file_assets
      WHERE ${attachmentConditions.sql} AND changes() = 1
        AND EXISTS (SELECT 1 FROM daily_report_versions WHERE daily_report_id = ? AND version_no = ? AND created_at = ?)
    `).bind(reportId, nextVersion, ...attachmentConditions.values, reportId, nextVersion, timestamp));
  }

  let results: D1Result[];
  try {
    results = await database.batch(statements);
  } catch (error) {
    const conflict = await saveConflict(database, actor, reportId);
    if (conflict.code === "STALE_VERSION" || conflict.code === "WEEKLY_REPORT_LOCKED" || conflict.code === "DTR_NOT_ELIGIBLE") throw conflict;
    throw error;
  }
  if (results[0].meta.changes !== 1 || results[1].meta.changes !== 1) {
    throw await saveConflict(database, actor, reportId);
  }
  if (attachmentIds.length && results[statements.length - 1].meta.changes !== attachmentIds.length) {
    throw new RequestError(409, "REPORT_SAVE_CONFLICT", "An attachment changed before this report was saved. Refresh and try again.");
  }
  return { reportId, versionNo: nextVersion, status: "SAVED", savedAt: timestamp };
}
