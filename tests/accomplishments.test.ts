import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readFile } from "node:fs/promises";
import { PDFDocument, PDFPage } from "pdf-lib";
import { createLocalBindings } from "./helpers/local-d1";
import type { AuthenticatedActor } from "../src/server/auth/session";
import {
  getInternDailyAccomplishment,
  getInternAccomplishmentCalendar,
  saveInternDailyAccomplishment,
  updateInternDailyAccomplishment,
} from "../src/server/accomplishments/daily-service";
import {
  listInstructorWeeklyReportDashboard,
  listInstructorAccomplishments,
  listInternAccomplishments,
  reviewWeeklyAccomplishment,
} from "../src/server/accomplishments/service";
import {
  generateInternWeeklyReport,
  getInternWeeklyReadiness,
  getInternWeeklyReportPdf,
  getInternWeeklyReportGenerationJob,
  queueInternWeeklyReportGeneration,
  reviewWeeklyReportVersion,
  submitInternWeeklyReport,
  weeklyReportDueDate,
} from "../src/server/accomplishments/weekly-service";
import {
  publishClassroomDocumentFormat,
  saveClassroomDocumentFormat,
} from "../src/server/documents/service";
import {
  processWeeklyAutoSubmissions,
  processWeeklyReportGenerationJobs,
} from "../src/server/accomplishments/weekly-workers";
import { generateInternMonthlyDtrPdf } from "../src/server/attendance/monthly-dtr";
import { connectMockDrive } from "./helpers/mock-drive";
import { disconnectDrive } from "../src/server/drive/connection";
import { readDriveImage, reserveDriveObject } from "../src/server/drive/storage";
import { completeUpload, createUploadIntent, uploadIntentContent, downloadFile } from "../src/server/files/service";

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
let environment: Awaited<ReturnType<typeof createLocalBindings>>["env"];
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
      'Legacy daily report', 'Historical work.', 'APPROVED', ?, ?, 'Legacy feedback', ?, 1, ?, ?)
  `).bind(dailyReportId, createdAt, instructorA.userId, createdAt, createdAt, createdAt).run();
  await database.prepare(`
    INSERT INTO daily_report_versions (
      daily_report_id, version_no, title, activities, submitted_at, review_status,
      reviewed_by, feedback, reviewed_at
    ) VALUES (?, 1, 'Legacy daily report', 'Historical work.', ?, 'APPROVED', ?, 'Legacy feedback', ?)
  `).bind(dailyReportId, createdAt, instructorA.userId, createdAt).run();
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
    ) VALUES (?, 'accomplishments-membership-a', '2026-11-16', '2026-11-22', ?, 'SUBMITTED',
      ?, NULL, NULL, ?, NULL)
  `).bind(weeklyReportId, weeklyFileId, createdAt, createdAt).run();
  await database.prepare(`
    INSERT INTO weekly_report_items (weekly_report_id, daily_report_id, daily_version_no, membership_id)
    VALUES (?, ?, 1, 'accomplishments-membership-a')
  `).bind(weeklyReportId, dailyReportId).run();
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

async function insertDailyAttachment(id: string, ownerUserId: string, parentId: string) {
  await database.prepare(`
    INSERT INTO file_assets (
      id, owner_user_id, storage_key, parent_id, original_name, mime_type,
      size_bytes, checksum, category, scan_status, created_at
    ) VALUES (?, ?, ?, ?, 'evidence.pdf', 'application/pdf', 64, ?, 'DAILY_REPORT_ATTACHMENT', 'NOT_SCANNED', ?)
  `).bind(id, ownerUserId, `daily/${id}`, parentId, "c".repeat(64), createdAt).run();
}

async function publishRequiredFormats() {
  const formats = [
    {
      type: "MONTHLY_DTR" as const,
      layout: {
        pageSize: "LETTER" as const,
        margin: 48,
        blocks: [{ type: "field" as const, field: "month.label", label: "Month:" }],
      },
    },
    {
      type: "WEEKLY_ACCOMPLISHMENT" as const,
      layout: {
        pageSize: "LETTER" as const,
        margin: 48,
        blocks: [
          { type: "heading" as const, level: 1 as const, text: "Weekly report" },
          { type: "field" as const, field: "week.label", label: "Week:" },
          {
            type: "table" as const,
            repeat: "weekly.days" as const,
            columns: [
              { header: "Date", field: "day.date" },
              { header: "Activities", field: "day.activities" },
            ],
          },
        ],
      },
    },
  ];
  for (const format of formats) {
    const saved = await saveClassroomDocumentFormat(
      database,
      instructorA,
      "accomplishments-class-a",
      format.type,
      format.layout,
    );
    if (!saved.draft) throw new Error(`The ${format.type} format draft was not created.`);
    await publishClassroomDocumentFormat(
      database,
      instructorA,
      "accomplishments-class-a",
      format.type,
      saved.draft.id,
    );
  }
}

