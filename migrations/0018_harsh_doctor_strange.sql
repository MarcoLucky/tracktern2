ALTER TABLE `classrooms`
ADD COLUMN `daily_report_unsubmit_hours` integer NOT NULL DEFAULT 24
CHECK(typeof(`daily_report_unsubmit_hours`) = 'integer' AND `daily_report_unsubmit_hours` BETWEEN 0 AND 720);
