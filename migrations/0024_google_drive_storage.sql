CREATE TABLE `drive_connections` (
	`user_id` text PRIMARY KEY NOT NULL,
	`subject` text,
	`email` text,
	`credential` text,
	`challenge` text,
	`verifier` text,
	`session_id` text,
	`expires` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `drive_folders` (
	`owner` text NOT NULL,
	`subject` text NOT NULL,
	`path` text NOT NULL,
	`ready` integer DEFAULT 0 NOT NULL,
	`remote_id` text NOT NULL,
	PRIMARY KEY(`owner`, `subject`, `path`),
	FOREIGN KEY (`owner`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `drive_objects` (
	`storage_key` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`subject` text NOT NULL,
	`remote_id` text NOT NULL,
	`checksum` text,
	`parent_id` text,
	FOREIGN KEY (`owner`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `drive_objects_remote_id_unique` ON `drive_objects` (`remote_id`);
