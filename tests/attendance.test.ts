import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { AuthenticatedActor } from "../src/server/auth/session";
import type { AttendanceEnvironment } from "../src/server/attendance/service";
import {
  flagOverdueAttendance,
  listInstructorAttendance,
  listInternAttendance,
  recordInternAttendanceAction,
  requestInternAttendanceCorrection,
  reviewInstructorAttendanceCorrection,
  undoInternAttendanceTimeIn,
} from "../src/server/attendance/service";
import { updateInstructorMembershipWeekendAttendance } from "../src/server/classrooms/service";
import { createInternLocationPin, createLocationSlot, getInstructorMembershipLocations, getInternLocations, resetInternLocationPin, setLocationPolicy, updateLocationSlot } from "../src/server/locations/service";
import { createLocalBindings } from "./helpers/local-d1";

const createdAt = "2026-01-05T00:00:00.000Z";
const internActor = actor("seed-intern-0001", "INTERN");
const instructorActor = actor("seed-instructor-0001", "INSTRUCTOR");
let database: D1Database;
let dispose: (() => Promise<void>) | undefined;

function actor(userId: string, role: "INTERN" | "INSTRUCTOR"): AuthenticatedActor {
  return {
    userId,
    sessionId: `session-${userId}`,
    jti: `jti-${userId}`,
    sessionExpiresAt: "2099-01-01T00:00:00.000Z",
    role,
    identity: {
      id: userId,
      firstName: "Test",
      lastName: role === "INTERN" ? "Intern" : "Instructor",
      role,
      ...(role === "INTERN" ? { internCode: "00001" } : {}),
    },
  };
}

function environment(): AttendanceEnvironment {
  return { DB: database, APP_TIMEZONE: "Asia/Manila" };
}

async function attendanceCount(userId: string, date: string): Promise<number> {
  const result = await database.prepare(`
    SELECT COUNT(*) AS total FROM attendance_records WHERE intern_user_id = ? AND attendance_date = ?
  `).bind(userId, date).first<{ total: number }>();
  return Number(result?.total ?? 0);
}

