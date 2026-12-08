PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_file_upload_intents` (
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
	CONSTRAINT "file_upload_intents_size_check" CHECK("__new_file_upload_intents"."expected_size_bytes" > 0),
	CONSTRAINT "file_upload_intents_status_check" CHECK("__new_file_upload_intents"."status" IN ('OPEN', 'UPLOADING', 'UPLOADED', 'COMPLETED', 'EXPIRED')),
	CONSTRAINT "file_upload_intents_purpose_check" CHECK("__new_file_upload_intents"."purpose" IN ('PROFILE_IMAGE', 'CLASSROOM_IMAGE', 'REQUIREMENT_TEMPLATE', 'REQUIREMENT_SUBMISSION', 'DAILY_REPORT_ATTACHMENT', 'ANNOUNCEMENT_ATTACHMENT', 'DOCUMENT_FORMAT_LOGO'))
);
--> statement-breakpoint
INSERT INTO `__new_file_upload_intents`("id", "owner_user_id", "purpose", "parent_id", "object_key", "original_name", "expected_mime_type", "expected_size_bytes", "status", "expires_at", "created_at", "updated_at") SELECT "id", "owner_user_id", "purpose", "parent_id", "object_key", "original_name", "expected_mime_type", "expected_size_bytes", "status", "expires_at", "created_at", "updated_at" FROM `file_upload_intents`;--> statement-breakpoint
DROP TABLE `file_upload_intents`;--> statement-breakpoint
ALTER TABLE `__new_file_upload_intents` RENAME TO `file_upload_intents`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `file_upload_intents_object_key_unique` ON `file_upload_intents` (`object_key`);--> statement-breakpoint
CREATE INDEX `file_upload_intents_owner_status_expiry_idx` ON `file_upload_intents` (`owner_user_id`,`status`,`expires_at`);--> statement-breakpoint
CREATE INDEX `file_upload_intents_parent_purpose_status_idx` ON `file_upload_intents` (`parent_id`,`purpose`,`status`);--> statement-breakpoint
CREATE INDEX `document_format_assets_file_idx` ON `document_format_assets` (`file_asset_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `document_format_versions_one_published_unique` ON `document_format_versions` (`format_id`) WHERE "document_format_versions"."state" = 'PUBLISHED';--> statement-breakpoint
CREATE INDEX `weekly_report_version_items_daily_idx` ON `weekly_report_version_items` (`daily_report_id`);