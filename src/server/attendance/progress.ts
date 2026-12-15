export type ClassroomAttendanceProgress = {
  renderedMinutes: number;
  targetMinutes: number;
  remainingMinutes: number;
  progressPercent: number;
};

export function calculateClassroomAttendanceProgress(
  renderedMinutes: number,
  targetMinutes: number | null,
): ClassroomAttendanceProgress {
  const safeRendered = Number.isSafeInteger(renderedMinutes) && renderedMinutes > 0 ? renderedMinutes : 0;
  const safeTarget = targetMinutes !== null && Number.isSafeInteger(targetMinutes) && targetMinutes > 0 ? targetMinutes : 0;
  const remainingMinutes = Math.max(0, safeTarget - safeRendered);
  return {
    renderedMinutes: safeRendered,
    targetMinutes: safeTarget,
    remainingMinutes,
    progressPercent: safeTarget > 0
      ? Math.min(100, Math.round((safeRendered / safeTarget) * 100))
      : 0,
  };
}

export const ACCEPTED_ATTENDANCE_SQL = "a.status = 'COMPLETE' AND a.time_out_at IS NOT NULL AND a.duration_minutes IS NOT NULL";

export async function getMembershipProgresses(database: D1Database, membershipIds: string[]): Promise<Map<string, ClassroomAttendanceProgress>> {
  if (membershipIds.length === 0) return new Map();
  if (membershipIds.length > 50) throw new Error("Too many memberships requested for progress.");
  const rows = await database.prepare(`
    SELECT m.id AS membershipId, c.target_minutes AS targetMinutes,
      COALESCE(SUM(CASE WHEN ${ACCEPTED_ATTENDANCE_SQL} THEN a.duration_minutes ELSE 0 END), 0) AS renderedMinutes
    FROM classroom_memberships m
    INNER JOIN classrooms c ON c.id = m.classroom_id
    LEFT JOIN attendance_records a ON a.membership_id = m.id AND a.intern_user_id = m.intern_user_id
    WHERE m.id IN (${membershipIds.map(() => "?").join(",")})
    GROUP BY m.id, c.target_minutes
  `).bind(...membershipIds).all<{ membershipId: string; targetMinutes: number | null; renderedMinutes: number }>();
  return new Map(rows.results.map((row) => [row.membershipId,
    calculateClassroomAttendanceProgress(Number(row.renderedMinutes), row.targetMinutes)]));
}

export async function getMembershipProgress(database: D1Database, membershipId: string): Promise<ClassroomAttendanceProgress> {
  const row = (await getMembershipProgresses(database, [membershipId])).get(membershipId);
  if (!row) throw new Error("The membership does not exist.");
  return row;
}
