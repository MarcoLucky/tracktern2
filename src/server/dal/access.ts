import { and, eq } from "drizzle-orm";
import { classroomMemberships, classrooms } from "@/db/schema";
import { createDatabase } from "@/lib/db";
import { RequestError } from "@/server/http";
import { requireRole, type AuthenticatedActor } from "@/server/auth/session";

export async function requireInstructorClassroom(
  databaseBinding: D1Database,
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
  databaseBinding: D1Database,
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
  databaseBinding: D1Database,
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
