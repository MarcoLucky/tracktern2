import { and, eq } from "drizzle-orm";
import { classroomMemberships, classrooms } from "@/db/schema";
import { createDatabase, type D1QueryBinding } from "@/lib/db";
import { RequestError } from "@/server/http";
import { requireRole, type AuthenticatedActor } from "@/server/auth/session";

export type ClassroomInstructorAccess = "OWNER" | "VIEW_ONLY" | "EDIT";

export async function requireInstructorClassroomAccess(
  databaseBinding: D1QueryBinding,
  actor: AuthenticatedActor,
  classroomId: string,
  level: "VIEW" | "REVIEW" = "VIEW",
): Promise<ClassroomInstructorAccess> {
  requireRole(actor, "INSTRUCTOR");
  const result = await databaseBinding.prepare(`
    SELECT CASE WHEN c.instructor_user_id = ? THEN 'OWNER' ELSE ci.permission END AS permission
    FROM classrooms c
    LEFT JOIN classroom_instructors ci ON ci.classroom_id = c.id AND ci.instructor_user_id = ? AND ci.status = 'ACCEPTED'
    WHERE c.id = ? AND (c.instructor_user_id = ? OR ci.instructor_user_id = ?)
    LIMIT 1
  `).bind(actor.userId, actor.userId, classroomId, actor.userId, actor.userId)
    .first<{ permission: ClassroomInstructorAccess | null }>();
  const permission = result?.permission;
  if (!permission || (level === "REVIEW" && permission === "VIEW_ONLY")) {
    throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  }
  return permission;
}

export async function requireInstructorClassroomOwner(
  databaseBinding: D1QueryBinding,
  actor: AuthenticatedActor,
  classroomId: string,
) {
  requireRole(actor, "INSTRUCTOR");
  const [classroom] = await createDatabase(databaseBinding)
    .select({ id: classrooms.id, instructorUserId: classrooms.instructorUserId })
    .from(classrooms)
    .where(and(eq(classrooms.id, classroomId), eq(classrooms.instructorUserId, actor.userId)))
    .limit(1);
  if (!classroom) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  return classroom;
}

export async function requireInstructorClassroomManager(
  databaseBinding: D1QueryBinding,
  actor: AuthenticatedActor,
  classroomId: string,
) {
  return requireInstructorClassroomAccess(databaseBinding, actor, classroomId, "REVIEW");
}

export async function requireInstructorClassroom(
  databaseBinding: D1QueryBinding,
  actor: AuthenticatedActor,
  classroomId: string,
) {
  requireRole(actor, "INSTRUCTOR");
  const [classroom] = await createDatabase(databaseBinding)
    .select({ id: classrooms.id, instructorUserId: classrooms.instructorUserId })
    .from(classrooms)
    .where(and(eq(classrooms.id, classroomId), eq(classrooms.instructorUserId, actor.userId)))
    .limit(1);
  if (!classroom) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  return classroom;
}

export async function requireInternMembership(
  databaseBinding: D1QueryBinding,
  actor: AuthenticatedActor,
  membershipId: string,
) {
  requireRole(actor, "INTERN");
  const [membership] = await createDatabase(databaseBinding)
    .select({ id: classroomMemberships.id, classroomId: classroomMemberships.classroomId })
    .from(classroomMemberships)
    .where(and(
      eq(classroomMemberships.id, membershipId),
      eq(classroomMemberships.internUserId, actor.userId),
    ))
    .limit(1);
  if (!membership) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  return membership;
}

export async function requireInstructorMembership(
  databaseBinding: D1QueryBinding,
  actor: AuthenticatedActor,
  membershipId: string,
) {
  requireRole(actor, "INSTRUCTOR");
  const [membership] = await createDatabase(databaseBinding)
    .select({ id: classroomMemberships.id, classroomId: classrooms.id })
    .from(classroomMemberships)
    .innerJoin(classrooms, eq(classrooms.id, classroomMemberships.classroomId))
    .where(and(
      eq(classroomMemberships.id, membershipId),
      eq(classrooms.instructorUserId, actor.userId),
    ))
    .limit(1);
  if (!membership) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  return membership;
}
