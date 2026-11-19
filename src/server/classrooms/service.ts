import { and, desc, eq } from "drizzle-orm";
import { classroomMemberships, classrooms, internProfiles, users } from "@/db/schema";
import { createDatabase } from "@/lib/db";
import { RequestError } from "@/server/http";
import { requireRole, type AuthenticatedActor } from "@/server/auth/session";

const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const INVITE_CODE_LENGTH = 8;
const INVITE_CODE_ATTEMPTS = 5;

export type CreateClassroomInput = {
  name: string;
  targetMinutes: number;
  semester: string;
  academicYear: string;
  description?: string;
};

function makeInviteCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(INVITE_CODE_LENGTH));
  return Array.from(bytes, (byte) => INVITE_ALPHABET[byte % INVITE_ALPHABET.length]).join("");
}

function makeId(): string {
  return crypto.randomUUID();
}

export async function listInstructorClassrooms(databaseBinding: D1Database, actor: AuthenticatedActor) {
  requireRole(actor, "INSTRUCTOR");
  return createDatabase(databaseBinding)
    .select({
      id: classrooms.id,
      name: classrooms.name,
      description: classrooms.description,
      targetMinutes: classrooms.targetMinutes,
      semester: classrooms.semester,
      academicYear: classrooms.academicYear,
      inviteCode: classrooms.inviteCode,
      status: classrooms.status,
      archivedAt: classrooms.archivedAt,
      createdAt: classrooms.createdAt,
    })
    .from(classrooms)
    .where(eq(classrooms.instructorUserId, actor.userId))
    .orderBy(desc(classrooms.createdAt))
    .then((rows) => rows.map(({ archivedAt, ...classroom }) => ({
      ...classroom,
      inviteCode: classroom.status === "ACTIVE" && !archivedAt ? classroom.inviteCode : null,
    })));
}

export async function createInstructorClassroom(
  databaseBinding: D1Database,
  actor: AuthenticatedActor,
  input: CreateClassroomInput,
) {
  requireRole(actor, "INSTRUCTOR");
  const now = new Date().toISOString();

  for (let attempt = 0; attempt < INVITE_CODE_ATTEMPTS; attempt += 1) {
    const id = makeId();
    const inviteCode = makeInviteCode();
    const [inserted] = await databaseBinding.batch([
      databaseBinding.prepare(`
        INSERT INTO classrooms (
          id, instructor_user_id, name, description, target_minutes, semester,
          academic_year, invite_code, status, created_at, updated_at, archived_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, NULL)
        ON CONFLICT(invite_code) DO NOTHING
      `).bind(
        id,
        actor.userId,
        input.name,
        input.description?.trim() || null,
        input.targetMinutes,
        input.semester,
        input.academicYear,
        inviteCode,
        now,
        now,
      ),
      databaseBinding.prepare(`
        INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
        SELECT ?, ?, 'CLASSROOM_CREATED', 'CLASSROOM', ?, ?, NULL, ?
        WHERE EXISTS (SELECT 1 FROM classrooms WHERE id = ?)
      `).bind(
        makeId(),
        actor.userId,
        id,
        JSON.stringify({ name: input.name, semester: input.semester, academicYear: input.academicYear }),
        now,
        id,
      ),
    ]);

    if (inserted.meta.changes === 1) {
      return {
        id,
        name: input.name,
        description: input.description?.trim() || null,
        targetMinutes: input.targetMinutes,
        semester: input.semester,
        academicYear: input.academicYear,
        inviteCode,
        status: "ACTIVE" as const,
        createdAt: now,
      };
    }
  }

  throw new RequestError(503, "INVITE_CODE_UNAVAILABLE", "A classroom code could not be generated. Please try again.");
}

