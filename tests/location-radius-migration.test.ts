import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";

it("preserves saved pins and immutable attendance evidence when migrating the radius constraint", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`
      PRAGMA foreign_keys=ON;
      CREATE TABLE classrooms (id text PRIMARY KEY);
      CREATE TABLE classroom_location_slots (
        id text PRIMARY KEY NOT NULL,
        classroom_id text NOT NULL REFERENCES classrooms(id),
        label text NOT NULL,
        radius_m integer NOT NULL CHECK (radius_m BETWEEN 1000 AND 3000),
        active integer NOT NULL, created_at text NOT NULL, updated_at text NOT NULL, deactivated_at text
      );
      CREATE INDEX classroom_location_slots_class_active_idx ON classroom_location_slots(classroom_id, active);
      CREATE TABLE membership_location_pins (
        id text PRIMARY KEY NOT NULL,
        slot_id text NOT NULL REFERENCES classroom_location_slots(id)
      );
      CREATE TABLE attendance_location_checks (
        id text PRIMARY KEY NOT NULL, attendance_id text NOT NULL, action text NOT NULL,
        matched_pin_id text NOT NULL REFERENCES membership_location_pins(id),
        distance_m integer NOT NULL, accuracy_m integer NOT NULL,
        radius_m integer NOT NULL CHECK (radius_m BETWEEN 1000 AND 3000),
        policy_version integer NOT NULL, checked_at text NOT NULL
      );
      CREATE UNIQUE INDEX attendance_location_checks_action_unique ON attendance_location_checks(attendance_id, action);
      CREATE INDEX attendance_location_checks_pin_idx ON attendance_location_checks(matched_pin_id, checked_at);
      INSERT INTO classrooms VALUES ('class-a');
      INSERT INTO classroom_location_slots VALUES ('slot-a', 'class-a', 'Office', 1000, 1, '2026-12-01', '2026-12-01', NULL);
      INSERT INTO membership_location_pins VALUES ('pin-a', 'slot-a');
      INSERT INTO attendance_location_checks VALUES ('check-a', 'attendance-a', 'TIME_IN', 'pin-a', 5, 3, 1000, 1, '2026-12-01');
    `);

    const migration = await readFile(new URL("../migrations/0026_minimum_location_radius.sql", import.meta.url), "utf8");
    db.exec("BEGIN TRANSACTION;");
    db.exec(migration.replaceAll("--> statement-breakpoint", ""));
    expect(db.prepare("PRAGMA foreign_key_check").all()).toHaveLength(0);
    db.exec("COMMIT;");

    expect(db.prepare("SELECT slot_id FROM membership_location_pins WHERE id='pin-a'").get()?.slot_id).toBe("slot-a");
    expect(db.prepare("SELECT radius_m FROM attendance_location_checks WHERE id='check-a'").get()?.radius_m).toBe(1000);
    expect(db.prepare("PRAGMA foreign_key_check").all()).toHaveLength(0);
    db.exec("UPDATE classroom_location_slots SET radius_m=10 WHERE id='slot-a';");
    expect(() => db.exec("UPDATE classroom_location_slots SET radius_m=9 WHERE id='slot-a';")).toThrow();
    db.exec("INSERT INTO attendance_location_checks VALUES ('check-b', 'attendance-b', 'TIME_IN', 'pin-a', 5, 3, 10, 1, '2026-12-02');");
    expect(() => db.exec("UPDATE attendance_location_checks SET radius_m=1000 WHERE id='check-b';")).toThrow();
  } finally {
    db.close();
  }
});
