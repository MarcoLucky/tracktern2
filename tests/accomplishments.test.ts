import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createLocalBindings } from "./helpers/local-d1";
import type { AuthenticatedActor } from "../src/server/auth/session";
import {
  getInternAccomplishmentCalendar,
  listInstructorAccomplishments,
  listInternAccomplishments,
  reviewDailyAccomplishment,
  reviewWeeklyAccomplishment,
  submitInternDailyAccomplishment,
  unsubmitInternDailyAccomplishment,
} from "../src/server/accomplishments/service";

const createdAt = "2026-11-19T00:00:00.000Z";
const instructorA = actor("accomplishments-instructor-a", "INSTRUCTOR");
const instructorB = actor("accomplishments-instructor-b", "INSTRUCTOR");
const internA = actor("accomplishments-intern-a", "INTERN");
const internB = actor("accomplishments-intern-b", "INTERN");
const dailyReportId = "d17fef2c-f694-4aa3-8717-4e8a12fa93d0";
const weeklyReportId = "c4256fd8-0394-4a75-9cc2-5cbad6577c70";
const dailyFileId = "ac6da0fb-0e22-4e34-a33c-c8222045c93c";
const weeklyFileId = "f5938140-dad0-46ea-b3a0-81d0a523d193";
const draftAttendanceId = "e94d0cbc-6858-48a3-9d43-4535dffef81b";
const openAttendanceId = "b6c5c63f-8082-49e4-9c04-02c2c8767ab6";
let database: D1Database;
let dispose: (() => Promise<void>) | undefined;

function actor(userId: string, role: "INTERN" | "INSTRUCTOR"): AuthenticatedActor {
  const [firstName, lastName] = role === "INTERN" ? ["Test", "Intern"] : ["Test", "Instructor"];
  return {
    userId,
    sessionId: `session-${userId}`,
    jti: `jti-${userId}`,
    sessionExpiresAt: "2099-01-01T00:00:00.000Z",
    role,
    identity: { id: userId, firstName, lastName, role, ...(role === "INTERN" ? { internCode: "12345" } : {}) },
  };
}

async function insertUser(userId: string, role: "INTERN" | "INSTRUCTOR", internCode?: string) {
  await database.prepare(`
    INSERT INTO users (
      id, first_name, last_name, email, normalized_email, role, status, created_at, updated_at
    ) VALUES (?, 'Test', ?, ?, ?, ?, 'ACTIVE', ?, ?)
  `).bind(userId, role === "INTERN" ? "Intern" : "Instructor", `${userId}@example.invalid`, `${userId}@example.invalid`, role, createdAt, createdAt).run();
  if (role === "INTERN") {
    await database.prepare("INSERT INTO intern_profiles (user_id, intern_code) VALUES (?, ?)")
      .bind(userId, internCode).run();
  } else {
    await database.prepare("INSERT INTO instructor_profiles (user_id) VALUES (?)").bind(userId).run();
  }
}

async function insertClassroom(id: string, instructorUserId: string) {
  await database.prepare(`
    INSERT INTO classrooms (
      id, instructor_user_id, name, target_minutes, semester, academic_year,
      invite_code, status, created_at, updated_at, archived_at
    ) VALUES (?, ?, 'Accomplishment test class', 6000, 'First Semester', '2026-2027', ?, 'ACTIVE', ?, ?, NULL)
  `).bind(id, instructorUserId, `${id}-code`, createdAt, createdAt).run();
}

