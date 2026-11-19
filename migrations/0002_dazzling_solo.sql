CREATE TABLE `file_deletion_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`file_id` text NOT NULL,
	`object_key` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`last_failure_code` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "file_deletion_jobs_attempts_check" CHECK("file_deletion_jobs"."attempts" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `file_deletion_jobs_file_unique` ON `file_deletion_jobs` (`file_id`);--> statement-breakpoint
CREATE INDEX `file_deletion_jobs_updated_idx` ON `file_deletion_jobs` (`updated_at`);--> statement-breakpoint
CREATE TABLE `file_upload_intents` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_user_id` text NOT NULL,
	`purpose` text NOT NULL,
	`parent_id` text,
	`object_key` text NOT NULL,
	`original_name` text NOT NULL,
	`expected_mime_type` text NOT NULL,
	`expected_size_bytes` integer NOT NULL,
	`status` text NOT NULL,
	`expires_at` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`owner_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "file_upload_intents_size_check" CHECK("file_upload_intents"."expected_size_bytes" > 0),
	CONSTRAINT "file_upload_intents_status_check" CHECK("file_upload_intents"."status" IN ('OPEN', 'UPLOADING', 'UPLOADED', 'COMPLETED', 'EXPIRED')),
	CONSTRAINT "file_upload_intents_purpose_check" CHECK("file_upload_intents"."purpose" IN ('PROFILE_IMAGE', 'CLASSROOM_IMAGE', 'REQUIREMENT_TEMPLATE', 'REQUIREMENT_SUBMISSION', 'DAILY_REPORT_ATTACHMENT'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `file_upload_intents_object_key_unique` ON `file_upload_intents` (`object_key`);--> statement-breakpoint
CREATE INDEX `file_upload_intents_owner_status_expiry_idx` ON `file_upload_intents` (`owner_user_id`,`status`,`expires_at`);--> statement-breakpoint
CREATE INDEX `file_upload_intents_parent_purpose_status_idx` ON `file_upload_intents` (`parent_id`,`purpose`,`status`);