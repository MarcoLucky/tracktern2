import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createLocalBindings } from "./helpers/local-d1";
import type { AuthenticatedActor } from "../src/server/auth/session";
import {
  archiveInstructorAnnouncement,
  createInstructorAnnouncement,
  listInstructorAnnouncements,
  listInternAnnouncements,
  updateInstructorAnnouncement,
} from "../src/server/announcements/service";

const createdAt = "2026-11-19T00:00:00.000Z";
const instructorA = actor("announcement-instructor-a", "INSTRUCTOR");
const instructorB = actor("announcement-instructor-b", "INSTRUCTOR");
const internA = actor("announcement-intern-a", "INTERN");
const internB = actor("announcement-intern-b", "INTERN");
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

async function insertUser(userId: string, role: "INTERN" | "INSTRUCTOR") {
  await database.prepare(`
    INSERT INTO users (
      id, first_name, last_name, email, normalized_email, role, status, created_at, updated_at
    ) VALUES (?, 'Test', ?, ?, ?, ?, 'ACTIVE', ?, ?)
  `).bind(userId, role === "INTERN" ? "Intern" : "Instructor", `${userId}@example.invalid`, `${userId}@example.invalid`, role, createdAt, createdAt).run();
  if (role === "INTERN") {
    await database.prepare("INSERT INTO intern_profiles (user_id, intern_code) VALUES (?, ?)")
      .bind(userId, userId.endsWith("a") ? "11111" : "22222")
      .run();
  } else {
    await database.prepare("INSERT INTO instructor_profiles (user_id) VALUES (?)").bind(userId).run();
  }
}

async function insertClassroom(id: string, instructorUserId: string) {
  await database.prepare(`
    INSERT INTO classrooms (
      id, instructor_user_id, name, target_minutes, semester, academic_year,
      invite_code, status, created_at, updated_at, archived_at
    ) VALUES (?, ?, 'Announcements test class', 6000, 'First Semester', '2026-2027', ?, 'ACTIVE', ?, ?, NULL)
  `).bind(id, instructorUserId, `${id}-code`, createdAt, createdAt).run();
}

async function insertMembership(id: string, classroomId: string, internUserId: string) {
  await database.prepare(`
    INSERT INTO classroom_memberships (id, classroom_id, intern_user_id, status, joined_at, ended_at)
    VALUES (?, ?, ?, 'ACTIVE', ?, NULL)
  `).bind(id, classroomId, internUserId, createdAt).run();
}