describe("shared attendance service", () => {
  beforeAll(async () => {
    const platform = await createLocalBindings();
    database = platform.env.DB;
    dispose = platform.dispose;
    await database.batch([
      database.prepare(`
        UPDATE users SET status = 'ACTIVE', email_verified_at = ?, updated_at = ?
        WHERE id IN ('seed-intern-0001', 'seed-instructor-0001')
      `).bind(createdAt, createdAt),
      database.prepare("UPDATE classrooms SET status = 'ACTIVE', archived_at = NULL WHERE id = 'seed-classroom-0001'"),
      database.prepare(`
        UPDATE classroom_memberships SET status = 'ACTIVE', ended_at = NULL
        WHERE id = 'seed-membership-0001'
      `),
      database.prepare(`
        INSERT INTO users (
          id, first_name, last_name, email, normalized_email, role, email_verified_at, status, created_at, updated_at
        ) VALUES (
          'attendance-intern-b', 'Second', 'Intern', 'attendance-b@example.invalid',
          'attendance-b@example.invalid', 'INTERN', ?, 'ACTIVE', ?, ?
        )
      `).bind(createdAt, createdAt, createdAt),
      database.prepare(`INSERT INTO users (
        id, first_name, last_name, email, normalized_email, role, email_verified_at, status, created_at, updated_at
      ) VALUES ('attendance-review-co', 'Review', 'Co', 'attendance-review-co@example.invalid',
        'attendance-review-co@example.invalid', 'INSTRUCTOR', ?, 'ACTIVE', ?, ?)`)
        .bind(createdAt, createdAt, createdAt),
      database.prepare("INSERT INTO instructor_profiles (user_id) VALUES ('attendance-review-co')"),
      database.prepare(`INSERT INTO classroom_instructors
        (id, classroom_id, instructor_user_id, permission, status, added_by_user_id, created_at, updated_at)
        VALUES ('attendance-review-assignment', 'seed-classroom-0001', 'attendance-review-co', 'VIEW_ONLY', 'ACCEPTED', 'seed-instructor-0001', ?, ?)`)
        .bind(createdAt, createdAt),
      database.prepare("INSERT INTO intern_profiles (user_id, intern_code) VALUES ('attendance-intern-b', '54321')"),
      database.prepare(`
        INSERT INTO classroom_memberships (id, classroom_id, intern_user_id, status, joined_at)
        VALUES ('attendance-membership-b', 'seed-classroom-0001', 'attendance-intern-b', 'ACTIVE', ?)
      `).bind(createdAt),
    ]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    if (dispose) await dispose();
  });

  it("uses Worker timestamps and permits only one time-in and time-out per local date", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-23T01:00:00.000Z"));

    const opened = await recordInternAttendanceAction(environment(), internActor, "TIME_IN", "request-time-in");
    expect(opened).toMatchObject({
      attendanceDate: "2026-11-23",
      timeInAt: "2026-11-23T01:00:00.000Z",
      timeOutAt: null,
      renderedMinutes: null,
      status: "OPEN",
      timezone: "Asia/Manila",
    });

    vi.setSystemTime(new Date("2026-11-23T02:00:00.000Z"));
    const closed = await recordInternAttendanceAction(environment(), internActor, "TIME_OUT", "request-time-out");
    expect(closed).toMatchObject({
      id: opened.id,
      timeOutAt: "2026-11-23T02:00:00.000Z",
      renderedMinutes: 60,
      renderedHours: "1.00",
      renderedDuration: "1 h 00 m",
      status: "COMPLETE",
    });
    await expect(recordInternAttendanceAction(environment(), internActor, "TIME_IN", "request-duplicate-in"))
      .rejects.toMatchObject({ status: 409, code: "ATTENDANCE_ACTION_NOT_ALLOWED" });
    await expect(recordInternAttendanceAction(environment(), internActor, "TIME_OUT", "request-duplicate-out"))
      .rejects.toMatchObject({ status: 409, code: "ATTENDANCE_ACTION_NOT_ALLOWED" });

    const history = await listInternAttendance(environment(), internActor, { page: 1, pageSize: 50 });
    expect(history.attendance.renderedMinutes).toBe(540);
    expect(history.attendance.todayRenderedMinutes).toBe(60);
    expect(history.attendance.todayRenderedDuration).toBe("1 h 00 m");
    expect(history.attendance.selectedMonth).toBe("2026-11");
    expect(history.attendance.selectedMonthRenderedMinutes).toBeGreaterThanOrEqual(60);
    expect(history.attendance.currentWeekCompletedDates).toContain("2026-11-23");
    expect(history.attendance.activeSessionDuration).toBeNull();

    vi.setSystemTime(new Date("2026-11-24T01:00:00.000Z"));
    const nextDayHistory = await listInternAttendance(environment(), internActor, { page: 1, pageSize: 50 });
    expect(nextDayHistory.attendance.lastRecord).toEqual({
      attendanceDate: "2026-11-23",
      timeOutAt: "2026-11-23T02:00:00.000Z",
      timezone: "Asia/Manila",
    });
  }, 30_000);

  it("allows only the owning Intern to undo a time-in within 30 seconds", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-08T01:00:00.000Z"));
    const opened = await recordInternAttendanceAction(environment(), internActor, "TIME_IN", "request-undo-in");

    await expect(undoInternAttendanceTimeIn(environment(), actor("attendance-intern-b", "INTERN"), "request-foreign-undo"))
      .rejects.toMatchObject({ status: 409, code: "ATTENDANCE_UNDO_NOT_ALLOWED" });

    vi.setSystemTime(new Date("2026-12-08T01:00:30.000Z"));
    await undoInternAttendanceTimeIn(environment(), internActor, "request-valid-undo");
    expect(await attendanceCount(internActor.userId, "2026-12-08")).toBe(0);
    const undoAudit = await database.prepare(`
      SELECT COUNT(*) AS total FROM audit_logs
      WHERE entity_id = ? AND action = 'ATTENDANCE_TIME_IN_UNDONE'
    `).bind(opened.id).first<{ total: number }>();
    expect(Number(undoAudit?.total ?? 0)).toBe(1);

    const retried = await recordInternAttendanceAction(environment(), internActor, "TIME_IN", "request-retry-after-undo");
    vi.setSystemTime(new Date("2026-12-08T01:01:01.000Z"));
    await expect(undoInternAttendanceTimeIn(environment(), internActor, "request-expired-undo"))
      .rejects.toMatchObject({ status: 409, code: "ATTENDANCE_UNDO_EXPIRED" });
    expect(await attendanceCount(internActor.userId, "2026-12-08")).toBe(1);
    vi.setSystemTime(new Date("2026-12-08T01:01:31.000Z"));
    await recordInternAttendanceAction(environment(), internActor, "TIME_OUT", "request-close-after-expired-undo");
    expect(await attendanceCount(internActor.userId, "2026-12-08")).toBe(1);
    expect(retried.id).not.toBe(opened.id);
  }, 30_000);

  it("allows correction requests for completed records and changes totals only after Instructor approval", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-27T01:00:00.000Z"));
    const opened = await recordInternAttendanceAction(environment(), internActor, "TIME_IN", "request-correction-in");

    vi.setSystemTime(new Date("2026-11-27T08:00:00.000Z"));
    const completed = await recordInternAttendanceAction(environment(), internActor, "TIME_OUT", "request-correction-out");
    const totalBeforeRequest = (await listInternAttendance(environment(), internActor, { page: 1, pageSize: 50 })).attendance.renderedMinutes;

    vi.setSystemTime(new Date("2026-11-27T10:00:00.000Z"));
    const pending = await requestInternAttendanceCorrection(
      environment(),
      internActor,
      opened.id,
      "2026-11-27T16:30",
      "My recorded time out needs correction.",
      "request-completed-correction",
    );
    expect(pending).toMatchObject({
      id: opened.id,
      timeInAt: completed.timeInAt,
      timeOutAt: completed.timeOutAt,
      renderedMinutes: 420,
      status: "COMPLETE",
      correctionStatus: "PENDING",
      correctionRequest: {
        requestedTimeInAt: completed.timeInAt,
        requestedTimeOutAt: "2026-11-27T08:30:00.000Z",
      },
    });
    expect((await listInternAttendance(environment(), internActor, { page: 1, pageSize: 50 })).attendance.renderedMinutes)
      .toBe(totalBeforeRequest);

    const coInstructor = actor("attendance-review-co", "INSTRUCTOR");
    await expect(reviewInstructorAttendanceCorrection(
      environment(), coInstructor, "seed-classroom-0001", opened.id, "REJECT", "Not permitted", "view-only-review",
    )).rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });

    const rejected = await reviewInstructorAttendanceCorrection(
      environment(),
      instructorActor,
      "seed-classroom-0001",
      opened.id,
      "REJECT",
      "Please provide a corrected time.",
      "reject-completed-correction",
    );
    expect(rejected).toMatchObject({
      timeInAt: completed.timeInAt,
      timeOutAt: completed.timeOutAt,
      renderedMinutes: 420,
      status: "COMPLETE",
      correctionStatus: "REJECTED",
    });
    expect((await listInternAttendance(environment(), internActor, { page: 1, pageSize: 50 })).attendance.renderedMinutes)
      .toBe(totalBeforeRequest);

    await requestInternAttendanceCorrection(
      environment(),
      internActor,
      opened.id,
      "2026-11-27T16:30",
      "The correction details are now confirmed.",
      "request-correction-after-rejection",
    );
    await database.prepare("UPDATE classroom_instructors SET permission = 'EDIT' WHERE id = 'attendance-review-assignment'").run();
    const approved = await reviewInstructorAttendanceCorrection(
      environment(),
      coInstructor,
      "seed-classroom-0001",
      opened.id,
      "APPROVE",
      "Approved after reviewing the correction.",
      "approve-completed-correction",
    );
    expect(approved).toMatchObject({
      timeInAt: completed.timeInAt,
      timeOutAt: "2026-11-27T08:30:00.000Z",
      renderedMinutes: 450,
      status: "COMPLETE",
      correctionStatus: "APPROVED",
    });
    expect((await listInternAttendance(environment(), internActor, {
      page: 1,
      pageSize: 50,
      month: "2026-11",
    })).attendance.selectedMonthRenderedMinutes).toBeGreaterThan(0);
    expect((await listInternAttendance(environment(), internActor, { page: 1, pageSize: 50 })).attendance.renderedMinutes)
      .toBe(totalBeforeRequest + 30);
  });

  it("holds late time-outs for Instructor approval and keeps approved totals under eight hours", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-24T01:00:00.000Z"));
    const opened = await recordInternAttendanceAction(environment(), internActor, "TIME_IN", "request-late-in");
    const totalBeforeReview = (await listInternAttendance(environment(), internActor, { page: 1, pageSize: 50 }))
      .attendance.renderedMinutes;

    vi.setSystemTime(new Date("2026-11-24T09:00:01.000Z"));
    const state = await listInternAttendance(environment(), internActor, { page: 1, pageSize: 50 });
    expect(state.attendance.permittedAction).toBe("REQUEST_TIMEOUT_REVIEW");
    await expect(recordInternAttendanceAction(environment(), internActor, "TIME_OUT", "request-late-out"))
      .rejects.toMatchObject({ status: 409, code: "ATTENDANCE_REQUIRES_TIMEOUT_REVIEW" });

    const pending = await requestInternAttendanceCorrection(
      environment(),
      internActor,
      opened.id,
      "2026-11-24T16:00",
      "I forgot to record my time out.",
      "request-late-correction",
    );
    expect(pending).toMatchObject({
      id: opened.id,
      timeOutAt: null,
      renderedMinutes: null,
      status: "FLAGGED",
      correctionStatus: "PENDING",
      correctionRequest: {
        requestedTimeInAt: opened.timeInAt,
        requestedTimeOutAt: "2026-11-24T08:00:00.000Z",
      },
    });
    const historyBeforeApproval = await listInternAttendance(environment(), internActor, { page: 1, pageSize: 50 });
    expect(historyBeforeApproval.attendance.renderedMinutes).toBe(totalBeforeReview);

    vi.setSystemTime(new Date("2026-11-24T09:01:00.000Z"));
    await expect(reviewInstructorAttendanceCorrection(
      environment(),
      actor("other-instructor", "INSTRUCTOR"),
      "seed-classroom-0001",
      opened.id,
      "APPROVE",
      "",
      "request-invalid-review",
    )).rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
    await database.prepare(`
      UPDATE dtr_correction_requests SET requested_time_out = '2026-11-24T09:01:00.000Z'
      WHERE attendance_id = ? AND status = 'PENDING'
    `).bind(opened.id).run();
    await expect(reviewInstructorAttendanceCorrection(
      environment(),
      instructorActor,
      "seed-classroom-0001",
      opened.id,
      "APPROVE",
      "",
      "request-over-limit-review",
    )).rejects.toMatchObject({ status: 409, code: "ATTENDANCE_MAX_DURATION_EXCEEDED" });
    await database.prepare(`
      UPDATE dtr_correction_requests SET requested_time_out = '2026-11-24T08:00:00.000Z'
      WHERE attendance_id = ? AND status = 'PENDING'
    `).bind(opened.id).run();

    const approved = await reviewInstructorAttendanceCorrection(
      environment(),
      instructorActor,
      "seed-classroom-0001",
      opened.id,
      "APPROVE",
      "Approved after review.",
      "request-approved-review",
    );
    expect(approved).toMatchObject({
      timeInAt: opened.timeInAt,
      timeOutAt: "2026-11-24T08:00:00.000Z",
      renderedMinutes: 420,
      status: "COMPLETE",
      correctionStatus: "APPROVED",
    });
    expect((await listInternAttendance(environment(), internActor, { page: 1, pageSize: 50 })).attendance.renderedMinutes)
      .toBe(totalBeforeReview + 420);
  });

  it("flags a forgotten prior-day time-out and allows the next day's attendance", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-25T01:00:00.000Z"));
    const priorDay = await recordInternAttendanceAction(environment(), internActor, "TIME_IN", "request-prior-day-in");

    vi.setSystemTime(new Date("2026-11-26T01:00:00.000Z"));
    const current = await listInternAttendance(environment(), internActor, { page: 1, pageSize: 50 });
    expect(current.attendance.permittedAction).toBe("TIME_IN");
    expect(current.attendance.currentAttendance).toBeNull();

    const nextDay = await recordInternAttendanceAction(environment(), internActor, "TIME_IN", "request-next-day-in");
    expect(nextDay.attendanceDate).toBe("2026-11-26");
    const history = await listInternAttendance(environment(), internActor, { page: 1, pageSize: 50 });
    expect(history.attendance.records.find((record) => record.id === priorDay.id)).toMatchObject({
      status: "FLAGGED",
      timeOutAt: null,
      renderedMinutes: null,
    });

    const request = await requestInternAttendanceCorrection(
      environment(),
      internActor,
      priorDay.id,
      "2026-11-25T16:00",
      "I forgot to record my prior-day time out.",
      "request-prior-day-correction",
    );
    expect(request.correctionStatus).toBe("PENDING");

    vi.setSystemTime(new Date("2026-11-26T02:00:00.000Z"));
    const closed = await recordInternAttendanceAction(environment(), internActor, "TIME_OUT", "request-next-day-out");
    expect(closed).toMatchObject({ id: nextDay.id, renderedMinutes: 60, status: "COMPLETE" });
  });

  it("persists an open record as flagged after eight hours without a time-out", async () => {
    vi.useFakeTimers();
    const overdueIntern = actor("attendance-intern-b", "INTERN");
    vi.setSystemTime(new Date("2026-11-24T01:00:00.000Z"));
    const opened = await recordInternAttendanceAction(environment(), overdueIntern, "TIME_IN", "eight-hour-open");
    await expect(requestInternAttendanceCorrection(environment(), overdueIntern, opened.id, "2026-11-24T16:00", "Correct my open record.", "open-correction"))
      .rejects.toMatchObject({ status: 404 });
    vi.setSystemTime(new Date("2026-11-24T09:00:01.000Z"));
    await flagOverdueAttendance(database, new Date());
    const stored = await database.prepare("SELECT status FROM attendance_records WHERE id=?").bind(opened.id).first<{ status: string }>();
    expect(stored?.status).toBe("FLAGGED");
    const state = await listInternAttendance(environment(), overdueIntern, { page: 1, pageSize: 25 });
    expect(state.attendance.permittedAction).toBe("REQUEST_TIMEOUT_REVIEW");
    expect(state.attendance.records.find((record) => record.id === opened.id)?.status).toBe("FLAGGED");
  });

  it("rechecks disabled weekend policy on time-out after a weekday time-in", async () => {
    vi.useFakeTimers();
    const anotherIntern = actor("attendance-intern-b", "INTERN");
    vi.setSystemTime(new Date("2026-11-27T15:00:00.000Z"));
    const opened = await recordInternAttendanceAction(environment(), anotherIntern, "TIME_IN", "request-friday-in");

    vi.setSystemTime(new Date("2026-11-27T17:00:00.000Z"));
    const state = await listInternAttendance(environment(), anotherIntern, { page: 1, pageSize: 50 });
    expect(state.attendance.localDate).toBe("2026-11-28");
    expect(state.attendance.actionBlockedReason).toBe("WEEKEND_ATTENDANCE_DISABLED");
    await expect(recordInternAttendanceAction(environment(), anotherIntern, "TIME_OUT", "request-saturday-out"))
      .rejects.toMatchObject({ status: 409, code: "ATTENDANCE_WEEKEND" });

    vi.setSystemTime(new Date("2026-11-27T15:30:00.000Z"));
    const closed = await recordInternAttendanceAction(environment(), anotherIntern, "TIME_OUT", "request-friday-out");
    expect(closed).toMatchObject({ id: opened.id, renderedMinutes: 30, status: "COMPLETE" });
  });

  it("applies membership weekend policy on Saturday and Sunday without changing saved history", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-28T02:00:00.000Z"));
    const disabled = await listInternAttendance(environment(), internActor, { page: 1, pageSize: 50 });
    expect(disabled.attendance.activeMembership?.weekendAttendanceEnabled).toBe(false);
    expect(disabled.attendance.actionBlockedReason).toBe("WEEKEND_ATTENDANCE_DISABLED");
    await expect(recordInternAttendanceAction(environment(), internActor, "TIME_IN", "request-weekend"))
      .rejects.toMatchObject({ status: 409, code: "ATTENDANCE_WEEKEND" });
    expect(await attendanceCount(internActor.userId, "2026-11-28")).toBe(0);

    await updateInstructorMembershipWeekendAttendance(
      database,
      instructorActor,
      "seed-classroom-0001",
      "seed-membership-0001",
      true,
      "enable-weekend-attendance",
    );
    const allowedSaturday = await listInternAttendance(environment(), internActor, { page: 1, pageSize: 50 });
    expect(allowedSaturday.attendance.permittedAction).toBe("TIME_IN");
    const saturdayOpened = await recordInternAttendanceAction(environment(), internActor, "TIME_IN", "request-saturday-in");
    vi.setSystemTime(new Date("2026-11-28T03:00:00.000Z"));
    const saturdayClosed = await recordInternAttendanceAction(environment(), internActor, "TIME_OUT", "request-saturday-out");
    expect(saturdayClosed).toMatchObject({ id: saturdayOpened.id, renderedMinutes: 60, status: "COMPLETE" });

    vi.setSystemTime(new Date("2026-11-29T02:00:00.000Z"));
    const allowedSunday = await listInternAttendance(environment(), internActor, { page: 1, pageSize: 50 });
    expect(allowedSunday.attendance.permittedAction).toBe("TIME_IN");
    const sundayOpened = await recordInternAttendanceAction(environment(), internActor, "TIME_IN", "request-sunday-in");
    vi.setSystemTime(new Date("2026-11-29T03:00:00.000Z"));
    const sundayClosed = await recordInternAttendanceAction(environment(), internActor, "TIME_OUT", "request-sunday-out");
    expect(sundayClosed).toMatchObject({ id: sundayOpened.id, renderedMinutes: 60, status: "COMPLETE" });

    const historyBeforeDisable = await listInternAttendance(environment(), internActor, { page: 1, pageSize: 50 });
    expect(historyBeforeDisable.attendance.currentWeekCompletedDates).toEqual(
      expect.arrayContaining(["2026-11-28", "2026-11-29"]),
    );
    await updateInstructorMembershipWeekendAttendance(
      database,
      instructorActor,
      "seed-classroom-0001",
      "seed-membership-0001",
      false,
      "disable-weekend-attendance",
    );
    const historyAfterDisable = await listInternAttendance(environment(), internActor, {
      page: 1,
      pageSize: 50,
      month: "2026-11",
    });
    expect(historyAfterDisable.attendance.records).toEqual(expect.arrayContaining([
      expect.objectContaining({ attendanceDate: "2026-11-28", renderedMinutes: 60 }),
      expect.objectContaining({ attendanceDate: "2026-11-29", renderedMinutes: 60 }),
    ]));
    vi.setSystemTime(new Date("2026-12-05T02:00:00.000Z"));
    await expect(recordInternAttendanceAction(environment(), internActor, "TIME_IN", "request-disabled-saturday"))
      .rejects.toMatchObject({ status: 409, code: "ATTENDANCE_WEEKEND" });
    vi.setSystemTime(new Date("2026-12-06T02:00:00.000Z"));
    await expect(recordInternAttendanceAction(environment(), internActor, "TIME_IN", "request-disabled-sunday"))
      .rejects.toMatchObject({ status: 409, code: "ATTENDANCE_WEEKEND" });

    vi.setSystemTime(new Date("2026-11-30T01:00:00.000Z"));
    const opened = await recordInternAttendanceAction(environment(), internActor, "TIME_IN", "request-owned-in");
    await expect(recordInternAttendanceAction(
      environment(),
      actor("attendance-intern-b", "INTERN"),
      "TIME_OUT",
      "request-wrong-owner",
    )).rejects.toMatchObject({ status: 409, code: "ATTENDANCE_ACTION_NOT_ALLOWED" });
    expect(await attendanceCount(internActor.userId, "2026-11-30")).toBe(1);
    expect(await attendanceCount("attendance-intern-b", "2026-11-30")).toBe(0);
    expect(opened.status).toBe("OPEN");
  });

  it("limits Instructor history and correction reviews to the owning classroom", async () => {
    const firstPage = await listInstructorAttendance(database, instructorActor, "seed-classroom-0001", {
      page: 1,
      pageSize: 2,
      dateFrom: "0001-01-01",
      dateTo: "9999-12-31",
    }, "Asia/Manila");
    expect(firstPage.records).toHaveLength(2);
    expect(firstPage.pagination.total).toBeGreaterThanOrEqual(5);
    expect(firstPage.records.every((record) => record.intern.internCode === "00001")).toBe(true);
    expect(firstPage.summary.totalInterns).toBeGreaterThan(0);

    await expect(listInstructorAttendance(database, actor("other-instructor", "INSTRUCTOR"), "seed-classroom-0001", {
      page: 1,
      pageSize: 20,
    }, "Asia/Manila")).rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
  });

  it("defaults Instructor DTR history to today and supports exact-date filtering", async () => {
    const latestDateRow = await database.prepare(`
      SELECT MAX(a.attendance_date) AS latest_date
      FROM attendance_records a
      INNER JOIN classroom_memberships m ON m.id = a.membership_id
      WHERE m.classroom_id = ?
    `).bind("seed-classroom-0001").first<{ latest_date: string | null }>();
    expect(latestDateRow?.latest_date).toBeTruthy();

    const defaultHistory = await listInstructorAttendance(database, instructorActor, "seed-classroom-0001", {
      page: 1,
      pageSize: 20,
    }, "Asia/Manila");
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    expect(defaultHistory.selectedDate).toBe(today);
    expect(defaultHistory.records.every((record) => record.attendanceDate === today)).toBe(true);

    const exactDate = await listInstructorAttendance(database, instructorActor, "seed-classroom-0001", {
      page: 1,
      pageSize: 20,
      date: latestDateRow!.latest_date!,
    }, "Asia/Manila");
    expect(exactDate.selectedDate).toBe(latestDateRow?.latest_date);
    expect(exactDate.records.every((record) => record.attendanceDate === latestDateRow?.latest_date)).toBe(true);
  });

  it("returns only records with correction requests in the Instructor correction queue", async () => {
    const corrections = await listInstructorAttendance(database, instructorActor, "seed-classroom-0001", {
      page: 1,
      pageSize: 20,
      search: "00001",
      correctionsOnly: true,
    }, "Asia/Manila");

    expect(corrections.pagination.total).toBeGreaterThan(0);
    expect(corrections.records.length).toBeGreaterThan(0);
    expect(corrections.records.every((record) => record.correctionRequest !== null)).toBe(true);
  });

  it("enforces fresh location checks for time-in and time-out and retains evidence", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T01:00:00.000Z"));
    await setLocationPolicy(database, instructorActor, "seed-classroom-0001", false, "location-policy-off");
    const slot = await createLocationSlot(database, instructorActor, "seed-classroom-0001", "Office A", 1000, "location-slot-a");
    const policy = await setLocationPolicy(database, instructorActor, "seed-classroom-0001", true, "location-policy-on");
    expect(policy.locationRequired).toBe(true);
    await expect(recordInternAttendanceAction(environment(), actor("attendance-intern-b", "INTERN"), "TIME_IN", "location-setup-required"))
      .rejects.toMatchObject({ status: 400, code: "LOCATION_SETUP_REQUIRED" });
    await createInternLocationPin(database, internActor, "seed-classroom-0001", slot.slots[0].id,
      { companyName: "Office A", mapAddress: "Office A, Main Street, Quezon City, Philippines", latitude: 0, longitude: 0 }, "location-pin-a");
    const internLocations = await getInternLocations(database, internActor, "seed-classroom-0001");
    expect(internLocations.slots[0].pin?.mapAddress).toBe("Office A, Main Street, Quezon City, Philippines");
    const membership = await database.prepare("SELECT id FROM classroom_memberships WHERE classroom_id=? AND intern_user_id=?")
      .bind("seed-classroom-0001", internActor.userId).first<{ id: string }>();
    const instructorLocations = await getInstructorMembershipLocations(database, instructorActor, "seed-classroom-0001", membership!.id);
    expect(instructorLocations.slots[0].pin?.mapAddress).toBe("Office A, Main Street, Quezon City, Philippines");

    const capture = (latitude: number, longitude: number, accuracyM = 50) => ({
      latitude, longitude, accuracyM, capturedAt: new Date().toISOString(),
    });
    await expect(recordInternAttendanceAction(environment(), internActor, "TIME_IN", "location-required"))
      .rejects.toMatchObject({ status: 400, code: "LOCATION_REQUIRED" });
    await expect(recordInternAttendanceAction(environment(), internActor, "TIME_IN", "location-low-accuracy", capture(0, 0, 101)))
      .rejects.toMatchObject({ status: 400, code: "LOCATION_ACCURACY_LOW" });
    await expect(recordInternAttendanceAction(environment(), internActor, "TIME_IN", "location-stale", {
      ...capture(0, 0), capturedAt: new Date(Date.now() - 61_000).toISOString(),
    })).rejects.toMatchObject({ status: 400, code: "LOCATION_REQUIRED" });
    await expect(recordInternAttendanceAction(environment(), internActor, "TIME_IN", "location-outside", capture(0.01, 0)))
      .rejects.toMatchObject({ status: 403, code: "OUTSIDE_ALLOWED_LOCATION" });
    const uncertainBoundaryLatitude = (951 / 6_371_000) * (180 / Math.PI);
    await expect(recordInternAttendanceAction(environment(), internActor, "TIME_IN", "location-uncertain-boundary", capture(uncertainBoundaryLatitude, 0)))
      .rejects.toMatchObject({ status: 403, code: "OUTSIDE_ALLOWED_LOCATION" });

    const nearBoundaryLatitude = (949.9 / 6_371_000) * (180 / Math.PI);
    const opened = await recordInternAttendanceAction(environment(), internActor, "TIME_IN", "location-inside", capture(nearBoundaryLatitude, 0));
    expect(opened.status).toBe("OPEN");
    const timeInEvidence = await database.prepare(`SELECT matched_pin_id, recorded_latitude, recorded_longitude, distance_m, accuracy_m, radius_m
      FROM attendance_location_checks WHERE attendance_id=? AND action='TIME_IN'`).bind(opened.id)
      .first<{ matched_pin_id: string; recorded_latitude: number; recorded_longitude: number; distance_m: number; accuracy_m: number; radius_m: number }>();
    expect(timeInEvidence).toMatchObject({ accuracy_m: 50, radius_m: 1000 });
    expect(timeInEvidence?.distance_m).toBeGreaterThan(0);
    expect(Number(timeInEvidence?.distance_m)).toBeLessThanOrEqual(1000);
    expect(timeInEvidence?.matched_pin_id).toBeTruthy();
    expect(timeInEvidence?.recorded_latitude).toBeCloseTo(nearBoundaryLatitude);
    expect(timeInEvidence?.recorded_longitude).toBe(0);

    vi.advanceTimersByTime(30 * 60_000);
    await expect(recordInternAttendanceAction(environment(), internActor, "TIME_OUT", "location-timeout-outside", capture(0.01, 0)))
      .rejects.toMatchObject({ status: 403, code: "OUTSIDE_ALLOWED_LOCATION" });
    const closed = await recordInternAttendanceAction(environment(), internActor, "TIME_OUT", "location-timeout-inside", capture(0, 0));
    expect(closed.status).toBe("COMPLETE");
    const evidenceCount = await database.prepare(`SELECT COUNT(*) AS total FROM attendance_location_checks WHERE attendance_id=?`)
      .bind(opened.id).first<{ total: number }>();
    expect(Number(evidenceCount?.total)).toBe(2);

    await setLocationPolicy(database, instructorActor, "seed-classroom-0001", false, "location-policy-disable");
    vi.setSystemTime(new Date("2026-12-02T01:00:00.000Z"));
    const reopened = await recordInternAttendanceAction(environment(), internActor, "TIME_IN", "location-policy-disabled");
    expect(reopened.status).toBe("OPEN");
  }, 30_000);

  it("accepts a 10 meter radius and rejects positions whose accuracy crosses its edge", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-03T01:00:00.000Z"));
    const slot = await database.prepare("SELECT id FROM classroom_location_slots WHERE classroom_id=? AND label=?")
      .bind("seed-classroom-0001", "Office A").first<{ id: string }>();
    expect(slot).not.toBeNull();
    await expect(updateLocationSlot(database, instructorActor, "seed-classroom-0001", slot!.id, { radiusM: 9 }, "too-small-radius"))
      .rejects.toMatchObject({ status: 422, code: "INVALID_LOCATION_SLOT" });
    await updateLocationSlot(database, instructorActor, "seed-classroom-0001", slot!.id, { radiusM: 10 }, "ten-meter-radius");
    const saved = await database.prepare("SELECT radius_m FROM classroom_location_slots WHERE id=?")
      .bind(slot!.id).first<{ radius_m: number }>();
    expect(saved?.radius_m).toBe(10);
    await setLocationPolicy(database, instructorActor, "seed-classroom-0001", true, "ten-meter-policy");
    const capture = (distanceM: number) => ({
      latitude: (distanceM / 6_371_000) * (180 / Math.PI),
      longitude: 0,
      accuracyM: 3,
      capturedAt: new Date().toISOString(),
    });
    await expect(recordInternAttendanceAction(environment(), internActor, "TIME_IN", "ten-meter-outside", capture(8)))
      .rejects.toMatchObject({ status: 403, code: "OUTSIDE_ALLOWED_LOCATION" });
    const opened = await recordInternAttendanceAction(environment(), internActor, "TIME_IN", "ten-meter-inside", capture(6));
    expect(opened.status).toBe("OPEN");
    const evidence = await database.prepare("SELECT radius_m FROM attendance_location_checks WHERE attendance_id=?")
      .bind(opened.id).first<{ radius_m: number }>();
    expect(evidence?.radius_m).toBe(10);
  });

  it("serializes concurrent pin creation and reset, preserves revoked pins, and rejects cross-class access", async () => {
    const secondIntern = actor("attendance-intern-b", "INTERN");
    const slot = await database.prepare(`SELECT id FROM classroom_location_slots WHERE classroom_id=? AND active=1 ORDER BY created_at LIMIT 1`)
      .bind("seed-classroom-0001").first<{ id: string }>();
    expect(slot).not.toBeNull();
    const attempts = await Promise.allSettled([
      createInternLocationPin(database, secondIntern, "seed-classroom-0001", slot!.id, { companyName: "Concurrent A", latitude: 2, longitude: 2 }, "concurrent-pin-a"),
      createInternLocationPin(database, secondIntern, "seed-classroom-0001", slot!.id, { companyName: "Concurrent B", latitude: 3, longitude: 3 }, "concurrent-pin-b"),
    ]);
    expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(1);
    expect(attempts.filter((attempt) => attempt.status === "rejected")).toHaveLength(1);
    const pin = await database.prepare(`SELECT id FROM membership_location_pins WHERE membership_id=? AND slot_id=? AND revoked_at IS NULL`)
      .bind("attendance-membership-b", slot!.id).first<{ id: string }>();
    expect(pin).not.toBeNull();
    const resetRace = await Promise.allSettled([
      resetInternLocationPin(database, instructorActor, "seed-classroom-0001", "attendance-membership-b", slot!.id, "concurrent-reset"),
      createInternLocationPin(database, secondIntern, "seed-classroom-0001", slot!.id, { companyName: "Replacement", latitude: 4, longitude: 4 }, "replacement-pin"),
    ]);
    expect(resetRace[0].status).toBe("fulfilled");
    const activePinCount = await database.prepare(`SELECT COUNT(*) AS total FROM membership_location_pins WHERE membership_id=? AND slot_id=? AND revoked_at IS NULL`)
      .bind("attendance-membership-b", slot!.id).first<{ total: number }>();
    expect(Number(activePinCount?.total ?? 0)).toBeLessThanOrEqual(1);
    if (Number(activePinCount?.total ?? 0) === 0) {
      await createInternLocationPin(database, secondIntern, "seed-classroom-0001", slot!.id, { companyName: "Replacement", latitude: 4, longitude: 4 }, "replacement-pin-after-reset");
    }
    const history = await database.prepare(`SELECT COUNT(*) AS total, SUM(revoked_at IS NOT NULL) AS revoked
      FROM membership_location_pins WHERE membership_id=? AND slot_id=?`).bind("attendance-membership-b", slot!.id)
      .first<{ total: number; revoked: number }>();
    expect(history).toMatchObject({ total: 2, revoked: 1 });

    await database.prepare(`INSERT INTO classrooms (id, instructor_user_id, name, target_minutes, semester, academic_year, invite_code, status, created_at, updated_at)
      VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'seed-instructor-0001', 'Other classroom', 6000, 'Fall', '2026', 'OTHER001', 'ACTIVE', ?, ?)`)
      .bind(createdAt, createdAt).run();
    await expect(createInternLocationPin(database, internActor, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", slot!.id,
      { companyName: "Cross class", latitude: 1, longitude: 1 }, "cross-class-pin"))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
  }, 30_000);
});
