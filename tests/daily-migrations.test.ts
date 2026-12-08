import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { createLocalBindings } from "./helpers/local-d1";

const createdAt = "2026-01-05T00:00:00.000Z";
const internId = "seed-intern-0001";
const instructorId = "seed-instructor-0001";
const membershipId = "seed-membership-0001";
const unversionedReportId = "legacy-unversioned-report";
const versionedReportId = "legacy-versioned-report";
const legacyAssetId = "legacy-daily-asset";
const weeklyReportId = "legacy-weekly-report";
const weeklyAssetId = "legacy-weekly-asset";

async function applyMigration(database: D1Database, file: string) {
  const migration = await readFile(new URL(`../migrations/${file}`, import.meta.url), "utf8");
  const statements = migration.split("--> statement-breakpoint").map((part) => part.trim()).filter(Boolean);
  for (const [index, statement] of statements.entries()) {
    try {
      await database.prepare(statement).run();
    } catch (error) {
      throw new Error(`Failed to apply ${file} statement ${index + 1}: ${statement}`, { cause: error });
    }
  }
}

describe("daily accomplishment migrations", () => {
  it("backfills missing legacy versions without changing existing history or attachments", async () => {
    const platform = await createLocalBindings({ throughMigration: "0018_harsh_doctor_strange.sql" });
    try {
      const database = platform.env.DB;
      const submittedAt = "2026-01-06T09:00:00.000Z";
      await database.prepare(`
        INSERT INTO attendance_records (
          id, membership_id, intern_user_id, attendance_date, time_in_at, time_out_at,
          duration_minutes, timezone, status, source, created_at, updated_at
        ) VALUES (
          'legacy-versioned-attendance', ?, ?, '2026-01-06',
          '2026-01-06T00:00:00.000Z', '2026-01-06T08:00:00.000Z',
          480, 'Asia/Manila', 'COMPLETE', 'TEST', ?, ?
        )
      `).bind(membershipId, internId, createdAt, createdAt).run();
      await database.prepare(`
        INSERT INTO daily_accomplishment_reports (
          id, attendance_id, membership_id, title, activities, status, submitted_at,
          reviewed_by, feedback, reviewed_at, version_no, created_at, updated_at
        ) VALUES (
          ?, 'seed-attendance-0001', ?, 'Unversioned legacy report', 'Unversioned activities',
          'DRAFT', NULL, NULL, NULL, NULL, 1, ?, ?
        )
      `).bind(unversionedReportId, membershipId, createdAt, createdAt).run();
      await database.prepare(`
        INSERT INTO daily_accomplishment_reports (
          id, attendance_id, membership_id, title, activities, status, submitted_at,
          reviewed_by, feedback, reviewed_at, version_no, created_at, updated_at
        ) VALUES (
          ?, 'legacy-versioned-attendance', ?, 'Current legacy report', 'Current activities',
          'APPROVED', ?, ?, 'Historical feedback', ?, 2, ?, ?
        )
      `).bind(
        versionedReportId, membershipId, submittedAt, instructorId, submittedAt, createdAt, submittedAt,
      ).run();
      await database.prepare(`
        INSERT INTO daily_report_versions (
          daily_report_id, version_no, title, activities, submitted_at, review_status,
          reviewed_by, feedback, reviewed_at
        ) VALUES (?, 1, 'Prior version', 'Prior activities', ?, 'NEEDS_REVISION', ?, 'Prior feedback', ?)
      `).bind(versionedReportId, submittedAt, instructorId, submittedAt).run();
      await database.prepare(`
        INSERT INTO file_assets (
          id, owner_user_id, storage_key, original_name, mime_type,
          size_bytes, checksum, category, scan_status, created_at
        ) VALUES (?, ?, 'legacy/daily.pdf', 'daily.pdf', 'application/pdf', 64, ?, 'DAILY_REPORT_ATTACHMENT', 'CLEAN', ?)
      `).bind(legacyAssetId, internId, "d".repeat(64), createdAt).run();
      await database.prepare(`
        INSERT INTO daily_report_version_files (daily_report_id, version_no, file_id)
        VALUES (?, 1, ?)
      `).bind(versionedReportId, legacyAssetId).run();
      await database.prepare(`
        INSERT INTO file_assets (
          id, owner_user_id, storage_key, original_name, mime_type,
          size_bytes, checksum, category, scan_status, created_at
        ) VALUES (?, ?, 'legacy/weekly.pdf', 'weekly.pdf', 'application/pdf', 64, ?, 'GENERATED_PDF', 'CLEAN', ?)
      `).bind(weeklyAssetId, internId, "e".repeat(64), createdAt).run();
      await database.prepare(`
        INSERT INTO weekly_accomplishment_reports (
          id, membership_id, week_start, week_end, generated_file_id, status,
          submitted_at, reviewed_by, feedback, generated_at, reviewed_at
        ) VALUES (?, ?, '2026-01-05', '2026-01-11', ?, 'SUBMITTED', ?, NULL, NULL, ?, NULL)
      `).bind(weeklyReportId, membershipId, weeklyAssetId, submittedAt, submittedAt).run();
      await database.prepare(`
        INSERT INTO weekly_report_items (weekly_report_id, daily_report_id, daily_version_no, membership_id)
        VALUES (?, ?, 1, ?)
      `).bind(weeklyReportId, versionedReportId, membershipId).run();

      await applyMigration(database, "0019_adorable_earthquake.sql");
      await applyMigration(database, "0020_luxuriant_wendigo.sql");

      const backfilled = await database.prepare(`
        SELECT title, activities, submitted_at AS submittedAt, review_status AS reviewStatus,
          created_by AS createdBy, created_at AS createdAt,
          legacy_verification_state AS legacyVerificationState
        FROM daily_report_versions WHERE daily_report_id = ? AND version_no = 1
      `).bind(unversionedReportId).first<{
        title: string; activities: string; submittedAt: string | null; reviewStatus: string | null;
        createdBy: string; createdAt: string; legacyVerificationState: string;
      }>();
      expect(backfilled).toEqual({
        title: "Unversioned legacy report",
        activities: "Unversioned activities",
        submittedAt: null,
        reviewStatus: null,
        createdBy: internId,
        createdAt,
        legacyVerificationState: "LEGACY_UNVERIFIED",
      });

      const versions = await database.prepare(`
        SELECT version_no AS versionNo, title, activities, submitted_at AS submittedAt,
          review_status AS reviewStatus, created_by AS createdBy,
          legacy_verification_state AS legacyVerificationState
        FROM daily_report_versions WHERE daily_report_id = ? ORDER BY version_no
      `).bind(versionedReportId).all<{
        versionNo: number; title: string; activities: string; submittedAt: string | null;
        reviewStatus: string | null; createdBy: string; legacyVerificationState: string | null;
      }>();
      expect(versions.results).toEqual([
        {
          versionNo: 1,
          title: "Prior version",
          activities: "Prior activities",
          submittedAt,
          reviewStatus: "NEEDS_REVISION",
          createdBy: internId,
          legacyVerificationState: null,
        },
        {
          versionNo: 2,
          title: "Current legacy report",
          activities: "Current activities",
          submittedAt,
          reviewStatus: "APPROVED",
          createdBy: internId,
          legacyVerificationState: null,
        },
      ]);
      const attachment = await database.prepare(`
        SELECT file_id AS fileId FROM daily_report_version_files
        WHERE daily_report_id = ? AND version_no = 1
      `).bind(versionedReportId).first<{ fileId: string }>();
      expect(attachment?.fileId).toBe(legacyAssetId);
      const weeklyItem = await database.prepare(`
        SELECT weekly_report_id AS weeklyReportId, daily_report_id AS dailyReportId,
          daily_version_no AS dailyVersionNo, membership_id AS membershipId
        FROM weekly_report_items WHERE weekly_report_id = ?
      `).bind(weeklyReportId).first<{
        weeklyReportId: string; dailyReportId: string; dailyVersionNo: number; membershipId: string;
      }>();
      expect(weeklyItem).toEqual({
        weeklyReportId,
        dailyReportId: versionedReportId,
        dailyVersionNo: 1,
        membershipId,
      });

      const root = await database.prepare(`
        SELECT create_idempotency_key AS idempotencyKey
        FROM daily_accomplishment_reports WHERE id = ?
      `).bind(versionedReportId).first<{ idempotencyKey: string | null }>();
      expect(root?.idempotencyKey).toBeNull();
      const foreignKeys = await database.prepare("PRAGMA foreign_key_check").all();
      expect(foreignKeys.results).toEqual([]);
      const enforcement = await database.prepare("PRAGMA foreign_keys").first<{ foreign_keys: number }>();
      expect(enforcement?.foreign_keys).toBe(1);
    } finally {
      await platform.dispose();
    }
  }, 30_000);
});