export async function listInternClassrooms(databaseBinding: D1Database, actor: AuthenticatedActor) {
  requireRole(actor, "INTERN");
  return createDatabase(databaseBinding)
    .select({
      id: classrooms.id,
      name: classrooms.name,
      description: classrooms.description,
      targetMinutes: classrooms.targetMinutes,
      semester: classrooms.semester,
      academicYear: classrooms.academicYear,
      classroomStatus: classrooms.status,
      membershipStatus: classroomMemberships.status,
      joinedAt: classroomMemberships.joinedAt,
      endedAt: classroomMemberships.endedAt,
      instructorFirstName: users.firstName,
      instructorLastName: users.lastName,
    })
    .from(classroomMemberships)
    .innerJoin(classrooms, eq(classrooms.id, classroomMemberships.classroomId))
    .innerJoin(users, eq(users.id, classrooms.instructorUserId))
    .where(eq(classroomMemberships.internUserId, actor.userId))
    .orderBy(desc(classroomMemberships.joinedAt));
}

export async function getInternClassroomView(
  databaseBinding: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
) {
  requireRole(actor, "INTERN");
  const [classroom] = await createDatabase(databaseBinding)
    .select({
      id: classrooms.id,
      name: classrooms.name,
      description: classrooms.description,
      targetMinutes: classrooms.targetMinutes,
      semester: classrooms.semester,
      academicYear: classrooms.academicYear,
      classroomStatus: classrooms.status,
      membershipStatus: classroomMemberships.status,
      joinedAt: classroomMemberships.joinedAt,
      endedAt: classroomMemberships.endedAt,
      instructorFirstName: users.firstName,
      instructorLastName: users.lastName,
    })
    .from(classroomMemberships)
    .innerJoin(classrooms, eq(classrooms.id, classroomMemberships.classroomId))
    .innerJoin(users, eq(users.id, classrooms.instructorUserId))
    .where(and(
      eq(classrooms.id, classroomId),
      eq(classroomMemberships.internUserId, actor.userId),
    ))
    .limit(1);
  if (!classroom) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  return classroom;
}

export async function joinClassroomByCode(
  databaseBinding: D1Database,
  actor: AuthenticatedActor,
  rawCode: string,
) {
  requireRole(actor, "INTERN");
  const code = rawCode.trim().toUpperCase();
  const membershipId = makeId();
  const joinedAt = new Date().toISOString();
  const [inserted] = await databaseBinding.batch([
    databaseBinding.prepare(`
      INSERT INTO classroom_memberships (id, classroom_id, intern_user_id, status, joined_at, ended_at)
      SELECT ?, classrooms.id, ?, 'ACTIVE', ?, NULL
      FROM classrooms
      WHERE classrooms.invite_code = ?
        AND classrooms.status = 'ACTIVE'
        AND classrooms.archived_at IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM classroom_memberships
          WHERE classroom_memberships.intern_user_id = ? AND classroom_memberships.status = 'ACTIVE'
        )
      ON CONFLICT DO NOTHING
    `).bind(membershipId, actor.userId, joinedAt, code, actor.userId),
  ]);

  if (inserted.meta.changes === 1) {
    return { membershipId, classroomId: await getClassroomId(databaseBinding, code), joinedAt };
  }

  const [classroom] = await createDatabase(databaseBinding)
    .select({ id: classrooms.id, status: classrooms.status, archivedAt: classrooms.archivedAt })
    .from(classrooms)
    .where(eq(classrooms.inviteCode, code))
    .limit(1);
  if (!classroom) throw new RequestError(404, "INVALID_INVITE_CODE", "That classroom code was not found. Check the code with your Instructor.");
  if (classroom.status !== "ACTIVE" || classroom.archivedAt) {
    throw new RequestError(410, "CLASSROOM_CLOSED", "This classroom is closed. Ask the Instructor for an active classroom code.");
  }

  const [existing] = await createDatabase(databaseBinding)
    .select({ status: classroomMemberships.status })
    .from(classroomMemberships)
    .where(and(
      eq(classroomMemberships.classroomId, classroom.id),
      eq(classroomMemberships.internUserId, actor.userId),
    ))
    .limit(1);
  if (existing) throw new RequestError(409, "ALREADY_JOINED", "You already have a membership record for this classroom.");

  const [active] = await createDatabase(databaseBinding)
    .select({ id: classroomMemberships.id })
    .from(classroomMemberships)
    .where(and(
      eq(classroomMemberships.internUserId, actor.userId),
      eq(classroomMemberships.status, "ACTIVE"),
    ))
    .limit(1);
  if (active) {
    throw new RequestError(409, "ACTIVE_CLASSROOM_EXISTS", "You are already enrolled in another classroom. Ask that classroom's Instructor to end your membership before joining this one.");
  }

  throw new RequestError(409, "CLASSROOM_JOIN_CONFLICT", "This classroom could not be joined. Refresh and try again.");
}

