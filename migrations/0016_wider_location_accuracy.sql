CREATE TABLE attendance_location_checks_new (
  id text PRIMARY KEY NOT NULL,
  attendance_id text NOT NULL,
  action text NOT NULL CHECK (action IN ('TIME_IN', 'TIME_OUT')),
  matched_pin_id text NOT NULL REFERENCES membership_location_pins(id),
  distance_m integer NOT NULL CHECK (typeof(distance_m) = 'integer' AND distance_m >= 0),
  accuracy_m integer NOT NULL CHECK (typeof(accuracy_m) = 'integer' AND accuracy_m BETWEEN 0 AND 3000),
  radius_m integer NOT NULL CHECK (typeof(radius_m) = 'integer' AND radius_m BETWEEN 1000 AND 3000),
  policy_version integer NOT NULL CHECK (typeof(policy_version) = 'integer' AND policy_version > 0),
  checked_at text NOT NULL
);
--> statement-breakpoint
INSERT INTO attendance_location_checks_new (id, attendance_id, action, matched_pin_id, distance_m, accuracy_m, radius_m, policy_version, checked_at)
SELECT id, attendance_id, action, matched_pin_id, distance_m, accuracy_m, radius_m, policy_version, checked_at
FROM attendance_location_checks;
--> statement-breakpoint
DROP TABLE attendance_location_checks;
--> statement-breakpoint
ALTER TABLE attendance_location_checks_new RENAME TO attendance_location_checks;
--> statement-breakpoint
CREATE UNIQUE INDEX attendance_location_checks_action_unique ON attendance_location_checks(attendance_id, action);
--> statement-breakpoint
CREATE INDEX attendance_location_checks_pin_idx ON attendance_location_checks(matched_pin_id, checked_at);
--> statement-breakpoint
CREATE TRIGGER attendance_location_checks_immutable_update BEFORE UPDATE ON attendance_location_checks
BEGIN SELECT RAISE(ABORT, 'attendance location evidence is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER attendance_location_checks_immutable_delete BEFORE DELETE ON attendance_location_checks
BEGIN SELECT RAISE(ABORT, 'attendance location evidence is retained'); END;
