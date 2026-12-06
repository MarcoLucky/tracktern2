CREATE TABLE `__new_daily_report_versions` (
	`daily_report_id` text NOT NULL,
	`version_no` integer NOT NULL,
	`title` text NOT NULL,
	`activities` text NOT NULL,
	`submitted_at` text,
	`review_status` text,
	`reviewed_by` text,
	`feedback` text,
	`reviewed_at` text,
	`created_by` text,
	`created_at` text,
	`legacy_verification_state` text,
	PRIMARY KEY(`daily_report_id`, `version_no`),
	FOREIGN KEY (`daily_report_id`) REFERENCES `daily_accomplishment_reports`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reviewed_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "daily_report_versions_version_check" CHECK("__new_daily_report_versions"."version_no" > 0),
	CONSTRAINT "daily_report_versions_review_status_check" CHECK("__new_daily_report_versions"."review_status" IS NULL OR "__new_daily_report_versions"."review_status" IN ('APPROVED', 'NEEDS_REVISION'))
);
--> statement-breakpoint
INSERT INTO `__new_daily_report_versions`("daily_report_id", "version_no", "title", "activities", "submitted_at", "review_status", "reviewed_by", "feedback", "reviewed_at", "created_by", "created_at", "legacy_verification_state")
SELECT v."daily_report_id", v."version_no", v."title", v."activities", v."submitted_at",
	v."review_status", v."reviewed_by", v."feedback", v."reviewed_at", cm."intern_user_id",
	COALESCE(v."submitted_at", d."updated_at", d."created_at"), NULL
FROM `daily_report_versions` v
LEFT JOIN `daily_accomplishment_reports` d ON d."id" = v."daily_report_id"
LEFT JOIN `classroom_memberships` cm ON cm."id" = d."membership_id";--> statement-breakpoint
INSERT INTO `__new_daily_report_versions`("daily_report_id", "version_no", "title", "activities", "submitted_at", "review_status", "reviewed_by", "feedback", "reviewed_at", "created_by", "created_at", "legacy_verification_state")
SELECT d."id", d."version_no", d."title", d."activities", d."submitted_at",
	CASE WHEN d."status" IN ('APPROVED', 'NEEDS_REVISION') THEN d."status" ELSE NULL END,
	d."reviewed_by", d."feedback", d."reviewed_at", cm."intern_user_id",
	COALESCE(d."submitted_at", d."updated_at", d."created_at"),
	CASE WHEN d."submitted_at" IS NULL THEN 'LEGACY_UNVERIFIED' ELSE NULL END
FROM `daily_accomplishment_reports` d
INNER JOIN `classroom_memberships` cm ON cm."id" = d."membership_id"
WHERE NOT EXISTS (
	SELECT 1 FROM `__new_daily_report_versions` v
	WHERE v."daily_report_id" = d."id" AND v."version_no" = d."version_no"
);--> statement-breakpoint
CREATE TABLE `__new_daily_report_version_files` (
	`daily_report_id` text NOT NULL,
	`version_no` integer NOT NULL,
	`file_id` text NOT NULL,
	PRIMARY KEY(`daily_report_id`, `version_no`, `file_id`),
	FOREIGN KEY (`file_id`) REFERENCES `file_assets`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`daily_report_id`, `version_no`) REFERENCES `__new_daily_report_versions`(`daily_report_id`, `version_no`) ON UPDATE no action ON DELETE no action
);--> statement-breakpoint
INSERT INTO `__new_daily_report_version_files`("daily_report_id", "version_no", "file_id")
SELECT f."daily_report_id", f."version_no", f."file_id"
FROM `daily_report_version_files` f;--> statement-breakpoint
CREATE TABLE `__new_weekly_report_items` (
	`weekly_report_id` text NOT NULL,
	`daily_report_id` text NOT NULL,
	`daily_version_no` integer NOT NULL,
	`membership_id` text NOT NULL,
	PRIMARY KEY(`weekly_report_id`, `daily_report_id`),
	FOREIGN KEY (`weekly_report_id`, `membership_id`) REFERENCES `weekly_accomplishment_reports`(`id`, `membership_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`daily_report_id`, `membership_id`) REFERENCES `daily_accomplishment_reports`(`id`, `membership_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`daily_report_id`, `daily_version_no`) REFERENCES `__new_daily_report_versions`(`daily_report_id`, `version_no`) ON UPDATE no action ON DELETE no action
);--> statement-breakpoint
INSERT INTO `__new_weekly_report_items`("weekly_report_id", "daily_report_id", "daily_version_no", "membership_id")
SELECT i."weekly_report_id", i."daily_report_id", i."daily_version_no", i."membership_id"
FROM `weekly_report_items` i;--> statement-breakpoint
DROP TABLE `daily_report_version_files`;--> statement-breakpoint
DROP TABLE `weekly_report_items`;--> statement-breakpoint
DROP TABLE `daily_report_versions`;--> statement-breakpoint
ALTER TABLE `__new_daily_report_versions` RENAME TO `daily_report_versions`;--> statement-breakpoint
ALTER TABLE `__new_daily_report_version_files` RENAME TO `daily_report_version_files`;--> statement-breakpoint
ALTER TABLE `__new_weekly_report_items` RENAME TO `weekly_report_items`;