async function getClassroomId(databaseBinding: D1Database, code: string): Promise<string> {
  const result = await databaseBinding.prepare("SELECT id FROM classrooms WHERE invite_code = ? LIMIT 1")
    .bind(code)
    .first<{ id: string }>();
  if (!result) throw new RequestError(409, "CLASSROOM_JOIN_CONFLICT", "This classroom could not be joined. Refresh and try again.");
  return result.id;
}

export async function getInstructorClassroomRoster(
  databaseBinding: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
) {
  requireRole(actor, "INSTRUCTOR");
  const [classroom] = await createDatabase(databaseBinding)
    .select({ id: classrooms.id, instructorUserId: classrooms.instructorUserId })
    .from(classrooms)
    .where(and(
      eq(classrooms.id, classroomId),
      eq(classrooms.instructorUserId, actor.userId),
    ))
    .limit(1);
  if (!classroom) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");

  const interns = await createDatabase(databaseBinding)
    .select({
      membershipId: classroomMemberships.id,
      status: classroomMemberships.status,
      joinedAt: classroomMemberships.joinedAt,
      endedAt: classroomMemberships.endedAt,
      firstName: users.firstName,
      lastName: users.lastName,
      internCode: internProfiles.internCode,
    })
    .from(classroomMemberships)
    .innerJoin(internProfiles, eq(internProfiles.userId, classroomMemberships.internUserId))
    .innerJoin(users, eq(users.id, classroomMemberships.internUserId))
    .where(eq(classroomMemberships.classroomId, classroomId))
    .orderBy(desc(classroomMemberships.joinedAt));

  return { classroomId, interns };
}

export async function endInstructorMembership(
  databaseBinding: D1Database,
  actor: AuthenticatedActor,
  classroomId: string,
  membershipId: string,
) {
  requireRole(actor, "INSTRUCTOR");
  const [classroom] = await createDatabase(databaseBinding)
    .select({ id: classrooms.id })
    .from(classrooms)
    .where(and(
      eq(classrooms.id, classroomId),
      eq(classrooms.instructorUserId, actor.userId),
    ))
    .limit(1);
  if (!classroom) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");

  const endedAt = new Date().toISOString();
  const updated = await databaseBinding.prepare(`
    UPDATE classroom_memberships
    SET status = 'LEFT', ended_at = ?
    WHERE id = ? AND classroom_id = ? AND status = 'ACTIVE'
  `).bind(endedAt, membershipId, classroomId).run();
  if (updated.meta.changes === 1) return { membershipId, status: "LEFT" as const, endedAt };

  const [membership] = await createDatabase(databaseBinding)
    .select({ status: classroomMemberships.status })
    .from(classroomMemberships)
    .where(and(
      eq(classroomMemberships.id, membershipId),
      eq(classroomMemberships.classroomId, classroomId),
    ))
    .limit(1);
  if (!membership) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
  throw new RequestError(409, "MEMBERSHIP_NOT_ACTIVE", "This Intern is no longer actively enrolled in the classroom.");
}
