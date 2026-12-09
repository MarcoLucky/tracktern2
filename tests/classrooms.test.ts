import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createLocalBindings } from "./helpers/local-d1";
import type { AuthenticatedActor } from "../src/server/auth/session";
import {
  createInstructorClassroom,
  addInstructorClassroomIntern,
  updateInstructorClassroom,
  unenrollInstructorIntern,
  getInstructorClassroomRoster,
  getInternClassroomView,
  joinClassroomByCode,
  listInstructorClassrooms,
  listInternClassrooms,
  updateInstructorMembershipWeekendAttendance,
} from "../src/server/classrooms/service";
import { COURSE_OPTIONS } from "../src/shared/courses";
import { calculateClassroomAttendanceProgress } from "../src/server/attendance/progress";

const createdAt = "2026-11-19T00:00:00.000Z";
const courseA = COURSE_OPTIONS[0];
const courseB = COURSE_OPTIONS[1];
const instructorA = actor("test-instructor-a", "INSTRUCTOR");
const instructorB = actor("test-instructor-b", "INSTRUCTOR");
const internA = actor("test-intern-a", "INTERN");
const internB = actor("test-intern-b", "INTERN");
const internC = actor("test-intern-c", "INTERN");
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

async function insertUser(userId: string, role: "INTERN" | "INSTRUCTOR", email: string, course: string | null = courseA) {
  await database.prepare(`
    INSERT INTO users (
      id, first_name, last_name, email, normalized_email, role, status, created_at, updated_at
    ) VALUES (?, 'Test', ?, ?, ?, ?, 'ACTIVE', ?, ?)
  `).bind(userId, role === "INTERN" ? "Intern" : "Instructor", email, email, role, createdAt, createdAt).run();
  if (role === "INTERN") {
    const internCode = userId === "test-intern-a" ? "11111"
      : userId === "test-intern-b" ? "22222"
        : userId === "test-intern-c" ? "44444" : "33333";
    await database.prepare("INSERT INTO intern_profiles (user_id, intern_code, course, contact_number) VALUES (?, ?, ?, ?)")
      .bind(userId, internCode, course, "09171234567")
      .run();
  } else {
    await database.prepare("INSERT INTO instructor_profiles (user_id) VALUES (?)").bind(userId).run();
  }
}

async function insertClassroom(id: string, instructorUserId: string, inviteCode: string, status = "ACTIVE", course: string | null = courseA) {
  await database.prepare(`
    INSERT INTO classrooms (
      id, instructor_user_id, name, course, target_minutes, semester, academic_year,
      invite_code, status, created_at, updated_at, archived_at
    ) VALUES (?, ?, 'Test classroom', ?, 6000, 'First Semester', '2026-2027', ?, ?, ?, ?, ?)
  `).bind(id, instructorUserId, course, inviteCode, status, createdAt, createdAt, status === "ARCHIVED" ? createdAt : null).run();
}

