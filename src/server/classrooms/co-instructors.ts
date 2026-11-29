import { RequestError } from "@/server/http";
import { requireRole, type AuthenticatedActor } from "@/server/auth/session";

function makeId(): string { return crypto.randomUUID(); }

export type ClassroomInstructorPermission = "VIEW_ONLY" | "EDIT";

async function requireClassroomOwner(database: D1Database, classroomId: string, actorUserId: string) {
  const owner = await database.prepare(`
    SELECT id FROM classrooms WHERE id = ? AND instructor_user_id = ? LIMIT 1
  `).bind(classroomId, actorUserId).first<{ id: string }>();
  if (!owner) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
}

export async function listClassroomInstructors(database: D1Database, classroomId: string, actorUserId: string) {
  await requireClassroomOwner(database, classroomId, actorUserId);
  const result = await database.prepare(`
    SELECT ci.id, ci.instructor_user_id AS instructorUserId,
      u.first_name AS firstName, u.last_name AS lastName, u.email,
      ci.permission, ci.status, ci.created_at AS createdAt, ci.updated_at AS updatedAt
    FROM classroom_instructors ci
    INNER JOIN users u ON u.id = ci.instructor_user_id
    WHERE ci.classroom_id = ? AND u.role = 'INSTRUCTOR'
    ORDER BY u.last_name COLLATE NOCASE, u.first_name COLLATE NOCASE, ci.created_at
  `).bind(classroomId).all<{
    id: string; instructorUserId: string; firstName: string; lastName: string; email: string;
    permission: ClassroomInstructorPermission; status: "PENDING" | "ACCEPTED"; createdAt: string; updatedAt: string;
  }>();
  return result.results;
}

export async function addClassroomInstructor(
  database: D1Database,
  classroomId: string,
  actorUserId: string,
  email: string,
  permission: ClassroomInstructorPermission,
  now = new Date().toISOString(),
) {
  await requireClassroomOwner(database, classroomId, actorUserId);
  const instructor = await database.prepare(`
    SELECT u.id, u.first_name AS firstName, u.last_name AS lastName, u.email
    FROM users u INNER JOIN instructor_profiles p ON p.user_id = u.id
    WHERE u.normalized_email = ? AND u.role = 'INSTRUCTOR' AND u.status = 'ACTIVE'
    LIMIT 1
  `).bind(email.trim().toLowerCase()).first<{
    id: string; firstName: string; lastName: string; email: string;
  }>();
  if (!instructor) throw new RequestError(404, "INSTRUCTOR_NOT_FOUND", "No active Instructor account was found for that email.");
  if (instructor.id === actorUserId) throw new RequestError(409, "OWNER_ASSIGNMENT_INVALID", "The classroom owner cannot be added as a Co-Instructor.");
  const existing = await database.prepare(`
    SELECT id FROM classroom_instructors WHERE classroom_id = ? AND instructor_user_id = ? LIMIT 1
  `).bind(classroomId, instructor.id).first<{ id: string }>();
  if (existing) throw new RequestError(409, "INSTRUCTOR_ALREADY_ASSIGNED", "This Instructor already has access to the classroom.");

  const id = makeId();
  const statements = [
    database.prepare(`INSERT INTO classroom_instructors
      (id, classroom_id, instructor_user_id, permission, status, added_by_user_id, created_at, updated_at)
      SELECT ?, ?, ?, ?, 'PENDING', ?, ?, ? WHERE EXISTS (
        SELECT 1 FROM classrooms WHERE id = ? AND instructor_user_id = ?
      )`).bind(id, classroomId, instructor.id, permission, actorUserId, now, now, classroomId, actorUserId),
    database.prepare(`INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, created_at)
      SELECT ?, ?, 'CLASSROOM_INSTRUCTOR_ADDED', 'CLASSROOM', ?, ?, ?
      WHERE EXISTS (SELECT 1 FROM classroom_instructors WHERE id = ? AND classroom_id = ? AND instructor_user_id = ?)`)
      .bind(makeId(), actorUserId, classroomId, JSON.stringify({ assignmentId: id, instructorUserId: instructor.id, permission }), now, id, classroomId, instructor.id),
  ];
  let result: D1Result[];
  try {
    result = await database.batch(statements);
  } catch (error) {
    if (error instanceof Error && error.message.includes("classroom_instructors.classroom_id, classroom_instructors.instructor_user_id")) {
      throw new RequestError(409, "INSTRUCTOR_ALREADY_ASSIGNED", "This Instructor already has access to the classroom.");
    }
    throw error;
  }
  if (result[0]?.meta.changes !== 1) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  return { id, instructorUserId: instructor.id, firstName: instructor.firstName, lastName: instructor.lastName, email: instructor.email, permission, status: "PENDING" as const, createdAt: now, updatedAt: now };
}

