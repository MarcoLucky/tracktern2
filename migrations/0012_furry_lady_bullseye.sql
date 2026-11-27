UPDATE email_outbox
SET status = 'CANCELLED', next_attempt_at = NULL, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE id IN (
	SELECT id FROM email_challenges WHERE purpose IN ('ATTENDANCE_TIME_IN', 'ATTENDANCE_TIME_OUT')
) AND status IN ('PENDING', 'FAILED', 'PROCESSING');--> statement-breakpoint
UPDATE email_challenges
SET consumed_at = COALESCE(consumed_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')), attempts = max_attempts
WHERE purpose IN ('ATTENDANCE_TIME_IN', 'ATTENDANCE_TIME_OUT');--> statement-breakpoint
INSERT INTO dtr_correction_requests (
	id, attendance_id, requested_time_in, requested_time_out, reason, status,
	instructor_feedback, reviewed_by, reviewed_at, original_time_in_snapshot,
	original_time_out_snapshot, created_at
)
SELECT
	lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' ||
	substr(lower(hex(randomblob(2))), 2) || '-' ||
	substr('89ab', (random() & 3) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' ||
	lower(hex(randomblob(6))),
	a.id, a.time_in_at, a.time_out_at,
	'Historical attendance exceeded the eight-hour limit and requires Instructor review.',
	'PENDING', NULL, NULL, NULL, a.time_in_at, a.time_out_at,
	strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM attendance_records a
WHERE a.time_out_at IS NOT NULL
	AND (a.duration_minutes > 480 OR julianday(a.time_out_at) > julianday(a.time_in_at, '+8 hours'))
	AND NOT EXISTS (
		SELECT 1 FROM dtr_correction_requests r
		WHERE r.attendance_id = a.id AND r.status = 'PENDING'
	);--> statement-breakpoint
UPDATE attendance_records
SET status = 'FLAGGED', time_out_at = NULL, duration_minutes = NULL,
	updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE time_out_at IS NOT NULL
	AND (duration_minutes > 480 OR julianday(time_out_at) > julianday(time_in_at, '+8 hours'));--> statement-breakpoint
UPDATE attendance_records
SET status = 'FLAGGED', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE status = 'OPEN' AND time_out_at IS NULL
	AND julianday('now') > julianday(time_in_at, '+8 hours');--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_attendance_records` (
	`id` text PRIMARY KEY NOT NULL,
	`membership_id` text NOT NULL,
	`intern_user_id` text NOT NULL,
	`attendance_date` text NOT NULL,
	`time_in_at` text NOT NULL,
	`time_out_at` text,
	`duration_minutes` integer,
	`timezone` text NOT NULL,
	`status` text NOT NULL,
	`source` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`membership_id`,`intern_user_id`) REFERENCES `classroom_memberships`(`id`,`intern_user_id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "attendance_records_date_check" CHECK("__new_attendance_records"."attendance_date" GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date("__new_attendance_records"."attendance_date", '+0 days') IS NOT NULL AND date("__new_attendance_records"."attendance_date", '+0 days') = "__new_attendance_records"."attendance_date"),
	CONSTRAINT "attendance_records_status_check" CHECK("__new_attendance_records"."status" IN ('OPEN', 'COMPLETE', 'FLAGGED')),
	CONSTRAINT "attendance_records_duration_check" CHECK(julianday("__new_attendance_records"."time_in_at") IS NOT NULL AND (("__new_attendance_records"."time_out_at" IS NULL AND "__new_attendance_records"."duration_minutes" IS NULL) OR ("__new_attendance_records"."time_out_at" IS NOT NULL AND typeof("__new_attendance_records"."duration_minutes") = 'integer' AND "__new_attendance_records"."duration_minutes" >= 0 AND "__new_attendance_records"."duration_minutes" <= 480 AND julianday("__new_attendance_records"."time_out_at") IS NOT NULL AND julianday("__new_attendance_records"."time_out_at") > julianday("__new_attendance_records"."time_in_at") AND julianday("__new_attendance_records"."time_out_at") <= julianday("__new_attendance_records"."time_in_at", '+8 hours')))),
	CONSTRAINT "attendance_records_open_check" CHECK(("__new_attendance_records"."status" <> 'OPEN' OR "__new_attendance_records"."time_out_at" IS NULL) AND ("__new_attendance_records"."status" <> 'COMPLETE' OR "__new_attendance_records"."time_out_at" IS NOT NULL))
);
--> statement-breakpoint
INSERT INTO `__new_attendance_records`("id", "membership_id", "intern_user_id", "attendance_date", "time_in_at", "time_out_at", "duration_minutes", "timezone", "status", "source", "created_at", "updated_at") SELECT "id", "membership_id", "intern_user_id", "attendance_date", "time_in_at", "time_out_at", "duration_minutes", "timezone", "status", "source", "created_at", "updated_at" FROM `attendance_records`;--> statement-breakpoint
DROP TABLE `attendance_records`;--> statement-breakpoint
ALTER TABLE `__new_attendance_records` RENAME TO `attendance_records`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `attendance_records_intern_date_unique` ON `attendance_records` (`intern_user_id`,`attendance_date`);--> statement-breakpoint
CREATE UNIQUE INDEX `attendance_records_membership_date_unique` ON `attendance_records` (`membership_id`,`attendance_date`);--> statement-breakpoint
CREATE UNIQUE INDEX `attendance_records_id_membership_unique` ON `attendance_records` (`id`,`membership_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `attendance_records_one_incomplete_per_intern_unique` ON `attendance_records` (`intern_user_id`) WHERE "attendance_records"."time_out_at" IS NULL AND "attendance_records"."status" = 'OPEN';--> statement-breakpoint
CREATE INDEX `attendance_records_time_out_idx` ON `attendance_records` (`time_out_at`);--> statement-breakpoint
CREATE TABLE `__new_dtr_correction_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`attendance_id` text NOT NULL,
	`requested_time_in` text NOT NULL,
	`requested_time_out` text NOT NULL,
	`reason` text NOT NULL,
	`status` text NOT NULL,
	`instructor_feedback` text,
	`reviewed_by` text,
	`reviewed_at` text,
	`original_time_in_snapshot` text NOT NULL,
	`original_time_out_snapshot` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`attendance_id`) REFERENCES `attendance_records`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reviewed_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "dtr_correction_requests_status_check" CHECK("__new_dtr_correction_requests"."status" IN ('PENDING', 'APPROVED', 'REJECTED')),
	CONSTRAINT "dtr_correction_requests_time_check" CHECK(julianday("__new_dtr_correction_requests"."requested_time_in") IS NOT NULL AND julianday("__new_dtr_correction_requests"."requested_time_out") IS NOT NULL AND julianday("__new_dtr_correction_requests"."original_time_in_snapshot") IS NOT NULL AND julianday("__new_dtr_correction_requests"."requested_time_out") >= julianday("__new_dtr_correction_requests"."requested_time_in") AND ("__new_dtr_correction_requests"."original_time_out_snapshot" IS NULL OR (julianday("__new_dtr_correction_requests"."original_time_out_snapshot") IS NOT NULL AND julianday("__new_dtr_correction_requests"."original_time_out_snapshot") >= julianday("__new_dtr_correction_requests"."original_time_in_snapshot"))))
);
--> statement-breakpoint
INSERT INTO `__new_dtr_correction_requests`("id", "attendance_id", "requested_time_in", "requested_time_out", "reason", "status", "instructor_feedback", "reviewed_by", "reviewed_at", "original_time_in_snapshot", "original_time_out_snapshot", "created_at") SELECT "id", "attendance_id", "requested_time_in", "requested_time_out", "reason", "status", "instructor_feedback", "reviewed_by", "reviewed_at", "original_time_in_snapshot", "original_time_out_snapshot", "created_at" FROM `dtr_correction_requests`;--> statement-breakpoint
DROP TABLE `dtr_correction_requests`;--> statement-breakpoint
ALTER TABLE `__new_dtr_correction_requests` RENAME TO `dtr_correction_requests`;--> statement-breakpoint
CREATE INDEX `dtr_correction_requests_attendance_status_idx` ON `dtr_correction_requests` (`attendance_id`,`status`);--> statement-breakpoint
CREATE UNIQUE INDEX `dtr_correction_requests_one_pending_unique` ON `dtr_correction_requests` (`attendance_id`) WHERE "dtr_correction_requests"."status" = 'PENDING';