async function insertReportData() {
  await database.prepare(`
    INSERT INTO classroom_memberships (id, classroom_id, intern_user_id, status, joined_at, ended_at)
    VALUES ('accomplishments-membership-a', 'accomplishments-class-a', ?, 'ACTIVE', ?, NULL)
  `).bind(internA.userId, createdAt).run();
  await database.prepare(`
    INSERT INTO attendance_records (
      id, membership_id, intern_user_id, attendance_date, time_in_at, time_out_at,
      duration_minutes, timezone, status, source, created_at, updated_at
    ) VALUES (
      'accomplishments-attendance-a', 'accomplishments-membership-a', ?, '2026-11-20',
      '2026-11-20T01:00:00.000Z', '2026-11-20T09:00:00.000Z', 480,
      'Asia/Manila', 'COMPLETE', 'TEST', ?, ?
    )
  `).bind(internA.userId, createdAt, createdAt).run();
  await database.prepare(`
    INSERT INTO daily_accomplishment_reports (
      id, attendance_id, membership_id, title, activities, status, submitted_at,
      reviewed_by, feedback, reviewed_at, version_no, created_at, updated_at
    ) VALUES (?, 'accomplishments-attendance-a', 'accomplishments-membership-a',
      'Daily report', 'Completed assigned work.', 'SUBMITTED', ?, NULL, NULL, NULL, 1, ?, ?)
  `).bind(dailyReportId, createdAt, createdAt, createdAt).run();
  await database.prepare(`
    INSERT INTO daily_report_versions (
      daily_report_id, version_no, title, activities, submitted_at, review_status,
      reviewed_by, feedback, reviewed_at
    ) VALUES (?, 1, 'Daily report', 'Completed assigned work.', ?, NULL, NULL, NULL, NULL)
  `).bind(dailyReportId, createdAt).run();
  await database.prepare(`
    INSERT INTO file_assets (
      id, owner_user_id, storage_key, parent_id, original_name, mime_type,
      size_bytes, checksum, category, scan_status, created_at
    ) VALUES (?, ?, ?, NULL, 'daily-evidence.pdf', 'application/pdf', 64, ?, 'DAILY_REPORT_ATTACHMENT', 'NOT_SCANNED', ?)
  `).bind(dailyFileId, internA.userId, `daily/${dailyFileId}`, "a".repeat(64), createdAt).run();
  await database.prepare(`
    INSERT INTO daily_report_version_files (daily_report_id, version_no, file_id)
    VALUES (?, 1, ?)
  `).bind(dailyReportId, dailyFileId).run();
  await database.prepare(`
    INSERT INTO file_assets (
      id, owner_user_id, storage_key, parent_id, original_name, mime_type,
      size_bytes, checksum, category, scan_status, created_at
    ) VALUES (?, ?, ?, NULL, 'weekly-report.pdf', 'application/pdf', 64, ?, 'GENERATED_PDF', 'NOT_SCANNED', ?)
  `).bind(weeklyFileId, internA.userId, `weekly/${weeklyFileId}`, "b".repeat(64), createdAt).run();
  await database.prepare(`
    INSERT INTO weekly_accomplishment_reports (
      id, membership_id, week_start, week_end, generated_file_id, status,
      submitted_at, reviewed_by, feedback, generated_at, reviewed_at
    ) VALUES (?, 'accomplishments-membership-a', '2026-11-16', '2026-11-20', ?, 'SUBMITTED',
      ?, NULL, NULL, ?, NULL)
  `).bind(weeklyReportId, weeklyFileId, createdAt, createdAt).run();
}

async function insertAttendance(id: string, date: string, status: "COMPLETE" | "OPEN") {
  const timeIn = `${date}T01:00:00.000Z`;
  await database.prepare(`
    INSERT INTO attendance_records (
      id, membership_id, intern_user_id, attendance_date, time_in_at, time_out_at,
      duration_minutes, timezone, status, source, created_at, updated_at
    ) VALUES (?, 'accomplishments-membership-a', ?, ?, ?, ?, ?, 'Asia/Manila', ?, 'TEST', ?, ?)
  `).bind(
    id, internA.userId, date, timeIn,
    status === "COMPLETE" ? `${date}T02:00:00.000Z` : null,
    status === "COMPLETE" ? 60 : null,
    status, createdAt, createdAt,
  ).run();
}

