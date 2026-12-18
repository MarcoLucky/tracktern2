import { RequestError } from "@/server/http";
import { requireInstructorClassroomAccess } from "@/server/dal/access";
import { requireRole, type AuthenticatedActor } from "@/server/auth/session";
import type { FileMetadataDto } from "@/shared/files";
import { addDays, weeklyReportDueDate } from "@/server/accomplishments/weekly-service";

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

type DailyReportSubmission = {
  attendanceId?: string;
  reportId?: string;
  title: string;
  activities: string;
  attachmentIds: string[];
};

type WeeklyDashboardStatus = "ALL" | "SUBMITTED" | "REVIEWED" | "NEEDS_REVISION";
type WeeklyDashboardOptions = {
  month?: string;
  weekStart?: string;
  search?: string;
  status?: WeeklyDashboardStatus;
  page?: number;
  pageSize?: number;
};

function makeId(): string {
  return crypto.randomUUID();
}

function pagination(options: PaginationOptions, total: number, requestedPage = options.page ?? 1) {
  const pageSize = Math.min(Math.max(1, options.pageSize ?? 25), 50);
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
  const values = reportIds.flatMap((id) => {
    const versionNo = versionNos.get(id);
    return [id.split(":")[0], versionNo];
  });
  const rows = await database.prepare(`
    SELECT f.daily_report_id AS reportId, f.version_no AS versionNo, a.id, a.original_name AS originalName,
      a.mime_type AS mimeType, a.size_bytes AS sizeBytes, a.category,
      a.created_at AS createdAt
    FROM daily_report_version_files f
    INNER JOIN file_assets a ON a.id = f.file_id
    WHERE ${filters}
    ORDER BY a.created_at, a.id
  `).bind(...values).all<FileRow & { reportId: string; versionNo: number }>();
  for (const row of rows.results) {
    const groupKey = versionNos.has(`${row.reportId}:${row.versionNo}`)
      ? `${row.reportId}:${row.versionNo}`
      : row.reportId;
    const files = grouped.get(groupKey) ?? [];
    files.push(fileDto(row));
    grouped.set(groupKey, files);
  }
  return grouped;
}