describe("classroom lifecycle and membership", () => {
  it("calculates safe classroom progress without exceeding the target", () => {
    expect(calculateClassroomAttendanceProgress(60, 0)).toEqual({
      renderedMinutes: 60,
      targetMinutes: 0,
      remainingMinutes: 0,
      progressPercent: 0,
    });
    expect(calculateClassroomAttendanceProgress(120, 100)).toEqual({
      renderedMinutes: 120,
      targetMinutes: 100,
      remainingMinutes: 0,
      progressPercent: 100,
    });
  });

  beforeAll(async () => {
    const platform = await createLocalBindings();
    database = platform.env.DB;
    dispose = platform.dispose;
    await insertUser("test-instructor-a", "INSTRUCTOR", "instructor-a@example.invalid");
    await insertUser("test-instructor-b", "INSTRUCTOR", "instructor-b@example.invalid");
    await insertUser("test-intern-a", "INTERN", "intern-a@example.invalid");
    await insertUser("test-intern-b", "INTERN", "intern-b@example.invalid", courseB);
    await insertUser("test-intern-c", "INTERN", "intern-c@example.invalid");
    await insertUser("test-intern-missing-course", "INTERN", "intern-missing-course@example.invalid", null);
    await insertClassroom("class-a-1", instructorA.userId, "CLASSA01");
    await insertClassroom("class-a-2", instructorA.userId, "CLASSA02");
    await insertClassroom("class-b-1", instructorB.userId, "CLASSB01", "ACTIVE", courseB);
    await insertClassroom("class-legacy", instructorA.userId, "LEGACY01", "ACTIVE", null);
  }, 30_000);

  afterAll(async () => {
    if (dispose) await dispose();
  });

  it("creates owned classrooms with unique server-generated codes and lists only the owner’s classes", async () => {
    const created = await createInstructorClassroom(database, instructorA, {
      name: "Created class",
      course: courseA,
      targetMinutes: 7500,
      semester: "First Semester",
      academicYear: "2026-2027",
    });
    const another = await createInstructorClassroom(database, instructorA, {
      name: "Second created class",
      course: courseA,
      targetMinutes: 6000,
      semester: "Second Semester",
      academicYear: "2026-2027",
    });

    expect(created.inviteCode).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(created.course).toBe(courseA);
    expect(another.inviteCode).not.toBe(created.inviteCode);
    expect((await listInstructorClassrooms(database, instructorA)).map((item) => item.id)).toContain(created.id);
    expect((await listInstructorClassrooms(database, instructorA)).map((item) => item.id)).not.toContain("class-b-1");
    expect((await listInstructorClassrooms(database, instructorB)).map((item) => item.id)).toEqual(["class-b-1"]);
    const audit = await database.prepare("SELECT action, metadata FROM audit_logs WHERE entity_id = ?")
      .bind(created.id)
      .first<{ action: string; metadata: string }>();
    expect(audit?.action).toBe("CLASSROOM_CREATED");
    expect(JSON.parse(audit?.metadata ?? "{}")).toMatchObject({ course: courseA });
  });

  it("rejects invalid and archived codes with distinct actionable failures", async () => {
    await expect(joinClassroomByCode(database, internA, "UNKNOWN1"))
      .rejects.toMatchObject({ status: 404, code: "INVALID_INVITE_CODE" });
    await expect(joinClassroomByCode(database, internA, "SEED01"))
      .rejects.toMatchObject({ status: 410, code: "CLASSROOM_CLOSED" });
  });

  it("allows one join, rejects repeat joins, and blocks an active conflicting classroom", async () => {
    const first = await joinClassroomByCode(database, internA, "classa01");
    expect(first.classroomId).toBe("class-a-1");
    await expect(joinClassroomByCode(database, internA, "CLASSA01"))
      .rejects.toMatchObject({ status: 409, code: "ALREADY_JOINED" });
    await expect(joinClassroomByCode(database, internA, "CLASSA02"))
      .rejects.toMatchObject({ status: 409, code: "ACTIVE_CLASSROOM_EXISTS" });
  });

  it("blocks mismatched, missing, and unassigned classroom courses", async () => {
    await expect(joinClassroomByCode(database, internB, "CLASSA01"))
      .rejects.toMatchObject({ status: 403, code: "CLASSROOM_COURSE_MISMATCH" });
    const missingCourse = actor("test-intern-missing-course", "INTERN");
    await expect(joinClassroomByCode(database, missingCourse, "CLASSA01"))
      .rejects.toMatchObject({ status: 409, code: "INTERN_COURSE_REQUIRED" });
    await expect(joinClassroomByCode(database, internB, "LEGACY01"))
      .rejects.toMatchObject({ status: 409, code: "CLASSROOM_COURSE_NOT_SET" });
  });

  it("adds an active course-matched Intern by ID with owner authorization and audit", async () => {
    const added = await addInstructorClassroomIntern(
      database,
      instructorA,
      "class-a-1",
      "44444",
      "manual-intern-add",
    );
    expect(added).toMatchObject({
      classroomId: "class-a-1",
      intern: { id: internC.userId, internCode: "44444" },
    });

    const roster = await getInstructorClassroomRoster(database, instructorA, "class-a-1", "Asia/Manila");
    expect(roster.interns).toEqual(expect.arrayContaining([
      expect.objectContaining({ membershipId: added.membershipId, internCode: "44444", status: "ACTIVE" }),
    ]));
    const audit = await database.prepare(`
      SELECT actor_user_id, action, metadata FROM audit_logs WHERE entity_id = ?
    `).bind(added.membershipId).first<{ actor_user_id: string; action: string; metadata: string }>();
    expect(audit).toMatchObject({
      actor_user_id: instructorA.userId,
      action: "CLASSROOM_INTERN_ADDED",
    });
    expect(JSON.parse(audit?.metadata ?? "{}")).toMatchObject({
      classroomId: "class-a-1",
      internCode: "44444",
      addedByInstructor: true,
      requestId: "manual-intern-add",
    });

    await expect(addInstructorClassroomIntern(database, instructorA, "class-a-1", "44444"))
      .rejects.toMatchObject({ status: 409, code: "ALREADY_JOINED" });
    await expect(addInstructorClassroomIntern(database, instructorB, "class-a-1", "22222"))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
    await expect(addInstructorClassroomIntern(database, instructorA, "class-a-1", "22222"))
      .rejects.toMatchObject({ status: 403, code: "CLASSROOM_COURSE_MISMATCH" });
    await expect(addInstructorClassroomIntern(database, internA, "class-a-1", "44444"))
      .rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
  });

  it("allows changing a classroom course without removing existing memberships", async () => {
    const result = await updateInstructorClassroom(database, instructorA, "class-a-1", { course: courseB });
    expect(result.course).toBe(courseB);
    const membership = await database.prepare(`
      SELECT status FROM classroom_memberships WHERE classroom_id = 'class-a-1' AND intern_user_id = ?
    `).bind(internA.userId).first<{ status: string }>();
    expect(membership?.status).toBe("ACTIVE");
  });

  it("ends membership without deleting history so the Intern can join another classroom", async () => {
    const active = await database.prepare(`
      SELECT id FROM classroom_memberships WHERE classroom_id = 'class-a-1' AND intern_user_id = ?
    `).bind(internA.userId).first<{ id: string }>();
    if (!active) throw new Error("Expected the active membership to exist.");
    const result = await unenrollInstructorIntern(database, instructorA, "class-a-1", active.id);
    expect(result.status).toBe("LEFT");
    const next = await joinClassroomByCode(database, internA, "CLASSA02");
    expect(next.classroomId).toBe("class-a-2");
    const history = await database.prepare(`
      SELECT status FROM classroom_memberships WHERE id = ?
    `).bind(active.id).first<{ status: string }>();
    expect(history?.status).toBe("LEFT");
  });

  it("scopes Instructor rosters and Intern classroom views to the authenticated membership", async () => {
    const joined = await joinClassroomByCode(database, internB, "CLASSB01");
    const roster = await getInstructorClassroomRoster(database, instructorB, "class-b-1", "Asia/Manila");
    expect(roster.interns).toHaveLength(1);
    expect(roster.interns[0]).toMatchObject({
      internCode: "22222",
      email: "intern-b@example.invalid",
      contactNumber: "09171234567",
      renderedMinutes: 0,
      targetMinutes: 6000,
      remainingMinutes: 6000,
      progressPercent: 0,
      weekendAttendanceEnabled: false,
      hasOpenWeekendAttendance: false,
    });
    await expect(getInstructorClassroomRoster(database, instructorA, "class-b-1", "Asia/Manila"))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });

    await expect(updateInstructorMembershipWeekendAttendance(
      database,
      instructorA,
      "class-b-1",
      joined.membershipId,
      true,
    )).rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
    await expect(updateInstructorMembershipWeekendAttendance(
      database,
      internB,
      "class-b-1",
      joined.membershipId,
      true,
    )).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
    const enabled = await updateInstructorMembershipWeekendAttendance(
      database,
      instructorB,
      "class-b-1",
      joined.membershipId,
      true,
      "enable-weekend",
    );
    expect(enabled).toMatchObject({ membershipId: joined.membershipId, weekendAttendanceEnabled: true });
    const enableAudit = await database.prepare(`
      SELECT actor_user_id, action, metadata FROM audit_logs WHERE entity_id = ?
      ORDER BY created_at DESC LIMIT 1
    `).bind(joined.membershipId).first<{ actor_user_id: string; action: string; metadata: string }>();
    expect(enableAudit).toMatchObject({
      actor_user_id: instructorB.userId,
      action: "CLASSROOM_WEEKEND_ATTENDANCE_UPDATED",
    });
    expect(JSON.parse(enableAudit?.metadata ?? "{}")).toMatchObject({
      classroomId: "class-b-1",
      previousWeekendAttendanceEnabled: false,
      weekendAttendanceEnabled: true,
      requestId: "enable-weekend",
    });
    expect((await getInstructorClassroomRoster(database, instructorB, "class-b-1", "Asia/Manila")).interns[0].weekendAttendanceEnabled)
      .toBe(true);

    await database.prepare(`
      INSERT INTO attendance_records (
        id, membership_id, intern_user_id, attendance_date, time_in_at, time_out_at,
        duration_minutes, timezone, status, source, created_at, updated_at
      ) VALUES (?, ?, ?, '2026-11-28', '2026-11-28T01:00:00.000Z', NULL,
        NULL, 'Asia/Manila', 'OPEN', 'INTERN_PORTAL', ?, ?)
    `).bind("open-weekend-record", joined.membershipId, internB.userId, createdAt, createdAt).run();
    const openWeekendRoster = await getInstructorClassroomRoster(database, instructorB, "class-b-1", "Asia/Manila");
    expect(openWeekendRoster.interns[0]).toMatchObject({
      hasOpenWeekendAttendance: true,
      renderedMinutes: 0,
    });
    await expect(updateInstructorMembershipWeekendAttendance(
      database,
      instructorB,
      "class-b-1",
      joined.membershipId,
      false,
    )).rejects.toMatchObject({ status: 409, code: "ATTENDANCE_WEEKEND_RECORD_OPEN" });
    const stillEnabled = await database.prepare(`
      SELECT weekend_attendance_enabled FROM classroom_memberships WHERE id = ?
    `).bind(joined.membershipId).first<{ weekend_attendance_enabled: number }>();
    expect(stillEnabled?.weekend_attendance_enabled).toBe(1);

    await database.prepare(`
      UPDATE attendance_records SET time_out_at = '2026-11-28T02:00:00.000Z',
        duration_minutes = 60, status = 'COMPLETE' WHERE id = 'open-weekend-record'
    `).run();
    await updateInstructorMembershipWeekendAttendance(
      database,
      instructorB,
      "class-b-1",
      joined.membershipId,
      false,
      "disable-weekend",
    );
    const preservedRecord = await database.prepare(`
      SELECT status, time_in_at, time_out_at, duration_minutes
      FROM attendance_records WHERE id = 'open-weekend-record'
    `).first<{ status: string; time_in_at: string; time_out_at: string; duration_minutes: number }>();
    expect(preservedRecord).toMatchObject({
      status: "COMPLETE",
      time_in_at: "2026-11-28T01:00:00.000Z",
      time_out_at: "2026-11-28T02:00:00.000Z",
      duration_minutes: 60,
    });
    const disabledRoster = await getInstructorClassroomRoster(database, instructorB, "class-b-1", "Asia/Manila");
    expect(disabledRoster.interns[0]).toMatchObject({
      weekendAttendanceEnabled: false,
      hasOpenWeekendAttendance: false,
      renderedMinutes: 60,
      remainingMinutes: 5940,
      progressPercent: 1,
    });
    const disableAudit = await database.prepare(`
      SELECT actor_user_id, metadata FROM audit_logs
      WHERE entity_id = ? AND action = 'CLASSROOM_WEEKEND_ATTENDANCE_UPDATED'
      ORDER BY rowid DESC LIMIT 1
    `).bind(joined.membershipId).first<{ actor_user_id: string; metadata: string }>();
    expect(disableAudit?.actor_user_id).toBe(instructorB.userId);
    expect(JSON.parse(disableAudit?.metadata ?? "{}")).toMatchObject({
      previousWeekendAttendanceEnabled: true,
      weekendAttendanceEnabled: false,
      requestId: "disable-weekend",
    });

    await expect(getInternClassroomView(database, internB, "class-a-1"))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
    const internClasses = await listInternClassrooms(database, internB);
    expect(internClasses.map((item) => item.id)).toEqual(["class-b-1"]);
    await expect(getInternClassroomView(database, instructorB, "class-b-1"))
      .rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
  });
});
