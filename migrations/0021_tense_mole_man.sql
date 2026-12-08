CREATE TABLE `document_format_assets` (
	`version_id` text NOT NULL,
	`file_asset_id` text NOT NULL,
	PRIMARY KEY(`version_id`, `file_asset_id`),
	FOREIGN KEY (`version_id`) REFERENCES `document_format_versions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`file_asset_id`) REFERENCES `file_assets`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `document_format_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`format_id` text NOT NULL,
	`version_no` integer NOT NULL,
	`state` text NOT NULL,
	`layout_json` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`published_at` text,
	FOREIGN KEY (`format_id`) REFERENCES `document_formats`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "document_format_versions_version_check" CHECK(typeof("document_format_versions"."version_no") = 'integer' AND "document_format_versions"."version_no" > 0),
	CONSTRAINT "document_format_versions_state_check" CHECK("document_format_versions"."state" IN ('DRAFT', 'PUBLISHED', 'SUPERSEDED')),
	CONSTRAINT "document_format_versions_layout_json_check" CHECK(json_valid("document_format_versions"."layout_json"))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `document_format_versions_format_version_unique` ON `document_format_versions` (`format_id`,`version_no`);--> statement-breakpoint
CREATE UNIQUE INDEX `document_format_versions_one_draft_unique` ON `document_format_versions` (`format_id`) WHERE "document_format_versions"."state" = 'DRAFT';--> statement-breakpoint
CREATE TABLE `document_formats` (
	`id` text PRIMARY KEY NOT NULL,
	`classroom_id` text NOT NULL,
	`type` text NOT NULL,
	`published_version_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`classroom_id`) REFERENCES `classrooms`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "document_formats_type_check" CHECK("document_formats"."type" IN ('MONTHLY_DTR', 'WEEKLY_ACCOMPLISHMENT'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `document_formats_classroom_type_unique` ON `document_formats` (`classroom_id`,`type`);--> statement-breakpoint
CREATE TABLE `report_generation_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`membership_id` text NOT NULL,
	`week_start` text NOT NULL,
	`idempotency_key` text NOT NULL,
	`source_fingerprint` text NOT NULL,
	`request_snapshot_json` text NOT NULL,
	`state` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`next_attempt_at` text NOT NULL,
	`lease_token` text,
	`lease_expires_at` text,
	`weekly_report_id` text,
	`weekly_version_id` text,
	`failure_code` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`membership_id`) REFERENCES `classroom_memberships`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "report_generation_jobs_state_check" CHECK("report_generation_jobs"."state" IN ('QUEUED', 'RUNNING', 'READY', 'FAILED', 'STALE')),
	CONSTRAINT "report_generation_jobs_attempts_check" CHECK(typeof("report_generation_jobs"."attempts") = 'integer' AND "report_generation_jobs"."attempts" >= 0),
	CONSTRAINT "report_generation_jobs_snapshot_json_check" CHECK(json_valid("report_generation_jobs"."request_snapshot_json"))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `report_generation_jobs_scoped_idempotency_unique` ON `report_generation_jobs` (`membership_id`,`week_start`,`idempotency_key`);--> statement-breakpoint
CREATE INDEX `report_generation_jobs_state_retry_idx` ON `report_generation_jobs` (`state`,`next_attempt_at`);--> statement-breakpoint
CREATE TABLE `weekly_auto_submit_attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`membership_id` text NOT NULL,
	`week_start` text NOT NULL,
	`idempotency_key` text NOT NULL,
	`state` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`lease_expires_at` text,
	`reason` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`membership_id`) REFERENCES `classroom_memberships`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "weekly_auto_submit_attempts_state_check" CHECK("weekly_auto_submit_attempts"."state" IN ('PENDING', 'PROCESSING', 'SUBMITTED', 'SKIPPED')),
	CONSTRAINT "weekly_auto_submit_attempts_attempts_check" CHECK(typeof("weekly_auto_submit_attempts"."attempts") = 'integer' AND "weekly_auto_submit_attempts"."attempts" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `weekly_auto_submit_attempts_membership_week_unique` ON `weekly_auto_submit_attempts` (`membership_id`,`week_start`);--> statement-breakpoint
CREATE UNIQUE INDEX `weekly_auto_submit_attempts_idempotency_unique` ON `weekly_auto_submit_attempts` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `weekly_auto_submit_attempts_state_idx` ON `weekly_auto_submit_attempts` (`state`,`updated_at`);--> statement-breakpoint
CREATE TABLE `weekly_report_version_items` (
	`weekly_version_id` text NOT NULL,
	`membership_id` text NOT NULL,
	`daily_report_id` text NOT NULL,
	`daily_version_no` integer,
	`attendance_id` text,
	`attendance_date` text,
	`effective_minutes` integer,
	`snapshot_title` text,
	`snapshot_activities` text,
	`attachment_manifest_json` text,
	PRIMARY KEY(`weekly_version_id`, `daily_report_id`),
	FOREIGN KEY (`weekly_version_id`,`membership_id`) REFERENCES `weekly_report_versions`(`id`,`membership_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`daily_report_id`,`membership_id`) REFERENCES `daily_accomplishment_reports`(`id`,`membership_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`daily_report_id`,`daily_version_no`) REFERENCES `daily_report_versions`(`daily_report_id`,`version_no`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`attendance_id`,`membership_id`) REFERENCES `attendance_records`(`id`,`membership_id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "weekly_report_version_items_minutes_check" CHECK("weekly_report_version_items"."effective_minutes" IS NULL OR (typeof("weekly_report_version_items"."effective_minutes") = 'integer' AND "weekly_report_version_items"."effective_minutes" >= 0)),
	CONSTRAINT "weekly_report_version_items_manifest_json_check" CHECK("weekly_report_version_items"."attachment_manifest_json" IS NULL OR json_valid("weekly_report_version_items"."attachment_manifest_json"))
);
--> statement-breakpoint
CREATE TABLE `weekly_report_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`weekly_report_id` text NOT NULL,
	`membership_id` text NOT NULL,
	`version_no` integer NOT NULL,
	`generation_state` text NOT NULL,
	`generated_file_id` text NOT NULL,
	`format_version_id` text,
	`renderer_version` text NOT NULL,
	`source_fingerprint` text,
	`snapshot_identity_json` text,
	`pdf_checksum` text NOT NULL,
	`generated_at` text NOT NULL,
	`submitted_at` text,
	`review_status` text,
	`reviewed_by` text,
	`reviewed_at` text,
	`feedback` text,
	`idempotency_key` text,
	`submit_idempotency_key` text,
	FOREIGN KEY (`generated_file_id`) REFERENCES `file_assets`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`format_version_id`) REFERENCES `document_format_versions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reviewed_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`weekly_report_id`,`membership_id`) REFERENCES `weekly_accomplishment_reports`(`id`,`membership_id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "weekly_report_versions_version_check" CHECK(typeof("weekly_report_versions"."version_no") = 'integer' AND "weekly_report_versions"."version_no" > 0),
	CONSTRAINT "weekly_report_versions_generation_state_check" CHECK("weekly_report_versions"."generation_state" IN ('READY', 'LEGACY_UNVERIFIED')),
	CONSTRAINT "weekly_report_versions_review_status_check" CHECK("weekly_report_versions"."review_status" IS NULL OR "weekly_report_versions"."review_status" IN ('SUBMITTED', 'APPROVED', 'NEEDS_REVISION'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `weekly_report_versions_id_membership_unique` ON `weekly_report_versions` (`id`,`membership_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `weekly_report_versions_report_version_unique` ON `weekly_report_versions` (`weekly_report_id`,`version_no`);--> statement-breakpoint
CREATE UNIQUE INDEX `weekly_report_versions_generation_idempotency_unique` ON `weekly_report_versions` (`weekly_report_id`,`idempotency_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `weekly_report_versions_submit_idempotency_unique` ON `weekly_report_versions` (`weekly_report_id`,`submit_idempotency_key`);--> statement-breakpoint
CREATE INDEX `weekly_report_versions_file_idx` ON `weekly_report_versions` (`generated_file_id`);--> statement-breakpoint
ALTER TABLE `classroom_memberships` ADD `weekly_auto_submit_enabled` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `classrooms` ADD `weekly_report_due_day` integer DEFAULT 7 NOT NULL;--> statement-breakpoint
ALTER TABLE `weekly_accomplishment_reports` ADD `current_version_id` text;--> statement-breakpoint
ALTER TABLE `weekly_accomplishment_reports` ADD `latest_submitted_version_id` text;--> statement-breakpoint
ALTER TABLE `weekly_accomplishment_reports` ADD `version` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
INSERT INTO weekly_report_versions (
  id, weekly_report_id, membership_id, version_no, generation_state, generated_file_id,
  format_version_id, renderer_version, source_fingerprint, snapshot_identity_json,
  pdf_checksum, generated_at, submitted_at, review_status, reviewed_by, reviewed_at,
  feedback, idempotency_key, submit_idempotency_key
)
SELECT 'legacy-' || w.id, w.id, w.membership_id, 1, 'LEGACY_UNVERIFIED', w.generated_file_id,
  NULL, 'legacy', NULL, NULL, f.checksum, w.generated_at,
  CASE WHEN w.status IN ('SUBMITTED', 'APPROVED', 'NEEDS_REVISION') THEN w.submitted_at ELSE NULL END,
  CASE WHEN w.status IN ('SUBMITTED', 'APPROVED', 'NEEDS_REVISION') THEN w.status ELSE NULL END,
  w.reviewed_by, w.reviewed_at, w.feedback, NULL, NULL
FROM weekly_accomplishment_reports w
INNER JOIN file_assets f ON f.id = w.generated_file_id;--> statement-breakpoint
INSERT INTO weekly_report_version_items (
  weekly_version_id, membership_id, daily_report_id, daily_version_no, attendance_id,
  attendance_date, effective_minutes, snapshot_title, snapshot_activities, attachment_manifest_json
)
SELECT 'legacy-' || w.id, w.membership_id, i.daily_report_id,
  CASE WHEN v.daily_report_id IS NULL THEN NULL ELSE i.daily_version_no END,
  d.attendance_id, a.attendance_date, a.duration_minutes, v.title, v.activities, NULL
FROM weekly_report_items i
INNER JOIN weekly_accomplishment_reports w ON w.id = i.weekly_report_id
LEFT JOIN daily_accomplishment_reports d ON d.id = i.daily_report_id AND d.membership_id = i.membership_id
LEFT JOIN attendance_records a ON a.id = d.attendance_id AND a.membership_id = i.membership_id
LEFT JOIN daily_report_versions v ON v.daily_report_id = i.daily_report_id AND v.version_no = i.daily_version_no;--> statement-breakpoint
UPDATE weekly_accomplishment_reports
SET current_version_id = 'legacy-' || id,
  latest_submitted_version_id = CASE
    WHEN status IN ('SUBMITTED', 'APPROVED', 'NEEDS_REVISION') AND submitted_at IS NOT NULL THEN 'legacy-' || id
    ELSE NULL
  END,
  version = 1
WHERE EXISTS (SELECT 1 FROM weekly_report_versions v WHERE v.weekly_report_id = weekly_accomplishment_reports.id);