export async function updateClassroomInstructorPermission(
  database: D1Database,
  classroomId: string,
  assignmentId: string,
  actorUserId: string,
  permission: ClassroomInstructorPermission,
  now = new Date().toISOString(),
) {
  await requireClassroomOwner(database, classroomId, actorUserId);
  const assignment = await database.prepare(`SELECT id, instructor_user_id AS instructorUserId, permission, status
    FROM classroom_instructors WHERE id = ? AND classroom_id = ? LIMIT 1`)
    .bind(assignmentId, classroomId).first<{ id: string; instructorUserId: string; permission: ClassroomInstructorPermission; status: "PENDING" | "ACCEPTED" }>();
  if (!assignment) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  if (assignment.instructorUserId === actorUserId) throw new RequestError(409, "OWNER_ASSIGNMENT_IMMUTABLE", "The classroom owner cannot modify their own access.");
  if (assignment.permission === permission) return { ...assignment, permission };
  const update = database.prepare(`UPDATE classroom_instructors SET permission = ?, updated_at = ?
    WHERE id = ? AND classroom_id = ? AND EXISTS (
      SELECT 1 FROM classrooms c WHERE c.id = ? AND c.instructor_user_id = ?
    )`).bind(permission, now, assignmentId, classroomId, classroomId, actorUserId);
  const audit = database.prepare(`INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, created_at)
    SELECT ?, ?, 'CLASSROOM_INSTRUCTOR_PERMISSION_CHANGED', 'CLASSROOM', ?, ?, ?
    WHERE EXISTS (SELECT 1 FROM classroom_instructors WHERE id = ? AND classroom_id = ? AND permission = ?)`)
    .bind(makeId(), actorUserId, classroomId, JSON.stringify({ assignmentId, instructorUserId: assignment.instructorUserId, from: assignment.permission, to: permission }), now, assignmentId, classroomId, permission);
  const result = await database.batch([update, audit]);
  if (result[0]?.meta.changes !== 1) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  return { ...assignment, permission, updatedAt: now };
}

export async function removeClassroomInstructor(database: D1Database, classroomId: string, assignmentId: string, actorUserId: string, now = new Date().toISOString()) {
  await requireClassroomOwner(database, classroomId, actorUserId);
  const assignment = await database.prepare(`SELECT id, instructor_user_id AS instructorUserId, permission, status
    FROM classroom_instructors WHERE id = ? AND classroom_id = ? LIMIT 1`)
    .bind(assignmentId, classroomId).first<{ id: string; instructorUserId: string; permission: ClassroomInstructorPermission; status: "PENDING" | "ACCEPTED" }>();
  if (!assignment) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  if (assignment.instructorUserId === actorUserId) throw new RequestError(409, "OWNER_ASSIGNMENT_IMMUTABLE", "The classroom owner cannot remove their own access.");
  const audit = database.prepare(`INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, created_at)
    SELECT ?, ?, 'CLASSROOM_INSTRUCTOR_REMOVED', 'CLASSROOM', ?, ?, ?
    WHERE EXISTS (SELECT 1 FROM classroom_instructors WHERE id = ? AND classroom_id = ?)`)
    .bind(makeId(), actorUserId, classroomId, JSON.stringify({ assignmentId, instructorUserId: assignment.instructorUserId, permission: assignment.permission }), now, assignmentId, classroomId);
  const remove = database.prepare(`DELETE FROM classroom_instructors WHERE id = ? AND classroom_id = ?
    AND instructor_user_id <> ? AND EXISTS (
      SELECT 1 FROM classrooms c WHERE c.id = ? AND c.instructor_user_id = ?
    )`).bind(assignmentId, classroomId, actorUserId, classroomId, actorUserId);
  const result = await database.batch([audit, remove]);
  if (result[1]?.meta.changes !== 1) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  return { id: assignmentId, removed: true };
}

