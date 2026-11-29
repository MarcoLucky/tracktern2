import { RequestError } from "@/server/http";
import { requireInstructorClassroomAccess } from "@/server/dal/access";
import { requireRole, type AuthenticatedActor } from "@/server/auth/session";
import type { FileMetadataDto } from "@/shared/files";

type ReviewStatus = "APPROVED" | "NEEDS_REVISION";
type PaginationOptions = { page?: number; dailyPage?: number; weeklyPage?: number; pageSize?: number };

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

function pagination(options: PaginationOptions, total: number, requestedPage = options.page ?? 1) {
  const pageSize = Math.min(Math.max(1, options.pageSize ?? 20), 50);
  const totalPages = Math.ceil(total / pageSize);
  const page = totalPages ? Math.min(Math.max(1, requestedPage), totalPages) : 1;
  return { page, pageSize, total, totalPages, offset: (page - 1) * pageSize };
}

function fileDto(row: FileRow): FileMetadataDto {
  return { ...row, category: row.category as FileMetadataDto["category"] };
}

function feedbackValue(status: ReviewStatus, value?: string): string | null {
  const feedback = value?.trim() || null;
  if (status === "NEEDS_REVISION" && !feedback) {
    throw new RequestError(422, "VALIDATION_FAILED", "Provide feedback when requesting a revision.", {
      feedback: "Feedback is required for a revision request.",
    });
  }
  if (feedback && feedback.length > 4_000) {
    throw new RequestError(422, "VALIDATION_FAILED", "Please check your information and try again.", {
      feedback: "Use no more than 4,000 characters.",
    });
  }
  return feedback;
}

async function reportFiles(
  database: D1Database,
  reportIds: string[],
  versionNos: Map<string, number>,
) {
  const grouped = new Map<string, FileMetadataDto[]>();
  if (!reportIds.length) return grouped;
  const filters = reportIds.map(() => "(f.daily_report_id = ? AND f.version_no = ?)").join(" OR ");
  const values = reportIds.flatMap((id) => [id, versionNos.get(id)]);
  const rows = await database.prepare(`
    SELECT f.daily_report_id AS reportId, a.id, a.original_name AS originalName,
      a.mime_type AS mimeType, a.size_bytes AS sizeBytes, a.category,
      a.created_at AS createdAt
    FROM daily_report_version_files f
    INNER JOIN file_assets a ON a.id = f.file_id
    WHERE ${filters}
    ORDER BY a.created_at, a.id
  `).bind(...values).all<FileRow & { reportId: string }>();
  for (const row of rows.results) {
    const files = grouped.get(row.reportId) ?? [];
    files.push(fileDto(row));
    grouped.set(row.reportId, files);
  }
  return grouped;
}

async function instructorOwnsClassroom(database: D1Database, actor: AuthenticatedActor, classroomId: string) {
  await requireInstructorClassroomAccess(database, actor, classroomId);
}

