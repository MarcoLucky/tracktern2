ALTER TABLE `classroom_memberships`
ADD COLUMN `weekend_attendance_enabled` integer NOT NULL DEFAULT 0
CHECK (`weekend_attendance_enabled` IN (0, 1));
