CREATE TABLE classroom_instructors (
  id text PRIMARY KEY NOT NULL,
  classroom_id text NOT NULL REFERENCES classrooms(id),
  instructor_user_id text NOT NULL REFERENCES users(id),
  permission text NOT NULL CHECK (permission IN ('VIEW_ONLY', 'EDIT')),
  added_by_user_id text NOT NULL REFERENCES users(id),
  created_at text NOT NULL,
  updated_at text NOT NULL,
  UNIQUE (classroom_id, instructor_user_id)
);
--> statement-breakpoint
CREATE INDEX classroom_instructors_user_class_idx ON classroom_instructors(instructor_user_id, classroom_id);
