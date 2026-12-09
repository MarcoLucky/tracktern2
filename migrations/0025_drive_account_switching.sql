CREATE TABLE `drive_connection_history` (
	`user_id` text NOT NULL,
	`subject` text NOT NULL,
	`email` text NOT NULL,
	`credential` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`user_id`, `subject`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `drive_connections` ADD `switching` integer DEFAULT 0 NOT NULL;