async function instructorOwnsClassroom(database: D1Database, actor: AuthenticatedActor, classroomId: string) {
  await requireInstructorClassroomAccess(database, actor, classroomId, "REVIEW");
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validMonth(value: string): boolean {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return false;
  const date = new Date(`${value}-01T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 7) === value;
}

function isMonday(value: string): boolean {
  return new Date(`${value}T00:00:00.000Z`).getUTCDay() === 1;
}

function manilaToday(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  if (!year || !month || !day) throw new Error("Unable to determine the current date in Asia/Manila.");
  return `${year}-${month}-${day}`;
}

function mondayOf(value: string): string {
  const dayOfWeek = new Date(`${value}T00:00:00.000Z`).getUTCDay();
  return addDays(value, -(dayOfWeek === 0 ? 6 : dayOfWeek - 1));
}

function weekStartsOverlappingMonth(month: string): string[] {
  const monthStart = `${month}-01`;
  const nextMonth = new Date(`${monthStart}T00:00:00.000Z`);
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
  const monthEnd = addDays(nextMonth.toISOString().slice(0, 10), -1);
  const weekStarts: string[] = [];
  for (let weekStart = mondayOf(monthStart); weekStart <= monthEnd; weekStart = addDays(weekStart, 7)) {
    weekStarts.push(weekStart);
  }
  return weekStarts;
}

export async function listInstructorWeeklyReportDashboard(
  database: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  options: WeeklyDashboardOptions = {},
) {
  await instructorOwnsClassroom(database, actor, classroomId);
  if (options.month && !validMonth(options.month)) {
    throw new RequestError(422, "VALIDATION_FAILED", "Choose a valid month to view report weeks.", {
      month: "Use YYYY-MM format.",
    });
  }
  if (options.weekStart && (!validDate(options.weekStart) || !isMonday(options.weekStart))) {
    throw new RequestError(422, "VALIDATION_FAILED", "Choose a Monday to view weekly reports.", {
      weekStart: "Use a valid Monday date in YYYY-MM-DD format.",
    });
  }

  const classroom = await database.prepare(`
    SELECT weekly_report_due_day AS dueDay FROM classrooms WHERE id = ? LIMIT 1
  `).bind(classroomId).first<{ dueDay: number }>();
  if (!classroom) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");

  const currentWeekStart = mondayOf(manilaToday());
  const defaultWeekStart = addDays(currentWeekStart, -7);
  const month = options.month ?? options.weekStart?.slice(0, 7) ?? defaultWeekStart.slice(0, 7);
  const visibleWeekStarts = options.month
    ? weekStartsOverlappingMonth(month)
    : [defaultWeekStart, currentWeekStart, addDays(currentWeekStart, 7)];
  let selectedWeekStart = options.weekStart;
  if (!selectedWeekStart) {
    if (options.month) {
      const currentOrPastWeeks = visibleWeekStarts.filter((weekStart) => weekStart <= currentWeekStart);
      selectedWeekStart = currentOrPastWeeks[currentOrPastWeeks.length - 1] ?? visibleWeekStarts[0];
    } else {
      selectedWeekStart = defaultWeekStart;
    }
  } else if (options.month && !visibleWeekStarts.includes(selectedWeekStart)) {
    throw new RequestError(422, "VALIDATION_FAILED", "Choose a report week that overlaps the selected month.", {
      weekStart: "Choose a week shown for the selected month.",
    });
  }
  const summaryWeekStarts = [...new Set([...visibleWeekStarts, selectedWeekStart])];
  const totalInternsRow = await database.prepare(`
    SELECT COUNT(DISTINCT cm.id) AS total
    FROM classroom_memberships cm
    INNER JOIN users u ON u.id = cm.intern_user_id
    INNER JOIN intern_profiles p ON p.user_id = u.id
    WHERE cm.classroom_id = ? AND cm.status = 'ACTIVE' AND u.status = 'ACTIVE'
  `).bind(classroomId).first<{ total: number }>();
  const placeholders = summaryWeekStarts.map(() => "?").join(", ");
  const summaryRows = await database.prepare(`
    SELECT w.week_start AS weekStart,
      COUNT(*) AS submitted,
      SUM(CASE WHEN w.status = 'SUBMITTED' THEN 1 ELSE 0 END) AS pendingReview,
      SUM(CASE WHEN w.status IN ('APPROVED', 'NEEDS_REVISION') THEN 1 ELSE 0 END) AS reviewed
    FROM weekly_accomplishment_reports w
    INNER JOIN classroom_memberships cm ON cm.id = w.membership_id
    WHERE cm.classroom_id = ? AND w.week_start IN (${placeholders})
      AND w.status IN ('SUBMITTED', 'APPROVED', 'NEEDS_REVISION')
    GROUP BY w.week_start
  `).bind(classroomId, ...summaryWeekStarts).all<{
    weekStart: string;
    submitted: number;
    pendingReview: number;
    reviewed: number;
  }>();
  const summariesByWeek = new Map(summaryRows.results.map((row) => [row.weekStart, row]));
  const totalInterns = totalInternsRow?.total ?? 0;
  const weekSummary = (weekStart: string) => {
    const counts = summariesByWeek.get(weekStart);
    const submitted = counts?.submitted ?? 0;
    return {
      weekStart,
      weekEnd: addDays(weekStart, 6),
      dueDate: weeklyReportDueDate(weekStart, classroom.dueDay),
      totalInterns,
      submitted,
      pending: weekStart === currentWeekStart ? Math.max(0, totalInterns - submitted) : 0,
      pendingReview: counts?.pendingReview ?? 0,
      reviewed: counts?.reviewed ?? 0,
    };
  };
  const weeks = visibleWeekStarts.map(weekSummary);
  const selectedWeek = weekSummary(selectedWeekStart);

  const where = [
    "cm.classroom_id = ?",
    "(c.instructor_user_id = ? OR EXISTS (SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED'))",
    "w.week_start = ?",
    "w.status IN ('SUBMITTED', 'APPROVED', 'NEEDS_REVISION')",
  ];
  const bindings: (string | number)[] = [
    classroomId,
    actor.userId,
    actor.userId,
    selectedWeekStart,
  ];
  const status = options.status ?? "ALL";
  if (status !== "ALL") {
    where.push("w.status = ?");
    bindings.push(status === "REVIEWED" ? "APPROVED" : status);
  }
  const search = options.search?.trim() ?? "";
  if (search) {
    where.push("(instr(lower(u.first_name || ' ' || u.last_name), lower(?)) > 0 OR instr(lower(p.intern_code), lower(?)) > 0)");
    bindings.push(search, search);
  }
  const whereClause = where.join(" AND ");
  const reportCount = await database.prepare(`
    SELECT COUNT(*) AS total
    FROM weekly_accomplishment_reports w
    INNER JOIN classroom_memberships cm ON cm.id = w.membership_id
    INNER JOIN classrooms c ON c.id = cm.classroom_id
    INNER JOIN users u ON u.id = cm.intern_user_id
    INNER JOIN intern_profiles p ON p.user_id = u.id
    WHERE ${whereClause}
  `).bind(...bindings).first<{ total: number }>();
  const reportPage = pagination(
    { page: options.page, pageSize: options.pageSize },
    reportCount?.total ?? 0,
  );
  const reportRows = await database.prepare(`
    SELECT w.id, w.membership_id AS membershipId, w.week_start AS weekStart,
      w.week_end AS weekEnd, COALESCE(sv.generated_file_id, w.generated_file_id) AS generatedFileId,
      w.status, w.submitted_at AS submittedAt, w.feedback,
      w.reviewed_at AS reviewedAt, w.generated_at AS generatedAt,
      w.version AS expectedVersion, sv.id AS versionId, sv.version_no AS versionNo,
      cm.intern_user_id AS internUserId, u.first_name AS internFirstName,
      u.last_name AS internLastName, p.intern_code AS internCode,
      CASE WHEN cm.status = 'ACTIVE' THEN p.profile_file_id ELSE NULL END AS internProfileImageId,
      COALESCE(
        (SELECT MIN(versionItem.attendance_date)
          FROM weekly_report_version_items versionItem
          WHERE versionItem.weekly_version_id = sv.id
            AND versionItem.attendance_date IS NOT NULL),
        (SELECT MIN(attendance.attendance_date)
          FROM weekly_report_items legacyItem
          INNER JOIN daily_accomplishment_reports daily
            ON daily.id = legacyItem.daily_report_id
            AND daily.membership_id = legacyItem.membership_id
          INNER JOIN attendance_records attendance
            ON attendance.id = daily.attendance_id
            AND attendance.membership_id = daily.membership_id
          WHERE legacyItem.weekly_report_id = w.id
            AND legacyItem.membership_id = cm.id),
        w.week_start
      ) AS firstEntryDate,
      COALESCE(
        (SELECT MAX(versionItem.attendance_date)
          FROM weekly_report_version_items versionItem
          WHERE versionItem.weekly_version_id = sv.id
            AND versionItem.attendance_date IS NOT NULL),
        (SELECT MAX(attendance.attendance_date)
          FROM weekly_report_items legacyItem
          INNER JOIN daily_accomplishment_reports daily
            ON daily.id = legacyItem.daily_report_id
            AND daily.membership_id = legacyItem.membership_id
          INNER JOIN attendance_records attendance
            ON attendance.id = daily.attendance_id
            AND attendance.membership_id = daily.membership_id
          WHERE legacyItem.weekly_report_id = w.id
            AND legacyItem.membership_id = cm.id),
        w.week_end
      ) AS lastEntryDate,
      f.original_name AS fileName, f.mime_type AS fileMimeType,
      f.size_bytes AS fileSizeBytes, f.category AS fileCategory, f.created_at AS fileCreatedAt
    FROM weekly_accomplishment_reports w
    INNER JOIN classroom_memberships cm ON cm.id = w.membership_id
    INNER JOIN classrooms c ON c.id = cm.classroom_id
    INNER JOIN users u ON u.id = cm.intern_user_id
    INNER JOIN intern_profiles p ON p.user_id = u.id
    LEFT JOIN weekly_report_versions sv ON sv.id = w.latest_submitted_version_id
    INNER JOIN file_assets f ON f.id = COALESCE(sv.generated_file_id, w.generated_file_id)
    WHERE ${whereClause}
    ORDER BY w.submitted_at DESC, w.id DESC
    LIMIT ? OFFSET ?
  `).bind(...bindings, reportPage.pageSize, reportPage.offset).all<{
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
    expectedVersion: number;
    versionId: string | null;
    versionNo: number | null;
    internUserId: string;
    internFirstName: string;
    internLastName: string;
    internCode: string;
    internProfileImageId: string | null;
    firstEntryDate: string;
    lastEntryDate: string;
    fileName: string;
    fileMimeType: string;
    fileSizeBytes: number;
    fileCategory: string;
    fileCreatedAt: string;
  }>();

  return {
    classroomId,
    month,
    weeks,
    selectedWeek,
    weeklyReports: reportRows.results.map((row) => ({
      id: row.id,
      membershipId: row.membershipId,
      weekStart: row.weekStart,
      weekEnd: row.weekEnd,
      firstEntryDate: row.firstEntryDate,
      lastEntryDate: row.lastEntryDate,
      status: row.status,
      submittedAt: row.submittedAt,
      feedback: row.feedback,
      reviewedAt: row.reviewedAt,
      generatedAt: row.generatedAt,
      expectedVersion: row.expectedVersion,
      versionId: row.versionId,
      versionNo: row.versionNo,
      intern: {
        userId: row.internUserId,
        firstName: row.internFirstName,
        lastName: row.internLastName,
        internCode: row.internCode,
        profileImageId: row.internProfileImageId,
      },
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
      weeklyReports: {
        page: reportPage.page,
        pageSize: reportPage.pageSize,
        total: reportPage.total,
        totalPages: reportPage.totalPages,
      },
    },
  };
}

export async function listInstructorAccomplishments(
  database: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  options: PaginationOptions = {},
) {
  await instructorOwnsClassroom(database, actor, classroomId);
  const weeklyCount = await database.prepare(`
    SELECT COUNT(*) AS total
    FROM weekly_accomplishment_reports w
    INNER JOIN classroom_memberships cm ON cm.id = w.membership_id
    INNER JOIN classrooms c ON c.id = cm.classroom_id
    WHERE cm.classroom_id = ? AND (c.instructor_user_id = ? OR EXISTS (SELECT 1 FROM classroom_instructors ci WHERE ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED')) AND w.status <> 'GENERATED'
  `).bind(classroomId, actor.userId, actor.userId).first<{ total: number }>();
  const weeklyPage = pagination(options, weeklyCount?.total ?? 0, options.weeklyPage);
  const weeklyRows = await database.prepare(`
    SELECT w.id, w.membership_id AS membershipId, w.week_start AS weekStart,
      w.week_end AS weekEnd, COALESCE(sv.generated_file_id, w.generated_file_id) AS generatedFileId,
      w.status, w.submitted_at AS submittedAt, w.feedback,
      w.reviewed_at AS reviewedAt, w.generated_at AS generatedAt,
      w.version AS expectedVersion, sv.id AS versionId, sv.version_no AS versionNo,
      cm.intern_user_id AS internUserId, u.first_name AS internFirstName,
      u.last_name AS internLastName, p.intern_code AS internCode,
      f.original_name AS fileName, f.mime_type AS fileMimeType,
      f.size_bytes AS fileSizeBytes, f.category AS fileCategory, f.created_at AS fileCreatedAt
    FROM weekly_accomplishment_reports w
    INNER JOIN classroom_memberships cm ON cm.id = w.membership_id
    INNER JOIN classrooms c ON c.id = cm.classroom_id
    INNER JOIN users u ON u.id = cm.intern_user_id
    INNER JOIN intern_profiles p ON p.user_id = u.id
    LEFT JOIN weekly_report_versions sv ON sv.id = w.latest_submitted_version_id
    INNER JOIN file_assets f ON f.id = COALESCE(sv.generated_file_id, w.generated_file_id)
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
    expectedVersion: number;
    versionId: string | null;
    versionNo: number | null;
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
      expectedVersion: row.expectedVersion,
      versionId: row.versionId,
      versionNo: row.versionNo,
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
      weeklyReports: { page: weeklyPage.page, pageSize: weeklyPage.pageSize, total: weeklyPage.total, totalPages: weeklyPage.totalPages },
    },
  };
}

export async function listInternAccomplishments(
  database: D1Database,
  actor: AuthenticatedActor,
  options: PaginationOptions & { classroomId?: string } = {},
) {
  requireRole(actor, "INTERN");
  const scope = options.classroomId
    ? "AND cm.classroom_id = ?"
    : "AND cm.status = 'ACTIVE' AND EXISTS (SELECT 1 FROM classrooms active_class WHERE active_class.id = cm.classroom_id AND active_class.status = 'ACTIVE' AND active_class.archived_at IS NULL)";
  const scopeValues = options.classroomId ? [actor.userId, options.classroomId] : [actor.userId];
  const dailyCount = await database.prepare(`
    SELECT COUNT(*) AS total FROM daily_accomplishment_reports d
    INNER JOIN classroom_memberships cm ON cm.id = d.membership_id
    WHERE cm.intern_user_id = ? ${scope}
  `).bind(...scopeValues).first<{ total: number }>();
  const weeklyCount = await database.prepare(`
    SELECT COUNT(*) AS total FROM weekly_accomplishment_reports w
    INNER JOIN classroom_memberships cm ON cm.id = w.membership_id
    WHERE cm.intern_user_id = ? ${scope}
  `).bind(...scopeValues).first<{ total: number }>();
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
    WHERE cm.intern_user_id = ? ${scope}
    ORDER BY a.attendance_date DESC, d.updated_at DESC, d.id DESC
    LIMIT ? OFFSET ?
  `).bind(...scopeValues, dailyPage.pageSize, dailyPage.offset).all<{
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
  const versionRows = dailyRows.results.length
    ? await database.prepare(`
      SELECT v.daily_report_id AS reportId, v.version_no AS versionNo, v.title, v.activities,
        v.submitted_at AS submittedAt, v.review_status AS reviewStatus, v.feedback,
        v.reviewed_at AS reviewedAt
      FROM daily_report_versions v
      WHERE v.daily_report_id IN (${dailyRows.results.map(() => "?").join(",")})
      ORDER BY v.daily_report_id, v.version_no DESC
    `).bind(...dailyRows.results.map((row) => row.id)).all<{
      reportId: string; versionNo: number; title: string; activities: string;
      submittedAt: string; reviewStatus: string | null; feedback: string | null; reviewedAt: string | null;
    }>()
    : { results: [] };
  const versionFiles = await reportFiles(
    database,
    versionRows.results.map((row) => `${row.reportId}:${row.versionNo}`),
    new Map(versionRows.results.map((row) => [`${row.reportId}:${row.versionNo}`, row.versionNo])),
  );
  const versionsByReport = new Map<string, Array<{
    versionNo: number; title: string; activities: string; submittedAt: string;
    reviewStatus: string | null; feedback: string | null; reviewedAt: string | null; files: FileMetadataDto[];
  }>>();
  for (const row of versionRows.results) {
    const versions = versionsByReport.get(row.reportId) ?? [];
    versions.push({
      versionNo: row.versionNo,
      title: row.title,
      activities: row.activities,
      submittedAt: row.submittedAt,
      reviewStatus: row.reviewStatus,
      feedback: row.feedback,
      reviewedAt: row.reviewedAt,
      files: versionFiles.get(`${row.reportId}:${row.versionNo}`) ?? [],
    });
    versionsByReport.set(row.reportId, versions);
  }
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
    WHERE cm.intern_user_id = ? ${scope}
    ORDER BY w.week_start DESC, w.generated_at DESC, w.id DESC
    LIMIT ? OFFSET ?
  `).bind(...scopeValues, weeklyPage.pageSize, weeklyPage.offset).all<{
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
      versions: versionsByReport.get(row.id) ?? [],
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
    SELECT a.id AS attendanceId, a.attendance_date AS reportDate, d.id AS reportId,
      d.status AS reportStatus, d.title, d.activities, d.version_no AS versionNo,
      d.submitted_at AS submittedAt, d.feedback, d.reviewed_at AS reviewedAt,
      c.daily_report_unsubmit_hours AS unsubmitHours
    FROM attendance_records a
    INNER JOIN classroom_memberships cm ON cm.id = a.membership_id AND cm.intern_user_id = a.intern_user_id
    INNER JOIN classrooms c ON c.id = cm.classroom_id
    LEFT JOIN daily_accomplishment_reports d ON d.attendance_id = a.id AND d.membership_id = a.membership_id
    WHERE a.intern_user_id = ? AND a.status = 'COMPLETE' AND a.time_out_at IS NOT NULL
      AND a.attendance_date >= ? AND a.attendance_date < ?
    ORDER BY a.attendance_date
  `).bind(actor.userId, firstDate, endDate).all<{
    attendanceId: string; reportDate: string; reportId: string | null; reportStatus: string | null;
    title: string | null; activities: string | null; versionNo: number | null;
    submittedAt: string | null; feedback: string | null; reviewedAt: string | null; unsubmitHours: number;
  }>();
  const draftReportIds = rows.results.filter((row) => row.reportStatus === "DRAFT" && row.reportId).map((row) => row.reportId as string);
  const draftFiles = draftReportIds.length
    ? await database.prepare(`
      SELECT a.parent_id AS reportId, a.id, a.original_name AS originalName, a.mime_type AS mimeType,
        a.size_bytes AS sizeBytes, a.category, a.created_at AS createdAt
      FROM file_assets a
      WHERE a.parent_id IN (${draftReportIds.map(() => "?").join(",")})
        AND a.owner_user_id = ? AND a.category = 'DAILY_REPORT_ATTACHMENT'
        AND NOT EXISTS (SELECT 1 FROM daily_report_version_files f WHERE f.file_id = a.id)
      ORDER BY a.created_at, a.id
    `).bind(...draftReportIds, actor.userId).all<FileRow & { reportId: string }>()
    : { results: [] };
  const draftFilesByReport = new Map<string, FileMetadataDto[]>();
  for (const row of draftFiles.results) {
    const files = draftFilesByReport.get(row.reportId) ?? [];
    files.push(fileDto(row));
    draftFilesByReport.set(row.reportId, files);
  }
  const hasClass = Boolean(await database.prepare(`
    SELECT id FROM classroom_memberships WHERE intern_user_id = ? LIMIT 1
  `).bind(actor.userId).first<{ id: string }>());
  const reports = new Map(rows.results.map((row) => [row.reportDate, row]));
  const daysInMonth = new Date(Date.UTC(nextMonth.getUTCFullYear(), nextMonth.getUTCMonth(), 0)).getUTCDate();
  const days = Array.from({ length: daysInMonth }, (_, index) => {
    const date = `${month}-${String(index + 1).padStart(2, "0")}`;
    const row = reports.get(date);
    const status = !row ? "NO_DTR"
      : row.reportStatus === "SUBMITTED" ? "SUBMITTED"
        : row.reportStatus === "APPROVED" ? "APPROVED"
          : row.reportStatus === "NEEDS_REVISION" ? "NEEDS_REVISION"
            : "DTR_ONLY";
    return {
      date,
      status,
      selectable: Boolean(row),
      ...(row ? {
        attendanceId: row.attendanceId,
        reportId: row.reportId,
        reportStatus: row.reportStatus,
        title: row.title,
        activities: row.activities,
        versionNo: row.versionNo,
        submittedAt: row.submittedAt,
        feedback: row.feedback,
        reviewedAt: row.reviewedAt,
        unsubmitUntil: row.submittedAt && row.reportStatus === "SUBMITTED" && row.unsubmitHours > 0
          ? new Date(Date.parse(row.submittedAt) + row.unsubmitHours * 60 * 60 * 1000).toISOString()
          : null,
        canUnsubmit: Boolean(row.submittedAt && row.reportStatus === "SUBMITTED" && row.unsubmitHours > 0
          && Date.now() <= Date.parse(row.submittedAt) + row.unsubmitHours * 60 * 60 * 1000),
        files: row.reportStatus === "DRAFT" && row.reportId ? draftFilesByReport.get(row.reportId) ?? [] : [],
      } : {}),
    };
  });
  return { month, hasClass, days };
}

function validateDailyReportText(title: string, activities: string) {
  if (!title.trim() || title.length > 120 || !activities.trim() || activities.length > 10_000) {
    throw new RequestError(422, "VALIDATION_FAILED", "Please check your report details.", {
      ...(!title.trim() ? { title: "Enter a task title." } : title.length > 120 ? { title: "Use no more than 120 characters." } : {}),
      ...(!activities.trim() ? { activities: "Describe your tasks and activities." } : activities.length > 10_000 ? { activities: "Use no more than 10,000 characters." } : {}),
    });
  }
}

async function validateDailyReportAttachments(
  database: D1Database,
  actor: AuthenticatedActor,
  attendanceId: string,
  attachmentIds: string[],
) {
  if (attachmentIds.length > 5 || new Set(attachmentIds).size !== attachmentIds.length) {
    throw new RequestError(422, "VALIDATION_FAILED", "Please check the report attachments.", { attachmentIds: "Choose up to five unique attachments." });
  }
  if (!attachmentIds.length) return;
  const placeholders = attachmentIds.map(() => "?").join(",");
  const ownedFiles = await database.prepare(`
    SELECT COUNT(*) AS total FROM file_assets
    WHERE id IN (${placeholders}) AND parent_id = ? AND owner_user_id = ? AND category = 'DAILY_REPORT_ATTACHMENT'
  `).bind(...attachmentIds, attendanceId, actor.userId).first<{ total: number }>();
  if (ownedFiles?.total !== attachmentIds.length) {
    throw new RequestError(422, "INVALID_ATTACHMENT", "One or more attachments are not available for this report.");
  }
}

function reportVersionStatements(
  database: D1Database,
  actor: AuthenticatedActor,
  reportId: string,
  versionNo: number,
  attendanceId: string,
  attachmentIds: string[],
  timestamp: string,
  membershipId: string,
  requestId?: string,
) {
  return [
    database.prepare(`
      INSERT INTO daily_report_versions (
        daily_report_id, version_no, title, activities, submitted_at,
        review_status, reviewed_by, feedback, reviewed_at
      )
      SELECT id, ?, title, activities, ?, NULL, NULL, NULL, NULL
      FROM daily_accomplishment_reports WHERE id = ? AND status = 'SUBMITTED' AND version_no = ? AND submitted_at = ?
    `).bind(versionNo, timestamp, reportId, versionNo, timestamp),
    ...attachmentIds.map((fileId) => database.prepare(`
      INSERT INTO daily_report_version_files (daily_report_id, version_no, file_id)
      SELECT ?, ?, id FROM file_assets
      WHERE id = ? AND parent_id = ? AND owner_user_id = ? AND category = 'DAILY_REPORT_ATTACHMENT'
    `).bind(reportId, versionNo, fileId, attendanceId, actor.userId)),
    database.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
      SELECT ?, ?, 'DAILY_REPORT_SUBMITTED', 'DAILY_REPORT', ?, ?, NULL, ?
      WHERE EXISTS (SELECT 1 FROM daily_report_versions WHERE daily_report_id = ? AND version_no = ? AND submitted_at = ?)
    `).bind(makeId(), actor.userId, reportId, JSON.stringify({ membershipId, versionNo, requestId: requestId ?? null }), timestamp, reportId, versionNo, timestamp),
  ];
}

