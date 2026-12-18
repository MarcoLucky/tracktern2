CREATE TABLE `classroom_archive_snapshots` (
  `membership_id` text PRIMARY KEY NOT NULL REFERENCES `classroom_memberships`(`id`),
  `classroom_id` text NOT NULL REFERENCES `classrooms`(`id`),
  `detail_json` text NOT NULL,
  `attendance_json` text NOT NULL,
  `announcements_json` text NOT NULL,
  `requirements_json` text NOT NULL,
  `accomplishments_json` text NOT NULL,
  `target_minutes` integer NOT NULL,
  `rendered_minutes` integer NOT NULL,
  `archived_at` text NOT NULL
);--> statement-breakpoint
CREATE INDEX `classroom_archive_snapshots_classroom_idx` ON `classroom_archive_snapshots` (`classroom_id`);
