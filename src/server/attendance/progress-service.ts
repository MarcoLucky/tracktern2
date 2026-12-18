import { requireRole, type AuthenticatedActor } from "@/server/auth/session";
import { calculateClassroomAttendanceProgress, getMembershipProgress } from "./progress";

export async function getInternProgress(database: D1Database, actor: AuthenticatedActor) {
  requireRole(actor, "INTERN");
  const membership = await database.prepare(`
    SELECT m.id, c.id AS classroomId, c.name AS classroomName
    FROM classroom_memberships m
    INNER JOIN classrooms c ON c.id=m.classroom_id
    WHERE m.intern_user_id=? AND m.status='ACTIVE' AND c.status='ACTIVE' AND c.archived_at IS NULL
    ORDER BY m.joined_at DESC, m.id DESC LIMIT 1
  `).bind(actor.userId).first<{ id: string; classroomId: string; classroomName: string }>();
  const progress = membership
    ? await getMembershipProgress(database, membership.id)
    : calculateClassroomAttendanceProgress(0, 0);
  return {
    classroom: membership ? { id: membership.classroomId, name: membership.classroomName } : null,
    ...progress,
    renderedHours: (progress.renderedMinutes / 60).toFixed(2),
    remainingHours: (progress.remainingMinutes / 60).toFixed(2),
    targetHours: (progress.targetMinutes / 60).toFixed(2),
    evaluationEligible: progress.targetMinutes > 0 && progress.remainingMinutes === 0,
  };
}