export async function submitInternDailyAccomplishment(
  database: D1Database,
  actor: AuthenticatedActor,
  input: DailyReportSubmission,
  requestId?: string,
) {
  requireRole(actor, "INTERN");
  validateDailyReportText(input.title, input.activities);
  const attachmentIds = input.attachmentIds;
  const timestamp = new Date().toISOString();
  if (!input.reportId) {
    if (!input.attendanceId) throw new RequestError(422, "VALIDATION_FAILED", "Select a completed DTR date.", { attendanceId: "A completed DTR is required." });
    const attendance = await database.prepare(`
      SELECT a.id, a.membership_id AS membershipId
      FROM attendance_records a INNER JOIN classroom_memberships cm ON cm.id = a.membership_id
      WHERE a.id = ? AND cm.intern_user_id = ? AND a.status = 'COMPLETE' AND a.time_out_at IS NOT NULL
    `).bind(input.attendanceId, actor.userId).first<{ id: string; membershipId: string }>();
    if (!attendance) throw new RequestError(404, "DTR_NOT_ELIGIBLE", "A completed DTR for this date was not found.");
    const existing = await database.prepare("SELECT id FROM daily_accomplishment_reports WHERE attendance_id = ?")
      .bind(attendance.id).first<{ id: string }>();
    if (existing) throw new RequestError(409, "REPORT_ALREADY_EXISTS", "A report already exists for this DTR.");
    await validateDailyReportAttachments(database, actor, attendance.id, attachmentIds);
    const reportId = makeId();
    const versionNo = 1;
    try {
      const results = await database.batch([
        database.prepare(`
          INSERT INTO daily_accomplishment_reports (
            id, attendance_id, membership_id, title, activities, status, submitted_at,
            reviewed_by, feedback, reviewed_at, version_no, created_at, updated_at
          ) SELECT ?, a.id, a.membership_id, ?, ?, 'SUBMITTED', ?, NULL, NULL, NULL, ?, ?, ?
            FROM attendance_records a
            WHERE a.id = ? AND a.intern_user_id = ? AND a.status = 'COMPLETE' AND a.time_out_at IS NOT NULL
              AND NOT EXISTS (SELECT 1 FROM daily_accomplishment_reports WHERE attendance_id = a.id)
        `).bind(reportId, input.title.trim(), input.activities.trim(), timestamp, versionNo, timestamp, timestamp, attendance.id, actor.userId),
        ...reportVersionStatements(database, actor, reportId, versionNo, attendance.id, attachmentIds, timestamp, attendance.membershipId, requestId),
      ]);
      if (results[0].meta.changes !== 1 || results[1].meta.changes !== 1) {
        throw new RequestError(409, "REPORT_SUBMISSION_CONFLICT", "This report changed before submission. Refresh and try again.");
      }
    } catch (error) {
      const duplicate = await database.prepare("SELECT id FROM daily_accomplishment_reports WHERE attendance_id = ?")
        .bind(attendance.id).first<{ id: string }>();
      if (duplicate) throw new RequestError(409, "REPORT_ALREADY_EXISTS", "A report already exists for this DTR.");
      throw error;
    }
    return { reportId, status: "SUBMITTED", versionNo, submittedAt: timestamp };
  }

  const current = await database.prepare(`
    SELECT d.attendance_id AS attendanceId, d.membership_id AS membershipId,
      d.status, d.version_no AS versionNo,
      EXISTS (SELECT 1 FROM daily_report_versions v WHERE v.daily_report_id = d.id) AS hasVersions
    FROM daily_accomplishment_reports d
    INNER JOIN classroom_memberships cm ON cm.id = d.membership_id
    INNER JOIN attendance_records a ON a.id = d.attendance_id AND a.membership_id = d.membership_id
    WHERE d.id = ? AND cm.intern_user_id = ? AND a.status = 'COMPLETE' AND a.time_out_at IS NOT NULL
  `).bind(input.reportId, actor.userId).first<{
    attendanceId: string; membershipId: string; status: string; versionNo: number; hasVersions: number;
  }>();
  if (!current) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  if (current.status !== "DRAFT" && current.status !== "NEEDS_REVISION") {
    throw new RequestError(409, "REPORT_NOT_SUBMITTABLE", "Only an unsubmitted or revision-requested report can be submitted.");
  }
  await validateDailyReportAttachments(database, actor, current.attendanceId, attachmentIds);
  const versionNo = current.hasVersions ? current.versionNo + 1 : current.versionNo;
  const results = await database.batch([
    database.prepare(`
      UPDATE daily_accomplishment_reports
      SET title = ?, activities = ?, status = 'SUBMITTED', submitted_at = ?, feedback = NULL,
        reviewed_by = NULL, reviewed_at = NULL, version_no = ?, updated_at = ?
      WHERE id = ? AND status = ? AND version_no = ?
        AND EXISTS (SELECT 1 FROM classroom_memberships cm WHERE cm.id = membership_id AND cm.intern_user_id = ?)
        AND EXISTS (SELECT 1 FROM attendance_records a WHERE a.id = attendance_id AND a.membership_id = membership_id AND a.status = 'COMPLETE' AND a.time_out_at IS NOT NULL)
    `).bind(input.title.trim(), input.activities.trim(), timestamp, versionNo, timestamp, input.reportId, current.status, current.versionNo, actor.userId),
    ...reportVersionStatements(database, actor, input.reportId, versionNo, current.attendanceId, attachmentIds, timestamp, current.membershipId, requestId),
  ]);
  if (results[0].meta.changes !== 1 || results[1].meta.changes !== 1) {
    throw new RequestError(409, "REPORT_SUBMISSION_CONFLICT", "This report changed before submission. Refresh and try again.");
  }
  return { reportId: input.reportId, status: "SUBMITTED", versionNo, submittedAt: timestamp };
}

