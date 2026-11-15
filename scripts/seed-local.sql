INSERT OR IGNORE INTO users (
  id, first_name, last_name, email, normalized_email, password_hash, role,
  email_verified_at, status, created_at, updated_at
) VALUES
  ('seed-intern-0001', 'Sample', 'Intern', 'intern@example.invalid', 'intern@example.invalid', NULL, 'INTERN', NULL, 'DISABLED', '2026-01-05T00:00:00.000Z', '2026-01-05T00:00:00.000Z'),
  ('seed-instructor-0001', 'Sample', 'Instructor', 'instructor@example.invalid', 'instructor@example.invalid', NULL, 'INSTRUCTOR', NULL, 'DISABLED', '2026-01-05T00:00:00.000Z', '2026-01-05T00:00:00.000Z');

INSERT OR IGNORE INTO intern_profiles (user_id, intern_code)
VALUES ('seed-intern-0001', '00001');

INSERT OR IGNORE INTO instructor_profiles (user_id)
VALUES ('seed-instructor-0001');

INSERT OR IGNORE INTO classrooms (
  id, instructor_user_id, name, target_minutes, semester, academic_year,
  invite_code, status, created_at, updated_at, archived_at
) VALUES (
  'seed-classroom-0001', 'seed-instructor-0001', 'Sample Archived Classroom',
  6000, 'First Semester', '2025-2026', 'SEED01', 'ARCHIVED',
  '2026-01-05T00:00:00.000Z', '2026-01-05T00:00:00.000Z', '2026-01-05T00:00:00.000Z'
);

INSERT OR IGNORE INTO classroom_memberships (
  id, classroom_id, intern_user_id, status, joined_at, ended_at
) VALUES (
  'seed-membership-0001', 'seed-classroom-0001', 'seed-intern-0001',
  'COMPLETED', '2026-01-05T00:00:00.000Z', '2026-01-05T00:00:00.000Z'
);

INSERT OR IGNORE INTO attendance_records (
  id, membership_id, intern_user_id, attendance_date, time_in_at, time_out_at,
  duration_minutes, timezone, status, source, created_at, updated_at
) VALUES (
  'seed-attendance-0001', 'seed-membership-0001', 'seed-intern-0001',
  '2026-01-05', '2026-01-05T00:00:00.000Z', '2026-01-05T08:00:00.000Z',
  480, 'Asia/Manila', 'COMPLETE', 'LOCAL_SEED',
  '2026-01-05T00:00:00.000Z', '2026-01-05T08:00:00.000Z'
);
