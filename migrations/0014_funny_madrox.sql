ALTER TABLE classrooms ADD COLUMN location_required integer NOT NULL DEFAULT 0 CHECK (location_required IN (0, 1));
--> statement-breakpoint
ALTER TABLE classrooms ADD COLUMN location_policy_version integer NOT NULL DEFAULT 1 CHECK (typeof(location_policy_version) = 'integer' AND location_policy_version > 0);
--> statement-breakpoint
CREATE TABLE classroom_location_slots (
  id text PRIMARY KEY NOT NULL,
  classroom_id text NOT NULL REFERENCES classrooms(id),
  label text NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 80),
  radius_m integer NOT NULL DEFAULT 1000 CHECK (typeof(radius_m) = 'integer' AND radius_m BETWEEN 1000 AND 3000),
  active integer NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at text NOT NULL,
  updated_at text NOT NULL,
  deactivated_at text,
  UNIQUE (id, classroom_id)
);
--> statement-breakpoint
CREATE INDEX classroom_location_slots_class_active_idx ON classroom_location_slots(classroom_id, active);
--> statement-breakpoint
CREATE TABLE membership_location_pins (
  id text PRIMARY KEY NOT NULL,
  membership_id text NOT NULL REFERENCES classroom_memberships(id),
  slot_id text NOT NULL REFERENCES classroom_location_slots(id),
  company_name text NOT NULL CHECK (length(trim(company_name)) BETWEEN 1 AND 120),
  latitude real NOT NULL CHECK (typeof(latitude) IN ('integer', 'real') AND latitude BETWEEN -90 AND 90),
  longitude real NOT NULL CHECK (typeof(longitude) IN ('integer', 'real') AND longitude BETWEEN -180 AND 180),
  created_at text NOT NULL,
  revoked_at text,
  revoked_by text REFERENCES users(id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX membership_location_pins_active_unique ON membership_location_pins(membership_id, slot_id) WHERE revoked_at IS NULL;
--> statement-breakpoint
CREATE INDEX membership_location_pins_membership_idx ON membership_location_pins(membership_id, revoked_at);
--> statement-breakpoint
CREATE TRIGGER membership_location_pins_immutable BEFORE UPDATE OF id, membership_id, slot_id, company_name, latitude, longitude, created_at ON membership_location_pins
BEGIN SELECT RAISE(ABORT, 'membership location pins are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER membership_location_pins_no_delete BEFORE DELETE ON membership_location_pins
BEGIN SELECT RAISE(ABORT, 'membership location pins are retained'); END;
--> statement-breakpoint
CREATE TRIGGER membership_location_pins_revoke_once BEFORE UPDATE OF revoked_at, revoked_by ON membership_location_pins
WHEN OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL OR NEW.revoked_by IS NULL
BEGIN SELECT RAISE(ABORT, 'membership location pins can only be revoked once'); END;
--> statement-breakpoint
CREATE TABLE attendance_location_checks (
  id text PRIMARY KEY NOT NULL,
  attendance_id text NOT NULL,
  action text NOT NULL CHECK (action IN ('TIME_IN', 'TIME_OUT')),
  matched_pin_id text NOT NULL REFERENCES membership_location_pins(id),
  distance_m integer NOT NULL CHECK (typeof(distance_m) = 'integer' AND distance_m >= 0),
  accuracy_m integer NOT NULL CHECK (typeof(accuracy_m) = 'integer' AND accuracy_m BETWEEN 0 AND 100),
  radius_m integer NOT NULL CHECK (typeof(radius_m) = 'integer' AND radius_m BETWEEN 1000 AND 3000),
  policy_version integer NOT NULL CHECK (typeof(policy_version) = 'integer' AND policy_version > 0),
  checked_at text NOT NULL,
  UNIQUE (attendance_id, action)
);
--> statement-breakpoint
CREATE INDEX attendance_location_checks_pin_idx ON attendance_location_checks(matched_pin_id, checked_at);
--> statement-breakpoint
CREATE TRIGGER attendance_location_checks_immutable_update BEFORE UPDATE ON attendance_location_checks
BEGIN SELECT RAISE(ABORT, 'attendance location evidence is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER attendance_location_checks_immutable_delete BEFORE DELETE ON attendance_location_checks
BEGIN SELECT RAISE(ABORT, 'attendance location evidence is retained'); END;