export async function listInstructorAccomplishments(
  database: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  options: PaginationOptions = {},
) {
  await instructorOwnsClassroom(database, actor, classroomId);
  const dailyCount = await database.prepare(`
    SELECT COUNT(*) AS total
    FROM daily_accomplishment_reports d
    INNER JOIN classroom_memberships cm ON cm.id = d.membership_id
    INNER JOIN classrooms c ON c.id = cm.classroom_id
    WHERE cm.classroom_id = ? AND (c.instructor_user_id = ? OR EXISTS (SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED')) AND d.status <> 'DRAFT'
  `).bind(classroomId, actor.userId, actor.userId).first<{ total: number }>();
  const weeklyCount = await database.prepare(`
    SELECT COUNT(*) AS total
    FROM weekly_accomplishment_reports w
    INNER JOIN classroom_memberships cm ON cm.id = w.membership_id
    INNER JOIN classrooms c ON c.id = cm.classroom_id
    WHERE cm.classroom_id = ? AND (c.instructor_user_id = ? OR EXISTS (SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED')) AND w.status <> 'GENERATED'
  `).bind(classroomId, actor.userId, actor.userId).first<{ total: number }>();
  const dailyPage = pagination(options, dailyCount?.total ?? 0, options.dailyPage);
  const weeklyPage = pagination(options, weeklyCount?.total ?? 0, options.weeklyPage);

  const dailyRows = await database.prepare(`
    SELECT d.id, d.membership_id AS membershipId, d.title, d.activities,
      d.status, d.submitted_at AS submittedAt, d.feedback, d.reviewed_at AS reviewedAt,
      d.version_no AS versionNo, a.attendance_date AS reportDate,
      cm.intern_user_id AS internUserId, u.first_name AS internFirstName,
      u.last_name AS internLastName, p.intern_code AS internCode
    FROM daily_accomplishment_reports d
    INNER JOIN attendance_records a ON a.id = d.attendance_id AND a.membership_id = d.membership_id
    INNER JOIN classroom_memberships cm ON cm.id = d.membership_id
    INNER JOIN classrooms c ON c.id = cm.classroom_id
    INNER JOIN users u ON u.id = cm.intern_user_id
    INNER JOIN intern_profiles p ON p.user_id = u.id
    WHERE cm.classroom_id = ? AND (c.instructor_user_id = ? OR EXISTS (SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED')) AND d.status <> 'DRAFT'
    ORDER BY d.submitted_at DESC, d.id DESC
    LIMIT ? OFFSET ?
  `).bind(classroomId, actor.userId, actor.userId, dailyPage.pageSize, dailyPage.offset).all<{
    id: string;
    membershipId: string;
    title: string;
    activities: string;
    status: string;
    submittedAt: string | null;
    feedback: string | null;
    reviewedAt: string | null;
    versionNo: number;
    reportDate: string;
    internUserId: string;
    internFirstName: string;
    internLastName: string;
    internCode: string;
  }>();
  const dailyFiles = await reportFiles(database, dailyRows.results.map((row) => row.id), new Map(
    dailyRows.results.map((row) => [row.id, row.versionNo]),
  ));

  const weeklyRows = await database.prepare(`
    SELECT w.id, w.membership_id AS membershipId, w.week_start AS weekStart,
      w.week_end AS weekEnd, w.generated_file_id AS generatedFileId,
      w.status, w.submitted_at AS submittedAt, w.feedback,
      w.reviewed_at AS reviewedAt, w.generated_at AS generatedAt,
      cm.intern_user_id AS internUserId, u.first_name AS internFirstName,
      u.last_name AS internLastName, p.intern_code AS internCode,
      f.original_name AS fileName, f.mime_type AS fileMimeType,
      f.size_bytes AS fileSizeBytes, f.category AS fileCategory, f.created_at AS fileCreatedAt
    FROM weekly_accomplishment_reports w
    INNER JOIN classroom_memberships cm ON cm.id = w.membership_id
    INNER JOIN classrooms c ON c.id = cm.classroom_id
    INNER JOIN users u ON u.id = cm.intern_user_id
    INNER JOIN intern_profiles p ON p.user_id = u.id
    INNER JOIN file_assets f ON f.id = w.generated_file_id
    WHERE cm.classroom_id = ? AND (c.instructor_user_id = ? OR EXISTS (SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED')) AND w.status <> 'GENERATED'
    ORDER BY w.submitted_at DESC, w.week_start DESC, w.id DESC
    LIMIT ? OFFSET ?
  `).bind(classroomId, actor.userId, actor.userId, weeklyPage.pageSize, weeklyPage.offset).all<{
    id: string;
    membershipId: string;
    weekStart: string;
    weekEnd: string;
    generatedFileId: string;
    status: string;
    submittedAt: string | null;
    feedback: string | null;
    reviewedAt: string | null;
    generatedAt: string;
    internUserId: string;
    internFirstName: string;
    internLastName: string;
    internCode: string;
    fileName: string;
    fileMimeType: string;
    fileSizeBytes: number;
    fileCategory: string;
    fileCreatedAt: string;
  }>();

  return {
    classroomId,
    dailyReports: dailyRows.results.map((row) => ({
      id: row.id,
      membershipId: row.membershipId,
      title: row.title,
      activities: row.activities,
      reportDate: row.reportDate,
      status: row.status,
      submittedAt: row.submittedAt,
      feedback: row.feedback,
      reviewedAt: row.reviewedAt,
      versionNo: row.versionNo,
      intern: { userId: row.internUserId, firstName: row.internFirstName, lastName: row.internLastName, internCode: row.internCode },
      files: dailyFiles.get(row.id) ?? [],
    })),
    weeklyReports: weeklyRows.results.map((row) => ({
      id: row.id,
      membershipId: row.membershipId,
      weekStart: row.weekStart,
      weekEnd: row.weekEnd,
      status: row.status,
      submittedAt: row.submittedAt,
      feedback: row.feedback,
      reviewedAt: row.reviewedAt,
      generatedAt: row.generatedAt,
      intern: { userId: row.internUserId, firstName: row.internFirstName, lastName: row.internLastName, internCode: row.internCode },
      file: fileDto({
        id: row.generatedFileId,
        originalName: row.fileName,
        mimeType: row.fileMimeType,
        sizeBytes: row.fileSizeBytes,
        category: row.fileCategory,
        createdAt: row.fileCreatedAt,
      }),
    })),
    pagination: {
      dailyReports: { page: dailyPage.page, pageSize: dailyPage.pageSize, total: dailyPage.total, totalPages: dailyPage.totalPages },
      weeklyReports: { page: weeklyPage.page, pageSize: weeklyPage.pageSize, total: weeklyPage.total, totalPages: weeklyPage.totalPages },
    },
  };
}

