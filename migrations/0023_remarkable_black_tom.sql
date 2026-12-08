CREATE TABLE `weekly_report_generation_outbox` (
	`id` text PRIMARY KEY NOT NULL,
	`job_id` text NOT NULL,
	`state` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`next_attempt_at` text NOT NULL,
	`lease_token` text,
	`lease_expires_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `report_generation_jobs`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "weekly_report_generation_outbox_state_check" CHECK("weekly_report_generation_outbox"."state" IN ('PENDING', 'PROCESSING', 'DELIVERED', 'FAILED')),
	CONSTRAINT "weekly_report_generation_outbox_attempts_check" CHECK(typeof("weekly_report_generation_outbox"."attempts") = 'integer' AND "weekly_report_generation_outbox"."attempts" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `weekly_report_generation_outbox_job_unique` ON `weekly_report_generation_outbox` (`job_id`);--> statement-breakpoint
CREATE INDEX `weekly_report_generation_outbox_state_retry_idx` ON `weekly_report_generation_outbox` (`state`,`next_attempt_at`);--> statement-breakpoint
ALTER TABLE `weekly_auto_submit_attempts` ADD `next_attempt_at` text;