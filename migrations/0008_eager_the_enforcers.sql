CREATE TABLE `announcement_files` (
	`announcement_id` text NOT NULL,
	`file_id` text NOT NULL,
	`position` integer NOT NULL,
	PRIMARY KEY(`announcement_id`, `file_id`),
	FOREIGN KEY (`announcement_id`) REFERENCES `announcements`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`file_id`) REFERENCES `file_assets`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "announcement_files_position_check" CHECK("announcement_files"."position" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `announcement_files_position_unique` ON `announcement_files` (`announcement_id`,`position`);--> statement-breakpoint
CREATE INDEX `announcement_files_file_id_idx` ON `announcement_files` (`file_id`);--> statement-breakpoint
ALTER TABLE `file_assets` ADD `parent_id` text;