export async function unsubmitInternDailyAccomplishment(
  database: D1Database,
  actor: AuthenticatedActor,
  reportId: string,
  requestId?: string,
) {
  requireRole(actor, "INTERN");
  const current = await database.prepare(`
    SELECT d.membership_id AS membershipId, d.submitted_at AS submittedAt,
      c.daily_report_unsubmit_hours AS unsubmitHours
    FROM daily_accomplishment_reports d
    INNER JOIN classroom_memberships cm ON cm.id = d.membership_id AND cm.intern_user_id = ?
    INNER JOIN classrooms c ON c.id = cm.classroom_id
    WHERE d.id = ? AND d.status = 'SUBMITTED'
  `).bind(actor.userId, reportId).first<{ membershipId: string; submittedAt: string; unsubmitHours: number }>();
  if (!current) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  if (!current.unsubmitHours) throw new RequestError(409, "UNSUBMIT_DISABLED", "Your Instructor has disabled report unsubmission.");
  const timestamp = new Date().toISOString();
  const results = await database.batch([
    database.prepare(`
      UPDATE daily_accomplishment_reports
      SET status = 'DRAFT', submitted_at = NULL, updated_at = ?
      WHERE id = ? AND status = 'SUBMITTED' AND submitted_at = ?
        AND EXISTS (
          SELECT 1 FROM classroom_memberships cm INNER JOIN classrooms c ON c.id = cm.classroom_id
          WHERE cm.id = daily_accomplishment_reports.membership_id AND cm.intern_user_id = ?
            AND c.daily_report_unsubmit_hours > 0
            AND julianday(daily_accomplishment_reports.submitted_at) >= julianday(?, '-' || c.daily_report_unsubmit_hours || ' hours')
            AND julianday(daily_accomplishment_reports.submitted_at) <= julianday(?)
        )
    `).bind(timestamp, reportId, current.submittedAt, actor.userId, timestamp, timestamp),
    database.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
      SELECT ?, ?, 'DAILY_REPORT_UNSUBMITTED', 'DAILY_REPORT', ?, ?, NULL, ?
      WHERE changes() = 1
    `).bind(makeId(), actor.userId, reportId, JSON.stringify({ membershipId: current.membershipId, requestId: requestId ?? null }), timestamp),
  ]);
  if (results[0].meta.changes !== 1) {
    throw new RequestError(409, "UNSUBMIT_WINDOW_CLOSED", "The report can no longer be unsubmitted.");
  }
  return { reportId, status: "DRAFT", unsubmittedAt: timestamp };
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
