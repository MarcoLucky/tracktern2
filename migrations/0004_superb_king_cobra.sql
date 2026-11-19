ALTER TABLE `classrooms` ADD `visibility` text DEFAULT 'PRIVATE' NOT NULL CONSTRAINT `classrooms_visibility_check` CHECK (`visibility` IN ('PUBLIC', 'PRIVATE'));