export async function listInternAccomplishments(
  database: D1Database,
  actor: AuthenticatedActor,
  options: PaginationOptions = {},
) {
  requireRole(actor, "INTERN");
  const dailyCount = await database.prepare(`
    SELECT COUNT(*) AS total FROM daily_accomplishment_reports d
    INNER JOIN classroom_memberships cm ON cm.id = d.membership_id
    WHERE cm.intern_user_id = ?
  `).bind(actor.userId).first<{ total: number }>();
  const weeklyCount = await database.prepare(`
    SELECT COUNT(*) AS total FROM weekly_accomplishment_reports w
    INNER JOIN classroom_memberships cm ON cm.id = w.membership_id
    WHERE cm.intern_user_id = ?
  `).bind(actor.userId).first<{ total: number }>();
  const dailyPage = pagination(options, dailyCount?.total ?? 0, options.dailyPage);
  const weeklyPage = pagination(options, weeklyCount?.total ?? 0, options.weeklyPage);
  const dailyRows = await database.prepare(`
    SELECT d.id, d.membership_id AS membershipId, d.title, d.activities,
      d.status, d.submitted_at AS submittedAt, d.feedback, d.reviewed_at AS reviewedAt,
      d.version_no AS versionNo, a.attendance_date AS reportDate,
      c.id AS classroomId, c.name AS classroomName
    FROM daily_accomplishment_reports d
    INNER JOIN attendance_records a ON a.id = d.attendance_id AND a.membership_id = d.membership_id
    INNER JOIN classroom_memberships cm ON cm.id = d.membership_id
    INNER JOIN classrooms c ON c.id = cm.classroom_id
    WHERE cm.intern_user_id = ?
    ORDER BY a.attendance_date DESC, d.updated_at DESC, d.id DESC
    LIMIT ? OFFSET ?
  `).bind(actor.userId, dailyPage.pageSize, dailyPage.offset).all<{
    id: string;
    membershipId: string;
    title: string;
    activities: string;
    status: string;
    submittedAt: string | null;
    feedback: string | null;
    reviewedAt: string | null;
    versionNo: number;
    reportDate: string;
    classroomId: string;
    classroomName: string;
  }>();
  const dailyFiles = await reportFiles(database, dailyRows.results.map((row) => row.id), new Map(
    dailyRows.results.map((row) => [row.id, row.versionNo]),
  ));
  const weeklyRows = await database.prepare(`
    SELECT w.id, w.membership_id AS membershipId, w.week_start AS weekStart,
      w.week_end AS weekEnd, w.generated_file_id AS generatedFileId,
      w.status, w.submitted_at AS submittedAt, w.feedback,
      w.reviewed_at AS reviewedAt, w.generated_at AS generatedAt,
      c.id AS classroomId, c.name AS classroomName,
      f.original_name AS fileName, f.mime_type AS fileMimeType,
      f.size_bytes AS fileSizeBytes, f.category AS fileCategory, f.created_at AS fileCreatedAt
    FROM weekly_accomplishment_reports w
    INNER JOIN classroom_memberships cm ON cm.id = w.membership_id
    INNER JOIN classrooms c ON c.id = cm.classroom_id
    INNER JOIN file_assets f ON f.id = w.generated_file_id
    WHERE cm.intern_user_id = ?
    ORDER BY w.week_start DESC, w.generated_at DESC, w.id DESC
    LIMIT ? OFFSET ?
  `).bind(actor.userId, weeklyPage.pageSize, weeklyPage.offset).all<{
    id: string;
    membershipId: string;
    weekStart: string;
    weekEnd: string;
    generatedFileId: string;
    status: string;
    submittedAt: string | null;
    feedback: string | null;
    reviewedAt: string | null;
    generatedAt: string;
    classroomId: string;
    classroomName: string;
    fileName: string;
    fileMimeType: string;
    fileSizeBytes: number;
    fileCategory: string;
    fileCreatedAt: string;
  }>();
  return {
    dailyReports: dailyRows.results.map((row) => ({
      id: row.id,
      membershipId: row.membershipId,
      title: row.title,
      activities: row.activities,
      reportDate: row.reportDate,
      status: row.status,
      submittedAt: row.submittedAt,
      feedback: row.feedback,
      reviewedAt: row.reviewedAt,
      versionNo: row.versionNo,
      classroom: { id: row.classroomId, name: row.classroomName },
      files: dailyFiles.get(row.id) ?? [],
    })),
    weeklyReports: weeklyRows.results.map((row) => ({
      id: row.id,
      membershipId: row.membershipId,
      weekStart: row.weekStart,
      weekEnd: row.weekEnd,
      status: row.status,
      submittedAt: row.submittedAt,
      feedback: row.feedback,
      reviewedAt: row.reviewedAt,
      generatedAt: row.generatedAt,
      classroom: { id: row.classroomId, name: row.classroomName },
      file: fileDto({
        id: row.generatedFileId,
        originalName: row.fileName,
        mimeType: row.fileMimeType,
        sizeBytes: row.fileSizeBytes,
        category: row.fileCategory,
        createdAt: row.fileCreatedAt,
      }),
    })),
    pagination: {
      dailyReports: { page: dailyPage.page, pageSize: dailyPage.pageSize, total: dailyPage.total, totalPages: dailyPage.totalPages },
      weeklyReports: { page: weeklyPage.page, pageSize: weeklyPage.pageSize, total: weeklyPage.total, totalPages: weeklyPage.totalPages },
    },
  };
}

