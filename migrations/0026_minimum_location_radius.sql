PRAGMA defer_foreign_keys=ON;--> statement-breakpoint
CREATE TABLE `__new_attendance_location_checks` (
	`id` text PRIMARY KEY NOT NULL,
	`attendance_id` text NOT NULL,
	`action` text NOT NULL,
	`matched_pin_id` text NOT NULL,
	`distance_m` integer NOT NULL,
	`accuracy_m` integer NOT NULL,
	`radius_m` integer NOT NULL,
	`policy_version` integer NOT NULL,
	`checked_at` text NOT NULL,
	FOREIGN KEY (`matched_pin_id`) REFERENCES `membership_location_pins`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "attendance_location_checks_action_check" CHECK("__new_attendance_location_checks"."action" IN ('TIME_IN', 'TIME_OUT')),
	CONSTRAINT "attendance_location_checks_metrics_check" CHECK(
    typeof("__new_attendance_location_checks"."distance_m") = 'integer'
    AND "__new_attendance_location_checks"."distance_m" >= 0
    AND typeof("__new_attendance_location_checks"."accuracy_m") = 'integer'
    AND "__new_attendance_location_checks"."accuracy_m" BETWEEN 0 AND 3000
    AND typeof("__new_attendance_location_checks"."radius_m") = 'integer'
    AND "__new_attendance_location_checks"."radius_m" BETWEEN 10 AND 3000
  )
);
--> statement-breakpoint
INSERT INTO `__new_attendance_location_checks`("id", "attendance_id", "action", "matched_pin_id", "distance_m", "accuracy_m", "radius_m", "policy_version", "checked_at") SELECT "id", "attendance_id", "action", "matched_pin_id", "distance_m", "accuracy_m", "radius_m", "policy_version", "checked_at" FROM `attendance_location_checks`;--> statement-breakpoint
DROP TABLE `attendance_location_checks`;--> statement-breakpoint
ALTER TABLE `__new_attendance_location_checks` RENAME TO `attendance_location_checks`;--> statement-breakpoint
CREATE UNIQUE INDEX `attendance_location_checks_action_unique` ON `attendance_location_checks` (`attendance_id`,`action`);--> statement-breakpoint
CREATE INDEX `attendance_location_checks_pin_idx` ON `attendance_location_checks` (`matched_pin_id`,`checked_at`);--> statement-breakpoint
CREATE TRIGGER attendance_location_checks_immutable_update BEFORE UPDATE ON attendance_location_checks
BEGIN SELECT RAISE(ABORT, 'attendance location evidence is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER attendance_location_checks_immutable_delete BEFORE DELETE ON attendance_location_checks
BEGIN SELECT RAISE(ABORT, 'attendance location evidence is retained'); END;
--> statement-breakpoint
CREATE TABLE `__new_classroom_location_slots` (
	`id` text PRIMARY KEY NOT NULL,
	`classroom_id` text NOT NULL,
	`label` text NOT NULL,
	`radius_m` integer DEFAULT 1000 NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deactivated_at` text,
	FOREIGN KEY (`classroom_id`) REFERENCES `classrooms`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "classroom_location_slots_radius_check" CHECK(typeof("__new_classroom_location_slots"."radius_m") = 'integer' AND "__new_classroom_location_slots"."radius_m" BETWEEN 10 AND 3000),
	CONSTRAINT "classroom_location_slots_active_check" CHECK("__new_classroom_location_slots"."active" IN (0, 1)),
	CONSTRAINT "classroom_location_slots_label_check" CHECK(length(trim("__new_classroom_location_slots"."label")) BETWEEN 1 AND 80)
);
--> statement-breakpoint
INSERT INTO `__new_classroom_location_slots`("id", "classroom_id", "label", "radius_m", "active", "created_at", "updated_at", "deactivated_at") SELECT "id", "classroom_id", "label", "radius_m", "active", "created_at", "updated_at", "deactivated_at" FROM `classroom_location_slots`;--> statement-breakpoint
DROP TABLE `classroom_location_slots`;--> statement-breakpoint
ALTER TABLE `__new_classroom_location_slots` RENAME TO `classroom_location_slots`;--> statement-breakpoint
CREATE INDEX `classroom_location_slots_class_active_idx` ON `classroom_location_slots` (`classroom_id`,`active`);--> statement-breakpoint
CREATE UNIQUE INDEX `classroom_location_slots_id_class_unique` ON `classroom_location_slots` (`id`,`classroom_id`);
--> statement-breakpoint
CREATE TABLE __location_radius_fk_guard (violations integer NOT NULL CHECK (violations = 0));
--> statement-breakpoint
INSERT INTO __location_radius_fk_guard (violations) SELECT COUNT(*) FROM pragma_foreign_key_check;
--> statement-breakpoint
DROP TABLE __location_radius_fk_guard;
--> statement-breakpoint
PRAGMA defer_foreign_keys=OFF;
