import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createLocalBindings } from "./helpers/local-d1";
import type { AuthenticatedActor } from "../src/server/auth/session";
import { archiveInstructorClassroom, getInternClassroomView } from "../src/server/classrooms/service";
import { getInternProgress } from "../src/server/attendance/progress-service";
import { listInternAttendance } from "../src/server/attendance/service";
import { getInternArchiveSection } from "../src/server/classrooms/archive-view";
import { downloadFile } from "../src/server/files/service";

const actor = (id: string, role: "INTERN" | "INSTRUCTOR"): AuthenticatedActor => ({
  userId: id, role, sessionId: `session-${id}`, jti: `jti-${id}`,
  sessionExpiresAt: "2099-01-01T00:00:00.000Z",
  identity: { id, role, firstName: "Sample", lastName: role === "INTERN" ? "Intern" : "Instructor" },
});

describe("archived classroom progress", () => {
  let database: D1Database;
  let files: R2Bucket;
  let dispose: (() => Promise<void>) | undefined;
  const intern = actor("seed-intern-0001", "INTERN");
  const instructor = actor("seed-instructor-0001", "INSTRUCTOR");
  const classroomId = "seed-classroom-0001";

  beforeAll(async () => {
    const platform = await createLocalBindings();
    database = platform.env.DB; files = platform.env.FILES; dispose = platform.dispose;
    await database.prepare("DELETE FROM classroom_archive_snapshots WHERE membership_id='seed-membership-0001'").run();
    await database.prepare("UPDATE classrooms SET status='ACTIVE', archived_at=NULL WHERE id=?").bind(classroomId).run();
    await database.prepare("UPDATE classroom_memberships SET status='ACTIVE', ended_at=NULL WHERE id='seed-membership-0001'").run();
    await database.prepare(`INSERT INTO attendance_records (id, membership_id, intern_user_id, attendance_date,
      time_in_at, timezone, status, source, created_at, updated_at)
      VALUES ('progress-open', 'seed-membership-0001', 'seed-intern-0001', '2026-01-06',
      '2026-01-06T00:00:00.000Z', 'Asia/Manila', 'OPEN', 'TEST', '2026-01-06T00:00:00.000Z', '2026-01-06T00:00:00.000Z')`).run();
    await database.prepare(`INSERT INTO announcements (id, classroom_id, title, body, status, published_at, created_at, updated_at)
      VALUES ('progress-announcement', 'seed-classroom-0001', 'Saved announcement', 'Original message', 'ACTIVE',
      '2026-01-05T00:00:00.000Z', '2026-01-05T00:00:00.000Z', '2026-01-05T00:00:00.000Z')`).run();
    await database.prepare(`INSERT INTO file_assets (id, owner_user_id, storage_key, original_name,
      mime_type, size_bytes, checksum, category, scan_status, created_at)
      VALUES ('progress-file', 'seed-instructor-0001', 'test/progress-file', 'Instructions.pdf',
      'application/pdf', 1, 'checksum', 'ANNOUNCEMENT_ATTACHMENT', 'CLEAN', '2026-01-05T00:00:00.000Z')`).run();
    await database.prepare(`INSERT INTO announcement_files (announcement_id, file_id, position)
      VALUES ('progress-announcement', 'progress-file', 0)`).run();
    await files.put("test/progress-file", new Uint8Array([65]), {
      httpMetadata: { contentType: "application/pdf" },
      customMetadata: { ownerUserId: instructor.userId, checksum: "checksum" },
    });
    await database.prepare(`INSERT INTO dtr_correction_requests (id, attendance_id, requested_time_in,
      requested_time_out, reason, status, reviewed_by, reviewed_at, original_time_in_snapshot,
      original_time_out_snapshot, created_at)
      VALUES ('progress-rejected', 'seed-attendance-0001', '2026-01-05T00:00:00.000Z',
      '2026-01-05T04:00:00.000Z', 'Incorrect requested time', 'REJECTED', 'seed-instructor-0001',
      '2026-01-05T09:00:00.000Z', '2026-01-05T00:00:00.000Z', '2026-01-05T08:00:00.000Z',
      '2026-01-05T08:30:00.000Z')`).run();
  }, 30_000);
  afterAll(async () => { if (dispose) await dispose(); });

  it("counts closed rows, freezes archive values, and clears active pages", async () => {
    const before = await getInternProgress(database, intern);
    expect(before.renderedMinutes).toBe(480);
    await archiveInstructorClassroom(database, instructor, classroomId);
    const saved = await database.prepare(`SELECT rendered_minutes, target_minutes FROM classroom_archive_snapshots
      WHERE membership_id='seed-membership-0001'`).first<{ rendered_minutes: number; target_minutes: number }>();
    expect(saved?.rendered_minutes).toBe(480);
    expect(saved?.target_minutes).toBe(6000);
    expect((await getInternArchiveSection(database, intern, classroomId, "announcements", 1)).records[0].body).toBe("Original message");
    const savedAnnouncement = (await getInternArchiveSection(database, intern, classroomId, "announcements", 1)).records[0];
    const attachments = typeof savedAnnouncement.attachments === "string"
      ? JSON.parse(savedAnnouncement.attachments) as Array<{ id: string }>
      : savedAnnouncement.attachments;
    expect(attachments?.[0].id).toBe("progress-file");
    const authorizedFile = await database.prepare(`SELECT jt.value AS id FROM classroom_archive_snapshots s
      INNER JOIN json_tree(s.announcements_json) jt ON jt.value='progress-file'
      WHERE s.membership_id='seed-membership-0001' LIMIT 1`).first<{ id: string }>();
    expect(authorizedFile?.id).toBe("progress-file");
    expect((await downloadFile(intern, { DB: database, FILES: files }, "progress-file")).status).toBe(200);
    const history = await listInternAttendance({ DB: database, APP_TIMEZONE: "Asia/Manila" }, intern,
      { classroomId, page: 1, pageSize: 25, dateFrom: "1900-01-01" });
    expect(history.pagination.total).toBe(2);
    expect(history.attendance.records.find((row) => row.status === "OPEN")?.renderedMinutes).toBeNull();
    expect(history.attendance.records.find((row) => row.status === "COMPLETE")?.correctionStatus).toBe("REJECTED");

    await database.prepare("UPDATE attendance_records SET duration_minutes=60 WHERE id='seed-attendance-0001'").run();
    await database.prepare("UPDATE classrooms SET name='Changed name', target_minutes=60 WHERE id=?").bind(classroomId).run();
    await database.prepare("UPDATE announcements SET body='Changed message' WHERE id='progress-announcement'").run();
    const frozen = await database.prepare(`SELECT rendered_minutes, target_minutes FROM classroom_archive_snapshots
      WHERE membership_id='seed-membership-0001'`).first<{ rendered_minutes: number; target_minutes: number }>();
    expect(frozen?.rendered_minutes).toBe(480);
    expect(frozen?.target_minutes).toBe(6000);
    const detail = await getInternClassroomView(database, intern, classroomId);
    expect(detail.name).toBe("Sample Archived Classroom");
    expect((await getInternArchiveSection(database, intern, classroomId, "announcements", 1)).records[0].body).toBe("Original message");
    expect((await getInternProgress(database, intern)).renderedMinutes).toBe(0);
    const activeHistory = await listInternAttendance({ DB: database, APP_TIMEZONE: "Asia/Manila" }, intern,
      { page: 1, pageSize: 25 });
    expect(activeHistory.pagination.total).toBe(0);
  });

  it("rejects another intern and the wrong role from archived records", async () => {
    expect((await getInternProgress(database, actor("other-intern", "INTERN"))).renderedMinutes).toBe(0);
    await expect(getInternClassroomView(database, actor("other-intern", "INTERN"), classroomId)).rejects.toMatchObject({ status: 404 });
    await expect(getInternArchiveSection(database, actor("other-intern", "INTERN"), classroomId, "announcements", 1)).rejects.toMatchObject({ status: 404 });
    await expect(downloadFile(actor("other-intern", "INTERN"), { DB: database, FILES: files }, "progress-file"))
      .rejects.toMatchObject({ status: 404 });
    await expect(getInternArchiveSection(database, instructor, classroomId, "announcements", 1)).rejects.toMatchObject({ status: 403 });
  });
});
