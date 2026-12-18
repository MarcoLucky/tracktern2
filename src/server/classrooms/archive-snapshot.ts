export const INSERT_CLASSROOM_ARCHIVE_SNAPSHOTS = `
  INSERT INTO classroom_archive_snapshots (
    membership_id, classroom_id, detail_json, attendance_json, announcements_json,
    requirements_json, accomplishments_json, target_minutes, rendered_minutes, archived_at
  )
  SELECT m.id, c.id,
    json_object(
      'id', c.id, 'name', c.name, 'course', c.course, 'targetMinutes', c.target_minutes,
      'semester', c.semester, 'academicYear', c.academic_year,
      'classroomStatus', 'ARCHIVED', 'membershipStatus', m.status,
      'joinedAt', m.joined_at, 'endedAt', m.ended_at,
      'instructorFirstName', u.first_name, 'instructorLastName', u.last_name,
      'instructorEmail', u.email,
      'image', json((SELECT json_object('id', f.id, 'originalName', f.original_name,
        'mimeType', f.mime_type, 'sizeBytes', f.size_bytes, 'category', f.category,
        'scanStatus', f.scan_status, 'createdAt', f.created_at)
        FROM file_assets f WHERE f.id=c.image_file_id))
    ),
    COALESCE((SELECT json_group_array(json_object(
      'id', a.id, 'attendanceDate', a.attendance_date,
      'timeInAt', a.time_in_at, 'timeOutAt', a.time_out_at,
      'renderedMinutes', CASE WHEN a.status='COMPLETE' THEN a.duration_minutes ELSE NULL END,
      'timezone', a.timezone, 'status', a.status,
      'correctionStatus', COALESCE((SELECT r.status FROM dtr_correction_requests r
        WHERE r.attendance_id=a.id ORDER BY r.created_at DESC, r.rowid DESC LIMIT 1), 'NONE')
    )) FROM attendance_records a WHERE a.membership_id=m.id AND a.intern_user_id=m.intern_user_id), '[]'),
    COALESCE((SELECT json_group_array(json_object(
      'title', a.title, 'body', a.body, 'status', a.status, 'date', a.published_at,
      'attachments', json((SELECT json_group_array(json_object('id', f.id, 'name', f.original_name))
        FROM announcement_files af INNER JOIN file_assets f ON f.id=af.file_id WHERE af.announcement_id=a.id))
    )) FROM announcements a WHERE a.classroom_id=c.id AND a.published_at IS NOT NULL), '[]'),
    COALESCE((SELECT json_group_array(json_object(
      'title', r.title, 'body', r.instructions, 'status', r.status, 'date', r.deadline_at,
      'submissionStatus', (SELECT s.status FROM requirement_submissions s
        WHERE s.requirement_id=r.id AND s.membership_id=m.id ORDER BY s.version_no DESC LIMIT 1),
      'template', json((SELECT json_object('id', f.id, 'name', f.original_name)
        FROM file_assets f WHERE f.id=r.template_file_id))
    )) FROM requirements r WHERE r.classroom_id=c.id), '[]'),
    json_object(
      'daily', COALESCE((SELECT json_group_array(json_object(
        'title', d.title, 'body', d.activities, 'status', d.status, 'date', a.attendance_date,
        'feedback', d.feedback,
        'attachments', json((SELECT json_group_array(json_object('id', f.id, 'name', f.original_name))
          FROM daily_report_version_files vf INNER JOIN file_assets f ON f.id=vf.file_id
          WHERE vf.daily_report_id=d.id AND vf.version_no=d.version_no))
      )) FROM daily_accomplishment_reports d
      INNER JOIN attendance_records a ON a.id=d.attendance_id AND a.membership_id=d.membership_id
      WHERE d.membership_id=m.id), '[]'),
      'weekly', COALESCE((SELECT json_group_array(json_object(
        'title', 'Weekly report', 'body', w.week_start || ' to ' || w.week_end,
        'status', w.status, 'date', w.week_start, 'feedback', w.feedback,
        'file', json((SELECT json_object('id', f.id, 'name', f.original_name)
          FROM file_assets f WHERE f.id=w.generated_file_id))
      )) FROM weekly_accomplishment_reports w WHERE w.membership_id=m.id), '[]')
    ),
    c.target_minutes,
    COALESCE((SELECT SUM(a.duration_minutes) FROM attendance_records a
      WHERE a.membership_id=m.id AND a.intern_user_id=m.intern_user_id
        AND a.status='COMPLETE' AND a.time_out_at IS NOT NULL AND a.duration_minutes IS NOT NULL), 0),
    ?
  FROM classroom_memberships m
  INNER JOIN classrooms c ON c.id=m.classroom_id
  INNER JOIN users u ON u.id=c.instructor_user_id
  WHERE c.id=? AND c.instructor_user_id=? AND c.status='ACTIVE' AND c.archived_at IS NULL
`;

export type ArchiveSnapshot = {
  detail_json: string;
  attendance_json: string;
  announcements_json: string;
  requirements_json: string;
  accomplishments_json: string;
  target_minutes: number;
  rendered_minutes: number;
  archived_at: string;
};

export async function getInternArchiveSnapshot(database: D1Database, internUserId: string, classroomId: string): Promise<ArchiveSnapshot | null> {
  return database.prepare(`SELECT s.detail_json, s.attendance_json, s.announcements_json,
    s.requirements_json, s.accomplishments_json, s.target_minutes, s.rendered_minutes, s.archived_at
    FROM classroom_archive_snapshots s
    INNER JOIN classroom_memberships m ON m.id=s.membership_id AND m.classroom_id=s.classroom_id
    INNER JOIN classrooms c ON c.id=s.classroom_id
    WHERE m.intern_user_id=? AND c.id=? AND c.status='ARCHIVED' LIMIT 1`)
    .bind(internUserId, classroomId).first<ArchiveSnapshot>();
}