describe("classroom announcements", () => {
  beforeAll(async () => {
    const platform = await createLocalBindings();
    database = platform.env.DB;
    dispose = platform.dispose;
    await insertUser(instructorA.userId, "INSTRUCTOR");
    await insertUser(instructorB.userId, "INSTRUCTOR");
    await insertUser(internA.userId, "INTERN");
    await insertUser(internB.userId, "INTERN");
    await insertClassroom("announcement-class-a", instructorA.userId);
    await insertClassroom("announcement-class-b", instructorB.userId);
    await insertClassroom("announcement-class-c", instructorA.userId);
    await insertMembership("announcement-membership-a", "announcement-class-a", internA.userId);
    await insertMembership("announcement-membership-b", "announcement-class-b", internB.userId);
  }, 30_000);

  afterAll(async () => {
    if (dispose) await dispose();
  });

  it("creates, edits, and archives for the owner while preserving audit and history", async () => {
    const created = await createInstructorAnnouncement(database, instructorA, "announcement-class-c", {
      title: "First notice",
      body: "<script>alert(1)</script>",
    }, "request-create");
    expect(created.author).toEqual({ firstName: "Test", lastName: "Instructor" });
    expect(created.status).toBe("ACTIVE");
    expect(created.publishedAt).toBeTruthy();
    expect(created.body).toBe("<script>alert(1)</script>");

    const updated = await updateInstructorAnnouncement(database, instructorA, "announcement-class-c", created.id, {
      title: "Updated notice",
    }, "request-edit");
    expect(updated.title).toBe("Updated notice");
    expect(updated.body).toBe(created.body);

    const archived = await archiveInstructorAnnouncement(database, instructorA, "announcement-class-c", created.id, "request-archive");
    expect(archived.status).toBe("ARCHIVED");
    expect(archived.archivedAt).toBeTruthy();
    const history = await listInstructorAnnouncements(database, instructorA, "announcement-class-c");
    expect(history.announcements).toHaveLength(1);
    expect(history.announcements[0].status).toBe("ARCHIVED");

    const actions = await database.prepare(`
      SELECT action FROM audit_logs WHERE entity_type = 'ANNOUNCEMENT' AND entity_id = ? ORDER BY created_at, action
    `).bind(created.id).all<{ action: string }>();
    expect(actions.results.map((row) => row.action).sort()).toEqual([
      "ANNOUNCEMENT_ARCHIVED", "ANNOUNCEMENT_CREATED", "ANNOUNCEMENT_UPDATED",
    ]);
  });

  it("limits Intern reads to active announcements in the current active classroom", async () => {
    const visible = await createInstructorAnnouncement(database, instructorA, "announcement-class-a", {
      title: "Class A notice", body: "For current members only.",
    });
    await createInstructorAnnouncement(database, instructorB, "announcement-class-b", {
      title: "Class B notice", body: "Must stay private to class B.",
    });
    const hidden = await createInstructorAnnouncement(database, instructorA, "announcement-class-a", {
      title: "Archived notice", body: "Retained for history.",
    });
    await archiveInstructorAnnouncement(database, instructorA, "announcement-class-a", hidden.id);

    const feed = await listInternAnnouncements(database, internA);
    expect(feed.announcements.map((announcement) => announcement.id)).toEqual([visible.id]);
    await expect(listInternAnnouncements(database, internA, { classroomId: "announcement-class-b" }))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
    await expect(listInternAnnouncements(database, instructorA))
      .rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
  });

  it("hides other owners’ classrooms and rejects wrong-role or non-owner mutations", async () => {
    const announcement = await createInstructorAnnouncement(database, instructorA, "announcement-class-c", {
      title: "Private notice", body: "Owned by Instructor A.",
    });
    await expect(listInstructorAnnouncements(database, instructorB, "announcement-class-c"))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
    await expect(updateInstructorAnnouncement(database, instructorB, "announcement-class-c", announcement.id, { title: "Changed" }))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
    await expect(archiveInstructorAnnouncement(database, instructorB, "announcement-class-c", announcement.id))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
    await expect(createInstructorAnnouncement(database, internA, "announcement-class-c", { title: "Nope", body: "Nope" }))
      .rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
  });

  it("paginates owner history and stops the Intern feed when the classroom is archived", async () => {
    for (let index = 0; index < 12; index += 1) {
      await createInstructorAnnouncement(database, instructorA, "announcement-class-a", {
        title: `Page ${index + 1}`, body: "Pagination record.",
      });
    }
    const firstPage = await listInstructorAnnouncements(database, instructorA, "announcement-class-a", { page: 1, pageSize: 5 });
    const secondPage = await listInstructorAnnouncements(database, instructorA, "announcement-class-a", { page: 2, pageSize: 5 });
    expect(firstPage.announcements).toHaveLength(5);
    expect(firstPage.pagination.total).toBe(14);
    expect(secondPage.announcements).toHaveLength(5);
    expect(new Set(firstPage.announcements.map((item) => item.id)).size).toBe(5);

    await database.prepare("UPDATE classrooms SET status = 'ARCHIVED', archived_at = ? WHERE id = ?")
      .bind(new Date().toISOString(), "announcement-class-a").run();
    expect((await listInternAnnouncements(database, internA)).announcements).toEqual([]);
    await expect(listInternAnnouncements(database, internA, { classroomId: "announcement-class-a" }))
      .rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
  });
});