export async function respondToClassroomInstructorInvitation(
  database: D1Database,
  classroomId: string,
  assignmentId: string,
  actor: AuthenticatedActor,
  decision: "ACCEPT" | "REJECT",
  now = new Date().toISOString(),
) {
  requireRole(actor, "INSTRUCTOR");
  const actorUserId = actor.userId;
  const assignment = await database.prepare(`
    SELECT ci.id, ci.instructor_user_id AS instructorUserId, ci.status, c.id AS classroomId
    FROM classroom_instructors ci INNER JOIN classrooms c ON c.id = ci.classroom_id
    WHERE ci.id = ? AND ci.classroom_id = ? AND ci.instructor_user_id = ? AND ci.status = 'PENDING'
    LIMIT 1
  `).bind(assignmentId, classroomId, actorUserId).first<{ id: string; instructorUserId: string; status: string; classroomId: string }>();
  if (!assignment) throw new RequestError(404, "INVITATION_NOT_FOUND", "The pending classroom invitation was not found.");
  const auditAction = decision === "ACCEPT" ? "CLASSROOM_INSTRUCTOR_INVITATION_ACCEPTED" : "CLASSROOM_INSTRUCTOR_INVITATION_REJECTED";
  const statements = decision === "ACCEPT" ? [
    database.prepare(`UPDATE classroom_instructors SET status = 'ACCEPTED', updated_at = ?
      WHERE id = ? AND instructor_user_id = ? AND status = 'PENDING'`).bind(now, assignmentId, actorUserId),
    database.prepare(`INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, created_at)
      SELECT ?, ?, ?, 'CLASSROOM', ?, ?, ?
      WHERE EXISTS (SELECT 1 FROM classroom_instructors WHERE id = ? AND status = 'ACCEPTED' AND updated_at = ?)`)
      .bind(makeId(), actorUserId, auditAction, classroomId, JSON.stringify({ assignmentId, decision }), now, assignmentId, now),
  ] : [
    database.prepare(`INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, created_at)
      SELECT ?, ?, ?, 'CLASSROOM', ?, ?, ?
      WHERE EXISTS (SELECT 1 FROM classroom_instructors WHERE id = ? AND instructor_user_id = ? AND status = 'PENDING')`)
      .bind(makeId(), actorUserId, auditAction, classroomId, JSON.stringify({ assignmentId, decision }), now, assignmentId, actorUserId),
    database.prepare(`DELETE FROM classroom_instructors WHERE id = ? AND instructor_user_id = ? AND status = 'PENDING'`)
      .bind(assignmentId, actorUserId),
  ];
  const result = await database.batch(statements);
  const changed = decision === "ACCEPT" ? result[0]?.meta.changes === 1 : result[1]?.meta.changes === 1;
  if (!changed) throw new RequestError(409, "INVITATION_ALREADY_RESPONDED", "This invitation has already been handled.");
  return { classroomId, assignmentId, status: decision === "ACCEPT" ? "ACCEPTED" : "REJECTED" };
}
