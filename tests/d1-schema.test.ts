import { beforeAll, afterAll, describe, expect, it } from "vitest";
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
      "users", "intern_profiles", "instructor_profiles", "oauth_accounts", "auth_sessions",
      "email_challenges", "audit_logs", "classrooms", "classroom_memberships", "attendance_records",
      "dtr_correction_requests", "requirements", "requirement_submissions", "announcements",
      "daily_accomplishment_reports", "weekly_accomplishment_reports", "weekly_report_items",
      "evaluations", "notifications", "file_assets",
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

  it("rejects duplicate normalized emails and invalid account roles or statuses", async () => {
    await expect(insertUser("duplicate-email", "intern@example.invalid")).rejects.toThrow();
    await expect(insertUser("invalid-role", "invalid-role@example.invalid", "ADMIN")).rejects.toThrow();
    await expect(insertUser("invalid-status", "invalid-status@example.invalid", "INTERN", "LOCKED")).rejects.toThrow();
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
