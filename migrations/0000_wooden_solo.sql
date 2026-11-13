CREATE TABLE `announcements` (
	`id` text PRIMARY KEY NOT NULL,
	`classroom_id` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`status` text NOT NULL,
	`published_at` text,
	`archived_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`classroom_id`) REFERENCES `classrooms`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `announcements_class_published_idx` ON `announcements` (`classroom_id`,`published_at`);--> statement-breakpoint
CREATE TABLE `attendance_records` (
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
	CONSTRAINT "attendance_records_date_check" CHECK("attendance_records"."attendance_date" GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date("attendance_records"."attendance_date", '+0 days') IS NOT NULL AND date("attendance_records"."attendance_date", '+0 days') = "attendance_records"."attendance_date"),
	CONSTRAINT "attendance_records_status_check" CHECK("attendance_records"."status" IN ('OPEN', 'COMPLETE', 'FLAGGED')),
	CONSTRAINT "attendance_records_duration_check" CHECK(julianday("attendance_records"."time_in_at") IS NOT NULL AND (("attendance_records"."time_out_at" IS NULL AND "attendance_records"."duration_minutes" IS NULL) OR ("attendance_records"."time_out_at" IS NOT NULL AND typeof("attendance_records"."duration_minutes") = 'integer' AND "attendance_records"."duration_minutes" >= 0 AND julianday("attendance_records"."time_out_at") IS NOT NULL AND julianday("attendance_records"."time_out_at") >= julianday("attendance_records"."time_in_at")))),
	CONSTRAINT "attendance_records_open_check" CHECK(("attendance_records"."status" <> 'OPEN' OR "attendance_records"."time_out_at" IS NULL) AND ("attendance_records"."status" <> 'COMPLETE' OR "attendance_records"."time_out_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `attendance_records_intern_date_unique` ON `attendance_records` (`intern_user_id`,`attendance_date`);--> statement-breakpoint
CREATE UNIQUE INDEX `attendance_records_membership_date_unique` ON `attendance_records` (`membership_id`,`attendance_date`);--> statement-breakpoint
CREATE UNIQUE INDEX `attendance_records_id_membership_unique` ON `attendance_records` (`id`,`membership_id`);--> statement-breakpoint
CREATE INDEX `attendance_records_time_out_idx` ON `attendance_records` (`time_out_at`);--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_user_id` text,
	`action` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`metadata` text,
	`ip_hash` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "audit_logs_metadata_json_check" CHECK("audit_logs"."metadata" IS NULL OR json_valid("audit_logs"."metadata"))
);
--> statement-breakpoint
CREATE INDEX `audit_logs_entity_created_idx` ON `audit_logs` (`entity_type`,`entity_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `auth_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`jti_hash` text NOT NULL,
	`issued_at` text NOT NULL,
	`last_seen_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`revoked_at` text,
	`user_agent_hash` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `auth_sessions_jti_hash_unique` ON `auth_sessions` (`jti_hash`);--> statement-breakpoint
CREATE INDEX `auth_sessions_user_expiry_idx` ON `auth_sessions` (`user_id`,`expires_at`);--> statement-breakpoint
CREATE INDEX `auth_sessions_revoked_idx` ON `auth_sessions` (`revoked_at`);--> statement-breakpoint
CREATE TABLE `classroom_memberships` (
	`id` text PRIMARY KEY NOT NULL,
	`classroom_id` text NOT NULL,
	`intern_user_id` text NOT NULL,
	`status` text NOT NULL,
	`joined_at` text NOT NULL,
	`ended_at` text,
	FOREIGN KEY (`classroom_id`) REFERENCES `classrooms`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`intern_user_id`) REFERENCES `intern_profiles`(`user_id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "classroom_memberships_status_check" CHECK("classroom_memberships"."status" IN ('ACTIVE', 'COMPLETED', 'LEFT'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `classroom_memberships_class_intern_unique` ON `classroom_memberships` (`classroom_id`,`intern_user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `classroom_memberships_id_intern_unique` ON `classroom_memberships` (`id`,`intern_user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `classroom_memberships_one_active_unique` ON `classroom_memberships` (`intern_user_id`) WHERE "classroom_memberships"."status" = 'ACTIVE';--> statement-breakpoint
CREATE INDEX `classroom_memberships_intern_status_idx` ON `classroom_memberships` (`intern_user_id`,`status`);--> statement-breakpoint
CREATE TABLE `classrooms` (
	`id` text PRIMARY KEY NOT NULL,
	`instructor_user_id` text NOT NULL,
	`name` text NOT NULL,
	`image_file_id` text,
	`target_minutes` integer NOT NULL,
	`semester` text NOT NULL,
	`academic_year` text NOT NULL,
	`invite_code` text NOT NULL,
	`status` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`archived_at` text,
	FOREIGN KEY (`instructor_user_id`) REFERENCES `instructor_profiles`(`user_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`image_file_id`) REFERENCES `file_assets`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "classrooms_target_minutes_check" CHECK(typeof("classrooms"."target_minutes") = 'integer' AND "classrooms"."target_minutes" > 0),
	CONSTRAINT "classrooms_status_check" CHECK("classrooms"."status" IN ('ACTIVE', 'ARCHIVED'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `classrooms_invite_code_unique` ON `classrooms` (`invite_code`);--> statement-breakpoint
CREATE INDEX `classrooms_instructor_status_idx` ON `classrooms` (`instructor_user_id`,`status`);--> statement-breakpoint
CREATE TABLE `daily_accomplishment_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`attendance_id` text NOT NULL,
	`membership_id` text NOT NULL,
	`title` text NOT NULL,
	`activities` text NOT NULL,
	`status` text NOT NULL,
	`submitted_at` text,
	`reviewed_by` text,
	`feedback` text,
	`reviewed_at` text,
	`version_no` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`reviewed_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`attendance_id`,`membership_id`) REFERENCES `attendance_records`(`id`,`membership_id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "daily_reports_version_check" CHECK("daily_accomplishment_reports"."version_no" > 0),
	CONSTRAINT "daily_reports_status_check" CHECK("daily_accomplishment_reports"."status" IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'NEEDS_REVISION'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `daily_reports_attendance_unique` ON `daily_accomplishment_reports` (`attendance_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `daily_reports_id_membership_unique` ON `daily_accomplishment_reports` (`id`,`membership_id`);--> statement-breakpoint
CREATE INDEX `daily_reports_membership_status_submitted_idx` ON `daily_accomplishment_reports` (`membership_id`,`status`,`submitted_at`);--> statement-breakpoint
CREATE TABLE `daily_report_version_files` (
	`daily_report_id` text NOT NULL,
	`version_no` integer NOT NULL,
	`file_id` text NOT NULL,
	PRIMARY KEY(`daily_report_id`, `version_no`, `file_id`),
	FOREIGN KEY (`file_id`) REFERENCES `file_assets`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`daily_report_id`,`version_no`) REFERENCES `daily_report_versions`(`daily_report_id`,`version_no`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `daily_report_versions` (
	`daily_report_id` text NOT NULL,
	`version_no` integer NOT NULL,
	`title` text NOT NULL,
	`activities` text NOT NULL,
	`submitted_at` text NOT NULL,
	`review_status` text,
	`reviewed_by` text,
	`feedback` text,
	`reviewed_at` text,
	PRIMARY KEY(`daily_report_id`, `version_no`),
	FOREIGN KEY (`daily_report_id`) REFERENCES `daily_accomplishment_reports`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reviewed_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "daily_report_versions_version_check" CHECK("daily_report_versions"."version_no" > 0),
	CONSTRAINT "daily_report_versions_review_status_check" CHECK("daily_report_versions"."review_status" IS NULL OR "daily_report_versions"."review_status" IN ('APPROVED', 'NEEDS_REVISION'))
);
--> statement-breakpoint
CREATE TABLE `dtr_correction_requests` (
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
	`original_time_out_snapshot` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`attendance_id`) REFERENCES `attendance_records`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reviewed_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "dtr_correction_requests_status_check" CHECK("dtr_correction_requests"."status" IN ('PENDING', 'APPROVED', 'REJECTED')),
	CONSTRAINT "dtr_correction_requests_time_check" CHECK(julianday("dtr_correction_requests"."requested_time_in") IS NOT NULL AND julianday("dtr_correction_requests"."requested_time_out") IS NOT NULL AND julianday("dtr_correction_requests"."original_time_in_snapshot") IS NOT NULL AND julianday("dtr_correction_requests"."original_time_out_snapshot") IS NOT NULL AND julianday("dtr_correction_requests"."requested_time_out") >= julianday("dtr_correction_requests"."requested_time_in") AND julianday("dtr_correction_requests"."original_time_out_snapshot") >= julianday("dtr_correction_requests"."original_time_in_snapshot"))
);
--> statement-breakpoint
CREATE INDEX `dtr_correction_requests_attendance_status_idx` ON `dtr_correction_requests` (`attendance_id`,`status`);--> statement-breakpoint
CREATE UNIQUE INDEX `dtr_correction_requests_one_pending_unique` ON `dtr_correction_requests` (`attendance_id`) WHERE "dtr_correction_requests"."status" = 'PENDING';--> statement-breakpoint
CREATE TABLE `email_challenges` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`email` text NOT NULL,
	`purpose` text NOT NULL,
	`code_hmac` text NOT NULL,
	`expires_at` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`max_attempts` integer NOT NULL,
	`consumed_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "email_challenges_attempts_check" CHECK("email_challenges"."attempts" >= 0 AND "email_challenges"."max_attempts" > 0 AND "email_challenges"."attempts" <= "email_challenges"."max_attempts")
);
--> statement-breakpoint
CREATE INDEX `email_challenges_email_purpose_expiry_idx` ON `email_challenges` (`email`,`purpose`,`expires_at`);--> statement-breakpoint
CREATE TABLE `email_delivery_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`outbox_id` text,
	`provider_message_id` text,
	`template_key` text NOT NULL,
	`status` text NOT NULL,
	`sent_at` text,
	`failure_code` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`outbox_id`) REFERENCES `email_outbox`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `email_outbox` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`recipient_email` text NOT NULL,
	`template_key` text NOT NULL,
	`idempotency_key` text NOT NULL,
	`status` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`next_attempt_at` text,
	`last_failure_code` text,
	`sent_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "email_outbox_attempts_check" CHECK("email_outbox"."attempts" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `email_outbox_idempotency_unique` ON `email_outbox` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `email_outbox_status_next_attempt_idx` ON `email_outbox` (`status`,`next_attempt_at`);--> statement-breakpoint
CREATE TABLE `evaluations` (
	`id` text PRIMARY KEY NOT NULL,
	`membership_id` text NOT NULL,
	`grade_value` text NOT NULL,
	`grade_scale` text NOT NULL,
	`remarks` text,
	`evaluation_text` text NOT NULL,
	`status` text NOT NULL,
	`evaluated_by` text NOT NULL,
	`evaluated_at` text NOT NULL,
	FOREIGN KEY (`membership_id`) REFERENCES `classroom_memberships`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`evaluated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "evaluations_status_check" CHECK("evaluations"."status" IN ('DRAFT', 'PUBLISHED'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `evaluations_membership_unique` ON `evaluations` (`membership_id`);--> statement-breakpoint
CREATE TABLE `file_assets` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_user_id` text NOT NULL,
	`storage_key` text NOT NULL,
	`original_name` text NOT NULL,
	`mime_type` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`checksum` text NOT NULL,
	`category` text NOT NULL,
	`scan_status` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`owner_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "file_assets_size_check" CHECK("file_assets"."size_bytes" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `file_assets_storage_key_unique` ON `file_assets` (`storage_key`);--> statement-breakpoint
CREATE INDEX `file_assets_owner_category_idx` ON `file_assets` (`owner_user_id`,`category`);--> statement-breakpoint
CREATE TABLE `instructor_profiles` (
	`user_id` text PRIMARY KEY NOT NULL,
	`contact_number` text,
	`profile_file_id` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`profile_file_id`) REFERENCES `file_assets`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `intern_profiles` (
	`user_id` text PRIMARY KEY NOT NULL,
	`intern_code` text NOT NULL,
	`contact_number` text,
	`company_name` text,
	`company_location` text,
	`course` text,
	`profile_file_id` text,
	`dtr_pin_hash` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`profile_file_id`) REFERENCES `file_assets`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "intern_profiles_intern_code_check" CHECK("intern_profiles"."intern_code" GLOB '[0-9][0-9][0-9][0-9][0-9]' AND "intern_profiles"."intern_code" <> '00000')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `intern_profiles_intern_code_unique` ON `intern_profiles` (`intern_code`);--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`type` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`target_url` text,
	`read_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `notifications_user_read_created_idx` ON `notifications` (`user_id`,`read_at`,`created_at`);--> statement-breakpoint
CREATE TABLE `oauth_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`provider` text NOT NULL,
	`provider_account_id` text NOT NULL,
	`provider_email` text,
	`linked_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `oauth_accounts_provider_account_unique` ON `oauth_accounts` (`provider`,`provider_account_id`);--> statement-breakpoint
CREATE INDEX `oauth_accounts_user_idx` ON `oauth_accounts` (`user_id`);--> statement-breakpoint
CREATE TABLE `requirement_submission_files` (
	`submission_id` text NOT NULL,
	`file_id` text NOT NULL,
	PRIMARY KEY(`submission_id`, `file_id`),
	FOREIGN KEY (`submission_id`) REFERENCES `requirement_submissions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`file_id`) REFERENCES `file_assets`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `requirement_submissions` (
	`id` text PRIMARY KEY NOT NULL,
	`requirement_id` text NOT NULL,
	`membership_id` text NOT NULL,
	`comment` text,
	`status` text NOT NULL,
	`submitted_at` text NOT NULL,
	`reviewed_by` text,
	`feedback` text,
	`reviewed_at` text,
	`version_no` integer NOT NULL,
	FOREIGN KEY (`requirement_id`) REFERENCES `requirements`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`membership_id`) REFERENCES `classroom_memberships`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reviewed_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "requirement_submissions_version_check" CHECK("requirement_submissions"."version_no" > 0),
	CONSTRAINT "requirement_submissions_status_check" CHECK("requirement_submissions"."status" IN ('SUBMITTED', 'ACCEPTED', 'NEEDS_REVISION'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `requirement_submissions_version_unique` ON `requirement_submissions` (`requirement_id`,`membership_id`,`version_no`);--> statement-breakpoint
CREATE INDEX `requirement_submissions_requirement_submitted_idx` ON `requirement_submissions` (`requirement_id`,`submitted_at`);--> statement-breakpoint
CREATE TABLE `requirements` (
	`id` text PRIMARY KEY NOT NULL,
	`classroom_id` text NOT NULL,
	`title` text NOT NULL,
	`instructions` text NOT NULL,
	`deadline_at` text NOT NULL,
	`template_file_id` text,
	`status` text NOT NULL,
	`allow_late` integer DEFAULT false NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`classroom_id`) REFERENCES `classrooms`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`template_file_id`) REFERENCES `file_assets`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "requirements_status_check" CHECK("requirements"."status" IN ('OPEN', 'CLOSED', 'ARCHIVED')),
	CONSTRAINT "requirements_allow_late_check" CHECK("requirements"."allow_late" IN (0, 1))
);
--> statement-breakpoint
CREATE INDEX `requirements_class_deadline_status_idx` ON `requirements` (`classroom_id`,`deadline_at`,`status`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`first_name` text NOT NULL,
	`last_name` text NOT NULL,
	`email` text NOT NULL,
	`normalized_email` text NOT NULL,
	`password_hash` text,
	`role` text NOT NULL,
	`email_verified_at` text,
	`status` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "users_normalized_email_check" CHECK("users"."normalized_email" = lower(trim("users"."email")) AND length("users"."normalized_email") > 0),
	CONSTRAINT "users_role_check" CHECK("users"."role" IN ('INTERN', 'INSTRUCTOR')),
	CONSTRAINT "users_status_check" CHECK("users"."status" IN ('PENDING_VERIFICATION', 'ACTIVE', 'SUSPENDED', 'DISABLED'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_normalized_email_unique` ON `users` (`normalized_email`);--> statement-breakpoint
CREATE INDEX `users_role_status_idx` ON `users` (`role`,`status`);--> statement-breakpoint
CREATE TABLE `weekly_accomplishment_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`membership_id` text NOT NULL,
	`week_start` text NOT NULL,
	`week_end` text NOT NULL,
	`generated_file_id` text NOT NULL,
	`status` text NOT NULL,
	`submitted_at` text,
	`reviewed_by` text,
	`feedback` text,
	`generated_at` text NOT NULL,
	`reviewed_at` text,
	FOREIGN KEY (`membership_id`) REFERENCES `classroom_memberships`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`generated_file_id`) REFERENCES `file_assets`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reviewed_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "weekly_reports_dates_check" CHECK("weekly_accomplishment_reports"."week_start" GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND "weekly_accomplishment_reports"."week_end" GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date("weekly_accomplishment_reports"."week_start", '+0 days') IS NOT NULL AND date("weekly_accomplishment_reports"."week_start", '+0 days') = "weekly_accomplishment_reports"."week_start" AND date("weekly_accomplishment_reports"."week_end", '+0 days') IS NOT NULL AND date("weekly_accomplishment_reports"."week_end", '+0 days') = "weekly_accomplishment_reports"."week_end" AND "weekly_accomplishment_reports"."week_end" >= "weekly_accomplishment_reports"."week_start"),
	CONSTRAINT "weekly_reports_status_check" CHECK("weekly_accomplishment_reports"."status" IN ('GENERATED', 'SUBMITTED', 'APPROVED', 'NEEDS_REVISION'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `weekly_reports_membership_week_unique` ON `weekly_accomplishment_reports` (`membership_id`,`week_start`);--> statement-breakpoint
CREATE UNIQUE INDEX `weekly_reports_id_membership_unique` ON `weekly_accomplishment_reports` (`id`,`membership_id`);--> statement-breakpoint
CREATE TABLE `weekly_report_items` (
	`weekly_report_id` text NOT NULL,
	`daily_report_id` text NOT NULL,
	`daily_version_no` integer NOT NULL,
	`membership_id` text NOT NULL,
	PRIMARY KEY(`weekly_report_id`, `daily_report_id`),
	FOREIGN KEY (`weekly_report_id`,`membership_id`) REFERENCES `weekly_accomplishment_reports`(`id`,`membership_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`daily_report_id`,`membership_id`) REFERENCES `daily_accomplishment_reports`(`id`,`membership_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`daily_report_id`,`daily_version_no`) REFERENCES `daily_report_versions`(`daily_report_id`,`version_no`) ON UPDATE no action ON DELETE no action
);