describe("private daily accomplishment records", () => {
  beforeAll(async () => {
    const platform = await createLocalBindings();
    database = platform.env.DB;
    environment = platform.env;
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

  it("switches the active Drive account while retaining previous-account image access", async ({ onTestFinished }) => {
    const drive = await connectMockDrive(database, internB);
    onTestFinished(drive.restore);
    const storageKey = "drive/previous-account-image";
    const remoteId = crypto.randomUUID();
    const bytes = new Uint8Array([1, 2, 3, 4]);
    const checksumBytes = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const checksum = Array.from(checksumBytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    drive.files.set(remoteId, {
      id: remoteId,
      mimeType: "image/jpeg",
      size: String(bytes.length),
      trashed: false,
      ownedByMe: true,
      shared: false,
      parents: ["previous-folder"],
      appProperties: { ternskoolUpload: "previous-account-image" },
      sha256Checksum: checksum,
    });
    drive.media.set(remoteId, bytes);
    await database.prepare(`
      INSERT INTO drive_objects (storage_key, owner, subject, remote_id, checksum, parent_id)
      VALUES (?, ?, 'fixture-subject', ?, ?, 'previous-folder')
    `).bind(storageKey, internB.userId, remoteId, checksum).run();

    await expect(drive.authorizeAccount("new-fixture-subject", "new@example.invalid", true))
      .resolves.toMatchObject({ switched: true, email: "new@example.invalid" });
    const previous = await database.prepare(`
      SELECT subject, email, credential FROM drive_connection_history WHERE user_id = ?
    `).bind(internB.userId).first<{ subject: string; email: string; credential: string }>();
    expect(previous).toMatchObject({ subject: "fixture-subject", email: "test@example.invalid" });
    expect(previous?.credential).toMatch(/^v1\./);

    const restored = await readDriveImage(drive.env, storageKey, internB.userId, "image/jpeg", bytes.length, checksum);
    expect(Array.from(restored.body)).toEqual(Array.from(bytes));
    const futureKey = "drive/future-account-image";
    await reserveDriveObject(drive.env, futureKey, internB.userId);
    const future = await database.prepare("SELECT subject FROM drive_objects WHERE storage_key = ?")
      .bind(futureKey).first<{ subject: string }>();
    expect(future?.subject).toBe("new-fixture-subject");

    drive.setStorageQuota("100", "100");
    await expect(drive.authorizeAccount("full-storage-subject", "full@example.invalid", true))
      .rejects.toMatchObject({ code: "DRIVE_STORAGE_FULL" });
    const active = await database.prepare("SELECT subject FROM drive_connections WHERE user_id = ?")
      .bind(internB.userId).first<{ subject: string }>();
    expect(active?.subject).toBe("new-fixture-subject");

    drive.setStorageQuota(null, null);
    await expect(drive.authorizeAccount("unknown-quota-subject", "unknown@example.invalid", true))
      .resolves.toMatchObject({ switched: true, email: "unknown@example.invalid" });
  });

  it("shows DTR-derived calendar states and keeps daily history private to its Intern", async () => {
    const calendar = await getInternAccomplishmentCalendar(database, internA, "2026-11");
    expect(calendar.days.find((day) => day.date === "2026-11-20")).toMatchObject({
      status: "INCLUDED", selectable: true, minutes: 480,
    });
    expect(calendar.days.find((day) => day.date === "2026-11-20")?.lockReason).toContain("weekly report");
    expect(calendar.days.find((day) => day.date === "2026-11-21")).toMatchObject({
      status: "DTR_ONLY", selectable: true, attendanceId: draftAttendanceId, minutes: 60,
    });
    expect(calendar.days.find((day) => day.date === "2026-11-22")).toMatchObject({
      status: "OPEN_INELIGIBLE", selectable: false,
    });
    expect(calendar.days.find((day) => day.date === "2026-11-23")).toMatchObject({
      status: "NO_DTR", selectable: false,
    });

    const weeklyReadiness = await getInternWeeklyReadiness(database, internA, "2026-11-16");
    expect(weeklyReadiness.days.find((day) => day.date === "2026-11-20")).toMatchObject({
      status: "SAVED",
      saved: true,
    });
    expect(weeklyReadiness.days.find((day) => day.date === "2026-11-21")).toMatchObject({
      status: "MISSING",
      saved: false,
    });
    expect(weeklyReadiness.summary).toMatchObject({ missing: 1, ready: false });

    const detail = await getInternDailyAccomplishment(database, internA, dailyReportId);
    expect(detail).toMatchObject({
      date: "2026-11-20",
      minutes: 480,
      title: "Legacy daily report",
      activities: "Historical work.",
      lockReason: expect.any(String),
      readOnly: false,
    });
    expect(detail.versions[0].attachments.map((file) => file.id)).toEqual([dailyFileId]);
    expect("feedback" in detail).toBe(false);
    await expect(updateInternDailyAccomplishment(database, internA, dailyReportId, {
      title: "Changed legacy content",
      activities: "Changed historical work.",
      attachmentIds: [],
      expectedVersion: 1,
    })).rejects.toMatchObject({ status: 409, code: "WEEKLY_REPORT_LOCKED" });
    await expect(getInternDailyAccomplishment(database, internB, dailyReportId))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
    await expect(getInternDailyAccomplishment(database, instructorA, dailyReportId))
      .rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
    await expect(downloadFile(instructorA, environment, dailyFileId))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });

    const instructorView = await listInstructorAccomplishments(database, instructorA, "accomplishments-class-a");
    expect(instructorView.weeklyReports.map((report) => report.id)).toEqual([weeklyReportId]);
    expect("dailyReports" in instructorView).toBe(false);
    await expect(listInstructorAccomplishments(database, instructorB, "accomplishments-class-a"))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
    const internView = await listInternAccomplishments(database, internA);
    expect(internView.weeklyReports.map((report) => report.id)).toEqual([weeklyReportId]);
    expect((await listInternAccomplishments(database, internB)).dailyReports).toEqual([]);
  });

  it("returns a classroom-scoped weekly dashboard with week counts and literal search filters", async () => {
    const dashboard = await listInstructorWeeklyReportDashboard(
      database,
      instructorA,
      "accomplishments-class-a",
      { weekStart: "2026-11-16", search: "33333", status: "SUBMITTED", page: 1, pageSize: 5 },
    );
    expect(dashboard.selectedWeek).toMatchObject({
      weekStart: "2026-11-16",
      weekEnd: "2026-11-22",
      dueDate: "2026-11-22",
      totalInterns: 1,
      submitted: 1,
      pending: 0,
      pendingReview: 1,
      reviewed: 0,
    });
    expect(dashboard.weeks).toHaveLength(3);
    expect(dashboard.weeklyReports).toHaveLength(1);
    expect(dashboard.weeklyReports[0]).toMatchObject({
      id: weeklyReportId,
      status: "SUBMITTED",
      firstEntryDate: "2026-11-20",
      lastEntryDate: "2026-11-20",
      intern: { internCode: "33333", profileImageId: null },
      file: { id: weeklyFileId },
    });

    const reviewed = await listInstructorWeeklyReportDashboard(
      database,
      instructorA,
      "accomplishments-class-a",
      { weekStart: "2026-11-16", search: "99999", status: "REVIEWED" },
    );
    expect(reviewed.weeklyReports).toEqual([]);
    expect(reviewed.pagination.weeklyReports.total).toBe(0);
    await expect(listInstructorWeeklyReportDashboard(
      database,
      instructorB,
      "accomplishments-class-a",
      { weekStart: "2026-11-16" },
    )).rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
    await expect(listInstructorWeeklyReportDashboard(
      database,
      instructorA,
      "accomplishments-class-a",
      { weekStart: "2026-11-17" },
    )).rejects.toMatchObject({ status: 422, code: "VALIDATION_FAILED" });
  });

  it("returns only Monday-to-Sunday report weeks overlapping the selected month", async () => {
    const dashboard = await listInstructorWeeklyReportDashboard(
      database,
      instructorA,
      "accomplishments-class-a",
      { month: "2026-11", weekStart: "2026-11-16" },
    );

    expect(dashboard.month).toBe("2026-11");
    expect(dashboard.weeks.map((week) => week.weekStart)).toEqual([
      "2026-10-26",
      "2026-11-02",
      "2026-11-09",
      "2026-11-16",
      "2026-11-23",
      "2026-11-30",
    ]);
    expect(dashboard.selectedWeek.weekStart).toBe("2026-11-16");
  });

  it("counts missing reports as pending only for the current Manila week", async () => {
    const manilaToday = new Date(Date.now() + 8 * 60 * 60 * 1000);
    const mondayOffset = (manilaToday.getUTCDay() + 6) % 7;
    manilaToday.setUTCDate(manilaToday.getUTCDate() - mondayOffset);
    const currentWeekStart = manilaToday.toISOString().slice(0, 10);
    const dashboard = await listInstructorWeeklyReportDashboard(
      database,
      instructorA,
      "accomplishments-class-a",
      { month: currentWeekStart.slice(0, 7) },
    );

    const currentWeek = dashboard.weeks.find((week) => week.weekStart === currentWeekStart);
    expect(currentWeek).toBeDefined();
    expect(currentWeek?.pending).toBe(Math.max(0, (currentWeek?.totalInterns ?? 0) - (currentWeek?.submitted ?? 0)));
    expect(dashboard.weeks.filter((week) => week.weekStart !== currentWeekStart).every((week) => week.pending === 0)).toBe(true);
  });

  it("allows an eligible legacy daily entry to be edited as a new saved version", async () => {
    const attendanceId = "legacy-edit-attendance";
    const reportId = "legacy-edit-report";
    await insertAttendance(attendanceId, "2026-11-24", "COMPLETE");
    await database.prepare(`
      INSERT INTO daily_accomplishment_reports (
        id, attendance_id, membership_id, title, activities, status, submitted_at,
        reviewed_by, feedback, reviewed_at, version_no, created_at, updated_at
      ) VALUES (?, ?, 'accomplishments-membership-a', 'Old title', 'Old activities', 'APPROVED',
        ?, ?, 'Old feedback', ?, 1, ?, ?)
    `).bind(reportId, attendanceId, createdAt, instructorA.userId, createdAt, createdAt, createdAt).run();
    await database.prepare(`
      INSERT INTO daily_report_versions (
        daily_report_id, version_no, title, activities, submitted_at, review_status,
        reviewed_by, feedback, reviewed_at, created_by, created_at, legacy_verification_state
      ) VALUES (?, 1, 'Old title', 'Old activities', ?, 'APPROVED', ?, 'Old feedback', ?, ?, ?, NULL)
    `).bind(reportId, createdAt, instructorA.userId, createdAt, internA.userId, createdAt).run();

    const original = await getInternDailyAccomplishment(database, internA, reportId);
    expect(original).toMatchObject({
      title: "Old title",
      activities: "Old activities",
      readOnly: false,
      lockReason: null,
    });

    const saved = await updateInternDailyAccomplishment(database, internA, reportId, {
      title: "Updated accomplishment",
      activities: "Added details to the saved entry.",
      attachmentIds: [],
      expectedVersion: 1,
    });
    expect(saved).toMatchObject({ reportId, versionNo: 2, status: "SAVED" });

    const versions = await database.prepare(`
      SELECT version_no AS versionNo, title, activities, submitted_at AS submittedAt,
        review_status AS reviewStatus, feedback
      FROM daily_report_versions WHERE daily_report_id = ? ORDER BY version_no
    `).bind(reportId).all<{
      versionNo: number; title: string; activities: string;
      submittedAt: string | null; reviewStatus: string | null; feedback: string | null;
    }>();
    expect(versions.results).toEqual([
      {
        versionNo: 1, title: "Old title", activities: "Old activities",
        submittedAt: createdAt, reviewStatus: "APPROVED", feedback: "Old feedback",
      },
      {
        versionNo: 2, title: "Updated accomplishment", activities: "Added details to the saved entry.",
        submittedAt: null, reviewStatus: null, feedback: null,
      },
    ]);
    const root = await database.prepare(`
      SELECT status, submitted_at AS submittedAt, reviewed_by AS reviewedBy,
        feedback, version_no AS versionNo
      FROM daily_accomplishment_reports WHERE id = ?
    `).bind(reportId).first<{
      status: string; submittedAt: string | null; reviewedBy: string | null;
      feedback: string | null; versionNo: number;
    }>();
    expect(root).toEqual({
      status: "DRAFT",
      submittedAt: null,
      reviewedBy: null,
      feedback: null,
      versionNo: 2,
    });
  });

  it("saves immutable versions with idempotent retry, attachment ownership, and expectedVersion locks", async () => {
    const validAttachmentId = "772af855-6ca6-4f39-a1ec-6f311f65370d";
    const wrongOwnerAttachmentId = "42698964-560d-4b35-9b0a-c6574e914753";
    await insertDailyAttachment(validAttachmentId, internA.userId, draftAttendanceId);
    await insertDailyAttachment(wrongOwnerAttachmentId, internB.userId, draftAttendanceId);
    const idempotencyKey = "f839d09a-2f9b-4fa2-821f-c6c3e21f774d";
    const input = {
      attendanceId: draftAttendanceId,
      title: "Initial title",
      activities: "Initial activities",
      attachmentIds: [validAttachmentId],
      idempotencyKey,
    };

    await expect(saveInternDailyAccomplishment(database, internB, input))
      .rejects.toMatchObject({ status: 404, code: "DTR_NOT_ELIGIBLE" });
    await expect(saveInternDailyAccomplishment(database, instructorA, input))
      .rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
    await expect(saveInternDailyAccomplishment(database, internA, {
      ...input, attendanceId: openAttendanceId,
    })).rejects.toMatchObject({ status: 404, code: "DTR_NOT_ELIGIBLE" });
    await expect(saveInternDailyAccomplishment(database, internA, {
      ...input, attendanceId: "accomplishments-attendance-a",
    })).rejects.toMatchObject({ status: 409, code: "REPORT_ALREADY_EXISTS" });
    await expect(saveInternDailyAccomplishment(database, internA, {
      ...input, attachmentIds: [wrongOwnerAttachmentId],
    })).rejects.toMatchObject({ status: 422, code: "INVALID_ATTACHMENT" });

    const notificationCount = await database.prepare("SELECT COUNT(*) AS count FROM notifications")
      .first<{ count: number }>();
    const outboxCount = await database.prepare("SELECT COUNT(*) AS count FROM email_outbox")
      .first<{ count: number }>();
    const saved = await saveInternDailyAccomplishment(database, internA, input, "save-request");
    expect(saved).toMatchObject({ status: "SAVED", versionNo: 1, idempotentReplay: false });
    const retry = await saveInternDailyAccomplishment(database, internA, input, "save-request");
    expect(retry).toMatchObject({ reportId: saved.reportId, versionNo: 1, idempotentReplay: true });

    const root = await database.prepare(`
      SELECT title, activities, status, submitted_at AS submittedAt,
        version_no AS versionNo, create_idempotency_key AS idempotencyKey
      FROM daily_accomplishment_reports WHERE id = ?
    `).bind(saved.reportId).first<{
      title: string; activities: string; status: string; submittedAt: string | null;
      versionNo: number; idempotencyKey: string;
    }>();
    expect(root).toEqual({
      title: "Initial title",
      activities: "Initial activities",
      status: "DRAFT",
      submittedAt: null,
      versionNo: 1,
      idempotencyKey,
    });
    const initialVersion = await database.prepare(`
      SELECT title, activities, submitted_at AS submittedAt, review_status AS reviewStatus,
        created_by AS createdBy, created_at AS createdAt
      FROM daily_report_versions WHERE daily_report_id = ? AND version_no = 1
    `).bind(saved.reportId).first<{
      title: string; activities: string; submittedAt: string | null; reviewStatus: string | null;
      createdBy: string; createdAt: string;
    }>();
    expect(initialVersion).toMatchObject({
      title: "Initial title",
      activities: "Initial activities",
      submittedAt: null,
      reviewStatus: null,
      createdBy: internA.userId,
    });
    expect(initialVersion?.createdAt).toBeTruthy();
    const attached = await database.prepare(`
      SELECT file_id AS fileId FROM daily_report_version_files
      WHERE daily_report_id = ? AND version_no = 1
    `).bind(saved.reportId).all<{ fileId: string }>();
    expect(attached.results.map((row) => row.fileId)).toEqual([validAttachmentId]);

    const notificationCountAfter = await database.prepare("SELECT COUNT(*) AS count FROM notifications")
      .first<{ count: number }>();
    const outboxCountAfter = await database.prepare("SELECT COUNT(*) AS count FROM email_outbox")
      .first<{ count: number }>();
    expect(notificationCountAfter?.count).toBe(notificationCount?.count);
    expect(outboxCountAfter?.count).toBe(outboxCount?.count);
    const saveAudits = await database.prepare(`
      SELECT COUNT(*) AS total FROM audit_logs
      WHERE entity_id = ? AND action = 'DAILY_REPORT_SAVED'
    `).bind(saved.reportId).first<{ total: number }>();
    expect(saveAudits?.total).toBe(1);
    const retiredDailyEvents = await database.prepare(`
      SELECT COUNT(*) AS total FROM audit_logs
      WHERE entity_id = ? AND action IN ('DAILY_REPORT_SUBMITTED', 'DAILY_REPORT_REVIEWED', 'DAILY_REPORT_UNSUBMITTED')
    `).bind(saved.reportId).first<{ total: number }>();
    expect(retiredDailyEvents?.total).toBe(0);

    const concurrentUpdates = await Promise.allSettled([0, 1].map(() => updateInternDailyAccomplishment(
      database, internA, saved.reportId, {
        title: "Updated title",
        activities: "Updated activities",
        attachmentIds: [],
        expectedVersion: 1,
      },
    )));
    expect(concurrentUpdates.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const updated = await getInternDailyAccomplishment(database, internA, saved.reportId);
    expect(updated).toMatchObject({ versionNo: 2, title: "Updated title", activities: "Updated activities" });
    const updateAuditCount = await database.prepare(`
      SELECT COUNT(*) AS count FROM audit_logs
      WHERE entity_id = ? AND action = 'DAILY_REPORT_SAVED'
    `).bind(saved.reportId).first<{ count: number }>();
    expect(updateAuditCount?.count).toBe(2);
    await expect(updateInternDailyAccomplishment(database, internA, saved.reportId, {
      title: "Stale title",
      activities: "Stale activities",
      attachmentIds: [],
      expectedVersion: 1,
    })).rejects.toMatchObject({ status: 409, code: "STALE_VERSION" });

    const versions = await database.prepare(`
      SELECT version_no AS versionNo, title, activities, submitted_at AS submittedAt
      FROM daily_report_versions WHERE daily_report_id = ? ORDER BY version_no
    `).bind(saved.reportId).all<{
      versionNo: number; title: string; activities: string; submittedAt: string | null;
    }>();
    expect(versions.results).toEqual([
      { versionNo: 1, title: "Initial title", activities: "Initial activities", submittedAt: null },
      { versionNo: 2, title: "Updated title", activities: "Updated activities", submittedAt: null },
    ]);

    await database.prepare(`
      INSERT INTO weekly_report_items (weekly_report_id, daily_report_id, daily_version_no, membership_id)
      VALUES (?, ?, 2, 'accomplishments-membership-a')
    `).bind(weeklyReportId, saved.reportId).run();
    await expect(updateInternDailyAccomplishment(database, internA, saved.reportId, {
      title: "Locked title",
      activities: "Locked activities",
      attachmentIds: [],
      expectedVersion: 2,
    })).rejects.toMatchObject({ status: 409, code: "WEEKLY_REPORT_LOCKED" });
    const includedCalendar = await getInternAccomplishmentCalendar(database, internA, "2026-11");
    expect(includedCalendar.days.find((day) => day.date === "2026-11-21")).toMatchObject({
      status: "INCLUDED",
      lockReason: expect.any(String),
    });
    const detail = await getInternDailyAccomplishment(database, internA, saved.reportId);
    expect(detail.versions).toHaveLength(2);
    expect(detail.title).toBe("Updated title");
    expect(detail.readOnly).toBe(false);
    expect(detail.attachments).toEqual([]);
    expect(detail.versions[1].attachments.map((file) => file.id)).toEqual([validAttachmentId]);
  });

  it("keeps weekly review available after daily review is removed", async () => {
    await reviewWeeklyAccomplishment(database, instructorA, weeklyReportId, "APPROVED");
    const weekly = await database.prepare(`
      SELECT status, reviewed_by AS reviewedBy FROM weekly_accomplishment_reports WHERE id = ?
    `).bind(weeklyReportId).first<{ status: string; reviewedBy: string }>();
    expect(weekly).toEqual({ status: "APPROVED", reviewedBy: instructorA.userId });
    await expect(reviewWeeklyAccomplishment(database, instructorB, weeklyReportId, "APPROVED"))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
  });

  it("blocks weekly report generation until its format is published, independently of Monthly DTR", async () => {
    const readiness = await getInternWeeklyReadiness(database, internA, "2026-11-23");
    expect(readiness.missingDocumentFormats).toEqual(["WEEKLY_ACCOMPLISHMENT"]);
    const input = {
      weekStart: "2026-11-23",
      expectedVersion: 0,
      expectedSourceFingerprint: "0".repeat(64),
      idempotencyKey: "70b450c0-e2e1-46fb-a29c-3175d7a8a133",
    };

    await expect(queueInternWeeklyReportGeneration(database, internA, input))
      .rejects.toMatchObject({ status: 409, code: "DOCUMENT_FORMATS_NOT_PUBLISHED" });
    await expect(generateInternWeeklyReport(environment, internA, {
      ...input,
      idempotencyKey: "28a7f2a0-75c4-4643-91b5-b9fc6ec055af",
    })).rejects.toMatchObject({ status: 409, code: "DOCUMENT_FORMATS_NOT_PUBLISHED" });

    await publishRequiredFormats();
    expect((await getInternWeeklyReadiness(database, internA, "2026-11-23")).missingDocumentFormats).toEqual([]);
    const monthlyFormat = await database.prepare(`
      SELECT id, published_version_id AS publishedVersionId
      FROM document_formats
      WHERE classroom_id = 'accomplishments-class-a' AND type = 'MONTHLY_DTR'
    `).first<{ id: string; publishedVersionId: string }>();
    if (!monthlyFormat) throw new Error("The published Monthly DTR format is missing.");
    await database.prepare("UPDATE document_formats SET published_version_id = NULL WHERE id = ?")
      .bind(monthlyFormat.id).run();
    try {
      const monthlyUnpublishedReadiness = await getInternWeeklyReadiness(database, internA, "2026-11-23");
      expect(monthlyUnpublishedReadiness.missingDocumentFormats).toEqual([]);
      await expect(queueInternWeeklyReportGeneration(database, internA, {
        ...input,
        expectedSourceFingerprint: monthlyUnpublishedReadiness.sourceFingerprint,
        idempotencyKey: "ffdd746c-0400-472c-929a-436a612c6b21",
      })).resolves.toMatchObject({ state: "QUEUED" });
    } finally {
      await database.prepare("UPDATE document_formats SET published_version_id = ? WHERE id = ?")
        .bind(monthlyFormat.publishedVersionId, monthlyFormat.id).run();
    }
  });

  it("generates a queued weekly PDF when Monthly DTR is unpublished", async () => {
    const attendanceId = "weekly-format-race-attendance";
    await insertAttendance(attendanceId, "2026-12-14", "COMPLETE");
    await saveInternDailyAccomplishment(database, internA, {
      attendanceId,
      title: "Work for the week",
      activities: "Saved before queued generation.",
      attachmentIds: [],
      idempotencyKey: "4e2eb95f-4efb-4eaf-8f36-c2f61f3e878f",
    });
    const readiness = await getInternWeeklyReadiness(database, internA, "2026-12-14");
    const job = await queueInternWeeklyReportGeneration(database, internA, {
      weekStart: "2026-12-14",
      expectedVersion: 0,
      expectedSourceFingerprint: readiness.sourceFingerprint,
      idempotencyKey: "ef79d160-2b12-487d-a198-97659f831027",
    });
    const monthlyFormat = await database.prepare(`
      SELECT id, published_version_id AS publishedVersionId
      FROM document_formats
      WHERE classroom_id = 'accomplishments-class-a' AND type = 'MONTHLY_DTR'
    `).first<{ id: string; publishedVersionId: string }>();
    if (!monthlyFormat) throw new Error("The published Monthly DTR format is missing.");

    try {
      await database.prepare("UPDATE document_formats SET published_version_id = NULL WHERE id = ?")
        .bind(monthlyFormat.id).run();
      await processWeeklyReportGenerationJobs(environment, 1, job.jobId);
      await expect(getInternWeeklyReportGenerationJob(database, internA, job.jobId))
        .resolves.toMatchObject({ state: "READY", failureCode: null });
    } finally {
      await database.prepare("UPDATE document_formats SET published_version_id = ? WHERE id = ?")
        .bind(monthlyFormat.publishedVersionId, monthlyFormat.id).run();
    }
  }, 30_000);

  it("requires Monthly DTR publication and allows Intern-only downloads without the weekly format", async () => {
    const formats = await database.prepare(`
      SELECT id, type, published_version_id AS publishedVersionId
      FROM document_formats
      WHERE classroom_id = 'accomplishments-class-a'
    `).all<{ id: string; type: string; publishedVersionId: string }>();
    const monthlyFormat = formats.results.find((format) => format.type === "MONTHLY_DTR");
    const weeklyFormat = formats.results.find((format) => format.type === "WEEKLY_ACCOMPLISHMENT");
    if (!monthlyFormat?.publishedVersionId || !weeklyFormat?.publishedVersionId) {
      throw new Error("Both published classroom document formats are required for this test.");
    }

    await database.prepare("UPDATE document_formats SET published_version_id = NULL WHERE id = ?")
      .bind(monthlyFormat.id).run();
    try {
      await expect(generateInternMonthlyDtrPdf(environment, internA, "2026-11"))
        .rejects.toMatchObject({ status: 409, code: "DOCUMENT_FORMATS_NOT_PUBLISHED" });
    } finally {
      await database.prepare("UPDATE document_formats SET published_version_id = ? WHERE id = ?")
        .bind(monthlyFormat.publishedVersionId, monthlyFormat.id).run();
    }

    await database.prepare("UPDATE document_formats SET published_version_id = NULL WHERE id = ?")
      .bind(weeklyFormat.id).run();
    try {
      const pdf = await generateInternMonthlyDtrPdf(environment, internA, "2026-11");
      expect(new TextDecoder().decode(pdf.slice(0, 4))).toBe("%PDF");
      await expect(generateInternMonthlyDtrPdf(environment, instructorA, "2026-11"))
        .rejects.toMatchObject({ status: 403 });
    } finally {
      await database.prepare("UPDATE document_formats SET published_version_id = ? WHERE id = ?")
        .bind(weeklyFormat.publishedVersionId, weeklyFormat.id).run();
    }
  });

  it("embeds mixed R2 and Drive sources and verifies Drive again before explicit submission", async ({ onTestFinished }) => {
    const attendanceId = "weekly-worker-attendance";
    await insertAttendance(attendanceId, "2026-11-23", "COMPLETE");
    const imageBytes = new Uint8Array(await readFile(new URL("../public/images/header.png", import.meta.url)));
    const imageFileId = crypto.randomUUID();
    const imageStorageKey = `daily/${imageFileId}`;
    const imageDigest = await crypto.subtle.digest("SHA-256", Uint8Array.from(imageBytes).buffer);
    const imageChecksum = Array.from(new Uint8Array(imageDigest), (byte) => byte.toString(16).padStart(2, "0")).join("");
    await environment.FILES.put(imageStorageKey, imageBytes, {
      httpMetadata: { contentType: "image/png" },
      customMetadata: { ownerUserId: internA.userId, checksum: imageChecksum },
    });
    await database.prepare(`
      INSERT INTO file_assets (
        id, owner_user_id, storage_key, parent_id, original_name, mime_type,
        size_bytes, checksum, category, scan_status, created_at
      ) VALUES (?, ?, ?, ?, 'daily-image.png', 'image/png', ?, ?, 'DAILY_REPORT_ATTACHMENT', 'NOT_SCANNED', ?)
    `).bind(imageFileId, internA.userId, imageStorageKey, attendanceId, imageBytes.byteLength, imageChecksum, createdAt).run();
    const drive = await connectMockDrive(database, internA);
    onTestFinished(drive.restore);
    const runtime = { ...drive.env, FILES: environment.FILES };
    await expect(createUploadIntent(internA, { ...runtime, GOOGLE_DRIVE_ENABLED: "false" }, {
      purpose: "DAILY_REPORT_ATTACHMENT", parentId: attendanceId, originalName: "disabled.png", mimeType: "image/png", sizeBytes: imageBytes.length,
    })).rejects.toMatchObject({ status: 409, code: "DRIVE_DISABLED" });
    const intent = await createUploadIntent(internA, runtime, {purpose:"DAILY_REPORT_ATTACHMENT",parentId:attendanceId,originalName:"evidence.png",mimeType:"IMAGE/PNG",sizeBytes:imageBytes.length});
    await uploadIntentContent(internA, runtime, intent.id, new Request("https://localhost/upload",{method:"PUT",body:imageBytes}));
    const driveAsset = await completeUpload(internA, runtime, intent.id);
    const [remoteId] = drive.media.keys();
    expect(drive.files.size).toBe(6);
    expect(await environment.FILES.get("drive/" + intent.id)).toBeNull();
    await expect(downloadFile(internB, runtime, driveAsset.id)).rejects.toMatchObject({status:404});
    await expect(downloadFile(instructorA, runtime, driveAsset.id)).rejects.toMatchObject({status:404});
    const rolledBack = await downloadFile(internA, {...runtime, GOOGLE_DRIVE_ENABLED:"false"}, driveAsset.id);
    expect(new Uint8Array(await rolledBack.arrayBuffer())).toEqual(imageBytes);
    const saved = await saveInternDailyAccomplishment(database, internA, {
      attendanceId,
      title: "Work for the week",
      activities: "Completed a focused implementation task.",
      attachmentIds: [imageFileId, driveAsset.id],
      idempotencyKey: "581a0c44-254f-4ae3-9438-abc20155f70e",
    });
    const readiness = await getInternWeeklyReadiness(database, internA, "2026-11-23");
    expect(readiness.summary.ready).toBe(true);

    const input = {
      weekStart: "2026-11-23",
      expectedVersion: 0,
      expectedSourceFingerprint: readiness.sourceFingerprint,
      idempotencyKey: "bf263efc-30b1-42ae-8f66-596a872ded16",
    };
    const earlierJob = await queueInternWeeklyReportGeneration(database, internA, {
      ...input,
      idempotencyKey: "8bf7b2f6-59ea-4820-aee3-6eb72dba7126",
    });
    const queued = await queueInternWeeklyReportGeneration(database, internA, input);
    const retry = await queueInternWeeklyReportGeneration(database, internA, input);
    expect(retry.jobId).toBe(queued.jobId);
    const outboxBefore = await database.prepare(`
      SELECT state FROM weekly_report_generation_outbox WHERE job_id = ?
    `).bind(queued.jobId).first<{ state: string }>();
    expect(outboxBefore?.state).toBe("PENDING");

    const weeklyImageDraw = vi.spyOn(PDFPage.prototype, "drawImage");
    try {
      await processWeeklyReportGenerationJobs(runtime, 1, queued.jobId);
      expect(weeklyImageDraw).toHaveBeenCalled();
    } finally {
      weeklyImageDraw.mockRestore();
    }
    const earlierJobAfterTargetedDispatch = await getInternWeeklyReportGenerationJob(database, internA, earlierJob.jobId);
    expect(earlierJobAfterTargetedDispatch.state).toBe("QUEUED");
    await processWeeklyReportGenerationJobs(runtime);
    await processWeeklyReportGenerationJobs(runtime);
    const job = await getInternWeeklyReportGenerationJob(database, internA, queued.jobId);
    expect(job).toMatchObject({ state: "READY", reportId: expect.any(String), versionId: expect.any(String) });
    await expect(getInternWeeklyReportGenerationJob(database, internB, queued.jobId))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
    const report = await database.prepare(`
      SELECT status, submitted_at AS submittedAt
      FROM weekly_accomplishment_reports WHERE id = ?
    `).bind(job.reportId).first<{ status: string; submittedAt: string | null }>();
    expect(report).toEqual({ status: "GENERATED", submittedAt: null });
    const versionCount = await database.prepare(`
      SELECT COUNT(*) AS count FROM weekly_report_versions WHERE weekly_report_id = ?
    `).bind(job.reportId).first<{ count: number }>();
    expect(versionCount?.count).toBe(1);
    const generatedVersion = await database.prepare(`
      SELECT generated_file_id AS fileId, pdf_checksum AS checksum
      FROM weekly_report_versions WHERE id = ?
    `).bind(job.versionId).first<{ fileId: string; checksum: string }>();
    if (!generatedVersion) throw new Error("The generated weekly version is missing.");
    const generatedFile = await database.prepare(`
      SELECT storage_key AS storageKey, size_bytes AS sizeBytes, checksum
      FROM file_assets WHERE id = ?
    `).bind(generatedVersion.fileId).first<{ storageKey: string; sizeBytes: number; checksum: string }>();
    if (!generatedFile) throw new Error("The generated weekly PDF asset is missing.");
    expect(generatedFile.checksum).toBe(generatedVersion.checksum);
    const storedPdf = await environment.FILES.get(generatedFile.storageKey);
    if (!storedPdf) throw new Error("The generated weekly PDF is missing from private storage.");
    const pdfBytes = new Uint8Array(await storedPdf.arrayBuffer());
    expect(pdfBytes.byteLength).toBe(generatedFile.sizeBytes);
    const digest = await crypto.subtle.digest("SHA-256", Uint8Array.from(pdfBytes).buffer);
    const checksum = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
    expect(checksum).toBe(generatedVersion.checksum);
    const pdf = await PDFDocument.load(pdfBytes);
    expect(pdf.getPageCount()).toBeGreaterThan(0);
    const outboxAfter = await database.prepare(`
      SELECT state FROM weekly_report_generation_outbox WHERE job_id = ?
    `).bind(queued.jobId).first<{ state: string }>();
    expect(outboxAfter?.state).toBe("DELIVERED");

    if (!job.reportId || !job.versionId) throw new Error("The generated job omitted its report version.");
    const generatedReadiness = await getInternWeeklyReadiness(database, internA, "2026-11-23");
    expect(generatedReadiness.report?.file).toMatchObject({
      id: generatedVersion.fileId,
      originalName: "Weekly Accomplishment Report - Nov,23-24, 2026.pdf",
      mimeType: "application/pdf",
      category: "GENERATED_PDF",
    });
    await database.prepare(`
      UPDATE file_assets SET original_name = 'weekly-accomplishment-2026-11-23.pdf'
      WHERE id = ?
    `).bind(generatedVersion.fileId).run();
    const generatedPdf = await getInternWeeklyReportPdf(environment, internA, job.reportId, job.versionId);
    expect(generatedPdf.originalName).toBe("Weekly Accomplishment Report - Nov,23-24, 2026.pdf");
    const inlinePdf = await downloadFile(internA, environment, generatedVersion.fileId, true);
    expect(inlinePdf.headers.get("Content-Disposition")).toContain("Weekly Accomplishment Report - Nov,23-24, 2026.pdf");
    const submitReportId = job.reportId;
    const submitVersionId = job.versionId;
    const submissionNotificationCount = await database.prepare(`
      SELECT COUNT(*) AS count FROM notifications WHERE type = 'WEEKLY_REPORT_SUBMITTED'
    `).first<{ count: number }>();
    const submissionAuditCount = await database.prepare(`
      SELECT COUNT(*) AS count FROM audit_logs WHERE entity_id = ? AND action = 'WEEKLY_REPORT_SUBMITTED'
    `).bind(job.reportId).first<{ count: number }>();
    const remote = drive.files.get(remoteId)!;
    remote.trashed = true;
    const submit = () => submitInternWeeklyReport(runtime, internA, submitReportId, {
      versionId: submitVersionId, expectedVersion: 1, idempotencyKey: "missing-drive-file",
    });
    await disconnectDrive(runtime, internA.userId);
    await expect(submit()).rejects.toMatchObject({ code: "DRIVE_CONNECTION_REQUIRED" });
    await drive.authorizeAccount("fixture-subject", "test@example.invalid");
    const monthlyFormat = await database.prepare(`
      SELECT id, published_version_id AS publishedVersionId
      FROM document_formats
      WHERE classroom_id = 'accomplishments-class-a' AND type = 'MONTHLY_DTR'
    `).first<{ id: string; publishedVersionId: string }>();
    if (!monthlyFormat) throw new Error("The published Monthly DTR format is missing.");
    await database.prepare("UPDATE document_formats SET published_version_id = NULL WHERE id = ?")
      .bind(monthlyFormat.id).run();
    await expect(submit()).rejects.toMatchObject({ code: "DRIVE_SOURCE_UNAVAILABLE" });
    await database.prepare("UPDATE document_formats SET published_version_id = ? WHERE id = ?")
      .bind(monthlyFormat.publishedVersionId, monthlyFormat.id).run();
    remote.trashed = false;
    remote.sha256Checksum = "modified";
    await expect(submit()).rejects.toMatchObject({code:"DRIVE_SOURCE_MODIFIED"});
    remote.sha256Checksum = imageChecksum;
    expect(await database.prepare("SELECT status FROM weekly_accomplishment_reports WHERE id=?").bind(submitReportId).first("status")).toBe("GENERATED");
    const concurrentSubmissions = await Promise.allSettled([0, 1].map(() => submitInternWeeklyReport(
      runtime, internA, submitReportId, {
        versionId: submitVersionId,
        expectedVersion: 1,
        idempotencyKey: "849cb08d-655e-4e16-b9f0-56a651617e03",
      },
    )));
    const successfulSubmissions = concurrentSubmissions.filter((result) => result.status === "fulfilled");
    expect(successfulSubmissions.length).toBeGreaterThanOrEqual(1);
    expect(successfulSubmissions.length).toBeLessThanOrEqual(2);
    const submitted = await database.prepare(`
      SELECT status, submitted_at AS submittedAt
      FROM weekly_accomplishment_reports WHERE id = ?
    `).bind(job.reportId).first<{ status: string; submittedAt: string | null }>();
    expect(submitted?.status).toBe("SUBMITTED");
    expect(submitted?.submittedAt).toBeTruthy();
    const submissionNotificationCountAfter = await database.prepare(`
      SELECT COUNT(*) AS count FROM notifications WHERE type = 'WEEKLY_REPORT_SUBMITTED'
    `).first<{ count: number }>();
    const submissionAuditCountAfter = await database.prepare(`
      SELECT COUNT(*) AS count FROM audit_logs WHERE entity_id = ? AND action = 'WEEKLY_REPORT_SUBMITTED'
    `).bind(job.reportId).first<{ count: number }>();
    expect(submissionNotificationCountAfter?.count).toBe((submissionNotificationCount?.count ?? 0) + 1);
    expect(submissionAuditCountAfter?.count).toBe((submissionAuditCount?.count ?? 0) + 1);

    await disconnectDrive(runtime, internA.userId);
    const archived = await downloadFile(instructorA, runtime, generatedVersion.fileId, true);
    expect(new Uint8Array(await archived.arrayBuffer())).toEqual(pdfBytes);
    const approvalNotifications = await database.prepare(`
      SELECT COUNT(*) AS count FROM notifications WHERE type = 'WEEKLY_REPORT_APPROVED'
    `).first<{ count: number }>();
    const reviewAudits = await database.prepare(`
      SELECT COUNT(*) AS count FROM audit_logs
      WHERE entity_id = ? AND action = 'WEEKLY_REPORT_REVIEWED'
    `).bind(submitReportId).first<{ count: number }>();
    const concurrentReviews = await Promise.allSettled([0, 1].map(() => reviewWeeklyReportVersion(
      database, instructorA, submitReportId, {
        versionId: submitVersionId,
        expectedVersion: 2,
        status: "APPROVED",
      },
    )));
    expect(concurrentReviews.some((result) => result.status === "fulfilled")).toBe(true);
    const approvalNotificationsAfter = await database.prepare(`
      SELECT COUNT(*) AS count FROM notifications WHERE type = 'WEEKLY_REPORT_APPROVED'
    `).first<{ count: number }>();
    const reviewAuditsAfter = await database.prepare(`
      SELECT COUNT(*) AS count FROM audit_logs
      WHERE entity_id = ? AND action = 'WEEKLY_REPORT_REVIEWED'
    `).bind(submitReportId).first<{ count: number }>();
    expect(approvalNotificationsAfter?.count).toBe((approvalNotifications?.count ?? 0) + 1);
    expect(reviewAuditsAfter?.count).toBe((reviewAudits?.count ?? 0) + 1);
    expect(saved.status).toBe("SAVED");
  }, 30_000);

  it("auto-submits connected complete weeks, skips disconnected or incomplete weeks, and keeps the preference enabled", async ({ onTestFinished }) => {
    expect([1, 2, 3, 4, 5, 6, 7].map((dueDay) => weeklyReportDueDate("2026-11-30", dueDay)))
      .toEqual([
        "2026-12-07",
        "2026-12-08",
        "2026-12-09",
        "2026-12-10",
        "2026-12-11",
        "2026-12-12",
        "2026-12-06",
      ]);
    const preference = await database.prepare(`
      SELECT weekly_auto_submit_enabled AS enabled
      FROM classroom_memberships WHERE id = 'accomplishments-membership-a'
    `).first<{ enabled: number }>();
    expect(preference?.enabled).toBe(0);
    await database.prepare(`
      UPDATE classroom_memberships SET weekly_auto_submit_enabled = 1
      WHERE id = 'accomplishments-membership-a'
    `).run();
    await database.prepare(`
      UPDATE classrooms SET weekly_report_due_day = 1 WHERE id = 'accomplishments-class-a'
    `).run();
    const drive = await connectMockDrive(database, internA);
    onTestFinished(drive.restore);
    const runtime = { ...drive.env, FILES: environment.FILES };

    const completedAttendanceId = "weekly-auto-complete-attendance";
    await insertAttendance(completedAttendanceId, "2026-11-30", "COMPLETE");
    await saveInternDailyAccomplishment(database, internA, {
      attendanceId: completedAttendanceId,
      title: "Monday work",
      activities: "Saved before the weekly deadline.",
      attachmentIds: [],
      idempotencyKey: "4dedbc70-aa75-4af5-b01c-e00347b30143",
    });
    const completeDeadline = Date.parse("2026-12-07T15:59:00.000Z");
    expect(weeklyReportDueDate("2026-11-30", 1)).toBe("2026-12-07");
    await processWeeklyAutoSubmissions(runtime, completeDeadline);
    await processWeeklyAutoSubmissions(runtime, completeDeadline);

    const completed = await database.prepare(`
      SELECT a.state, w.status AS reportStatus
      FROM weekly_auto_submit_attempts a
      INNER JOIN weekly_accomplishment_reports w
        ON w.membership_id = a.membership_id AND w.week_start = a.week_start
      WHERE a.membership_id = 'accomplishments-membership-a' AND a.week_start = '2026-11-30'
    `).first<{ state: string; reportStatus: string }>();
    expect(completed).toEqual({ state: "SUBMITTED", reportStatus: "SUBMITTED" });

    await insertAttendance("weekly-auto-missing-attendance", "2026-12-07", "COMPLETE");
    const missingDeadline = Date.parse("2026-12-14T15:59:00.000Z");
    await processWeeklyAutoSubmissions(runtime, missingDeadline);
    await processWeeklyAutoSubmissions(runtime, missingDeadline);
    const skipped = await database.prepare(`
      SELECT state, reason FROM weekly_auto_submit_attempts
      WHERE membership_id = 'accomplishments-membership-a' AND week_start = '2026-12-07'
    `).first<{ state: string; reason: string }>();
    expect(skipped?.state).toBe("SKIPPED");
    expect(skipped?.reason).toContain("daily entries are missing");
    const skippedNotificationCount = await database.prepare(`
      SELECT COUNT(*) AS count FROM notifications
      WHERE user_id = ? AND type = 'WEEKLY_AUTO_SUBMIT_SKIPPED'
    `).bind(internA.userId).first<{ count: number }>();
    expect(skippedNotificationCount?.count).toBe(1);

    const disconnectedAttendanceId = "weekly-auto-disconnected-attendance";
    await insertAttendance(disconnectedAttendanceId, "2026-12-28", "COMPLETE");
    await saveInternDailyAccomplishment(database, internA, {
      attendanceId: disconnectedAttendanceId,
      title: "Work without Drive",
      activities: "Saved before the weekly deadline.",
      attachmentIds: [],
      idempotencyKey: "b82369c2-68b4-4a2a-a083-707b16f20ba5",
    });
    await disconnectDrive(runtime, internA.userId);
    const disconnectedDeadline = Date.parse("2027-01-04T15:59:00.000Z");
    await processWeeklyAutoSubmissions(runtime, disconnectedDeadline);
    await processWeeklyAutoSubmissions(runtime, disconnectedDeadline);
    const disconnected = await database.prepare(`
      SELECT state, reason FROM weekly_auto_submit_attempts
      WHERE membership_id = 'accomplishments-membership-a' AND week_start = '2026-12-28'
    `).first<{ state: string; reason: string }>();
    expect(disconnected?.state).toBe("SKIPPED");
    expect(disconnected?.reason).toContain("Google Drive is not connected");
    const preferenceAfterDisconnect = await database.prepare(`
      SELECT weekly_auto_submit_enabled AS enabled
      FROM classroom_memberships WHERE id = 'accomplishments-membership-a'
    `).first<{ enabled: number }>();
    expect(preferenceAfterDisconnect?.enabled).toBe(1);
    const notificationsAfterDisconnect = await database.prepare(`
      SELECT COUNT(*) AS count FROM notifications
      WHERE user_id = ? AND type = 'WEEKLY_AUTO_SUBMIT_SKIPPED'
    `).bind(internA.userId).first<{ count: number }>();
    expect(notificationsAfterDisconnect?.count).toBe(2);
  });
});