describe("Accomplishment Reports reading and review", () => {
  beforeAll(async () => {
    const platform = await createLocalBindings();
    database = platform.env.DB;
    dispose = platform.dispose;
    await insertUser(instructorA.userId, "INSTRUCTOR");
    await insertUser(instructorB.userId, "INSTRUCTOR");
    await insertUser(internA.userId, "INTERN", "33333");
    await insertUser(internB.userId, "INTERN", "44444");
    await insertClassroom("accomplishments-class-a", instructorA.userId);
    await insertClassroom("accomplishments-class-b", instructorB.userId);
    await insertReportData();
    await insertAttendance(draftAttendanceId, "2026-11-21", "COMPLETE");
    await insertAttendance(openAttendanceId, "2026-11-22", "OPEN");
  }, 30_000);

  afterAll(async () => {
    if (dispose) await dispose();
  });

  it("scopes reports to the classroom owner and authenticated Intern", async () => {
    const calendar = await getInternAccomplishmentCalendar(database, internA, "2026-11");
    expect(calendar.days.find((day) => day.date === "2026-11-20")).toMatchObject({ status: "SUBMITTED", selectable: true });
    const instructorView = await listInstructorAccomplishments(database, instructorA, "accomplishments-class-a");
    expect(instructorView.dailyReports.map((report) => report.id)).toEqual([dailyReportId]);
    expect(instructorView.dailyReports[0].files[0].id).toBe(dailyFileId);
    expect(instructorView.weeklyReports.map((report) => report.id)).toEqual([weeklyReportId]);
    await expect(listInstructorAccomplishments(database, instructorB, "accomplishments-class-a"))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });

    const internView = await listInternAccomplishments(database, internA);
    expect(internView.dailyReports.map((report) => report.id)).toEqual([dailyReportId]);
    expect(internView.weeklyReports.map((report) => report.id)).toEqual([weeklyReportId]);
    expect((await listInternAccomplishments(database, internB)).dailyReports).toEqual([]);
    await expect(listInternAccomplishments(database, instructorA))
      .rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
  });

  it("requires feedback for revisions and records daily and weekly review decisions", async () => {
    await expect(reviewDailyAccomplishment(database, instructorA, dailyReportId, "NEEDS_REVISION"))
      .rejects.toMatchObject({ status: 422, code: "VALIDATION_FAILED" });
    await reviewDailyAccomplishment(database, instructorA, dailyReportId, "NEEDS_REVISION", "Add more detail.");
    const daily = await database.prepare(`
      SELECT d.status, d.feedback, v.review_status AS versionStatus, v.feedback AS versionFeedback
      FROM daily_accomplishment_reports d
      INNER JOIN daily_report_versions v ON v.daily_report_id = d.id AND v.version_no = d.version_no
      WHERE d.id = ?
    `).bind(dailyReportId).first<{
      status: string;
      feedback: string;
      versionStatus: string;
      versionFeedback: string;
    }>();
    expect(daily).toEqual({
      status: "NEEDS_REVISION",
      feedback: "Add more detail.",
      versionStatus: "NEEDS_REVISION",
      versionFeedback: "Add more detail.",
    });
    await expect(reviewDailyAccomplishment(database, instructorA, dailyReportId, "APPROVED"))
      .rejects.toMatchObject({ status: 409, code: "REPORT_ALREADY_REVIEWED" });

    await reviewWeeklyAccomplishment(database, instructorA, weeklyReportId, "APPROVED");
    const weekly = await database.prepare(`
      SELECT status, reviewed_by AS reviewedBy FROM weekly_accomplishment_reports WHERE id = ?
    `).bind(weeklyReportId).first<{ status: string; reviewedBy: string }>();
    expect(weekly).toEqual({ status: "APPROVED", reviewedBy: instructorA.userId });
    await expect(reviewWeeklyAccomplishment(database, instructorB, weeklyReportId, "APPROVED"))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
  });

  it("derives calendar eligibility from closed DTRs and preserves submitted versions on revision", async () => {
    const calendar = await getInternAccomplishmentCalendar(database, internA, "2026-11");
    expect(calendar.days.find((day) => day.date === "2026-11-20")).toMatchObject({ status: "NEEDS_REVISION", selectable: true });
    expect(calendar.days.find((day) => day.date === "2026-11-21")).toMatchObject({ status: "DTR_ONLY", selectable: true, attendanceId: draftAttendanceId });
    expect(calendar.days.find((day) => day.date === "2026-11-22")).toMatchObject({ status: "NO_DTR", selectable: false });

    const validAttachmentId = "772af855-6ca6-4f39-a1ec-6f311f65370d";
    const wrongOwnerAttachmentId = "42698964-560d-4b35-9b0a-c6574e914753";
    for (const [id, ownerUserId] of [[validAttachmentId, internA.userId], [wrongOwnerAttachmentId, internB.userId]]) {
      await database.prepare(`
        INSERT INTO file_assets (
          id, owner_user_id, storage_key, parent_id, original_name, mime_type,
          size_bytes, checksum, category, scan_status, created_at
        ) VALUES (?, ?, ?, ?, 'evidence.pdf', 'application/pdf', 64, ?, 'DAILY_REPORT_ATTACHMENT', 'NOT_SCANNED', ?)
      `).bind(id, ownerUserId, `daily/${id}`, draftAttendanceId, "c".repeat(64), createdAt).run();
    }
    await expect(submitInternDailyAccomplishment(database, internB, {
      attendanceId: draftAttendanceId, title: "Wrong owner", activities: "Not allowed", attachmentIds: [],
    })).rejects.toMatchObject({ status: 404, code: "DTR_NOT_ELIGIBLE" });
    await expect(submitInternDailyAccomplishment(database, internA, {
      attendanceId: "accomplishments-attendance-a", title: "Duplicate", activities: "Not allowed", attachmentIds: [],
    })).rejects.toMatchObject({ status: 409, code: "REPORT_ALREADY_EXISTS" });
    await expect(submitInternDailyAccomplishment(database, internA, {
      attendanceId: draftAttendanceId, title: "Initial title", activities: "Initial activities", attachmentIds: [wrongOwnerAttachmentId],
    })).rejects.toMatchObject({ status: 422, code: "INVALID_ATTACHMENT" });
    const submission = await submitInternDailyAccomplishment(database, internA, {
      attendanceId: draftAttendanceId, title: "Initial title", activities: "Initial activities", attachmentIds: [validAttachmentId],
    });
    expect(submission.status).toBe("SUBMITTED");
    const reportId = submission.reportId;
    await unsubmitInternDailyAccomplishment(database, internA, reportId);
    await expect(submitInternDailyAccomplishment(database, internA, {
      reportId, title: "Wrong file", activities: "Activities", attachmentIds: [wrongOwnerAttachmentId],
    })).rejects.toMatchObject({ status: 422, code: "INVALID_ATTACHMENT" });
    await submitInternDailyAccomplishment(database, internA, {
      reportId, title: "Initial title", activities: "Initial activities", attachmentIds: [validAttachmentId],
    });
    await expect(submitInternDailyAccomplishment(database, internA, {
      attendanceId: draftAttendanceId, title: "Duplicate", activities: "Not allowed", attachmentIds: [],
    })).rejects.toMatchObject({ status: 409, code: "REPORT_ALREADY_EXISTS" });
    await reviewDailyAccomplishment(database, instructorA, reportId, "NEEDS_REVISION", "Add one more detail.");
    await submitInternDailyAccomplishment(database, internA, {
      reportId, title: "Revised title", activities: "Revised activities", attachmentIds: [],
    });

    const versions = await database.prepare(`
      SELECT version_no AS versionNo, title, activities, review_status AS reviewStatus
      FROM daily_report_versions WHERE daily_report_id = ? ORDER BY version_no
    `).bind(reportId).all<{ versionNo: number; title: string; activities: string; reviewStatus: string | null }>();
    expect(versions.results).toEqual([
      { versionNo: 1, title: "Initial title", activities: "Initial activities", reviewStatus: null },
      { versionNo: 2, title: "Initial title", activities: "Initial activities", reviewStatus: "NEEDS_REVISION" },
      { versionNo: 3, title: "Revised title", activities: "Revised activities", reviewStatus: null },
    ]);
    const linkedFiles = await database.prepare(`
      SELECT version_no AS versionNo, file_id AS fileId
      FROM daily_report_version_files WHERE daily_report_id = ?
    `).bind(reportId).all<{ versionNo: number; fileId: string }>();
    expect(linkedFiles.results).toEqual([
      { versionNo: 1, fileId: validAttachmentId },
      { versionNo: 2, fileId: validAttachmentId },
    ]);
    const history = await listInternAccomplishments(database, internA);
    expect(history.dailyReports.find((report) => report.id === reportId)?.versions.map((version) => version.versionNo)).toEqual([3, 2, 1]);
    expect(history.dailyReports.find((report) => report.id === reportId)?.versions[2].files.map((file) => file.id)).toEqual([validAttachmentId]);
    const instructorHistory = await listInstructorAccomplishments(database, instructorA, "accomplishments-class-a");
    expect(instructorHistory.dailyReports.find((report) => report.id === reportId)?.versions.map((version) => version.versionNo)).toEqual([3, 2, 1]);
    await database.prepare("UPDATE daily_accomplishment_reports SET submitted_at = '2000-01-01T00:00:00.000Z' WHERE id = ?")
      .bind(reportId).run();
    await expect(unsubmitInternDailyAccomplishment(database, internA, reportId))
      .rejects.toMatchObject({ status: 409, code: "UNSUBMIT_WINDOW_CLOSED" });
  });
});