export async function reviewDailyAccomplishment(
  database: D1Database,
  actor: AuthenticatedActor,
  reportId: string,
  status: ReviewStatus,
  rawFeedback?: string,
  requestId?: string,
) {
  requireRole(actor, "INSTRUCTOR");
  const feedback = feedbackValue(status, rawFeedback);
  const current = await database.prepare(`
    SELECT d.id, d.membership_id AS membershipId, d.version_no AS versionNo, d.status
    FROM daily_accomplishment_reports d
    INNER JOIN classroom_memberships cm ON cm.id = d.membership_id
    INNER JOIN classrooms c ON c.id = cm.classroom_id
    WHERE d.id = ? AND (c.instructor_user_id = ? OR EXISTS (SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'))
    LIMIT 1
  `).bind(reportId, actor.userId, actor.userId).first<{ id: string; membershipId: string; versionNo: number; status: string }>();
  if (!current) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  if (current.status !== "SUBMITTED") {
    throw new RequestError(409, "REPORT_ALREADY_REVIEWED", "Only a submitted report can be reviewed.");
  }
  const timestamp = new Date().toISOString();
  const results = await database.batch([
    database.prepare(`
      UPDATE daily_accomplishment_reports
      SET status = ?, reviewed_by = ?, feedback = ?, reviewed_at = ?, updated_at = ?
      WHERE id = ? AND status = 'SUBMITTED' AND version_no = ?
        AND EXISTS (
          SELECT 1 FROM daily_report_versions v
          WHERE v.daily_report_id = daily_accomplishment_reports.id
            AND v.version_no = daily_accomplishment_reports.version_no
            AND v.review_status IS NULL
        )
        AND EXISTS (
          SELECT 1 FROM classroom_memberships cm
          INNER JOIN classrooms c ON c.id = cm.classroom_id
          WHERE cm.id = daily_accomplishment_reports.membership_id AND (c.instructor_user_id = ? OR EXISTS (SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'))
        )
    `).bind(status, actor.userId, feedback, timestamp, timestamp, reportId, current.versionNo, actor.userId, actor.userId),
    database.prepare(`
      UPDATE daily_report_versions
      SET review_status = ?, reviewed_by = ?, feedback = ?, reviewed_at = ?
      WHERE daily_report_id = ? AND version_no = ? AND review_status IS NULL
        AND changes() = 1
    `).bind(status, actor.userId, feedback, timestamp, reportId, current.versionNo),
    database.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
      SELECT ?, ?, 'DAILY_REPORT_REVIEWED', 'DAILY_REPORT', ?, ?, NULL, ?
      WHERE changes() = 1
    `).bind(makeId(), actor.userId, reportId, JSON.stringify({
      membershipId: current.membershipId,
      versionNo: current.versionNo,
      status,
      requestId: requestId ?? null,
    }), timestamp),
  ]);
  if (results[0].meta.changes !== 1 || results[1].meta.changes !== 1) {
    throw new RequestError(409, "REPORT_REVIEW_CONFLICT", "This report changed before it could be reviewed. Refresh and try again.");
  }
  return { reportId, status, feedback, reviewedAt: timestamp, versionNo: current.versionNo };
}

export async function reviewWeeklyAccomplishment(
  database: D1Database,
  actor: AuthenticatedActor,
  reportId: string,
  status: ReviewStatus,
  rawFeedback?: string,
  requestId?: string,
) {
  requireRole(actor, "INSTRUCTOR");
  const feedback = feedbackValue(status, rawFeedback);
  const current = await database.prepare(`
    SELECT w.id, w.membership_id AS membershipId, w.status
    FROM weekly_accomplishment_reports w
    INNER JOIN classroom_memberships cm ON cm.id = w.membership_id
    INNER JOIN classrooms c ON c.id = cm.classroom_id
    WHERE w.id = ? AND (c.instructor_user_id = ? OR EXISTS (SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'))
    LIMIT 1
  `).bind(reportId, actor.userId, actor.userId).first<{ id: string; membershipId: string; status: string }>();
  if (!current) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  if (current.status !== "SUBMITTED") {
    throw new RequestError(409, "REPORT_ALREADY_REVIEWED", "Only a submitted report can be reviewed.");
  }
  const timestamp = new Date().toISOString();
  const results = await database.batch([
    database.prepare(`
      UPDATE weekly_accomplishment_reports
      SET status = ?, reviewed_by = ?, feedback = ?, reviewed_at = ?
      WHERE id = ? AND status = 'SUBMITTED'
        AND EXISTS (
          SELECT 1 FROM classroom_memberships cm
          INNER JOIN classrooms c ON c.id = cm.classroom_id
          WHERE cm.id = weekly_accomplishment_reports.membership_id AND (c.instructor_user_id = ? OR EXISTS (SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED' AND ci.permission = 'EDIT'))
        )
    `).bind(status, actor.userId, feedback, timestamp, reportId, actor.userId, actor.userId),
    database.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
      SELECT ?, ?, 'WEEKLY_REPORT_REVIEWED', 'WEEKLY_REPORT', ?, ?, NULL, ?
      WHERE changes() = 1
    `).bind(makeId(), actor.userId, reportId, JSON.stringify({
      membershipId: current.membershipId,
      status,
      requestId: requestId ?? null,
    }), timestamp),
  ]);
  if (results[0].meta.changes !== 1) {
    throw new RequestError(409, "REPORT_REVIEW_CONFLICT", "This report changed before it could be reviewed. Refresh and try again.");
  }
  return { reportId, status, feedback, reviewedAt: timestamp };
}
