import { RequestError } from "@/server/http";

export type InternReportMembership = {
  id: string;
  classroomId: string;
  classroomName: string;
  instructorUserId: string;
  internUserId: string;
  internFirstName: string;
  internLastName: string;
  internCode: string;
  companyName: string | null;
  instructorFirstName: string;
  instructorLastName: string;
  autoSubmitEnabled: number;
  dueDay: number;
  classroomStatus: string;
};

export async function getInternReportMembership(
  database: D1Database,
  internUserId: string,
  activeOnly: boolean,
): Promise<InternReportMembership> {
  const row = await database.prepare(`
    SELECT cm.id, cm.classroom_id AS classroomId, c.name AS classroomName,
      c.instructor_user_id AS instructorUserId, cm.intern_user_id AS internUserId,
      iu.first_name AS internFirstName, iu.last_name AS internLastName,
      ip.intern_code AS internCode, ip.company_name AS companyName,
      tu.first_name AS instructorFirstName, tu.last_name AS instructorLastName,
      cm.weekly_auto_submit_enabled AS autoSubmitEnabled,
      c.weekly_report_due_day AS dueDay, c.status AS classroomStatus
    FROM classroom_memberships cm
    INNER JOIN classrooms c ON c.id = cm.classroom_id
    INNER JOIN users iu ON iu.id = cm.intern_user_id
    INNER JOIN intern_profiles ip ON ip.user_id = cm.intern_user_id
    INNER JOIN users tu ON tu.id = c.instructor_user_id
    WHERE cm.intern_user_id = ? ${activeOnly ? "AND cm.status = 'ACTIVE' AND c.status = 'ACTIVE' AND c.archived_at IS NULL" : ""}
    ORDER BY cm.joined_at DESC, cm.id DESC
    LIMIT 1
  `).bind(internUserId).first<InternReportMembership>();
  if (!row) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  return row;
}
