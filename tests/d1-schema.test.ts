import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { createLocalBindings } from "./helpers/local-d1";

const createdAt = "2026-01-05T00:00:00.000Z";
let database: D1Database;
let dispose: (() => Promise<void>) | undefined;

async function insertUser(id: string, email: string, role = "INTERN", status = "DISABLED") {
  return database.prepare(`
    INSERT INTO users (
      id, first_name, last_name, email, normalized_email, password_hash,
      role, email_verified_at, status, created_at, updated_at
    ) VALUES (?, 'Test', 'User', ?, ?, NULL, ?, NULL, ?, ?, ?)
  `).bind(id, email, email.toLowerCase(), role, status, createdAt, createdAt).run();
}

describe("D1 schema migrations", () => {
  beforeAll(async () => {
    const platform = await createLocalBindings();
    database = platform.env.DB;
    dispose = platform.dispose;
  }, 30_000);

  afterAll(async () => {
    if (dispose) await dispose();
  });

  it("creates every base table with foreign-key enforcement enabled", async () => {
    const tables = await database.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all<{ name: string }>();
    const names = new Set(tables.results.map((table) => table.name));
    for (const table of [
      "users", "intern_profiles", "instructor_profiles", "oauth_accounts", "auth_sessions", "classroom_instructors",
      "email_challenges", "audit_logs", "classrooms", "classroom_memberships", "attendance_records",
      "classroom_archive_snapshots",
      "classroom_location_slots", "membership_location_pins", "attendance_location_checks",
      "dtr_correction_requests", "requirements", "requirement_submissions", "announcements",
      "daily_accomplishment_reports", "daily_report_versions", "daily_report_version_files",
      "weekly_accomplishment_reports", "weekly_report_items", "weekly_report_versions", "weekly_report_version_items",
      "document_formats", "document_format_versions", "document_format_assets",
      "report_generation_jobs", "weekly_report_generation_outbox", "weekly_auto_submit_attempts",
      "evaluations", "notifications", "file_assets",
      "drive_connections", "drive_connection_history", "drive_folders", "drive_objects",
    ]) {
      expect(names.has(table), table).toBe(true);
    }

    const foreignKeys = await database.prepare("PRAGMA foreign_keys").first<{ foreign_keys: number }>();
    expect(foreignKeys?.foreign_keys).toBe(1);
    await expect(database.prepare(`
      INSERT INTO classroom_memberships (id, classroom_id, intern_user_id, status, joined_at)
      VALUES ('invalid-membership', 'missing-classroom', 'missing-intern', 'ACTIVE', ?)
    `).bind(createdAt).run()).rejects.toThrow();
  });

  it("defaults membership weekend attendance off and rejects invalid stored flags", async () => {
    const membership = await database.prepare(`
      SELECT weekend_attendance_enabled FROM classroom_memberships WHERE id = 'seed-membership-0001'
    `).first<{ weekend_attendance_enabled: number }>();
    expect(membership?.weekend_attendance_enabled).toBe(0);
    await expect(database.prepare(`
      UPDATE classroom_memberships SET weekend_attendance_enabled = 2 WHERE id = 'seed-membership-0001'
    `).run()).rejects.toThrow();
  });

  it("backfills saved views for classrooms archived before the snapshot migration", async () => {
    const backfill = await readFile(new URL("../migrations/0029_backfill_archived_classrooms.sql", import.meta.url), "utf8");
    await database.prepare(backfill).run();
    const snapshot = await database.prepare(`SELECT rendered_minutes, target_minutes, attendance_json
      FROM classroom_archive_snapshots WHERE membership_id='seed-membership-0001'`)
      .first<{ rendered_minutes: number; target_minutes: number; attendance_json: string }>();
    expect(snapshot?.rendered_minutes).toBe(480);
    expect(snapshot?.target_minutes).toBe(6000);
    expect(JSON.parse(snapshot!.attendance_json)).toHaveLength(1);
  });

  it("defaults Drive account switching off and keeps one historical credential per identity", async () => {
    await insertUser("drive-switching-schema", "drive-switching-schema@example.invalid");
    await database.prepare("INSERT INTO drive_connections (user_id) VALUES (?)").bind("drive-switching-schema").run();
    const connection = await database.prepare("SELECT switching FROM drive_connections WHERE user_id = ?")
      .bind("drive-switching-schema").first<{ switching: number }>();
    expect(connection?.switching).toBe(0);

    const insertHistory = () => database.prepare(`
      INSERT INTO drive_connection_history (user_id, subject, email, created_at, updated_at)
      VALUES ('drive-switching-schema', 'google-subject', 'intern@example.invalid', ?, ?)
    `).bind(createdAt, createdAt).run();
    await insertHistory();
    await expect(insertHistory()).rejects.toThrow();
  });

  it("defaults location checks off and enforces slot radii and immutable membership pins", async () => {
    const classroom = await database.prepare(`SELECT location_required FROM classrooms WHERE id='seed-classroom-0001'`)
      .first<{ location_required: number }>();
    expect(classroom?.location_required).toBe(0);
    await expect(database.prepare(`INSERT INTO classroom_location_slots (id, classroom_id, label, radius_m, active, created_at, updated_at)
      VALUES ('invalid-radius-slot', 'seed-classroom-0001', 'Invalid', 9, 1, ?, ?)`)
      .bind(createdAt, createdAt).run()).rejects.toThrow();
    await database.prepare(`INSERT INTO classroom_location_slots (id, classroom_id, label, radius_m, active, created_at, updated_at)
      VALUES ('immutable-pin-slot', 'seed-classroom-0001', 'Immutable', 1000, 1, ?, ?)`)
      .bind(createdAt, createdAt).run();
    await database.prepare(`INSERT INTO membership_location_pins (id, membership_id, slot_id, company_name, latitude, longitude, created_at)
      VALUES ('immutable-pin', 'seed-membership-0001', 'immutable-pin-slot', 'Company', 1.25, 2.5, ?)`)
      .bind(createdAt).run();
    await expect(database.prepare(`UPDATE membership_location_pins SET latitude=3 WHERE id='immutable-pin'`).run()).rejects.toThrow();
    await expect(database.prepare(`DELETE FROM membership_location_pins WHERE id='immutable-pin'`).run()).rejects.toThrow();
  });

  it("rejects duplicate normalized emails and invalid account roles or statuses", async () => {
    await expect(insertUser("duplicate-email", "intern@example.invalid")).rejects.toThrow();
    await expect(insertUser("invalid-role", "invalid-role@example.invalid", "ADMIN")).rejects.toThrow();
    await expect(insertUser("invalid-status", "invalid-status@example.invalid", "INTERN", "LOCKED")).rejects.toThrow();
  });

  it("rolls back earlier writes when a later D1 batch statement violates a constraint", async () => {
    const insert = (id: string, email: string) => database.prepare(`
      INSERT INTO users (
        id, first_name, last_name, email, normalized_email, password_hash,
        role, email_verified_at, status, created_at, updated_at
      ) VALUES (?, 'Rollback', 'Test', ?, ?, NULL, 'INTERN', NULL, 'DISABLED', ?, ?)
    `).bind(id, email, email.toLowerCase(), createdAt, createdAt);

    await expect(database.batch([
      insert("rollback-batch-user", "rollback-batch@example.invalid"),
      insert("rollback-batch-duplicate", "intern@example.invalid"),
    ])).rejects.toThrow();

    const rolledBackUser = await database.prepare("SELECT id FROM users WHERE id = 'rollback-batch-user'")
      .first<{ id: string }>();
    expect(rolledBackUser).toBeNull();
  });

  it("enforces unique classroom assignments and valid co-instructor invitation states", async () => {
    await insertUser("co-instructor-schema-user", "co-instructor-schema@example.invalid", "INSTRUCTOR", "ACTIVE");
    await database.prepare("INSERT INTO instructor_profiles (user_id) VALUES (?)").bind("co-instructor-schema-user").run();
    const insertAssignment = (id: string, status = "PENDING", permission = "VIEW_ONLY") => database.prepare(`
      INSERT INTO classroom_instructors (id, classroom_id, instructor_user_id, permission, status, added_by_user_id, created_at, updated_at)
      VALUES (?, 'seed-classroom-0001', 'co-instructor-schema-user', ?, ?, 'seed-instructor-0001', ?, ?)
    `).bind(id, permission, status, createdAt, createdAt).run();
    await insertAssignment("co-instructor-schema-assignment");
    await expect(insertAssignment("co-instructor-schema-duplicate", "ACCEPTED")).rejects.toThrow();
    await expect(database.prepare(`UPDATE classroom_instructors SET status = 'REJECTED' WHERE id = 'co-instructor-schema-assignment'`).run()).rejects.toThrow();
    await expect(database.prepare(`UPDATE classroom_instructors SET permission = 'ADMIN' WHERE id = 'co-instructor-schema-assignment'`).run()).rejects.toThrow();
  });

  it("rejects duplicate Intern IDs, memberships, and daily attendance", async () => {
    await insertUser("duplicate-intern-code", "duplicate-intern@example.invalid");
    await expect(database.prepare(`
      INSERT INTO intern_profiles (user_id, intern_code) VALUES (?, '00001')
    `).bind("duplicate-intern-code").run()).rejects.toThrow();

    await expect(database.prepare(`
      INSERT INTO classroom_memberships (id, classroom_id, intern_user_id, status, joined_at)
      VALUES ('duplicate-membership', 'seed-classroom-0001', 'seed-intern-0001', 'COMPLETED', ?)
    `).bind(createdAt).run()).rejects.toThrow();

    await expect(database.prepare(`
      INSERT INTO attendance_records (
        id, membership_id, intern_user_id, attendance_date, time_in_at, time_out_at,
        duration_minutes, timezone, status, source, created_at, updated_at
      ) VALUES (
        'duplicate-attendance', 'seed-membership-0001', 'seed-intern-0001',
        '2026-01-05', '2026-01-05T00:00:00.000Z', '2026-01-05T08:00:00.000Z',
        480, 'Asia/Manila', 'COMPLETE', 'TEST', ?, ?
      )
    `).bind(createdAt, createdAt).run()).rejects.toThrow();
  });

  it("allows only one incomplete attendance record per Intern", async () => {
    const insertIncomplete = (id: string, date: string) => database.prepare(`
      INSERT INTO attendance_records (
        id, membership_id, intern_user_id, attendance_date, time_in_at, time_out_at,
        duration_minutes, timezone, status, source, created_at, updated_at
      ) VALUES (?, 'seed-membership-0001', 'seed-intern-0001', ?, ?, NULL, NULL, 'Asia/Manila', 'OPEN', 'TEST', ?, ?)
    `).bind(id, date, `${date}T00:00:00.000Z`, createdAt, createdAt).run();
    const insertFlagged = (id: string, date: string) => database.prepare(`
      INSERT INTO attendance_records (
        id, membership_id, intern_user_id, attendance_date, time_in_at, time_out_at,
        duration_minutes, timezone, status, source, created_at, updated_at
      ) VALUES (?, 'seed-membership-0001', 'seed-intern-0001', ?, ?, NULL, NULL, 'Asia/Manila', 'FLAGGED', 'TEST', ?, ?)
    `).bind(id, date, `${date}T00:00:00.000Z`, createdAt, createdAt).run();
    await insertIncomplete("open-attendance-one", "2026-01-06");
    await insertFlagged("flagged-attendance-one", "2026-01-07");
    await expect(insertIncomplete("open-attendance-two", "2026-01-08")).rejects.toThrow();
  });

  it("rejects attendance timestamps and rendered durations above eight hours", async () => {
    await expect(database.prepare(`
      INSERT INTO attendance_records (
        id, membership_id, intern_user_id, attendance_date, time_in_at, time_out_at,
        duration_minutes, timezone, status, source, created_at, updated_at
      ) VALUES (
        'over-eight-hours', 'seed-membership-0001', 'seed-intern-0001',
        '2026-02-01', '2026-02-01T00:00:00.000Z', '2026-02-01T08:01:00.000Z',
        481, 'Asia/Manila', 'COMPLETE', 'TEST', ?, ?
      )
    `).bind(createdAt, createdAt).run()).rejects.toThrow();

    await expect(database.prepare(`
      INSERT INTO attendance_records (
        id, membership_id, intern_user_id, attendance_date, time_in_at, time_out_at,
        duration_minutes, timezone, status, source, created_at, updated_at
      ) VALUES (
        'over-eight-hour-timestamp', 'seed-membership-0001', 'seed-intern-0001',
        '2026-02-02', '2026-02-02T00:00:00.000Z', '2026-02-02T08:00:01.000Z',
        480, 'Asia/Manila', 'COMPLETE', 'TEST', ?, ?
      )
    `).bind(createdAt, createdAt).run()).rejects.toThrow();
  });
});
